import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const ORIGIN = Deno.env.get("APP_ORIGIN") || "https://yayasan-alamin-almaarif.netlify.app";
const headers = {
  "Access-Control-Allow-Origin": ORIGIN,
  "Vary": "Origin",
  "Access-Control-Allow-Headers": "authorization, apikey, x-client-info, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json; charset=utf-8",
};
const READS = new Set(["students", "transactions", "spp_arrears", "ppdb_recap", "expenses"]);
const WRITES = new Set(["add_transaction"]);\nconst PPDB_UNITS = new Set(["all","ra","kb","tpq","mdt","pesantren","mts","ma"]);
const TOOLS = [
  { type: "function", function: { name: "read_students", description: "Baca daftar siswa", parameters: { type: "object", properties: { year: {type:"string"}, unit:{type:"string"}, search:{type:"string"} }, additionalProperties:true } } },
  { type: "function", function: { name: "read_transactions", description: "Baca transaksi", parameters: { type: "object", properties: { year: {type:"string"}, unit:{type:"string"}, student_id:{type:"string"} }, additionalProperties:true } } },
  { type: "function", function: { name: "read_spp_arrears", description: "Baca daftar tunggakan SPP", parameters: { type: "object", properties: { year: {type:"string"}, unit:{type:"string"}, month:{type:"string"} }, additionalProperties:true } } },
  { type: "function", function: { name: "read_ppdb_recap", description: "Baca rekap PPDB", parameters: { type: "object", properties: { year: {type:"string"}, unit:{type:"string"} }, additionalProperties:true } } },
  { type: "function", function: { name: "read_expenses", description: "Baca pengeluaran", parameters: { type: "object", properties: { year: {type:"string"}, unit:{type:"string"}, month:{type:"string"} }, additionalProperties:true } } },
  { type: "function", function: { name: "read_ppdb_sheets", description: "Baca rekap/list/cari pendaftar PPDB di Google Sheets semua unit yayasan. Read-only.", parameters: { type:"object", properties:{ unit:{type:"string",enum:["all","ra","kb","tpq","mdt","pesantren","mts","ma"]}, action:{type:"string",enum:["recap","list","search"]}, search:{type:"string"} }, required:["unit","action"], additionalProperties:false } } },\n  { type: "function", function: { name: "prepare_add_transaction", description: "Buat draft transaksi untuk persetujuan admin saja, jangan eksekusi. Jangan mengarang ID siswa atau field transaksi; tanyakan jika ambigu.", parameters: { type:"object", properties:{ payload:{type:"object",description:"Payload finance-admin existing",additionalProperties:true}, clarification:{type:"string"} }, required:["payload"], additionalProperties:false } } },
];
const SYSTEM = `Anda asisten administrasi internal Yayasan Pendidikan Islam Al-Amin Al-Ma'arif. Pahami Bahasa Indonesia sehari-hari. Gunakan tools untuk membaca data, jangan mengarang hasil. PPDB Sheets hanya boleh dibaca melalui read_ppdb_sheets; tidak ada edit atau submit formulir. Transaksi hanya boleh disiapkan sebagai draft via prepare_add_transaction dan memerlukan persetujuan admin; jangan pernah menyatakan transaksi berhasil sebelum backend mengonfirmasi. Jangan mengarang ID siswa, nominal, jenis, tahun, unit atau field API. Jika nama siswa ambigu/detail kurang, tanyakan klarifikasi. Tidak tersedia edit, hapus, share, export, tambah siswa atau tambah pengeluaran. Jangan minta/ungkap PIN, password, token atau API key. Jawab ringkas dalam Bahasa Indonesia.`;

function out(body: unknown, status=200) { return new Response(JSON.stringify(body), {status, headers}); }
function str(v: unknown, max=4000) { return typeof v === "string" ? v.slice(0,max) : ""; }

async function model(messages: unknown[], useTools=false) {
  const key=Deno.env.get("OPENROUTER_API_KEY"), modelId=Deno.env.get("OPENROUTER_MODEL");
  if(!key || !modelId) throw new Error("OPENROUTER_API_KEY/OPENROUTER_MODEL belum disetel.");
  const req: Record<string,unknown>={model:modelId,messages,temperature:0.1,max_tokens:1200};
  if(useTools){req.tools=TOOLS;req.tool_choice="auto";}
  const r=await fetch("https://openrouter.ai/api/v1/chat/completions",{method:"POST",headers:{"Authorization":"Bearer "+key,"Content-Type":"application/json","HTTP-Referer":ORIGIN,"X-Title":"RA Al-Amin AI Agent"},body:JSON.stringify(req)});
  if(!r.ok){console.error("OpenRouter HTTP",r.status);throw new Error(r.status===429?"Kuota model gratis sedang tercapai. Tidak ada fallback berbayar.":`Provider AI gagal (HTTP ${r.status}).`);}
  const d=await r.json(); const m=d?.choices?.[0]?.message;
  if(!m) throw new Error("Respons AI kosong/invalid.");
  return m;
}

async function existing(action:string,payload:Record<string,unknown>,token:string,anon:string,url:string){
  if(!READS.has(action)&&!WRITES.has(action))throw new Error("Aksi tidak diizinkan.");
  const r=await fetch(`${url}/functions/v1/ai-agent-api`,{method:"POST",headers:{Authorization:`Bearer ${token}`,apikey:anon,"Content-Type":"application/json"},body:JSON.stringify({action,payload,...(WRITES.has(action)?{approved:true}:{})})});
  const text=await r.text();let data:any;try{data=JSON.parse(text)}catch{data={raw:text.slice(0,2000)}}
  if(!r.ok)throw new Error(data?.error||`API aplikasi gagal HTTP ${r.status}`);
  return data;
}

Deno.serve(async(req:Request)=>{
  if(req.method==="OPTIONS"){const origin=req.headers.get("origin");if(origin&&origin!==ORIGIN)return new Response("Forbidden",{status:403});return new Response("ok",{headers});}
  if(req.method!=="POST")return out({error:"POST only"},405);
  const origin=req.headers.get("origin");if(origin&&origin!==ORIGIN)return out({error:"Origin tidak diizinkan"},403);
  try{
    const token=(req.headers.get("authorization")||"").replace(/^Bearer\s+/i,"").trim();
    if(!token)return out({error:"Login admin diperlukan"},401);
    const url=Deno.env.get("SUPABASE_URL"), service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"), anon=Deno.env.get("SUPABASE_ANON_KEY")||Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
    if(!url||!service||!anon)return out({error:"Secret Supabase backend belum lengkap"},500);
    const sb=createClient(url,service);const {data:auth,error:authErr}=await sb.auth.getUser(token);
    if(authErr||!auth.user)return out({error:"Sesi login tidak valid"},401);
    const admins=(Deno.env.get("ADMIN_EMAILS")||"").split(",").map(x=>x.trim().toLowerCase()).filter(Boolean);
    if(!auth.user.email||!admins.includes(auth.user.email.toLowerCase()))return out({error:"Akses admin ditolak"},403);
    const body=await req.json().catch(()=>({}));
    if(body.mode==="capabilities")return out({success:true,agent:"ra-ai-agent",provider:"OpenRouter",model:Deno.env.get("OPENROUTER_MODEL"),read_actions:[...READS],write_draft_actions:[...WRITES],approval_required:true});
    if(body.mode==="confirm"){
      const id=str(body.intent_id,80);if(!id)return out({error:"intent_id wajib"},400);
      const now=new Date().toISOString();
      // Atomic one-time claim. If execution errors, check finance records before creating a new draft.
      const {data:intent,error}=await sb.from("ra_agent_approval_intents").update({consumed_at:now}).eq("id",id).eq("admin_id",auth.user.id).is("consumed_at",null).gt("expires_at",now).select("id,action,payload").maybeSingle();
      if(error)return out({error:"Gagal memeriksa intent. Pastikan migration sudah diterapkan."},500);
      if(!intent)return out({error:"Intent tidak ada, kedaluwarsa, atau sudah dipakai"},409);
      if(intent.action!=="add_transaction")return out({error:"Action intent tidak diizinkan"},400);
      try{const result=await existing("add_transaction",intent.payload,token,anon,url);const confirmed=result?.success===true||result?.status==="success";return out({success:confirmed,status:confirmed?"success":"response_received",message:confirmed?"Backend mengonfirmasi sukses.":"API merespons, tetapi format respons belum membuktikan sukses. Periksa transaksi di aplikasi.",result});}
      catch(e){console.error("transaction execution error",e);return out({success:false,status:"execution_error",error:"Transaksi gagal atau belum terverifikasi. Intent dikunci untuk mencegah duplikasi; periksa data aplikasi sebelum membuat draft baru."},502);}
    }
    if(body.mode!=="chat")return out({error:"mode harus chat, confirm, atau capabilities"},400);
    const message=str(body.message).trim();if(!message)return out({error:"Pesan kosong"},400);
    const history=Array.isArray(body.history)?body.history.slice(-12).filter((m:any)=>(m.role==="user"||m.role==="assistant")&&typeof m.content==="string").map((m:any)=>({role:m.role,content:str(m.content,2000)})):[];
    const answer=await model([{role:"system",content:SYSTEM},...history,{role:"user",content:message}],true);
    if(!Array.isArray(answer.tool_calls)||answer.tool_calls.length===0)return out({reply:str(answer.content,5000)||"Mohon jelaskan perintah lebih lanjut."});
    if(answer.tool_calls.length>1)return out({reply:"Saya proses satu tindakan per permintaan. Mohon pisahkan perintah."});
    const call=answer.tool_calls[0], name=str(call?.function?.name,100);let args:any;
    try{args=JSON.parse(call?.function?.arguments||"{}")}catch{return out({reply:"Parameter perintah tidak terbaca. Mohon tulis ulang."});}
    const map:Record<string,string>={read_students:"students",read_transactions:"transactions",read_spp_arrears:"spp_arrears",read_ppdb_recap:"ppdb_recap",read_expenses:"expenses"};
    if(name==="read_ppdb_sheets"){\n      const gasUrl=Deno.env.get("PPDB_GAS_URL"), gasToken=Deno.env.get("PPDB_GAS_TOKEN");\n      if(!gasUrl||!gasToken)return out({error:"Integrasi PPDB Apps Script belum dikonfigurasi. Admin perlu memasang secret PPDB_GAS_URL dan PPDB_GAS_TOKEN di Supabase."},503);\n      const unit=str(args?.unit,40).toLowerCase(), action=str(args?.action,20).toLowerCase(), search=str(args?.search,120);\n      if(!PPDB_UNITS.has(unit)||!["recap","list","search"].includes(action)||(action==="search"&&!search))return out({error:"Parameter PPDB tidak valid."},400);\n      const target=new URL(gasUrl);target.searchParams.set("token",gasToken);target.searchParams.set("unit",unit);target.searchParams.set("action",action);if(search)target.searchParams.set("search",search);\n      const response=await fetch(target.toString(),{method:"GET",signal:AbortSignal.timeout(15000)});\n      if(!response.ok)throw new Error("Apps Script PPDB gagal HTTP "+response.status);\n      const ppdb=await response.json();if(ppdb?.ok!==true)throw new Error(ppdb?.error||"Apps Script PPDB menolak permintaan.");\n      const summary=await model([{role:"system",content:"Ringkas data PPDB JSON yang diberikan. Jangan mengarang. Tampilkan hanya nama/status/unit yang memang ada di hasil. Jika unit belum terkonfigurasi, jelaskan. Jangan tampilkan informasi pribadi sensitif. Jawab bahasa Indonesia."},{role:"user",content:"Permintaan admin: "+message+"\\nData PPDB: "+JSON.stringify(ppdb).slice(0,12000)}]);\n      return out({reply:str(summary.content,5000)||"Data PPDB berhasil dibaca."});\n    }\n    if(map[name]){
      const data=await existing(map[name],args||{},token,anon,url);
      // This sends API result data to the configured model provider to formulate the answer.
      // Review provider data-retention/privacy terms before production use; minimize sensitive fields.
      const summary=await model([{role:"system",content:"Jawab berdasarkan data API saja. Jangan mengarang. Jangan tampilkan PIN, token atau rahasia. Jika data kosong, katakan tidak ditemukan. Ringkas dalam Bahasa Indonesia."},{role:"user",content:`Pertanyaan admin: ${message}\\nData API: ${JSON.stringify(data).slice(0,16000)}`}]);
      return out({reply:str(summary.content,6000)||"Data dibaca tetapi ringkasan kosong."});
    }
    if(name==="prepare_add_transaction"){
      const clarification=str(args?.clarification,1000).trim();if(clarification)return out({reply:clarification});
      const payload=args?.payload;if(!payload||typeof payload!=="object"||Array.isArray(payload)||!Object.keys(payload).length)return out({reply:"Detail belum cukup. Mohon jelaskan siswa, jenis transaksi, nominal, dan tanggal jika relevan."});
      const expires=new Date(Date.now()+10*60*1000).toISOString();
      const {data:created,error}=await sb.from("ra_agent_approval_intents").insert({admin_id:auth.user.id,action:"add_transaction",payload,expires_at:expires}).select("id").single();
      if(error||!created?.id){console.error("intent insert error",error?.message);return out({error:"Draft gagal disimpan. Pastikan SQL migration sudah diterapkan."},500);}
      return out({reply:"Draft transaksi disiapkan. Periksa panel persetujuan; belum ada transaksi yang dicatat.",intent_id:created.id,summary:{action:"add_transaction",payload,expires_at:expires,approval_required:true}});
    }
    return out({reply:"Tool ini belum tersedia. Saat ini hanya pembacaan data dan draft add_transaction yang didukung."});
  }catch(e){console.error("ra-ai-agent error",e);return out({error:e instanceof Error?e.message:"Permintaan gagal"},500);}
});
