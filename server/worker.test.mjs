import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import worker from './worker.mjs';

test('household access, two-client changes, stale versions and voice routing', async () => {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'));
  const origin = 'https://example.github.io';
  const env = {
    ALLOWED_ORIGIN: origin, FAMILY_KEY: 'test-only',
    VOICE_LIMIT: { limit: async () => ({success:true}) },
    DB: { prepare(sql) {
      const statement = sqlite.prepare(sql);
      return {
        all: async () => ({ results: statement.all() }),
        bind: (...args) => ({run: async () => ({meta:statement.run(...args)}),first:async()=>statement.get(...args)})
      };
    }}
  };
  function call(method, path, data, headers = {}) {
    return worker.fetch(new Request('https://test.invalid'+path, {
      method, headers: { Origin:origin, Authorization:'Bearer test-only', ...headers },
      ...(data ? {body: JSON.stringify(data)} : {})
    }), env);
  }
  assert.equal((await call('GET','/records',null,{Authorization:''})).status,401);
  assert.equal((await call('GET','/records',null,{Origin:'https://elsewhere.test'})).status,403);
  assert.equal((await call('OPTIONS','/records')).status,204);
  const item = {id:'abcdefgh12345',kind:'shopping',text:'Milk',done:0};
  assert.equal((await call('POST','/records',item)).status,200);
  const replay=await call('POST','/records',item);
  assert.equal(replay.status,200);
  assert.equal((await replay.json()).replayed,true);
  assert.equal((await call('POST','/records',{...item,text:'Different'})).status,409);
  const [phone] = await (await call('GET','/records')).json();
  assert.equal(phone.text,'Milk');
  assert.equal((await call('PUT','/records',{...phone,done:1})).status,200);
  assert.equal((await call('PUT','/records',{...phone,text:'Bread'})).status,409);
  assert.equal((await call('DELETE','/records',phone)).status,409);
  const [updated] = await (await call('GET','/records')).json();
  assert.equal(updated.done,1);
  assert.equal((await call('DELETE','/records',updated)).status,200);
  assert.equal((await call('POST','/ask',{question:'Hello'})).status,503);
  env.OPENAI_API_KEY='mock-only';
  const original=globalThis.fetch;
  try {
    globalThis.fetch=async (url,opts)=>{
      assert.equal(url,'https://api.openai.com/v1/responses');
      assert.equal(JSON.parse(opts.body).input.at(-1).content,'Hello');
      return Response.json({output:[{content:[{type:'output_text',text:'Hi!'}]}]});
    };
    assert.deepEqual(await (await call('POST','/ask',{question:'Hello'})).json(),{answer:'Hi!'});
    env.VOICE_LIMIT.limit=async()=>({success:false});
    assert.equal((await call('POST','/ask',{question:'Hello'})).status,429);
  } finally {globalThis.fetch=original;sqlite.close()}
});
