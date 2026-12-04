import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { webcrypto } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import worker from '../server/worker.mjs';

// A minimal DOM boundary lets these tests exercise the real app state/actions
// against the real Worker without browser automation or a paid model request.
function appHarness({saved={},transport=async()=>{throw Error('No server')},now=1000000,voice=false}={}){
  const values=new Map(Object.entries({'houseboard:speakReplies':'false',...saved}));
  const nodes=new Map(),events=new Map(),windowEvents=new Map(),downloads=[];
  function node(selector){if(selector==='#timerList'||(selector==='#talk'&&!voice))return null;if(!nodes.has(selector))nodes.set(selector,{hidden:true,innerHTML:'',textContent:'',value:'',dataset:{},className:'',setAttribute(){},addEventListener(){},removeAttribute(){},focus(){},querySelectorAll(){return []}});return nodes.get(selector)}
  const document={querySelector:node,querySelectorAll:()=>[],addEventListener:(name,handler)=>events.set(name,handler),hidden:false,contains:()=>true,activeElement:null,createElement:()=>({click(){}})};
  const storage={getItem:key=>values.get(key)||null,setItem:(key,value)=>values.set(key,value)};
  let clock=now;
  class Clock extends Date{constructor(...args){super(...(args.length?args:[clock]))}static now(){return clock}}
  class BrowserURL extends URL{static createObjectURL(blob){downloads.push(blob);return 'blob:test'}static revokeObjectURL(){}}
  const context=vm.createContext({document,location:{hash:''},navigator:{},window:{crypto:webcrypto,localStorage:storage,addEventListener:(name,handler)=>windowEvents.set(name,handler),AbortController,scrollTo(){}},Date:Clock,URL:BrowserURL,Blob,AbortController,fetch:transport,setTimeout:(fn,ms)=>{const timer=setTimeout(fn,ms);timer.unref();return timer},clearTimeout,setInterval(){},console,Uint8Array});
  vm.runInContext(readFileSync(new URL('../docs/core.js',import.meta.url),'utf8'),context);
  vm.runInContext('window.HubCore=HubCore',context);
  vm.runInContext(readFileSync(new URL('../docs/app.js',import.meta.url),'utf8'),context);
  return {run:code=>vm.runInContext(code,context),snapshot:code=>JSON.parse(vm.runInContext('JSON.stringify('+code+')',context)),values,nodes,downloads,fire:(name,event)=>events.get(name)(event),fireWindow:(name,event)=>windowEvents.get(name)(event),setClock:value=>clock=value};
}

function voiceHarness(){
  const app=appHarness({voice:true});
  app.run(`
    const scheduled=new Map();let timeoutId=0;
    setTimeout=(fn,ms)=>{scheduled.set(++timeoutId,{fn,ms});return timeoutId};
    clearTimeout=id=>scheduled.delete(id);
    const engines=[];
    window.SpeechRecognition=class {
      constructor(){engines.push(this);this.aborted=0}
      start(){}
      abort(){this.aborted++}
    };
  `);
  return app;
}

test('voice stop cancels immediately without browser end, ignores late callbacks and permits restart',async()=>{
  const app=voiceHarness();
  await app.fire('click',{target:{closest:()=>({id:'talk',dataset:{}})}});
  assert.equal(app.nodes.get('#talk').textContent,'Stop listening');
  app.run('const lateEnd=engines[0].onend,lateResult=engines[0].onresult;listen()');
  assert.equal(app.snapshot('recognition'),null);
  assert.equal(app.snapshot('engines[0].aborted'),1);
  assert.equal(app.snapshot('scheduled.size'),0);
  assert.equal(app.nodes.get('#talk').textContent,'Talk to hub');
  app.run("listen();lateEnd();lateResult({results:[[{transcript:'add unwanted milk to the shopping list'}]]})");
  assert.equal(app.snapshot('recognition===engines[1]'),true);
  assert.equal(app.snapshot('records.length'),0);
  app.run('stopListening()');
});

test('voice startup and capture timeouts recover without end events and preserve partial dictation',()=>{
  const app=voiceHarness();
  app.run('listen()');
  assert.match(app.snapshot('voiceStatus'),/Starting microphone/);
  assert.equal(app.snapshot('[...scheduled.values()][0].ms'),8000);
  app.run('[...scheduled.values()][0].fn()');
  assert.equal(app.snapshot('recognition'),null);
  assert.match(app.snapshot('voiceStatus'),/did not start microphone capture/);
  app.run("listen();recognition.onaudiostart();recognition.onresult({results:[Object.assign([{transcript:'partial dictation'}],{isFinal:false})]})");
  assert.equal(app.snapshot('[...scheduled.values()][0].ms'),30000);
  assert.equal(app.snapshot('conversation.length'),0);
  app.run('[...scheduled.values()][0].fn()');
  assert.equal(app.snapshot('recognition'),null);
  assert.match(app.snapshot('voiceStatus'),/speech service may be unavailable/);
  assert.equal(app.nodes.get('#question').value,'partial dictation');
});

test('Stop remains available while busy and recovers even if browser cancellation throws',()=>{
  const app=voiceHarness();
  app.run("listen();asking=true;updateVoice();recognition.abort=()=>{throw Error('Browser failure')}");
  assert.equal(app.nodes.get('#talk').disabled,false);
  app.run('listen()');
  assert.equal(app.snapshot('recognition'),null);
  assert.equal(app.snapshot('scheduled.size'),0);
  assert.equal(app.nodes.get('#talk').textContent,'Talk to hub');
  assert.equal(app.nodes.get('#talk').disabled,true);
});

test('voice errors and startup failures release the session and explain dictation fallback',()=>{
  for(const error of ['network','audio-capture','no-speech','not-allowed','service-not-allowed']){
    const app=voiceHarness();
    app.run(`listen();recognition.onerror({error:${JSON.stringify(error)}})`);
    assert.equal(app.snapshot('recognition'),null);
    assert.equal(app.snapshot('scheduled.size'),0);
    assert.match(app.snapshot('voiceStatus'),/keyboard dictation/);
    assert.equal(app.nodes.get('#talk').disabled,false);
  }
  for(const failure of ['constructor','start']){
    const app=voiceHarness();
    app.run(failure==='constructor'?"window.SpeechRecognition=class{constructor(){throw Error('Unavailable')}}":"window.SpeechRecognition.prototype.start=()=>{throw Error('Unavailable')}");
    app.run('listen()');
    assert.equal(app.snapshot('recognition'),null);
    assert.equal(app.snapshot('scheduled.size'),0);
    assert.match(app.snapshot('voiceStatus'),/could not start/);
  }
});

test('a final spoken command submits once, while partial results only fill the question field',async()=>{
  const app=voiceHarness();
  app.run("listen();const oldResult=recognition.onresult;recognition.onaudiostart();recognition.onresult({results:[Object.assign([{transcript:'add milk'}],{isFinal:false})]})");
  assert.equal(app.nodes.get('#question').value,'add milk');
  assert.equal(app.snapshot('records.length'),0);
  app.run("const result={results:[Object.assign([{transcript:'add milk to the shopping list'}],{isFinal:true})]};oldResult(result);oldResult(result)");
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(app.snapshot('recognition'),null);
  assert.equal(app.snapshot('records.length'),1);
  assert.equal(app.snapshot('records[0].text'),'milk');
  assert.equal(app.snapshot('asking'),false);
});

test('voice ends cleanly on silence, hidden page, navigation and browsers without recognition',async()=>{
  const app=voiceHarness();
  app.run('listen();recognition.onend()');
  assert.equal(app.snapshot('recognition'),null);
  assert.match(app.snapshot('voiceStatus'),/No completed speech/);
  app.run('listen();document.hidden=true');await app.fire('visibilitychange',{});
  assert.equal(app.snapshot('recognition'),null);
  assert.match(app.snapshot('voiceStatus'),/hidden/);
  app.run('listen()');await app.fireWindow('pagehide',{});
  assert.equal(app.snapshot('recognition'),null);
  app.run('delete window.SpeechRecognition;listen()');
  assert.match(app.snapshot('voiceStatus'),/microphone on your keyboard/);
});

test('real app timers remain independent through pause, rename revision, expiry and stale proposals',async()=>{
  const app=appHarness();
  app.run("start(60000,'Pasta');start(120000,'Tea');controlTimer(timers[0],'pause')");
  assert.deepEqual(app.snapshot('timers.map(timer=>timer.state)'),['paused','running']);
  assert.match(app.nodes.get('#timerSummaryText').textContent,/Next timer: Tea/);
  app.setClock(1130000);app.run('tick()');
  assert.deepEqual(app.snapshot('timers.map(timer=>timer.state)'),['paused','finished']);
  assert.equal(app.nodes.get('#alarm').hidden,false);
  assert.match(app.nodes.get('#alarmText').textContent,/Tea has finished/);
  await assert.rejects(app.run("executeAction({type:'control_timer',id:timers[0].id,operation:'resume',expected_revision:0})"),/changed/);
  await app.run("executeAction({type:'control_timer',id:timers[0].id,operation:'resume',expected_revision:1})");
  assert.equal(app.snapshot('timers[0].end'),1190000);
  assert.equal(app.snapshot('timers[1].state'),'finished');
});

test('ambiguous local timer and shopping commands never change an arbitrary item',async()=>{
  const app=appHarness();
  app.run("start(60000,'Tea');start(120000,'Tea')");
  await assert.rejects(app.run("executeAction({type:'control_timer',operation:'pause',label:'Tea'})"),/More than one/);
  assert.deepEqual(app.snapshot('timers.map(timer=>timer.state)'),['running','running']);
  await app.run("executeAction({type:'add_shopping_items',items:['Milk','Milk']})");
  await assert.rejects(app.run("executeAction({type:'complete_shopping_by_name',text:'milk'})"),/More than one/);
  assert.equal(app.snapshot('records.filter(record=>record.done).length'),0);
});

test('corrupt saved device records are preserved and writes fail clearly',async()=>{
  for(const raw of [JSON.stringify({unexpected:'preserve this'}),'{invalid JSON']){
    const app=appHarness({saved:{'houseboard:records':raw}});
    await assert.rejects(app.run("executeAction({type:'create_note',text:'Do not overwrite'})"),/preserved/);
    assert.equal(app.values.get('houseboard:records'),raw);
    assert.equal(app.nodes.get('#storageStatus').hidden,false);
  }
});

test('partial assistant batch retries a lost creation response without duplicating records',async()=>{
  const db=new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../server/schema.sql',import.meta.url),'utf8'));
  const origin='https://house.test';
  const env={ALLOWED_ORIGIN:origin,FAMILY_KEY:'test-only',DB:{prepare(sql){const statement=db.prepare(sql);return {all:async()=>({results:statement.all()}),bind:(...args)=>({run:async()=>({meta:statement.run(...args)}),first:async()=>statement.get(...args)})}}}};
  let postCount=0,offline=false,loseSecond=true;
  const attemptedIds=[];
  const transport=async(url,options)=>{
    if(offline)throw Error('Simulated outage');
    const headers={...options.headers,Origin:origin};
    const response=await worker.fetch(new Request(url,{...options,headers}),env);
    if(options.method==='POST'){
      postCount++;attemptedIds.push(JSON.parse(options.body).id);
      if(postCount===2&&loseSecond){offline=true;loseSecond=false;throw Error('Simulated lost response after saving')}
    }
    return response;
  };
  const app=appHarness({transport});
  try{
    app.run("conn={url:'https://api.test',key:'test-only',cacheId:'demo-cache'};online=true;proposals=[{type:'add_shopping_items',items:['Milk','Bread']},{type:'create_note',text:'Bring bags'}]");
    await app.run('applyProposals()');
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM records').get().n,2);
    assert.equal(app.snapshot('proposals.length'),2);
    assert.equal(app.snapshot('proposals[0].completed_items'),1);
    assert.equal(app.snapshot('online'),false);
    offline=false;
    await app.run('sync()');await app.run('applyProposals()');
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM records').get().n,3);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM records WHERE text='Bread'").get().n,1);
    assert.equal(attemptedIds[1],attemptedIds[2]);
    assert.equal(app.snapshot('proposals.length'),0);
    assert.equal(app.snapshot('applying'),false);
    assert.equal(app.snapshot('pendingWrites'),0);
  }finally{db.close()}
});

test('offline cached household data stays separate from device-only records',async()=>{
  const local={id:'local-record-123',kind:'notes',text:'Private device note',done:0,version:1};
  const shared={id:'shared-record-123',kind:'shopping',text:'Cached milk',done:0,version:2};
  const saved={'houseboard:records':JSON.stringify([local]),'houseboard:connection':JSON.stringify({url:'https://api.test',key:'test-only',cacheId:'one-household'}),'houseboard:householdCache':JSON.stringify({url:'https://api.test',cacheId:'one-household',savedAt:900000,records:[shared]})};
  const app=appHarness({saved});
  await app.run('sync()');
  assert.equal(app.snapshot('records[0].text'),'Cached milk');
  await assert.rejects(app.run("executeAction({type:'create_note',text:'Not queued'})"),/read-only/);
  assert.deepEqual(JSON.parse(app.values.get('houseboard:records')),[local]);
  assert.match(await app.run("executeAction({type:'read_shopping'})"),/Last synced list/);
});

test('actual backup handlers merge without overwriting existing items and export no household credentials',async()=>{
  const existing={id:'backup-shopping-123',kind:'shopping',text:'Keep the edited apples',done:1,version:4};
  const app=appHarness({saved:{'houseboard:records':JSON.stringify([existing])}});
  const contents=readFileSync(new URL('./fixtures/device-backup.json',import.meta.url),'utf8');
  const target={id:'importBackup',files:[{size:contents.length,text:async()=>contents}],value:'fixture.json',dataset:{}};
  await app.fire('change',{target});
  assert.equal(app.snapshot('records.length'),2);
  assert.equal(app.snapshot("records.find(record=>record.id==='backup-shopping-123').text"),'Keep the edited apples');
  assert.match(app.nodes.get('#backupStatus').textContent,/Imported 1 new/);
  await app.fire('change',{target});
  assert.equal(app.snapshot('records.length'),2);
  assert.match(app.nodes.get('#backupStatus').textContent,/Imported 0 new/);
  app.run("conn={url:'https://private-api.test',key:'do-not-export-this',cacheId:'household-only'}");
  const button={id:'exportBackup',dataset:{}};
  await app.fire('click',{target:{closest:()=>button}});
  const exported=await app.downloads[0].text();
  assert.equal(JSON.parse(exported).records.length,2);
  assert.ok(!exported.includes('do-not-export-this'));
  assert.ok(!exported.includes('private-api'));
});

test('a valid device backup larger than 5 MB can still be restored',async()=>{
  const records=Array.from({length:1100},(_,i)=>({id:'large-backup-'+i,kind:'notes',text:'x'.repeat(5000),done:0,version:1}));
  const contents=JSON.stringify({format:'houseboard-device-backup',version:1,records});
  assert.ok(contents.length>5000000);
  const app=appHarness();
  await app.fire('change',{target:{id:'importBackup',files:[{size:contents.length,text:async()=>contents}],value:'large.json',dataset:{}}});
  assert.equal(app.snapshot('records.length'),1100);
  assert.match(app.nodes.get('#backupStatus').textContent,/Imported 1100 new/);
});

test('favourites quick-add once, skip existing needed items, and persist independently of the household',async()=>{
  const item={id:'favourite-item-123',kind:'shopping',text:'Oat milk',done:1,version:1};
  const app=appHarness({saved:{'houseboard:records':JSON.stringify([item])}});
  const save={dataset:{favouriteSave:item.id}};
  await app.fire('click',{target:{closest:()=>save}});
  assert.deepEqual(JSON.parse(app.values.get('houseboard:favourites')),['Oat milk']);
  const add={dataset:{favouriteAdd:'0'}};
  await app.fire('click',{target:{closest:()=>add}});
  await app.fire('click',{target:{closest:()=>add}});
  assert.equal(app.snapshot("records.filter(record=>record.text==='Oat milk'&&!record.done).length"),1);
  assert.match(app.nodes.get('#message').textContent,/already on/);
  await app.fire('click',{target:{closest:()=>save}});
  assert.deepEqual(JSON.parse(app.values.get('houseboard:favourites')),[]);
  assert.equal(app.snapshot('records.length'),2);
});

test('a failed local voice creation keeps a stable pending action for explicit retry',async()=>{
  const app=appHarness();
  app.run("conn={url:'https://api.test',key:'test-only',cacheId:'test'};online=true");
  await app.run("submitVoice('add milk to the shopping list')");
  assert.equal(app.snapshot('proposals.length'),1);
  const id=app.snapshot('proposals[0].record_ids[0]');
  assert.equal(typeof id,'string');
  await app.run('applyProposals()');
  assert.equal(app.snapshot('proposals[0].record_ids[0]'),id);
  assert.equal(app.snapshot('asking'),false);
  assert.equal(app.snapshot('applying'),false);
});

test('household text is escaped in lists and favourite labels',()=>{
  const app=appHarness();
  app.run(`records=[{id:'safe-record-123',kind:'shopping',text:'<img src=x onerror=alert(1)>',done:0,version:1}]`);
  const html=app.run("listHTML('shopping')");
  assert.ok(!html.includes('<img'));
  assert.ok(html.includes('&lt;img'));
  assert.ok(!app.run('favouriteButton(records[0])').includes('<img'));
});

test('switching households in another tab discards an old in-flight assistant answer',async()=>{
  let finishAnswer;
  const current={id:'new-household-item',kind:'shopping',text:'New household list',done:0,version:1};
  const transport=async(url)=>url.endsWith('/ask')?new Promise(resolve=>finishAnswer=resolve):Response.json([current]);
  const app=appHarness({transport});
  app.run("conn={url:'https://old-api.test',key:'old-test-key',cacheId:'old-household'};online=true");
  const asking=app.run("submitVoice('Tell me about dinner')");
  assert.equal(typeof finishAnswer,'function');
  app.values.set('houseboard:connection',JSON.stringify({url:'https://new-api.test',key:'new-test-key',cacheId:'new-household'}));
  await app.fireWindow('storage',{key:'houseboard:connection'});
  finishAnswer(Response.json({answer:'Old household private answer'}));await asking;
  assert.equal(app.snapshot('conn.url'),'https://new-api.test');
  assert.equal(app.snapshot('records[0].text'),'New household list');
  assert.deepEqual(app.snapshot('conversation'),[]);
  assert.equal(app.snapshot('answer'),'');
  assert.equal(app.snapshot('asking'),false);
});
