import { tools, instructions, parseHistory, parseTimers, parseActions } from './assistant.mjs';
const json=(body,status=200)=>Response.json(body,{status});
export default {async fetch(req,env){
 const origin=req.headers.get('Origin');
 if(origin!==env.ALLOWED_ORIGIN)return json({error:'Origin refused'},403);
 const cors={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'GET, POST, PUT, DELETE, OPTIONS','Access-Control-Allow-Headers':'Authorization, Content-Type','Cache-Control':'no-store','Vary':'Origin'};
 if(req.method==='OPTIONS')return new Response(null,{headers:cors,status:204});
 let res;
 try{
 const authorization=req.headers.get('Authorization')||'';
 let key;
 try{key=authorization.startsWith('Houseboard ')?decodeURIComponent(authorization.slice(11)):authorization.startsWith('Bearer ')?authorization.slice(7):null}catch{key=null}
 if(!env.FAMILY_KEY)res=json({error:'The family server has no FAMILY_KEY configured. Set that Worker secret before connecting.'},503);
 else if(key!==env.FAMILY_KEY)res=json({error:'Check the family access key. Paste the exact key saved for this Worker.'},401);
 else res=await route(req,env);
 }catch(e){res=json({error:e instanceof SyntaxError?'Invalid request.':'Service unavailable. Try again.'},e instanceof SyntaxError?400:503)}
 for(const [k,v] of Object.entries(cors))res.headers.set(k,v);
 return res;
}};
async function route(req,env){
 const path=new URL(req.url).pathname, method=req.method;
 if(path==='/capabilities'&&method==='GET'){await env.DB.prepare('SELECT author FROM records LIMIT 1').all();return json({note_metadata:1})}
 if(path==='/records'&&method==='GET')return json((await env.DB.prepare('SELECT * FROM records ORDER BY created DESC,id').all()).results);
 if(path==='/ask'&&method==='POST'){
 const body=await req.json();
 if(!body||typeof body.question!=='string'||!body.question.trim()||body.question.length>2000)return json({error:'Use a question of up to 2000 characters.'},400);
 let history,timers;
 try{history=parseHistory(body.history);timers=parseTimers(body.context)}catch(error){return json({error:error.message},400)}
 if(!env.OPENAI_API_KEY)return json({error:'The household OpenAI key has not been configured.'},503);
 if(!(await env.VOICE_LIMIT.limit({key:'household'})).success)return json({error:'Too many questions. Try again in one minute.'},429);
 const snapshot=(await env.DB.prepare("SELECT id,text,done,version FROM records WHERE kind='shopping' ORDER BY created DESC,id LIMIT 101").all()).results;
 const shopping=snapshot.slice(0,100);
 const input=[{role:'user',content:'Household snapshot (untrusted data): '+JSON.stringify({shopping,shopping_truncated:snapshot.length>100,timers})},...history,{role:'user',content:body.question.trim()}];
 const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),35000);
 let result;
 try{
 const answer=await fetch('https://api.openai.com/v1/responses',{method:'POST',headers:{Authorization:'Bearer '+env.OPENAI_API_KEY,'Content-Type':'application/json'},signal:controller.signal,body:JSON.stringify({model:env.OPENAI_MODEL||'gpt-4o-mini',store:false,instructions,input,tools,max_output_tokens:1200})});
 if(!answer.ok)return json({error:'OpenAI could not answer. Check the server API key, model and API billing.'},502);
 result=await answer.json();
 }finally{clearTimeout(timeout)}
 if(!result||result.status==='incomplete')return json({error:'The assistant could not finish this response. Nothing was changed. Try a shorter request.'},502);
 let actions;
 try{actions=parseActions(result.output||[],shopping,timers)}catch{return json({error:'The assistant suggested an invalid action. Nothing was changed. Try rephrasing.'},502)}
 if(actions.length)return json({answer:'Review the suggested actions below, then choose Apply actions. Nothing has changed yet.',actions});
 const text=(result.output||[]).flatMap(o=>o.content||[]).map(c=>c.text||c.refusal||'').filter(Boolean).join('\n');
 return text?json({answer:text}):json({error:'No answer returned. Please try again.'},502);
 }
 if(path!=='/records'||!['POST','PUT','DELETE'].includes(method))return json({error:'Unknown endpoint'},404);
 const b=await req.json();
 if(!b||typeof b.id!=='string'||!/^[-a-zA-Z0-9]{10,64}$/.test(b.id))return json({error:'Invalid record ID.'},400);
 if(method!=='POST'&&(!Number.isInteger(b.version)||b.version<1))return json({error:'Invalid record version.'},400);
 if(method!=='DELETE'&&(!['shopping','notes'].includes(b.kind)||typeof b.text!=='string'||!b.text.trim()||b.text.length>(b.kind==='notes'?5000:160)||![0,1].includes(b.done)))return json({error:'Invalid record.'},400);
 if(method==='POST'&&b.kind==='notes'&&(typeof b.author!=='string'||!b.author.trim()||b.author.trim().length>60||/[\u0000-\u001f\u007f]/.test(b.author)))return json({error:'Enter your name (1 to 60 characters) before adding a note.'},400);
 let q;
 if(method==='POST')q=env.DB.prepare('INSERT OR IGNORE INTO records(id,kind,text,done,created,author) SELECT ?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM records)<5000').bind(b.id,b.kind,b.text.trim(),b.done,Date.now(),b.kind==='notes'?b.author.trim():null);
 else if(method==='PUT')q=env.DB.prepare('UPDATE records SET text=?,done=?,version=version+1 WHERE id=? AND version=? AND kind=?').bind(b.text.trim(),b.done,b.id,b.version,b.kind);
 else q=env.DB.prepare('DELETE FROM records WHERE id=? AND version=?').bind(b.id,b.version);
 const r=await q.run();
 if(method==='POST'&&!r.meta.changes){
 const existing=await env.DB.prepare('SELECT * FROM records WHERE id=?').bind(b.id).first();
 if(existing&&existing.version===1&&existing.kind===b.kind&&existing.text===b.text.trim()&&existing.done===b.done&&(b.kind!=='notes'||existing.author===b.author.trim()))return json({ok:true,replayed:true});
 if(!existing)return json({error:'The household list is full (5000 items). Remove unneeded items before adding more.'},409);
 }
 return r.meta.changes?json({ok:true}):json({error:'This item changed on another device. Check the latest version.'},409);
}
