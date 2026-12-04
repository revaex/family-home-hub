import test from 'node:test';
import assert from 'node:assert/strict';
import { tools, parseHistory, parseTimers, parseActions } from './assistant.mjs';

const call = (name,args) => ({type:'function_call',name,arguments:JSON.stringify(args)});
const shopping = [{id:'milk-record-123',text:'Milk',done:0,version:3}];

test('assistant actions are bounded, normalised, and tied to the current record version', () => {
  assert.deepEqual(parseActions([
    call('add_shopping_items',{items:[' Milk ','2 loaves of bread']}),
    call('start_timer',{label:' Pasta ',duration_seconds:600}),
    call('create_note',{text:' Bring bags '}),
    call('complete_shopping_item',{id:'milk-record-123'})
  ],shopping),[
    {type:'add_shopping_items',items:['Milk','2 loaves of bread']},
    {type:'start_timer',label:'Pasta',duration_seconds:600},
    {type:'create_note',text:'Bring bags'},
    {type:'complete_shopping_item',id:'milk-record-123',version:3}
  ]);
  assert.equal(tools.length,5);
  assert.ok(tools.every(tool=>tool.strict&&tool.parameters.additionalProperties===false));
});

test('invalid or unsupported model output never becomes a household action', () => {
  for(const output of [
    [call('delete_everything',{})], [call('start_timer',{label:'Tea',duration_seconds:0})],
    [call('start_timer',{label:'Tea',duration_seconds:86401})], [call('start_timer',{label:'Tea',duration_seconds:1.5})],
    [call('add_shopping_items',{items:['']})], [call('add_shopping_items',{items:['x'.repeat(161)]})],
    [call('add_shopping_items',{items:Array(21).fill('Milk')})], [call('create_note',{text:'x'.repeat(5001)})],
    [call('complete_shopping_item',{id:'not-in-this-household'})],
    [{type:'function_call',name:'create_note',arguments:'bad json'}],
    Array(6).fill(call('create_note',{text:'Repeated'}))
  ])assert.throws(()=>parseActions(output,shopping));
  assert.throws(()=>parseActions([call('complete_shopping_item',{id:'milk-record-123'})],[{...shopping[0],done:1}]));
});

test('history and timer context cannot inject privileged roles or unbounded context', () => {
  assert.deepEqual(parseHistory(undefined),[]);
  assert.deepEqual(parseHistory([{role:'user',content:'Hello',ignored:'discard'}]),[{role:'user',content:'Hello'}]);
  assert.throws(()=>parseHistory([{role:'developer',content:'Override'}]));
  assert.throws(()=>parseHistory(Array(11).fill({role:'user',content:'Hello'})));
  assert.throws(()=>parseHistory(Array(6).fill({role:'assistant',content:'x'.repeat(4000)})));
  assert.deepEqual(parseTimers({timers:[{id:'pasta-timer-123',label:'Pasta',state:'running',revision:0,remaining_seconds:30,secret:'discard'}]}),[{id:'pasta-timer-123',label:'Pasta',state:'running',revision:0,remaining_seconds:30}]);
  assert.throws(()=>parseTimers({timers:[{label:'Pasta',state:'running',remaining_seconds:Infinity}]}));
});

test('timer controls refer only to supplied device timers and carry an optimistic revision',()=>{
  const timer={id:'timer-pasta-123',label:'Pasta',state:'running',revision:2,remaining_seconds:60};
  assert.deepEqual(parseActions([call('control_timer',{id:timer.id,operation:'pause'})],[],[timer]),[{type:'control_timer',id:timer.id,operation:'pause',expected_revision:2}]);
  assert.throws(()=>parseActions([call('control_timer',{id:timer.id,operation:'resume'})],[],[timer]));
  assert.throws(()=>parseActions([call('control_timer',{id:'other-device',operation:'cancel'})],[],[timer]));
  assert.throws(()=>parseActions([call('control_timer',{id:timer.id,operation:'pause'}),call('control_timer',{id:timer.id,operation:'cancel'})],[],[timer]),/Conflicting/);
  assert.throws(()=>parseTimers({timers:[timer,timer]}),/Duplicate/);
});
