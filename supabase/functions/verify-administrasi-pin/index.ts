import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders, json } from '../_shared/cors.ts';
async function sha256(value:string){const d=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value));return Array.from(new Uint8Array(d)).map(x=>x.toString(16).padStart(2,'0')).join('');}
Deno.serve(async req=>{
 if(req.method==='OPTIONS')return new Response('ok',{headers:corsHeaders});
 if(req.method!=='POST')return json({error:'Method not allowed'},405);
 const configured=Deno.env.get('UPLOAD_PIN');if(!configured)return json({error:'PIN Upload belum dikonfigurasi di Supabase.'},503);
 try{const b=await req.json();if(String(b.pin||'')!==configured)return json({error:'PIN salah.'},401);
  const token=crypto.randomUUID()+'.'+crypto.randomUUID();const sb=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  await sb.from('ag_pin_sessions').delete().lt('expires_at',new Date().toISOString());
  const {error}=await sb.from('ag_pin_sessions').insert({token_hash:await sha256(token),expires_at:new Date(Date.now()+8*60*60*1000).toISOString()});if(error)throw error;
  return json({ok:true,token,expires_in:28800});
 }catch(e){console.error(e);return json({error:'Verifikasi PIN gagal. Periksa konfigurasi Supabase.'},500);}
});
