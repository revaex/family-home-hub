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
  const values=new Map(Object.entries({'houseboard:speakReplies':'false','houseboard:noteAuthor':'"Test person"',...saved}));
  const nodes=new Map(),events=new Map(),windowEvents=new Map(),downloads=[],queryNodes=new Map();
  function node(selector){if(['#timerList','#calendarSettings','#musicApp'].includes(selector)||(selector==='#talk'&&!voice))return null;if(!nodes.has(selector))nodes.set(selector,{hidden:true,innerHTML:'',textContent:'',value:'',dataset:{},className:'',setAttribute(){},addEventListener(){},removeAttribute(){},focus(){},querySelectorAll(){return []}});return nodes.get(selector)}
  const document={querySelector:node,querySelectorAll:selector=>queryNodes.get(selector)||[],addEventListener:(name,handler)=>events.set(name,handler),hidden:false,contains:()=>true,activeElement:null,createElement:()=>({click(){}})};
  const storage={getItem:key=>values.get(key)||null,setItem:(key,value)=>values.set(key,value)};
  let clock=now;
  class Clock extends Date{constructor(...args){super(...(args.length?args:[clock]))}static now(){return clock}}
  class BrowserURL extends URL{static createObjectURL(blob){downloads.push(blob);return 'blob:test'}static revokeObjectURL(){}}
  const context=vm.createContext({document,location:{hash:''},navigator:{},window:{crypto:webcrypto,localStorage:storage,addEventListener:(name,handler)=>windowEvents.set(name,handler),AbortController,scrollTo(){}},Date:Clock,URL:BrowserURL,URLSearchParams,btoa,Blob,AbortController,fetch:transport,setTimeout:(fn,ms)=>{const timer=setTimeout(fn,ms);timer.unref();return timer},clearTimeout,setInterval(){},console,Uint8Array});
  vm.runInContext(readFileSync(new URL('../docs/core.js',import.meta.url),'utf8'),context);
  vm.runInContext('window.HubCore=HubCore',context);
  vm.runInContext(readFileSync(new URL('../docs/hands-free.js',import.meta.url),'utf8'),context);
  vm.runInContext('window.HubHandsFree=HubHandsFree',context);
  vm.runInContext(readFileSync(new URL('../docs/collections.js',import.meta.url),'utf8'),context);
  vm.runInContext('window.HubCollections=HubCollections',context);
  vm.runInContext(readFileSync(new URL('../docs/app.js',import.meta.url),'utf8'),context);
  return {run:code=>vm.runInContext(code,context),snapshot:code=>JSON.parse(vm.runInContext('JSON.stringify('+code+')',context)),values,nodes,downloads,queryNodes,fire:(name,event)=>events.get(name)(event),fireWindow:(name,event)=>windowEvents.get(name)(event),setClock:value=>clock=value};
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

function submitForm(app,{id='',kind='',value=''}={}){
  const button={disabled:false,textContent:'Save'},input={value};
  const form={id,dataset:kind?{add:kind}:{},querySelector:selector=>selector==='button'?button:input};
  return {button,input,form,submit:()=>app.fire('submit',{target:form,preventDefault(){}})};
}

test('hands-free uses the saved wake name to execute one real command without focusing or sending a form',async()=>{
  const app=voiceHarness();
  app.run(`wakeName='Izzy';toggleHandsFree();engines[0].onaudiostart();
    engines[0].onresult({results:[Object.assign([{transcript:'Izzy add milk to the shopping list'}],{isFinal:true})]});
    const send=[...scheduled.values()].find(t=>t.ms===1400);send.fn();`);
  for(let i=0;i<12;i++)await Promise.resolve();
  assert.equal(app.snapshot('records.length'),1);
  assert.match(app.snapshot('records[0].text'),/milk/i);
  assert.deepEqual(app.snapshot('conversation.filter(m=>m.role==="user").map(m=>m.content)'),['add milk to the shopping list']);
  assert.equal(app.snapshot('recognition'),null);
  assert.equal(app.snapshot('handsFree.isEnabled()'),true);
});

test('calendar and music are appended to saved layouts without changing existing widget choices or device records',()=>{
  const records=[{id:'legacy-record-123',kind:'shopping',text:'Milk',done:0,version:1}];
  const app=appHarness({saved:{'houseboard:layout':JSON.stringify([{id:'notes',widget:false},{id:'timer',widget:true}]),'houseboard:records':JSON.stringify(records)}});
  assert.deepEqual(app.snapshot('layout.slice(0,2)'),[{id:'notes',widget:false},{id:'timer',widget:true}]);
  assert.deepEqual(app.snapshot('layout.slice(-2)'),[{id:'calendar',widget:true},{id:'music',widget:true}]);
  assert.deepEqual(app.snapshot('records'),records);
});

test('hands-free sends only the command after the name through the connected ChatGPT request',async()=>{
  let payload;
  const app=appHarness({voice:true,transport:async(url,options)=>{payload=JSON.parse(options.body);return Response.json({answer:'A useful answer.',actions:[]})}});
  app.run(`const engines=[];window.webkitSpeechRecognition=class {constructor(){engines.push(this)}start(){}abort(){}};
    const scheduled=new Map();let timerId=0;setTimeout=(fn,ms)=>{scheduled.set(++timerId,{fn,ms});return timerId};clearTimeout=id=>scheduled.delete(id);
    conn={url:'https://api.test',key:'test-only',cacheId:'test'};online=true;toggleHandsFree();
    engines[0].onresult({results:[Object.assign([{transcript:'Background conversation. Izzy, what should I cook tonight?'}],{isFinal:true})]});
    [...scheduled.values()].find(t=>t.ms===1400).fn();`);
  for(let i=0;i<20;i++)await Promise.resolve();
  assert.equal(payload.question,'what should I cook tonight?');
  assert.equal(app.snapshot('answer'),'A useful answer.');
  assert.equal(app.snapshot('asking'),false);
});

test('saving a wake name is device-local and never enables capture automatically',async()=>{
  const app=voiceHarness();app.run(`settingsPanel();$('#wakeNameInput').value='Okay Izzy'`);
  const form=submitForm(app,{id:'wakeNameForm'});await form.submit();
  assert.equal(app.values.get('houseboard:wakeName'),'"Okay Izzy"');
  assert.equal(app.snapshot('engines.length'),0);
  assert.equal(app.snapshot('wakeName'),'Okay Izzy');
  const reloaded=appHarness({saved:Object.fromEntries(app.values)});
  assert.equal(reloaded.snapshot('wakeName'),'Okay Izzy');
  assert.equal(reloaded.snapshot('handsFree'),null);
});

test('hands-free pauses for dialogs, stops on hiding and yields to push-to-talk',()=>{
  const app=voiceHarness();app.run('toggleHandsFree();settingsPanel()');
  assert.equal(app.snapshot('engines[0].aborted'),1);
  assert.match(app.snapshot('handsFreeMessage'),/dialog/);
  app.run('closeModal()');
  app.run(`const restart=[...scheduled.values()].find(t=>t.ms===500);restart.fn();`);
  assert.equal(app.snapshot('engines.length'),2);
  app.run('document.hidden=true');app.fire('visibilitychange');
  assert.equal(app.snapshot('handsFree.isEnabled()'),false);
  app.run('document.hidden=false');app.fire('visibilitychange');
  assert.equal(app.snapshot('handsFree.isEnabled()'),false);
  app.run('toggleHandsFree();listen()');
  assert.equal(app.snapshot('handsFree.isEnabled()'),false);
  assert.equal(app.snapshot('recognition!==null'),true);
});

test('invalid wake names stay in Settings with an inline error and preserve the saved name',async()=>{
  const app=voiceHarness();app.run(`settingsPanel();$('#wakeNameInput').value='<invalid>'`);
  await submitForm(app,{id:'wakeNameForm'}).submit();
  assert.equal(app.snapshot('wakeName'),'Izzy');
  assert.equal(app.nodes.get('#overlay').hidden,false);
  assert.match(app.nodes.get('#dialogError').textContent,/Choose a wake name/);
  assert.equal(app.snapshot('engines.length'),0);
});

test('unsupported iPad opens actionable speech diagnostics without starting microphone capture',()=>{
  const app=appHarness();
  app.run(`navigator.standalone=true;navigator.platform='MacIntel';navigator.maxTouchPoints=5;
    navigator.mediaDevices={getUserMedia(){throw Error('Must not capture')}};toggleHandsFree()`);
  assert.equal(app.snapshot('handsFree'),null);
  assert.equal(app.nodes.get('#overlay').hidden,false);
  assert.match(app.nodes.get('#speechSupport').textContent,/Home Screen app.*Speech recognition: unavailable.*Microphone capture: available/);
  assert.match(app.nodes.get('#settingsVoiceStatus').textContent,/Safari tab/);
});

test('spoken replies pause hands-free until playback ends or is explicitly cancelled',()=>{
  const app=voiceHarness();
  app.run(`const utterances=[];window.speechSynthesis=speechSynthesis={cancel(){},speak(u){utterances.push(u)}};
    SpeechSynthesisUtterance=class {constructor(text){this.text=text}};
    toggleHandsFree();say('Izzy add eggs');`);
  assert.equal(app.snapshot('engines[0].aborted'),1);
  assert.match(app.snapshot('handsFreeMessage'),/reading the answer/);
  app.run('utterances[0].onend()');
  assert.equal(app.snapshot('spokenReply'),null);
  app.run(`const restart=[...scheduled.values()].find(t=>t.ms===500);restart.fn();say('Another answer');cancelSpeech()`);
  assert.equal(app.snapshot('spokenReply'),null);
  assert.equal(app.snapshot('handsFree.isEnabled()'),true);
});

test('list controls stay disabled through polling while a household write is pending',async()=>{
  let finishWrite;
  const app=appHarness({transport:async(url,options)=>options.method==='POST'?new Promise(resolve=>finishWrite=resolve):Response.json([])});
  const control={disabled:false};
  app.queryNodes.set('[data-add] button,[data-check],[data-edit],[data-delete],[data-favourite-add]',[control]);
  app.run("conn={url:'https://api.test',key:'test-only',cacheId:'test'};online=true");
  const write=app.run("mutate('POST',{id:'pending-record-123',kind:'shopping',text:'Milk',done:0})");
  assert.equal(control.disabled,true);
  await app.run('sync()');
  assert.equal(control.disabled,true);
  finishWrite(Response.json({ok:true}));await write;
  assert.equal(control.disabled,false);
});

test('manual add retries reuse the original ID after a lost save response',async()=>{
  const rows=[],ids=[];let outage=true;
  const app=appHarness({transport:async(url,options)=>{
    if(options.method==='POST'){
      const record=JSON.parse(options.body);ids.push(record.id);
      if(!rows.some(row=>row.id===record.id))rows.push({...record,version:1});
      if(outage)throw Error('Saved but response lost');
      return Response.json({ok:true});
    }
    if(outage)throw Error('Offline');
    return Response.json(rows);
  }});
  app.run("conn={url:'https://api.test',key:'test-only',cacheId:'test'};online=true");
  const form=submitForm(app,{kind:'shopping',value:'Milk'});
  await form.submit();assert.equal(form.input.value,'Milk');
  outage=false;await app.run('sync()');
  await form.submit();
  assert.equal(ids.length,2);
  assert.equal(ids[0],ids[1]);
  assert.equal(rows.length,1);
  assert.equal(form.input.value,'');
});

test('a connection form closed while fetching cannot replace the selected household',async()=>{
  let finishConnection;
  const app=appHarness({transport:async()=>new Promise(resolve=>finishConnection=resolve)});
  app.run("sharingPanel();$('#url').value='https://old-api.test';$('#key').value='test-only'");
  const form=submitForm(app,{id:'connection'}),pending=form.submit();
  app.run("closeModal();conn={url:'https://new-api.test',key:'new-test-only',cacheId:'new'}");
  finishConnection(Response.json([]));await pending;
  assert.equal(app.snapshot('conn.url'),'https://new-api.test');
});

test('saving an old edit does not close a newer dialog',async()=>{
  let finishWrite;
  const app=appHarness({transport:async(url,options)=>options.method==='PUT'?new Promise(resolve=>finishWrite=resolve):Response.json([])});
  app.run("conn={url:'https://api.test',key:'test-only',cacheId:'test'};online=true;editing={id:'edit-record-123',kind:'notes',text:'Before',done:0,version:1};modal('<h2>Edit note</h2>');$('#editText').value='After'");
  const form=submitForm(app,{id:'editRecord'}),pending=form.submit();
  app.run("closeModal();commandsPanel()");
  finishWrite(Response.json({ok:true}));await pending;
  assert.equal(app.nodes.get('#overlay').hidden,false);
  assert.match(app.nodes.get('#panel').innerHTML,/Things you can say/);
});

test('a delayed Add preserves a new draft entered after navigation',async()=>{
  let finishWrite;
  const app=appHarness({transport:async(url,options)=>options.method==='POST'?new Promise(resolve=>finishWrite=resolve):Response.json([])});
  app.run("conn={url:'https://api.test',key:'test-only',cacheId:'test'};online=true;draft.shopping='Milk'");
  const form=submitForm(app,{kind:'shopping',value:'Milk'}),pending=form.submit();
  app.run("render();draft.shopping='Bread'");
  finishWrite(Response.json({ok:true}));await pending;
  assert.equal(app.snapshot('draft.shopping'),'Bread');
});

test('a delayed assistant answer preserves the next question draft',async()=>{
  let finishAnswer;
  const app=appHarness({transport:async()=>new Promise(resolve=>finishAnswer=resolve)});
  app.run("conn={url:'https://api.test',key:'test-only',cacheId:'test'};online=true;question='First question'");
  const pending=app.run('submitVoice(question)');
  app.run("question='Next question';$('#question').value=question");
  finishAnswer(Response.json({answer:'First answer'}));await pending;
  assert.equal(app.snapshot('question'),'Next question');
  assert.equal(app.nodes.get('#question').value,'Next question');
});

test('cancelling an assistant question permits retry and ignores a late answer without resetting the new request',async()=>{
  const finishes=[];
  const app=appHarness({voice:true,transport:async()=>new Promise(resolve=>finishes.push(resolve))});
  app.run("conn={url:'https://api.test',key:'test-only',cacheId:'test'};online=true;question='First question'");
  const first=app.run('submitVoice(question)');
  assert.equal(app.nodes.get('#cancelQuestion').hidden,false);
  await app.fire('click',{target:{closest:()=>({id:'cancelQuestion',dataset:{}})}});
  assert.equal(app.snapshot('asking'),false);
  assert.equal(app.snapshot('question'),'First question');
  app.run("question='Second question'");const second=app.run('submitVoice(question)');
  await first;
  finishes[0](Response.json({answer:'Unwanted old answer',actions:[{type:'create_note',text:'Old proposal'}]}));
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(app.snapshot('asking'),true);assert.equal(app.snapshot('proposals.length'),0);
  finishes[1](Response.json({answer:'New answer'}));await second;
  assert.equal(app.snapshot('answer'),'New answer');assert.equal(app.snapshot('asking'),false);
  assert.equal(app.nodes.get('#cancelQuestion').hidden,true);
  assert.ok(!app.snapshot('conversation').some(message=>message.content==='Unwanted old answer'));
});

test('question cancellation also works without AbortController and cannot cancel an in-flight household write',async()=>{
  let finishWrite;
  const app=appHarness({transport:async(url,options)=>url.endsWith('/ask')?new Promise(()=>{}):options.method==='POST'?new Promise(resolve=>finishWrite=resolve):Response.json([])});
  app.run("window.AbortController=undefined;conn={url:'https://api.test',key:'test-only',cacheId:'test'};online=true");
  const question=app.run("submitVoice('Tell me about dinner')");app.run('cancelQuestion()');await question;
  assert.equal(app.snapshot('asking'),false);
  const write=app.run("submitVoice('add milk to the shopping list')");app.run('cancelQuestion()');
  assert.equal(app.snapshot('asking'),true);
  finishWrite(Response.json({ok:true}));await write;
  assert.equal(app.snapshot('asking'),false);
});

test('shopping search combines with purchased filters without changing records or command context',async()=>{
  const app=appHarness();
  app.run(`records=[
    {id:'search-milk-123',kind:'shopping',text:'Oat milk',done:0,version:1},
    {id:'search-milk-456',kind:'shopping',text:'Almond milk',done:1,version:1},
    {id:'search-bread-123',kind:'shopping',text:'Bread',done:0,version:1}
  ];listSearch.shopping=' MILK ';refreshLists()`);
  assert.deepEqual(app.snapshot("visibleRecords('shopping').map(r=>r.text)"),['Oat milk']);
  assert.match(app.nodes.get('#shoppingCount').textContent,/2 to buy · 1 purchased · 1 shown/);
  app.run("shoppingFilter='purchased';refreshLists()");
  assert.deepEqual(app.snapshot("visibleRecords('shopping').map(r=>r.text)"),['Almond milk']);
  assert.match(await app.run("executeAction({type:'read_shopping'})"),/Oat milk, Bread/);
  await app.fire('click',{target:{closest:()=>({dataset:{clearSearch:'shopping'}})}});
  assert.equal(app.snapshot('listSearch.shopping'),'');
  assert.equal(app.snapshot('records.length'),3);
});

test('notes search handles multiline text and escapes search queries in empty results',async()=>{
  const app=appHarness();
  app.run("records=[{id:'search-note-123',kind:'notes',text:'Bring bags\\nMeet at six',done:0,version:1}]");
  await app.fire('input',{target:{dataset:{listSearch:'notes'},value:'MEET',closest:()=>null}});
  assert.equal(app.snapshot("visibleRecords('notes').length"),1);
  assert.match(app.nodes.get('#notesCount').textContent,/1 note · 1 shown/);
  app.run("listSearch.notes='<img src=x onerror=alert(1)>'");
  const html=app.run("listHTML('notes')");
  assert.match(html,/No notes match/);
  assert.ok(!html.includes('<img'));
  assert.match(html,/&lt;img/);
  assert.equal(app.snapshot('records[0].text'),'Bring bags\nMeet at six');
});

test('new manual and voice notes keep author and creation time through edits and reload',async()=>{
  const app=appHarness();
  await app.fire('input',{target:{id:'noteAuthor',dataset:{},value:'Alice',closest:()=>({dataset:{add:'notes'}})}});
  assert.equal(app.snapshot('draft.notes'),'');
  await submitForm(app,{kind:'notes',value:'Bring bags'}).submit();
  const original=app.snapshot('records[0]');
  assert.equal(original.author,'Alice');assert.equal(original.created,1000000);
  app.setClock(2000000);
  await app.run("mutate('PUT',{...records[0],text:'Bring blue bags',author:'Imposter',created:2})");
  assert.equal(app.snapshot('records[0].author'),'Alice');assert.equal(app.snapshot('records[0].created'),1000000);
  app.run("noteAuthor='Bob'");await app.run("submitVoice('Note: Buy coffee')");
  assert.equal(app.snapshot('records[0].author'),'Bob');assert.equal(app.snapshot('records[0].created'),2000000);
  const restored=appHarness({saved:Object.fromEntries(app.values)});
  assert.equal(restored.snapshot('records[1].author'),'Alice');
  assert.match(restored.run("listHTML('notes')"),/<time datetime="1970-01-01T00:16:40.000Z">/);
  restored.run("listSearch.notes='alice'");assert.equal(restored.snapshot("visibleRecords('notes').length"),1);
});

test('names are required for new notes and legacy notes do not gain invented metadata',async()=>{
  const app=appHarness({saved:{'houseboard:noteAuthor':'""'}});
  await assert.rejects(app.run("executeAction({type:'create_note',text:'No author'})"),/Enter your name/);
  assert.equal(app.snapshot('records.length'),0);
  app.run("records=[{id:'legacy-note-123',kind:'notes',text:'Old note',done:0,version:1}]");
  assert.match(app.run("listHTML('notes')"),/Author not recorded/);
  assert.match(app.run("listHTML('notes')"),/Date\/time not recorded/);
  const html=app.run("noteMetaHTML({author:'<img src=x>',created:1000000})");
  assert.ok(!html.includes('<img'));assert.match(html,/&lt;img/);
});

test('an older Worker cannot silently drop a shared note author',async()=>{
  let posts=0;
  const app=appHarness({transport:async(url,options)=>{if(options.method==='POST')posts++;return Response.json({error:'Unknown endpoint'},{status:404})}});
  app.run("conn={url:'https://old-api.test',key:'test-only',cacheId:'test'};online=true");
  await assert.rejects(app.run("mutate('POST',{id:'metadata-note-123',kind:'notes',text:'Check author',done:0})"),/needs the note-author update/);
  assert.equal(posts,0);
});

test('record deletion is reviewed first, can be cancelled and can be undone without reusing a stale ID',async()=>{
  const record={id:'delete-note-123',kind:'notes',text:'Keep <important> note',done:0,version:3};
  const app=appHarness({saved:{'houseboard:records':JSON.stringify([record])}});
  const remove=()=>app.fire('click',{target:{closest:()=>({dataset:{delete:record.id}})}});
  await remove();assert.equal(app.snapshot('records.length'),1);
  assert.match(app.nodes.get('#panel').innerHTML,/Keep &lt;important&gt; note/);
  await app.fire('click',{target:{closest:()=>({id:'cancelDelete',dataset:{}})}});
  assert.equal(app.snapshot('records.length'),1);
  await remove();await submitForm(app,{id:'deleteRecord'}).submit();
  assert.equal(app.snapshot('records.length'),0);assert.equal(app.nodes.get('#undoReceipt').hidden,false);
  await app.fire('click',{target:{closest:()=>({id:'undoDelete',dataset:{}})}});
  assert.equal(app.snapshot('records.length'),1);assert.equal(app.snapshot('records[0].text'),record.text);
  assert.notEqual(app.snapshot('records[0].id'),record.id);assert.equal(app.snapshot('records[0].version'),1);
  assert.equal(app.nodes.get('#undoReceipt').hidden,true);
});

test('a stale delete confirmation preserves a newer edit and reports the conflict inline',async()=>{
  const record={id:'delete-note-456',kind:'notes',text:'Before',done:0,version:1};
  const app=appHarness({saved:{'houseboard:records':JSON.stringify([record])}});
  await app.fire('click',{target:{closest:()=>({dataset:{delete:record.id}})}});
  app.values.set('houseboard:records',JSON.stringify([{...record,text:'Newer edit',version:2}]));
  await submitForm(app,{id:'deleteRecord'}).submit();
  assert.equal(app.snapshot('records[0].text'),'Newer edit');
  assert.equal(app.nodes.get('#overlay').hidden,false);assert.match(app.nodes.get('#dialogError').textContent,/changed/);
  assert.equal(app.snapshot('lastDeletion'),null);
});

test('Undo retries a lost restore response idempotently and is discarded when households change',async()=>{
  const rows=[],ids=[];let outage=true;
  const app=appHarness({transport:async(url,options)=>{
    if(options.method==='POST'){
      const row=JSON.parse(options.body);ids.push(row.id);
      if(!rows.some(record=>record.id===row.id))rows.push({...row,version:1});
      if(outage)throw Error('Restore saved but response lost');return Response.json({ok:true});
    }
    if(outage)throw Error('Offline');return Response.json(rows);
  }});
  app.run("conn={url:'https://api.test',key:'test-only',cacheId:'test'};online=true;lastDeletion={connection:conn,restoreId:newId(),restoring:false,record:{id:'deleted-item-123',kind:'shopping',text:'Milk',done:1,version:2}};");
  await app.run('undoDelete()');assert.equal(app.snapshot('lastDeletion!==null'),true);
  outage=false;await app.run('sync()');await app.run('undoDelete()');
  assert.equal(ids.length,2);assert.equal(ids[0],ids[1]);assert.equal(rows.length,1);assert.equal(rows[0].done,1);
  app.run("lastDeletion={connection:conn,record:{text:'Old household'},restoreId:newId()};conn={url:'https://other-api.test',key:'other-test-only'};updateSyncStatus()");
  assert.equal(app.snapshot('lastDeletion'),null);assert.equal(app.nodes.get('#undoReceipt').hidden,true);
});

test('microphone diagnostics stop on closing a dialog, opening another dialog, hiding and navigating',async()=>{
  const app=appHarness();
  app.run(`
    let checkStops=0;
    window.HubMicrophone={createCheck:()=>({stop(){checkStops++},devices:async()=>{},isActive:()=>false})};
    microphonePanel();closeModal();
  `);
  assert.equal(app.snapshot('checkStops'),1);
  assert.equal(app.snapshot('microphoneCheck'),null);
  app.run('microphonePanel();commandsPanel()');
  assert.equal(app.snapshot('checkStops'),2);
  app.run('microphonePanel();document.hidden=true');await app.fire('visibilitychange',{});
  assert.equal(app.snapshot('checkStops'),3);
  await app.fireWindow('pagehide',{});
  assert.equal(app.snapshot('checkStops'),4);
});

test('dialog keyboard trap skips disabled and hidden controls and recovers escaped focus',async()=>{
  const app=appHarness();
  app.run(`
    let focused='';const firstControl={focus(){focused='first'}},lastControl={focus(){focused='last'}};
    const disabled={disabled:true,focus(){focused='disabled'}},hidden={hidden:true,focus(){focused='hidden'}};
    modal('<h2>Keyboard check</h2>');
    $('#dialog').querySelectorAll=()=>[disabled,hidden,firstControl,lastControl];
    document.activeElement=firstControl;
  `);
  let prevented=0;
  await app.fire('keydown',{key:'Tab',shiftKey:true,preventDefault(){prevented++}});
  assert.equal(app.snapshot('focused'),'last');assert.equal(prevented,1);
  app.run('document.activeElement={}');
  await app.fire('keydown',{key:'Tab',shiftKey:false,preventDefault(){prevented++}});
  assert.equal(app.snapshot('focused'),'first');assert.equal(prevented,2);
  await app.fire('keydown',{key:'Escape'});
  assert.equal(app.nodes.get('#overlay').hidden,true);
});

test('closing an edit dialog restores the matching replacement control, but never a disabled one',()=>{
  const app=appHarness();
  app.run(`
    let focusRestored='';
    const oldTrigger={getAttribute:name=>name==='data-edit'?'focus-record-123':null,focus(){focusRestored='old'}};
    const newTrigger={getAttribute:name=>name==='data-edit'?'focus-record-123':null,focus(){focusRestored='new'}};
    document.activeElement=oldTrigger;modal('<h2>Edit item</h2>');document.contains=()=>false;
    $('#home').focus=()=>{focusRestored='home'};
  `);
  app.queryNodes.set('[data-edit]',[app.run('newTrigger')]);app.run('closeModal()');
  assert.equal(app.snapshot('focusRestored'),'new');
  app.run("modal('<h2>Edit item</h2>');newTrigger.disabled=true;closeModal()");
  assert.equal(app.snapshot('focusRestored'),'home');
});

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

test('multiple speech result segments keep word boundaries when assembling a command',async()=>{
  const app=voiceHarness();
  app.run("listen();recognition.onresult({results:[Object.assign([{transcript:'Add milk'}],{isFinal:true}),Object.assign([{transcript:'to the shopping list'}],{isFinal:true})]})");
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(app.snapshot('records[0].text'),'milk');
  assert.equal(app.snapshot('records.length'),1);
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

test('voice capture cannot remain active after leaving its view or opening a dialog',async()=>{
  const app=voiceHarness();app.run('listen();commandsPanel()');
  assert.equal(app.snapshot('recognition'),null);
  assert.match(app.snapshot('voiceStatus'),/dialog/);
  app.run('closeModal();listen()');await app.fireWindow('hashchange',{});
  assert.equal(app.snapshot('recognition'),null);
  assert.match(app.snapshot('voiceStatus'),/changed views/);
  app.run("listen();let stopFallbacks=0;recognition.abort=()=>{throw Error('Abort failed')};recognition.stop=()=>{stopFallbacks++};stopListening()");
  assert.equal(app.snapshot('stopFallbacks'),1);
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

test('timer extension works running or paused and repeating restores the saved starting duration',async()=>{
  const app=appHarness();app.run("start(60000,'Pasta')");
  const id=app.snapshot('timers[0].id');
  app.setClock(1020000);
  await app.fire('click',{target:{closest:()=>({dataset:{timerExtend:id}})}});
  assert.equal(app.snapshot('core.remaining(timers[0])'),100000);
  app.run("controlTimer(timers[0],'pause');extendTimer(timers[0])");
  assert.equal(app.snapshot('timers[0].ms'),160000);
  assert.equal(app.snapshot('timers[0].duration_ms'),60000);
  app.run("controlTimer(timers[0],'resume')");app.setClock(1180001);app.run('tick()');
  assert.equal(app.snapshot('timers[0].state'),'finished');
  await app.fire('click',{target:{closest:()=>({dataset:{timerRepeat:id}})}});
  assert.equal(app.snapshot('timers.length'),1);
  assert.equal(app.snapshot('timers[0].id'),id);
  assert.equal(app.snapshot('core.remaining(timers[0])'),60000);
  assert.equal(app.snapshot('timers[0].revision'),6);
  const restored=appHarness({saved:Object.fromEntries(app.values),now:1180001});
  assert.equal(restored.snapshot('timers[0].duration_ms'),60000);
});

test('timer adjustments reject overflow and keep older saved timers usable without inventing repeat durations',()=>{
  const app=appHarness();app.run("start(core.MAX_DURATION,'Long timer')");
  assert.throws(()=>app.run('extendTimer(timers[0])'),/at most 24 hours/);
  assert.throws(()=>app.run('repeatTimer(timers[0])'),/Only finished/);
  app.run("timers=core.restoreTimers([{id:'legacy-timer',label:'Old timer',state:'finished',ms:0,duration_ms:'invalid'}],null,newId)");
  assert.equal(app.snapshot('timers.length'),1);
  assert.equal(app.run('timers[0].duration_ms'),undefined);
  assert.throws(()=>app.run('repeatTimer(timers[0])'),/older timer/);
});

test('local timer extension commands target the named timer and refuse ambiguous requests',async()=>{
  const app=appHarness();app.run("start(60000,'Pasta');start(120000,'Tea')");
  await app.run("submitVoice('Add half a minute to the Pasta timer')");
  assert.deepEqual(app.snapshot('timers.map(timer=>core.remaining(timer))'),[90000,120000]);
  assert.match(app.snapshot('answer'),/Pasta timer extended/);
  await app.run("submitVoice('Add one minute to the timer')");
  assert.deepEqual(app.snapshot('timers.map(timer=>core.remaining(timer))'),[90000,120000]);
  assert.match(app.snapshot('voiceStatus'),/More than one timer/);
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

test('an unavailable household list or corrupt device list is never reported as empty',async()=>{
  const shared=appHarness();
  shared.run("conn={url:'https://api.test',key:'test-only',cacheId:'never-synced'};online=false;records=[];lastSynced=0");
  await assert.rejects(shared.run("executeAction({type:'read_shopping'})"),/has not been loaded/);
  const corrupt=appHarness({saved:{'houseboard:records':'{broken'}});
  await assert.rejects(corrupt.run("executeAction({type:'read_shopping'})"),/preserved/);
});

test('reading a large shopping list gives a bounded, truthful summary rather than unbounded speech',async()=>{
  const app=appHarness();
  app.run("records=Array.from({length:100},(_,i)=>({id:'summary-item-'+i,kind:'shopping',text:'Item '+i,done:0,version:1}))");
  const answer=await app.run("executeAction({type:'read_shopping'})");
  assert.match(answer,/Item 0/);assert.match(answer,/80 more/);
  assert.ok(!answer.includes('Item 99'));
  assert.equal(app.snapshot('records.length'),100);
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

test('device backup transfers music/calendar without replacing existing settings or importing credentials',async()=>{
  const existing={name:'Keep name',url:'https://music.example/keep.mp3',kind:'track'};
  const calendar={id:'existing@example.com',timezone:'Australia/Sydney'};
  const app=appHarness({saved:{'houseboard:musicLibrary':JSON.stringify([existing]),'houseboard:calendar':JSON.stringify(calendar)}});
  const backup={format:'houseboard-device-backup',version:1,records:[],musicLibrary:[{name:'Replace name?',url:existing.url},{name:'Added',url:'https://music.example/added.mp3',kind:'track'}],calendar:{id:'other@example.com',timezone:'Pacific/Auckland'},connection:{key:'never-import-this'}};
  const contents=JSON.stringify(backup);
  await app.fire('change',{target:{id:'importBackup',files:[{size:contents.length,text:async()=>contents}],value:'backup.json',dataset:{}}});
  const imported=JSON.parse(app.values.get('houseboard:musicLibrary'));
  assert.equal(imported.length,2);assert.equal(imported[0].name,'Keep name');
  assert.deepEqual(JSON.parse(app.values.get('houseboard:calendar')),calendar);
  assert.match(app.nodes.get('#backupStatus').textContent,/existing calendar connection was kept/);
  const button={id:'exportBackup',dataset:{}};await app.fire('click',{target:{closest:()=>button}});
  const exported=JSON.parse(await app.downloads[0].text());
  assert.equal(exported.musicLibrary.length,2);assert.deepEqual(exported.calendar,calendar);assert.equal(exported.connection,undefined);
  const fresh=appHarness();const transferred=JSON.stringify(exported);
  await fresh.fire('change',{target:{id:'importBackup',files:[{size:transferred.length,text:async()=>transferred}],value:'transfer.json',dataset:{}}});
  assert.equal(JSON.parse(fresh.values.get('houseboard:musicLibrary')).length,2);assert.deepEqual(JSON.parse(fresh.values.get('houseboard:calendar')),calendar);
});

test('invalid calendar/music backup data rejects the whole import before touching existing records',async()=>{
  const existing={id:'backup-existing-123',kind:'shopping',text:'Keep me',done:0,version:1};
  for(const extra of [{musicLibrary:[{name:'Bad',url:'http://insecure.example/song'}]},{calendar:{id:'secret-feed',timezone:'Australia/Sydney'}},{musicLibrary:Array(201).fill({name:'Song',url:'https://music.example/song.mp3'})}]){
    const app=appHarness({saved:{'houseboard:records':JSON.stringify([existing])}});
    const contents=JSON.stringify({format:'houseboard-device-backup',version:1,records:[{id:'backup-new-12345',kind:'shopping',text:'Should not be added',done:0}],...extra});
    await app.fire('change',{target:{id:'importBackup',files:[{size:contents.length,text:async()=>contents}],value:'bad.json',dataset:{}}});
    assert.deepEqual(JSON.parse(app.values.get('houseboard:records')),[existing]);
    assert.match(app.nodes.get('#backupStatus').textContent,/Nothing was imported/);
    assert.equal(app.values.has('houseboard:musicLibrary'),false);
  }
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
