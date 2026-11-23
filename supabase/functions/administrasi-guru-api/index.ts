import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders, json } from '../_shared/cors.ts';
async function hash(v:string){const d=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(v));return Array.from(new Uint8Array(d)).map(x=>x.toString(16).padStart(2,'0')).join('');}
const clean=(v:any,max=2000)=>String(v??'').trim().slice(0,max);
const allowed=(v:any,values:string[])=>values.includes(String(v));
type AdminCheck={ok:true}|{ok:false;error:string};
async function verifyAdmin(req:Request):Promise<AdminCheck>{
 const bearer=(req.headers.get('authorization')||'').replace(/^Bearer\s+/i,'');
 if(!bearer)return {ok:false,error:'Pengelolaan daftar guru hanya dapat dilakukan dari Dashboard kepala sekolah.'};
 const anonKey=Deno.env.get('SUPABASE_ANON_KEY')||Deno.env.get('SUPABASE_PUBLISHABLE_KEY');
 if(!anonKey)return {ok:false,error:'Kunci autentikasi Supabase belum dikonfigurasi.'};
 const authClient=createClient(Deno.env.get('SUPABASE_URL')!,anonKey);
 const {data:u,error:ue}=await authClient.auth.getUser(bearer);
 if(ue||!u.user)return {ok:false,error:'Sesi login kepala sekolah tidak valid.'};
 const admins=(Deno.env.get('ADMIN_EMAILS')||'').split(',').map(x=>x.trim().toLowerCase()).filter(Boolean);
 if(!u.user.email||!admins.includes(u.user.email.toLowerCase()))return {ok:false,error:'Akun ini tidak memiliki izin mengelola guru.'};
 return {ok:true};
}
Deno.serve(async req=>{
 if(req.method==='OPTIONS')return new Response('ok',{headers:corsHeaders});if(req.method!=='POST')return json({error:'Method not allowed'},405);
 try{
  const b=await req.json(),token=clean(b.pin_token,200);if(!token)return json({error:'Sesi PIN tidak ditemukan. Silakan verifikasi ulang.'},401);
  const sb=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const {data:session,error:se}=await sb.from('ag_pin_sessions').select('id').eq('token_hash',await hash(token)).gt('expires_at',new Date().toISOString()).maybeSingle();if(se)throw se;if(!session)return json({error:'Sesi PIN berakhir. Silakan verifikasi ulang.'},401);
  const a=clean(b.action,40),p=b.payload||{};
  const admin=await verifyAdmin(req);
  if(['save_teacher','delete_teacher','delete_rpph','delete_journal','delete_document'].includes(a)&&!admin.ok)return json({error:admin.error},403);
  let data:any=null,error:any=null;
  switch(a){
   case 'init':{const [t,y]=await Promise.all([sb.from('ag_teachers').select('*').order('name'),sb.from('ag_academic_years').select('name').order('name')]);if(t.error)throw t.error;if(y.error)throw y.error;data={teachers:t.data||[],years:(y.data||[]).map((x:any)=>x.name),can_manage_teachers:admin.ok};break;}
   case 'save_teacher':{const name=clean(p.name,150);if(!name)return json({error:'Nama guru wajib diisi.'},400);let oldName='';if(p.id){const old=await sb.from('ag_teachers').select('name').eq('id',p.id).single();if(old.error)throw old.error;oldName=old.data.name;}const q=p.id?sb.from('ag_teachers').update({name,is_active:p.is_active!==false,updated_at:new Date().toISOString()}).eq('id',p.id).select().single():sb.from('ag_teachers').insert({name,is_active:p.is_active!==false}).select().single();({data,error}=await q);if(error)throw error;if(p.id&&oldName!==name){const [r,j]=await Promise.all([sb.from('ag_rpph').update({teacher_name:name}).eq('teacher_name',oldName),sb.from('ag_journals').update({teacher_name:name}).eq('teacher_name',oldName)]);if(r.error)throw r.error;if(j.error)throw j.error;}break;}
   case 'delete_teacher':{({data,error}=await sb.from('ag_teachers').update({is_active:false,updated_at:new Date().toISOString()}).eq('id',p.id).select().single());if(error)throw error;break;}
   case 'delete_rpph':{({data,error}=await sb.from('ag_rpph').delete().eq('id',clean(p.id,80)).select().single());if(error)throw error;break;}
   case 'delete_journal':{({data,error}=await sb.from('ag_journals').delete().eq('id',clean(p.id,80)).select().single());if(error)throw error;break;}
   case 'save_year':{const name=clean(p.name,20);if(!/^\d{4}\/\d{4}$/.test(name))return json({error:'Format tahun ajaran harus seperti 2031/2032.'},400);({data,error}=await sb.from('ag_academic_years').upsert({name},{onConflict:'name'}).select().single());if(error)throw error;break;}
   case 'save_rpph':{const x=p;if(!clean(x.teacher_name,150)||!allowed(x.class_name,['A','B'])||!allowed(x.semester,['1','2'])||!/^\d{4}\/\d{4}$/.test(clean(x.academic_year,20))||!/^\d{4}-\d{2}-\d{2}$/.test(clean(x.plan_date,10)))return json({error:'Identitas atau tanggal RPPH belum lengkap.'},400);const tr=await sb.from('ag_teachers').select('id').eq('name',x.teacher_name).maybeSingle();if(tr.error)throw tr.error;if(!tr.data)return json({error:'Nama guru belum terdaftar. Minta kepala sekolah menambahkan nama guru.'},400);const row={teacher_id:tr.data?.id||null,teacher_name:clean(x.teacher_name,150),class_name:x.class_name,semester:x.semester,academic_year:clean(x.academic_year,20),month_no:Number(x.month_no),week_no:Number(x.week_no),plan_date:x.plan_date,theme:clean(x.theme),subtheme:clean(x.subtheme),learning_steps:clean(x.learning_steps),learning_media:clean(x.learning_media),objectives:clean(x.objectives),status:allowed(x.status,['draft','saved'])?x.status:'draft',updated_at:new Date().toISOString()};({data,error}=await (x.id?sb.from('ag_rpph').update(row).eq('id',x.id):sb.from('ag_rpph').upsert(row,{onConflict:'teacher_name,class_name,semester,academic_year,plan_date'})).select().single());if(error)throw error;await sb.from('ag_academic_years').upsert({name:row.academic_year},{onConflict:'name'});break;}
   case 'save_journal':{const x=p;if(!clean(x.teacher_name,150)||!allowed(x.class_name,['A','B'])||!allowed(x.semester,['1','2'])||!/^\d{4}\/\d{4}$/.test(clean(x.academic_year,20))||!/^\d{4}-\d{2}-\d{2}$/.test(clean(x.journal_date,10)))return json({error:'Identitas atau tanggal jurnal belum lengkap.'},400);const tr=await sb.from('ag_teachers').select('id').eq('name',x.teacher_name).maybeSingle();if(tr.error)throw tr.error;if(!tr.data)return json({error:'Nama guru belum terdaftar. Minta kepala sekolah menambahkan nama guru.'},400);const row={rpph_id:x.rpph_id||null,teacher_name:clean(x.teacher_name,150),class_name:x.class_name,semester:x.semester,academic_year:clean(x.academic_year,20),month_no:Number(x.month_no),week_no:Number(x.week_no),journal_date:x.journal_date,theme:clean(x.theme),subtheme:clean(x.subtheme),implementation:clean(x.implementation),achievement:clean(x.achievement),obstacles:clean(x.obstacles),follow_up:clean(x.follow_up),follow_up_when:clean(x.follow_up_when,40),follow_up_date:x.follow_up_date||null,follow_up_done:!!x.follow_up_done,status:allowed(x.status,['draft','saved'])?x.status:'draft',updated_at:new Date().toISOString()};({data,error}=await (x.id?sb.from('ag_journals').update(row).eq('id',x.id):sb.from('ag_journals').upsert(row,{onConflict:'teacher_name,class_name,semester,academic_year,journal_date'})).select().single());if(error)throw error;await sb.from('ag_academic_years').upsert({name:row.academic_year},{onConflict:'name'});break;}
   case 'search':{const f=p;let rq=sb.from('ag_rpph').select('*').order('plan_date'),jq=sb.from('ag_journals').select('*').order('journal_date');for(const [c,v] of [['teacher_name',f.teacher_name],['class_name',f.class_name],['semester',f.semester],['academic_year',f.academic_year],['month_no',f.month_no],['week_no',f.week_no]])if(v!==undefined&&v!==null&&v!==''){rq=rq.eq(c,v);jq=jq.eq(c,v);}const [r,j,d]=await Promise.all([rq,jq,sb.from('ag_student_documents').select('*').order('created_at',{ascending:false})]);if(r.error)throw r.error;if(j.error)throw j.error;if(d.error)throw d.error;data={rpph:r.data||[],journals:j.data||[],documents:d.data||[]};break;}
   case 'save_document':{const x=p;if(!clean(x.student_name,150)||!allowed(x.class_name,['A','B'])||!allowed(x.semester,['1','2'])||!/^\d{4}\/\d{4}$/.test(clean(x.academic_year,20))||!allowed(x.document_type,['portofolio','raport'])||!clean(x.drive_file_id,200)||!clean(x.drive_url,1000))return json({error:'Data arsip atau file Drive tidak lengkap.'},400);({data,error}=await sb.from('ag_student_documents').insert({document_type:x.document_type,student_name:clean(x.student_name,150),class_name:x.class_name,semester:x.semester,academic_year:clean(x.academic_year,20),file_name:clean(x.file_name,250),drive_file_id:clean(x.drive_file_id,200),drive_url:clean(x.drive_url,1000)}).select().single());if(error)throw error;await sb.from('ag_academic_years').upsert({name:clean(x.academic_year,20)},{onConflict:'name'});break;}
   case 'delete_document':{({data,error}=await sb.from('ag_student_documents').delete().eq('id',clean(p.id,80)).select().single());if(error)throw error;break;}
   case 'complete_followup':{({data,error}=await sb.from('ag_journals').update({follow_up_done:!!p.done,updated_at:new Date().toISOString()}).eq('id',p.id).select().single());if(error)throw error;break;}
   default:return json({error:'Aksi tidak dikenal.'},400);
  }
  return json({ok:true,data});
 }catch(e){console.error('administrasi-guru-api:',e);return json({error:e?.message||'Permintaan gagal diproses.'},500);}
});
