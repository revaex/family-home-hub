const json=(body,status=200)=>Response.json(body,{status});
export default {async fetch(req,env){
 const origin=req.headers.get('Origin');
 if(origin!==env.ALLOWED_ORIGIN)return json({error:'Origin refused'},403);
 const cors={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'GET, POST, PUT, DELETE, OPTIONS','Access-Control-Allow-Headers':'Authorization, Content-Type','Cache-Control':'no-store','Vary':'Origin'};
 if(req.method==='OPTIONS')return new Response(null,{headers:cors,status:204});
 let res;
 try{
 if(!env.FAMILY_KEY || req.headers.get('Authorization')!=='Bearer '+env.FAMILY_KEY)res=json({error:'Check the family access key.'},401);
 else res=await route(req,env);
 }catch(e){res=json({error:e instanceof SyntaxError?'Invalid request.':'Service unavailable. Try again.'},e instanceof SyntaxError?400:503)}
 for(const [k,v] of Object.entries(cors))res.headers.set(k,v);
 return res;
}};
async function route(req,env){
 const path=new URL(req.url).pathname, method=req.method;
 if(path==='/records'&&method==='GET')return json((await env.DB.prepare('SELECT * FROM records ORDER BY created DESC,id').all()).results);
 if(path==='/ask'&&method==='POST'){
 const body=await req.json();
 if(typeof body.question!=='string'||!body.question.trim()||body.question.length>2000)return json({error:'Use a question of up to 2000 characters.'},400);
 if(!env.OPENAI_API_KEY)return json({error:'The household OpenAI key has not been configured.'},503);
 if(!(await env.VOICE_LIMIT.limit({key:'household'})).success)return json({error:'Too many questions. Try again in one minute.'},429);
 const answer=await fetch('https://api.openai.com/v1/responses',{method:'POST',headers:{Authorization:'Bearer '+env.OPENAI_API_KEY,'Content-Type':'application/json'},body:JSON.stringify({model:env.OPENAI_MODEL||'gpt-4o-mini',store:false,instructions:'Answer as a helpful family kitchen assistant. Keep spoken answers brief.',input:body.question,max_output_tokens:500})});
 if(!answer.ok)return json({error:'OpenAI could not answer. Check the server API key, model and API billing.'},502);
 const result=await answer.json();
 const text=(result.output||[]).flatMap(o=>o.content||[]).map(c=>c.text||c.refusal||'').filter(Boolean).join('\n');
 return text?json({answer:text}):json({error:'No answer returned. Please try again.'},502);
 }
 if(path!=='/records'||!['POST','PUT','DELETE'].includes(method))return json({error:'Unknown endpoint'},404);
 const b=await req.json();
 if(typeof b.id!=='string'||!/^[-a-zA-Z0-9]{10,64}$/.test(b.id))return json({error:'Invalid record ID.'},400);
 if(method!=='DELETE'&&(!['shopping','notes'].includes(b.kind)||typeof b.text!=='string'||!b.text.trim()||b.text.length>(b.kind==='notes'?5000:160)||![0,1].includes(b.done)))return json({error:'Invalid record.'},400);
 let q;
 if(method==='POST')q=env.DB.prepare('INSERT OR IGNORE INTO records(id,kind,text,done,created) VALUES(?,?,?,?,?)').bind(b.id,b.kind,b.text.trim(),b.done,Date.now());
 else if(method==='PUT')q=env.DB.prepare('UPDATE records SET text=?,done=?,version=version+1 WHERE id=? AND version=? AND kind=?').bind(b.text.trim(),b.done,b.id,b.version,b.kind);
 else q=env.DB.prepare('DELETE FROM records WHERE id=? AND version=?').bind(b.id,b.version);
 const r=await q.run();
 return r.meta.changes?json({ok:true}):json({error:'This item changed on another device. Check the latest version.'},409);
}
