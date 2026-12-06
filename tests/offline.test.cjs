const test=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const vm=require('node:vm');

function serviceWorker({network=async()=>new Response('online'),cached=null,failPut=false}={}){
  const handlers={},stored=[],removed=[];
  const cache={addAll:async paths=>stored.push(...paths),put:async()=>{if(failPut)throw Error('Quota exceeded')},match:async()=>cached&&new Response(cached)};
  const self={registration:{scope:'https://house.test/family-home-hub/'},location:{origin:'https://house.test'},skipWaiting:async()=>{},clients:{claim:async()=>{}},addEventListener:(name,handler)=>handlers[name]=handler};
  const caches={open:async()=>cache,keys:async()=>['houseboard-shell-v2:https://house.test/family-home-hub/','houseboard-shell-v2:https://house.test/other/','unrelated'],delete:async key=>removed.push(key)};
  vm.runInNewContext(readFileSync(new URL('../docs/sw.js',`file://${__filename.replace(/\\/g,'/')}`),'utf8'),{self,caches,URL,Response,fetch:network,Set,Promise});
  const fetch=async(url,headers={})=>{let result;handlers.fetch({request:new Request(url,{headers}),respondWith:promise=>result=promise});return result?await result:null};
  return {handlers,stored,removed,fetch};
}

test('offline app shell uses repository-relative assets and cleans up only its own cache scope',async()=>{
  const sw=serviceWorker();let pending;
  sw.handlers.install({waitUntil:promise=>pending=promise});await pending;
  assert.ok(sw.stored.includes('https://house.test/family-home-hub/core.js?v=6'));
  assert.ok(sw.stored.includes('https://house.test/family-home-hub/microphone.js?v=6'));
  assert.ok(sw.stored.includes('https://house.test/family-home-hub/hands-free.js?v=8'));
  assert.ok(sw.stored.every(url=>url.startsWith('https://house.test/family-home-hub/')));
  sw.handlers.activate({waitUntil:promise=>pending=promise});await pending;
  assert.deepEqual(sw.removed,['houseboard-shell-v2:https://house.test/family-home-hub/']);
});

test('offline caching never intercepts household API or authenticated requests',async()=>{
  const sw=serviceWorker({cached:'cached app'});
  assert.equal(await sw.fetch('https://house.test/records'),null);
  assert.equal(await sw.fetch('https://house.test/family-home-hub/ask'),null);
  assert.equal(await sw.fetch('https://api.house.test/records'),null);
  assert.equal(await sw.fetch('https://house.test/family-home-hub/app.js',{Authorization:'Bearer test-only'}),null);
});

test('a cached dashboard survives network outage and server errors, and quota failures keep online content',async()=>{
  const outage=serviceWorker({network:async()=>{throw Error('Offline')},cached:'cached dashboard'});
  assert.equal(await (await outage.fetch('https://house.test/family-home-hub/')).text(),'cached dashboard');
  const unavailable=serviceWorker({network:async()=>new Response('Unavailable',{status:503}),cached:'cached dashboard'});
  assert.equal(await (await unavailable.fetch('https://house.test/family-home-hub/')).text(),'cached dashboard');
  const quota=serviceWorker({failPut:true});
  assert.equal(await (await quota.fetch('https://house.test/family-home-hub/app.js')).text(),'online');
  const cold=serviceWorker({network:async()=>{throw Error('Offline')}});
  assert.equal((await cold.fetch('https://house.test/family-home-hub/')).status,503);
});
