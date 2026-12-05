const test = require('node:test');
const assert = require('node:assert/strict');
const core = require('../docs/core.js');

test('spoken and typed durations support compound units and reject ambiguous or unsafe values', () => {
  assert.equal(core.parseDuration('twenty-five minutes'), 1500000);
  assert.equal(core.parseDuration('one hour and thirty minutes'), 5400000);
  assert.equal(core.parseDuration('1.5 minutes'), 90000);
  for (const text of ['-5 minutes','-five minutes','0 seconds','25 hours','5 minutes tomorrow','five','Infinity hours']) assert.equal(core.parseDuration(text), null, text);
});

test('common fractional durations and timer extensions work without guessing incomplete phrases',()=>{
  const cases={'half an hour':1800000,'half-an-hour':1800000,'a quarter of an hour':900000,'one and a half hours':5400000,'one-and-a-half hours':5400000,'one hour and a half':5400000,'an hour and fifteen minutes':4500000,'half a minute':30000,'hour':3600000};
  for(const [text,duration] of Object.entries(cases))assert.equal(core.parseDuration(text),duration,text);
  for(const text of ['-half an hour','-half-an-hour','-one and a half hours','half','quarter','an hour tomorrow','three quarters','one and a half days'])assert.equal(core.parseDuration(text),null,text);
  assert.deepEqual(core.parseCommand('Start a timer for half an hour called Roast'),{type:'start_timer',duration_seconds:1800,label:'Roast'});
  assert.deepEqual(core.parseCommand('Add one minute to the Pasta timer'),{type:'extend_timer',duration_seconds:60,label:'Pasta'});
  assert.deepEqual(core.parseCommand('Add half a minute to the timer'),{type:'extend_timer',duration_seconds:30,label:null});
});

test('storage failure retains page-local changes instead of claiming durable persistence',()=>{
  const values=new Map();let fail=false,warnings=0;
  const store=core.createStorage(()=>({getItem:key=>values.get(key)||null,setItem(key,value){if(fail)throw Error('Quota exceeded');values.set(key,value)}}),()=>warnings++);
  assert.equal(store.write('records',[1]),true);
  fail=true;assert.equal(store.write('records',[2]),false);
  assert.deepEqual(store.read('records',[]),[2]);assert.equal(store.isTemporary('records'),true);
  fail=false;assert.equal(store.write('records',[3]),true);assert.equal(store.isTemporary('records'),false);
  assert.deepEqual(store.read('records',[]),[3]);assert.equal(warnings,1);
  const denied=core.createStorage(()=>{throw Error('Storage denied')});
  assert.deepEqual(denied.read('records',[]),[]);assert.equal(denied.write('records',[4]),false);assert.deepEqual(denied.read('records',[]),[4]);
});
test('local household commands preserve shopping and note text and name timers', () => {
  assert.deepEqual(core.parseCommand('Add Milk & bread to our shopping list.'), {type:'add_shopping_items',items:['Milk & bread']});
  assert.deepEqual(core.parseCommand('add milk, bread, and eggs to the shopping list'),{type:'add_shopping_items',items:['milk','bread','eggs']});
  assert.deepEqual(core.parseCommand('Start a ten-minute timer called Pasta'), {type:'start_timer',duration_seconds:600,label:'Pasta'});
  assert.deepEqual(core.parseCommand('set a timer for one hour and two minutes named Bread'), {type:'start_timer',duration_seconds:3720,label:'Bread'});
  assert.deepEqual(core.parseCommand('Note: Bring the blue bag'), {type:'create_note',text:'Bring the blue bag'});
  assert.equal(core.parseCommand('How long should I boil pasta?'), null);
  assert.deepEqual(core.parseCommand('pause the Pasta timer'),{type:'control_timer',operation:'pause',label:'Pasta'});
  assert.deepEqual(core.parseCommand('resume the timer'),{type:'control_timer',operation:'resume',label:null});
  assert.deepEqual(core.parseCommand('What is on my shopping list?'),{type:'read_shopping'});
  assert.deepEqual(core.parseCommand('What timers are running?'),{type:'read_timers'});
  assert.deepEqual(core.parseCommand('mark Oat milk as purchased'),{type:'complete_shopping_by_name',text:'Oat milk'});
});

test('saved layouts and chat context recover safely with bounded history',()=>{
  assert.deepEqual(core.restoreLayout([{id:'shopping',widget:false},{id:'shopping'},{id:'unknown'}],['timer','shopping']),[{id:'shopping',widget:false},{id:'timer',widget:true}]);
  assert.deepEqual(core.restoreLayout('broken',['timer']),[{id:'timer',widget:true}]);
  const messages=Array.from({length:12},(_,i)=>({role:'user',content:String(i)+'x'.repeat(5000)}));
  const history=core.chatHistory(messages);
  assert.equal(history.length,5);assert.equal(history.at(-1).content.length,4000);assert.ok(history[0].content.startsWith('7'));
});

test('network record validation preserves versions and rejects malformed server lists',()=>{
  const record={id:'valid-record-123',kind:'shopping',text:'Milk',done:0,version:4};
  assert.deepEqual(core.validateRecords([record]),[record]);
  assert.throws(()=>core.validateRecords({records:[]}));
  assert.throws(()=>core.validateRecords([{...record,version:'4'}]));
  assert.throws(()=>core.validateRecords([{...record,id:'<bad-id>'}]));
});

test('browser rejects malformed proposals before displaying or applying them',()=>{
  assert.deepEqual(core.validateProposals(undefined),[]);
  assert.deepEqual(core.validateProposals([{type:'add_shopping_items',items:[' Milk '],record_ids:['untrusted-id']}]),[{type:'add_shopping_items',items:['Milk']}]);
  for(const value of [[null],[{type:'delete_records'}],[{type:'start_timer',label:'Tea',duration_seconds:-1}],[{type:'complete_shopping_item',id:'<bad>',version:1}],[{type:'control_timer',id:'timer-123',operation:'run-code',expected_revision:1}]])assert.throws(()=>core.validateProposals(value));
});

test('shopping favourites normalise duplicates, bound storage, and validate in backups',()=>{
  assert.deepEqual(core.normaliseFavourites([' Milk ','milk','Bread',null,'','x'.repeat(161)]),['Milk','Bread']);
  assert.equal(core.normaliseFavourites(Array.from({length:25},(_,i)=>'Item '+i)).length,20);
  assert.throws(()=>core.validateBackup({format:'houseboard-device-backup',version:1,records:[],favourites:['']}),/favourites/);
});
test('timer migration is one-time and deadlines survive reload', () => {
  const old = {state:'running',end:200000,ms:60000};
  const migrated = core.restoreTimers(null,old,()=>'legacy-timer-id');
  assert.equal(migrated[0].end,200000);
  assert.equal(core.remaining(migrated[0],190000),10000);
  assert.equal(core.remaining(migrated[0],210000),0);
  assert.deepEqual(core.restoreTimers([],old,()=>{throw Error('should not migrate twice')}),[]);
  assert.deepEqual(core.restoreTimers([{state:'broken'}],old,()=>''),[]);
  assert.equal(core.formatDuration(3661000),'1:01:01');
});
test('backup validation strips unknown fields, rejects duplicates and does not accept secrets', () => {
  const record = {id:'test-record-123',kind:'shopping',text:' Milk ',done:0,version:99,secret:'never copy'};
  const backup = {format:'houseboard-device-backup',version:1,records:[record],connection:{key:'not imported'}};
  assert.deepEqual(core.validateBackup(backup),[{id:record.id,kind:'shopping',text:'Milk',done:0,version:1}]);
  assert.throws(()=>core.validateBackup({...backup,records:[record,record]}),/duplicate/);
  assert.throws(()=>core.validateBackup({...backup,records:[{...record,text:''}]}),/invalid/);
});

test('note author and creation metadata survive validation and backups without inventing legacy metadata',()=>{
  const note={id:'metadata-note-123',kind:'notes',text:'Bring bags',done:0,version:4,author:' Alice ',created:1796472000000};
  const validated=core.validateRecords([note])[0];
  assert.equal(validated.author,'Alice');assert.equal(validated.created,note.created);assert.equal(validated.version,4);
  const backup=core.validateBackup({format:'houseboard-device-backup',version:1,records:[validated]})[0];
  assert.equal(backup.author,'Alice');assert.equal(backup.created,note.created);assert.equal(backup.version,1);
  const legacy=core.validateRecords([{id:'legacy-note-123',kind:'notes',text:'Old',done:0,version:1}])[0];
  assert.equal(legacy.author,undefined);assert.equal(legacy.created,undefined);
  for(const fields of [{author:''},{author:'x'.repeat(61)},{author:'A\nB'},{created:'yesterday'},{created:-1}])assert.throws(()=>core.validateRecords([{...note,...fields}]));
});
