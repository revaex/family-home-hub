const test=require('node:test');
const assert=require('node:assert/strict');
const {validateName,afterName,speechSupport,createListener}=require('../docs/hands-free.js');

test('iPad capability diagnosis distinguishes Home Screen speech support from microphone capture',()=>{
  const support=speechSupport({isSecureContext:true},{standalone:true,platform:'MacIntel',maxTouchPoints:5,mediaDevices:{getUserMedia(){}}});
  assert.equal(support.Engine,null);assert.equal(support.apple,true);
  assert.match(support.summary,/Home Screen app.*Speech recognition: unavailable.*Microphone capture: available/);
  assert.match(support.guidance,/Safari tab/);assert.match(support.guidance,/Siri/);
  assert.match(support.guidance,/Keyboard dictation uses a separate feature/);
});

test('speech support uses actual constructors rather than assuming every iPad mode is unsupported',()=>{
  class Engine{}
  const standalone=speechSupport({webkitSpeechRecognition:Engine,matchMedia:()=>({matches:true})},{userAgent:'iPad'});
  assert.equal(standalone.Engine,Engine);assert.equal(standalone.guidance,'');
  const fallback=speechSupport({SpeechRecognition:{},webkitSpeechRecognition:Engine});
  assert.equal(fallback.Engine,Engine);
  const insecure=speechSupport({SpeechRecognition:Engine,isSecureContext:false});
  assert.equal(insecure.Engine,null);assert.match(insecure.guidance,/HTTPS/);
});

function harness({name='Izzy',onCommand,Engine}={}){
  let clock=0,id=0;const timers=new Map(),engines=[],commands=[],updates=[];
  class Recognition{
    constructor(){engines.push(this);this.aborts=0}
    start(){}
    abort(){this.aborts++}
  }
  const listener=createListener({Engine:Engine===null?null:Engine||Recognition,getName:()=>name,
    onUpdate:value=>updates.push(value),onCommand:text=>{commands.push(text);return onCommand&&onCommand(text)},
    setTimeout:(fn,ms)=>{timers.set(++id,{fn,ms});return id},clearTimeout:key=>timers.delete(key),now:()=>clock});
  const fire=ms=>{const timer=[...timers].find(([,value])=>value.ms===ms);assert.ok(timer,'Expected timer '+ms);timers.delete(timer[0]);timer[1].fn()};
  const result=(...parts)=>{const r=engines.at(-1);r.onresult({results:parts.map(part=>Object.assign([{transcript:typeof part==='string'?part:part.text}],{isFinal:typeof part==='string'||part.final}))})};
  return {listener,engines,timers,commands,updates,fire,result,advance:ms=>clock+=ms,last:()=>updates.at(-1)};
}
const flush=async()=>{for(let i=0;i<6;i++)await Promise.resolve()};

test('wake names are validated and matched as whole words without regex or markup injection',()=>{
  assert.equal(validateName('  Okay   Izzy '),'Okay Izzy');
  for(const name of ['',null,'<script>','.*','123','a'.repeat(41)])assert.throws(()=>validateName(name));
  assert.equal(afterName('Hey IZZY, add milk!','Izzy'),'add milk!');
  assert.equal(afterName('Izzy','Izzy'),'');
  assert.equal(afterName('fizzy water is delicious','Izzy'),null);
  assert.equal(afterName('Izzybeth add milk','Izzy'),null);
  assert.equal(afterName('Élodie, start a timer','Élodie'),'start a timer');
  assert.equal(afterName('okay   izzy: add bread','Okay Izzy'),'add bread');
});

test('listening is opt-in and only final speech after the wake name is submitted, once',async()=>{
  const h=harness();assert.equal(h.engines.length,0);h.listener.start();
  const r=h.engines[0];assert.equal(r.continuous,true);assert.equal(r.interimResults,true);
  r.onaudiostart();h.result('Please add eggs');assert.equal(h.commands.length,0);
  h.result('Please add eggs',{text:'Izzy add milk',final:false});assert.equal(h.commands.length,0);
  h.result('Please add eggs','Izzy, add milk');
  h.result('Please add eggs','Izzy, add milk');
  h.fire(1400);await flush();assert.deepEqual(h.commands,['add milk']);assert.equal(r.aborts,1);
  h.fire(500);assert.equal(h.engines.length,2);
  h.result('add bread');assert.deepEqual(h.commands,['add milk']);
});

test('a bare wake name can precede the command across speech sessions and expires without a command',async()=>{
  const h=harness();h.listener.start();h.result('Izzy');
  h.advance(6000);h.engines[0].onend();h.fire(500);h.result('start a timer for ten minutes');h.fire(1400);await flush();
  assert.deepEqual(h.commands,['start a timer for ten minutes']);
  h.fire(500);h.result('Izzy');h.fire(15000);h.result('add milk');assert.equal(h.commands.length,1);
});

test('multi-part commands wait for final results and a pause without losing words',async()=>{
  const h=harness();h.listener.start();h.result('Izzy add milk');
  h.result('Izzy add milk',{text:'and eggs',final:false});
  assert.equal([...h.timers.values()].some(t=>t.ms===1400),false);
  h.result('Izzy add milk','and eggs');h.fire(1400);await flush();
  assert.deepEqual(h.commands,['add milk and eggs']);
});

test('stop and pause discard captured commands and stale callbacks cannot submit or restart',async()=>{
  for(const action of ['stop','pause']){
    const h=harness();h.listener.start();const stale=h.engines[0].onresult;
    h.result('Izzy add milk');
    if(action==='stop')h.listener.stop();else h.listener.setPaused('editing');
    stale({results:[Object.assign([{transcript:'Izzy add bread'}],{isFinal:true})]});
    await flush();assert.deepEqual(h.commands,[]);assert.equal(h.timers.size,0);
    if(action==='pause'){h.listener.setPaused('');h.fire(500);h.result('add eggs');assert.equal(h.commands.length,0)}
  }
  const h=harness();h.listener.start();h.result('Izzy add milk');h.fire(1400);h.listener.stop();await flush();assert.deepEqual(h.commands,[]);
});

test('recognition stays stopped while processing, then resumes and still requires the name',async()=>{
  let finish;const h=harness({onCommand:()=>new Promise(resolve=>finish=resolve)});
  h.listener.start();h.result('Izzy add milk');h.fire(1400);await flush();
  assert.equal(h.engines[0].onresult,null);assert.equal(h.timers.size,0);
  h.listener.setPaused('speaking');finish();await flush();assert.equal(h.timers.size,0);
  h.listener.setPaused('');h.fire(500);h.result('buy everything');assert.equal(h.commands.length,1);
});

test('unsupported engines, failures and a hung startup stop with actionable messages',()=>{
  const unsupported=harness({Engine:null});unsupported.listener.start();assert.equal(unsupported.last().enabled,false);assert.match(unsupported.last().message,/does not support/);
  const h=harness();h.listener.start();h.fire(8000);assert.equal(h.listener.isEnabled(),false);assert.match(h.last().message,/did not start/);
  h.listener.start();h.engines.at(-1).onerror({error:'network'});assert.equal(h.listener.isEnabled(),false);assert.equal(h.timers.size,0);assert.match(h.last().message,/speech service/);
});

test('normal speech endings and silence restart, but repeated immediate endings are bounded',()=>{
  const h=harness();h.listener.start();h.engines[0].onerror({error:'no-speech'});h.fire(500);
  for(let i=0;i<2;i++){h.engines.at(-1).onend();if(i<1)h.fire(500)}
  assert.equal(h.listener.isEnabled(),false);assert.equal(h.timers.size,0);assert.match(h.last().message,/keeps ending/);
});

test('short sessions with recognized speech do not exhaust the silent-session retry bound',()=>{
  const h=harness();h.listener.start();
  for(let i=0;i<5;i++){h.result('Ordinary conversation');h.engines.at(-1).onend();h.fire(500)}
  assert.equal(h.listener.isEnabled(),true);assert.equal(h.commands.length,0);
});

test('oversized commands and command failures stop safely',async()=>{
  const h=harness();h.listener.start();h.result('Izzy '+ 'x'.repeat(2001));assert.equal(h.listener.isEnabled(),false);assert.equal(h.commands.length,0);
  const failed=harness({onCommand:()=>Promise.reject(Error('failure'))});failed.listener.start();failed.result('Izzy add milk');failed.fire(1400);await flush();assert.equal(failed.listener.isEnabled(),false);
});
