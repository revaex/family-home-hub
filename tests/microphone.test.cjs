const test=require('node:test');
const assert=require('node:assert/strict');
const {createCheck}=require('../docs/microphone.js');

function harness({capture,contextFailure=false,resume=async()=>{},enumerate}={}){
  const timeouts=new Map(),intervals=new Map(),updates=[],deviceUpdates=[],requests=[];
  let sequence=0,sampleValue=128,failSamples=false;
  const track={kind:'audio',label:'Built-in microphone',stopped:0,onended:null,stop(){this.stopped++}},stream={getTracks:()=>[track]};
  const source={connections:[],disconnected:0,connect(target){this.connections.push(target)},disconnect(){this.disconnected++}};
  const analyser={fftSize:0,disconnected:0,getByteTimeDomainData(samples){if(failSamples)throw Error('Read failed');samples.fill(sampleValue)},disconnect(){this.disconnected++}};
  const contexts=[];
  class AudioContext{
    constructor(){if(contextFailure)throw Error('No audio context');this.closed=0;contexts.push(this)}
    async resume(){await resume()}
    createMediaStreamSource(value){assert.equal(value,stream);return source}
    createAnalyser(){return analyser}
    async close(){this.closed++}
  }
  const check=createCheck({
    mediaDevices:{getUserMedia:async options=>{requests.push(options);return capture?capture():stream},enumerateDevices:enumerate||(async()=>[{kind:'audioinput',deviceId:'mic-one',label:'Built-in microphone'},{kind:'videoinput',deviceId:'camera',label:'Camera'}])},
    AudioContext,onUpdate:state=>updates.push(state),onDevices:devices=>deviceUpdates.push(devices),
    setTimeout:(fn,ms)=>{timeouts.set(++sequence,{fn,ms});return sequence},clearTimeout:id=>timeouts.delete(id),
    setInterval:(fn,ms)=>{intervals.set(++sequence,{fn,ms});return sequence},clearInterval:id=>intervals.delete(id)
  });
  return {check,track,stream,source,analyser,contexts,timeouts,intervals,updates,deviceUpdates,requests,
    setSample:value=>sampleValue=value,failSamples:()=>failSamples=true,
    sample:()=>[...intervals.values()][0].fn(),expire:()=>[...timeouts.values()][0].fn(),last:()=>updates.at(-1)};
}

test('microphone check is opt-in, measures input without playback, and releases every resource at its deadline',async()=>{
  const h=harness();
  assert.equal(h.requests.length,0);
  await h.check.start('mic-one');
  assert.deepEqual(h.requests,[{audio:{deviceId:{exact:'mic-one'}},video:false}]);
  assert.deepEqual(h.source.connections,[h.analyser]);
  assert.equal(h.last().state,'active');assert.equal(h.last().level,0);
  assert.equal(h.last().inputName,'Built-in microphone');
  assert.match(h.last().message,/No input activity/);
  h.setSample(140);h.sample();
  assert.ok(h.last().level>0);assert.match(h.last().message,/Input activity detected/);
  assert.equal([...h.timeouts.values()][0].ms,30000);
  h.expire();
  assert.equal(h.check.isActive(),false);assert.equal(h.last().state,'idle');
  assert.match(h.last().message,/Input activity was detected/);
  assert.equal(h.track.stopped,1);assert.equal(h.track.onended,null);
  assert.equal(h.source.disconnected,1);assert.equal(h.analyser.disconnected,1);assert.equal(h.contexts[0].closed,1);
  assert.equal(h.timeouts.size,0);assert.equal(h.intervals.size,0);
});

test('stopping a pending permission request disposes late tracks and closes its audio context',async()=>{
  let finish;
  const h=harness({capture:()=>new Promise(resolve=>finish=resolve)});
  const pending=h.check.start();assert.equal(h.last().state,'starting');
  h.check.stop();finish(h.stream);await pending;
  assert.equal(h.track.stopped,1);assert.equal(h.contexts.length,1);assert.equal(h.contexts[0].closed,1);
  assert.equal(h.last().state,'idle');assert.equal(h.timeouts.size,0);
});

test('a timed-out permission request cannot resurrect capture when permission is granted later',async()=>{
  let finish;
  const h=harness({capture:()=>new Promise(resolve=>finish=resolve)});
  const pending=h.check.start();
  assert.equal([...h.timeouts.values()][0].ms,15000);h.expire();
  assert.equal(h.last().state,'error');assert.equal(h.check.isActive(),false);
  finish(h.stream);await pending;
  assert.equal(h.track.stopped,1);assert.equal(h.contexts[0].closed,1);
  assert.match(h.last().message,/did not finish in time/);
});

test('a late grant from an old check cannot stop or replace a newer active input',async()=>{
  let finishOld,calls=0;
  const h=harness({capture:()=>++calls===1?new Promise(resolve=>finishOld=resolve):h.stream});
  const old=h.check.start();await h.check.start();
  const oldTrack={stopped:0,stop(){this.stopped++}};
  finishOld({getTracks:()=>[oldTrack]});await old;
  assert.equal(oldTrack.stopped,1);assert.equal(h.track.stopped,0);
  assert.equal(h.check.isActive(),true);assert.equal(h.last().state,'active');
  h.check.stop();assert.equal(h.track.stopped,1);
});

test('stop while audio-context resume is pending closes it and never connects a late audio graph',async()=>{
  let finishResume;
  const h=harness({resume:()=>new Promise(resolve=>finishResume=resolve)});
  const pending=h.check.start();await new Promise(resolve=>setImmediate(resolve));
  h.check.stop();finishResume();await pending;
  assert.equal(h.contexts[0].closed,1);assert.equal(h.track.stopped,1);
  assert.equal(h.source.connections.length,0);assert.equal(h.intervals.size,0);
});

test('silence, unplugged tracks and sampling failures all stop the check safely',async()=>{
  const silent=harness();await silent.check.start();silent.expire();
  assert.match(silent.last().message,/No input activity was detected/);
  const unplugged=harness();await unplugged.check.start();unplugged.track.onended();
  assert.match(unplugged.last().message,/disconnected/);assert.equal(unplugged.track.stopped,1);
  const broken=harness();await broken.check.start();broken.failSamples();broken.sample();
  assert.equal(broken.last().state,'error');assert.equal(broken.track.stopped,1);assert.equal(broken.intervals.size,0);
});

test('capture failures explain recovery and never leave active sessions or startup deadlines',async()=>{
  const expected={NotAllowedError:/permission/,NotFoundError:/No microphone/,NotReadableError:/another app/,OverconstrainedError:/selected microphone/};
  for(const [name,message] of Object.entries(expected)){
    const h=harness({capture:async()=>{throw Object.assign(Error('capture'),{name})}});
    await h.check.start();
    assert.equal(h.last().state,'error');assert.match(h.last().message,message);
    assert.equal(h.check.isActive(),false);assert.equal(h.timeouts.size,0);
  }
  const h=harness({contextFailure:true});await h.check.start();
  assert.equal(h.requests.length,0);assert.equal(h.check.isActive(),false);
});

test('unsupported capture and meters fail before requesting microphone permission',async()=>{
  const updates=[];let requested=false;
  const unsupported=createCheck({onUpdate:state=>updates.push(state)});await unsupported.start();
  assert.match(updates.at(-1).message,/HTTPS or localhost/);
  const noMeter=createCheck({mediaDevices:{getUserMedia(){requested=true}},onUpdate:state=>updates.push(state)});await noMeter.start();
  assert.equal(requested,false);assert.match(updates.at(-1).message,/cannot display an input meter/);
});

test('device enumeration filters inputs, tolerates denial, and ignores a late list after stopping',async()=>{
  const h=harness();await h.check.devices();
  assert.deepEqual(h.deviceUpdates,[[{id:'mic-one',label:'Built-in microphone'}]]);
  let finish;
  const late=harness({enumerate:()=>new Promise(resolve=>finish=resolve)});
  const pending=late.check.devices();late.check.stop();finish([{kind:'audioinput',deviceId:'old',label:'Old mic'}]);await pending;
  assert.equal(late.deviceUpdates.length,0);
  const denied=harness({enumerate:async()=>{throw Error('Denied')}});await denied.check.start();
  assert.equal(denied.last().state,'active');denied.check.stop();
  const anonymous=harness({enumerate:async()=>[{kind:'audioinput',deviceId:'',label:''},{kind:'audioinput',deviceId:'available',label:''}]});await anonymous.check.devices();
  assert.deepEqual(anonymous.deviceUpdates,[[{id:'available',label:'Microphone 1'}]]);
});
