import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import worker from './worker.mjs';

test('migrated notes retain historical timestamps; new authors and server creation times are immutable',async()=>{
  const db=new DatabaseSync(':memory:');
  db.exec("CREATE TABLE records(id TEXT PRIMARY KEY,kind TEXT NOT NULL,text TEXT NOT NULL,done INTEGER DEFAULT 0,version INTEGER DEFAULT 1,created INTEGER NOT NULL); INSERT INTO records VALUES('legacy-note-123','notes','Old note',0,1,123456);");
  db.exec(readFileSync(new URL('./migrations/0001_note_authors.sql',import.meta.url),'utf8'));
  const env={ALLOWED_ORIGIN:'https://house.test',FAMILY_KEY:'test-only',DB:{prepare(sql){const stmt=db.prepare(sql);return {all:async()=>({results:stmt.all()}),bind:(...args)=>({run:async()=>({meta:stmt.run(...args)}),first:async()=>stmt.get(...args)})}}}};
  const call=(method,path,body)=>worker.fetch(new Request('https://api.test'+path,{method,headers:{Origin:env.ALLOWED_ORIGIN,Authorization:'Bearer test-only'},...(body?{body:JSON.stringify(body)}:{})}),env);
  try{
    assert.deepEqual(await (await call('GET','/capabilities')).json(),{note_metadata:1});
    const legacy=(await (await call('GET','/records')).json())[0];assert.equal(legacy.created,123456);assert.equal(legacy.author,null);
    const note={id:'authored-note-123',kind:'notes',text:'Bring bags',done:0,author:' Alice ',created:1};
    const before=Date.now();assert.equal((await call('POST','/records',note)).status,200);
    const original=db.prepare('SELECT * FROM records WHERE id=?').get(note.id);
    assert.equal(original.author,'Alice');assert.ok(original.created>=before);assert.notEqual(original.created,1);
    assert.equal((await call('POST','/records',note)).status,200);
    assert.equal((await call('POST','/records',{...note,author:'Bob'})).status,409);
    assert.equal((await call('PUT','/records',{...original,text:'Bring blue bags',author:'Bob',created:2})).status,200);
    const updated=db.prepare('SELECT * FROM records WHERE id=?').get(note.id);
    assert.equal(updated.author,'Alice');assert.equal(updated.created,original.created);assert.equal(updated.version,2);
    assert.equal((await call('POST','/records',{...note,id:'no-author-note-123',author:''})).status,400);
  }finally{db.close()}
});
