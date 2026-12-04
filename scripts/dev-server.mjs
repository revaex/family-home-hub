// Local verification only. This server never calls OpenAI or uses live household data.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve, extname, sep } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import worker from '../server/worker.mjs';

const port=Number(process.env.PORT||8002),origin='http://127.0.0.1:'+port;
const root=fileURLToPath(new URL('../docs/',import.meta.url));
const db=new DatabaseSync(':memory:');
db.exec(readFileSync(new URL('../server/schema.sql',import.meta.url),'utf8'));
const env={ALLOWED_ORIGIN:origin,FAMILY_KEY:'demo-only',OPENAI_API_KEY:'mock-only',VOICE_LIMIT:{limit:async()=>({success:true})},DB:{prepare(sql){
  const statement=db.prepare(sql);
  return {all:async()=>({results:statement.all()}),bind:(...args)=>({run:async()=>({meta:statement.run(...args)}),first:async()=>statement.get(...args)})};
}}};
const originalFetch=globalThis.fetch;
globalThis.fetch=async(url,options)=>{
  if(url!=='https://api.openai.com/v1/responses')return originalFetch(url,options);
  const body=JSON.parse(options.body),question=body.input.at(-1).content.toLowerCase();
  const call=(name,args)=>({type:'function_call',name,arguments:JSON.stringify(args)});
  let output;
  if(question.includes('demo invalid'))output=[call('start_timer',{label:'Bad',duration_seconds:-1})];
  else if(question.includes('demo complete')){
    const item=db.prepare("SELECT id FROM records WHERE kind='shopping' AND done=0 LIMIT 1").get();
    output=item?[call('complete_shopping_item',{id:item.id})]:[{content:[{text:'The demo shopping list has no remaining items.'}]}];
  }else if(question.includes('demo actions'))output=[call('add_shopping_items',{items:['2 litres of milk','Bread']}),call('start_timer',{label:'Demo pasta',duration_seconds:600}),call('create_note',{text:'Demo: bring reusable bags.'})];
  else output=[{content:[{type:'output_text',text:'Local demo response. Say “demo actions” to preview shopping, timer and note actions, or “demo complete” to mark a shopping item purchased. No OpenAI request was made.'}]}];
  return Response.json({output});
};
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png','.webmanifest':'application/manifest+json'};
const server=createServer(async(req,res)=>{
  try{
    const url=new URL(req.url,origin);
    if(['/records','/ask'].includes(url.pathname)){
      const chunks=[];let size=0;
      for await(const chunk of req){size+=chunk.length;if(size>100000){res.writeHead(413);res.end('Too large');return}chunks.push(chunk)}
      const headers=new Headers(req.headers);if(!headers.has('Origin'))headers.set('Origin',origin);
      const response=await worker.fetch(new Request(url,{method:req.method,headers,...(!['GET','HEAD'].includes(req.method)?{body:Buffer.concat(chunks)}:{})}),env);
      res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));return;
    }
    const path=resolve(root,'.'+decodeURIComponent(url.pathname==='/'?'/index.html':url.pathname));
    if(!path.startsWith(root.endsWith(sep)?root:root+sep)){res.writeHead(403);res.end();return}
    let body=await readFile(path);
    if(path.endsWith('index.html'))body=Buffer.from(body.toString('utf8').replace('<body>','<body><aside class="demo-banner">Local demo · simulated assistant · temporary household data</aside>'));
    res.writeHead(200,{'Content-Type':types[extname(path)]||'application/octet-stream','Cache-Control':'no-store'});res.end(body);
  }catch(error){res.writeHead(error.code==='ENOENT'?404:500);res.end('Local preview unavailable')}
});
server.listen(port,'127.0.0.1',()=>console.log('Houseboard LOCAL DEMO at '+origin+' — key: demo-only. In-memory records, simulated assistant, no external API calls.'));
function close(){server.close(()=>{db.close();process.exit(0)})}
process.on('SIGINT',close);process.on('SIGTERM',close);
