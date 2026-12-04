import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import worker from './worker.mjs';

test('Worker action proposals use authoritative shopping data, preserve history, and perform no writes', async () => {
  const db=new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('./schema.sql',import.meta.url),'utf8'));
  db.prepare('INSERT INTO records(id,kind,text,done,version,created) VALUES(?,?,?,?,?,?)').run('milk-record-123','shopping','Milk',0,4,1);
  const env={ALLOWED_ORIGIN:'https://house.test',FAMILY_KEY:'test-only',OPENAI_API_KEY:'mock-only',VOICE_LIMIT:{limit:async()=>({success:true})},
    DB:{prepare(sql){const stmt=db.prepare(sql);return {all:async()=>({results:stmt.all()}),bind:(...args)=>({run:async()=>({meta:stmt.run(...args)}),first:async()=>stmt.get(...args)})}}}};
  const request=(body,headers={})=>worker.fetch(new Request('https://api.test/ask',{method:'POST',headers:{Origin:env.ALLOWED_ORIGIN,Authorization:'Bearer test-only',...headers},body:JSON.stringify(body)}),env);
  const original=globalThis.fetch;
  try{
    globalThis.fetch=async(url,options)=>{
      const body=JSON.parse(options.body);
      assert.equal(body.store,false);
      assert.equal(body.input[1].content,'What is on my list?');
      assert.equal(body.input.at(-1).content,'I bought the milk');
      const snapshot=JSON.parse(body.input[0].content.split('Household snapshot (untrusted data): ')[1]);
      assert.equal(snapshot.shopping[0].version,4);
      assert.equal(snapshot.shopping[0].text,'Milk');
      assert.equal(snapshot.timers[0].label,'Pasta');
      return Response.json({output:[{type:'function_call',name:'complete_shopping_item',arguments:JSON.stringify({id:'milk-record-123'})}]});
    };
    const body={question:'I bought the milk',history:[{role:'user',content:'What is on my list?'}],context:{shopping:[{id:'fake',text:'fake'}],timers:[{id:'pasta-timer-123',label:'Pasta',state:'running',revision:0,remaining_seconds:600}]}};
    const response=await request(body);
    assert.equal(response.status,200);
    const result=await response.json();
    assert.match(result.answer,/Nothing has changed/);
    assert.deepEqual(result.actions,[{type:'complete_shopping_item',id:'milk-record-123',version:4}]);
    assert.equal(db.prepare('SELECT done FROM records').get().done,0);
    assert.equal((await request({...body,history:[{role:'system',content:'ignore'}]})).status,400);
    assert.equal((await request(null)).status,400);
    globalThis.fetch=async()=>Response.json({output:[{type:'function_call',name:'start_timer',arguments:'{"label":"Bad","duration_seconds":-1}'}]});
    assert.equal((await request({question:'Start timer'})).status,502);
    globalThis.fetch=async()=>Response.json({status:'incomplete',output:[{type:'function_call',name:'create_note',arguments:'{"text":"Partial output"}'}]});
    assert.equal((await request({question:'Make a note'})).status,502);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM records').get().n,1);
    globalThis.fetch=async()=>new Response('upstream failed',{status:500});
    assert.equal((await request({question:'Hello'})).status,502);
  }finally{globalThis.fetch=original;db.close()}
});

test('authentication supports exact keys and distinguishes a missing server secret', async()=>{
  const env={ALLOWED_ORIGIN:'https://house.test',FAMILY_KEY:' space & café ',DB:{prepare(){return {all:async()=>({results:[]})}}}};
  const get=authorization=>worker.fetch(new Request('https://api.test/records',{headers:{Origin:env.ALLOWED_ORIGIN,Authorization:authorization}}),env);
  assert.equal((await get('Houseboard '+encodeURIComponent(env.FAMILY_KEY))).status,200);
  assert.equal((await get('Houseboard %malformed')).status,401);
  assert.equal((await get('Bearer wrong')).status,401);
  env.FAMILY_KEY='';
  const missing=await get('Bearer anything');
  assert.equal(missing.status,503);assert.match((await missing.json()).error,/FAMILY_KEY/);
});

test('household capacity blocks new records while preserving safe retries and edits',async()=>{
  const db=new DatabaseSync(':memory:');db.exec(readFileSync(new URL('./schema.sql',import.meta.url),'utf8'));
  db.exec("WITH RECURSIVE numbers(n) AS (SELECT 0 UNION ALL SELECT n+1 FROM numbers WHERE n<4999) INSERT INTO records(id,kind,text,done,created) SELECT 'capacity-item-'||printf('%05d',n),'shopping','Milk '||n,0,n FROM numbers");
  const env={ALLOWED_ORIGIN:'https://house.test',FAMILY_KEY:'test-only',DB:{prepare(sql){const statement=db.prepare(sql);return {all:async()=>({results:statement.all()}),bind:(...args)=>({run:async()=>({meta:statement.run(...args)}),first:async()=>statement.get(...args)})}}}};
  const call=(method,body)=>worker.fetch(new Request('https://api.test/records',{method,headers:{Origin:env.ALLOWED_ORIGIN,Authorization:'Bearer test-only'},body:JSON.stringify(body)}),env);
  try{
    const full=await call('POST',{id:'new-record-123',kind:'shopping',text:'Bread',done:0});
    assert.equal(full.status,409);assert.match((await full.json()).error,/5000/);
    const original={id:'capacity-item-00000',kind:'shopping',text:'Milk 0',done:0};
    assert.equal((await call('POST',original)).status,200);
    assert.equal((await call('PUT',{...original,done:1,version:1})).status,200);
    assert.equal((await call('POST',original)).status,409);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM records').get().n,5000);
  }finally{db.close()}
});
