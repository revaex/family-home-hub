(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.HubMicrophone=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';

  // A local input meter only: no recording, playback, transcription or network calls.
  function createCheck(options){
    const {mediaDevices,AudioContext,onUpdate=()=>{},onDevices=()=>{}}=options;
    const later=options.setTimeout||setTimeout,cancel=options.clearTimeout||clearTimeout;
    const repeat=options.setInterval||setInterval,stopRepeat=options.clearInterval||clearInterval;
    let generation=0,stream=null,context=null,source=null,analyser=null,deadline=null,poll=null,active=false,heard=false,inputName='';
    const publish=(state,message,level=0)=>onUpdate({state,message,level,active,inputName});
    function release(){
      generation++;active=false;cancel(deadline);stopRepeat(poll);deadline=poll=null;
      if(stream){for(const track of stream.getTracks()){track.onended=null;try{track.stop()}catch{}}stream=null}
      if(source){try{source.disconnect()}catch{}source=null}
      if(analyser){try{analyser.disconnect()}catch{}analyser=null}
      if(context){const previous=context;context=null;try{Promise.resolve(previous.close()).catch(()=>{})}catch{}}
    }
    function stop(message){
      release();
      publish('idle',message||(heard?'Check stopped. Input activity was detected. If Talk to hub still fails, its browser speech service may be unavailable.':'Microphone check stopped.'));
    }
    async function devices(token=generation){
      if(!mediaDevices||!mediaDevices.enumerateDevices)return;
      try{const list=await mediaDevices.enumerateDevices();if(token===generation)onDevices(list.filter(device=>device.kind==='audioinput'&&typeof device.deviceId==='string'&&device.deviceId).map((device,index)=>({id:device.deviceId,label:device.label||'Microphone '+(index+1)})))}catch{/* A blocked device list must not prevent checking the default input. */}
    }
    async function start(deviceId=''){
      release();heard=false;inputName='';
      if(!mediaDevices||!mediaDevices.getUserMedia){publish('error','Microphone capture is unavailable here. Open Houseboard over HTTPS or localhost in a browser that supports microphone access.');return}
      if(!AudioContext){publish('error','This browser cannot display an input meter. Use keyboard dictation or check microphone input in your device settings.');return}
      active=true;const token=generation;
      publish('starting','Allow microphone access if prompted. No audio is recorded or sent.');
      deadline=later(()=>{if(token!==generation)return;release();publish('error','Microphone access did not finish in time. The check has stopped. You can start it again after checking permission.')},15000);
      try{
        // Resume in the initiating click, before permission awaits, for Safari.
        context=new AudioContext();const currentContext=context;
        let resumeError;
        const resuming=currentContext.resume?Promise.resolve(currentContext.resume()).catch(error=>{resumeError=error}):Promise.resolve();
        const captured=await mediaDevices.getUserMedia({audio:deviceId?{deviceId:{exact:deviceId}}:true,video:false});
        if(token!==generation){for(const track of captured.getTracks())track.stop();return}
        stream=captured;
        const input=stream.getTracks().find(track=>track.kind==='audio')||stream.getTracks()[0];inputName=input&&input.label||'';
        for(const track of stream.getTracks())track.onended=()=>{if(token===generation)stop('The microphone disconnected. Select an available input and start another check.')};
        await resuming;
        if(token!==generation)return;
        if(resumeError)throw resumeError;
        source=currentContext.createMediaStreamSource(stream);analyser=currentContext.createAnalyser();analyser.fftSize=1024;source.connect(analyser);
        const samples=new Uint8Array(analyser.fftSize);
        const sample=()=>{
          if(token!==generation)return;
          try{
            analyser.getByteTimeDomainData(samples);
            let energy=0;for(const value of samples){const amplitude=(value-128)/128;energy+=amplitude*amplitude}
            const level=Math.min(100,Math.round(Math.sqrt(energy/samples.length)*400));
            if(level>=3)heard=true;
            publish('active',heard?'Input activity detected. This checks audio capture; speech recognition is a separate browser service.':'Speak normally. No input activity detected yet; check microphone mute and input level if the meter stays still.',level);
          }catch{release();publish('error','The input meter stopped unexpectedly. Check your microphone and try again.')}
        };
        cancel(deadline);
        deadline=later(()=>{if(token!==generation)return;const message=heard?'Check complete. Input activity was detected. If Talk to hub still fails, its browser speech service may be unavailable.':'Check complete. No input activity was detected. Check your selected microphone, mute switch and system input level.';release();publish('idle',message)},30000);
        poll=repeat(sample,100);sample();void devices(token);
      }catch(error){
        if(token!==generation)return;
        release();
        const messages={
          NotAllowedError:'Microphone access was blocked. Check site permission and system microphone privacy settings.',
          SecurityError:'Microphone access was blocked by this browser or page settings.',
          NotFoundError:'No microphone was found. Connect an input device and try again.',
          DevicesNotFoundError:'No microphone was found. Connect an input device and try again.',
          NotReadableError:'The microphone could not be opened. Check whether another app is using it.',
          TrackStartError:'The microphone could not be opened. Check whether another app is using it.',
          OverconstrainedError:'The selected microphone is unavailable. Choose Browser default or another input.',
          AbortError:'Microphone capture was interrupted. Start another check when the input is available.'
        };
        publish('error',(messages[error.name]||'The browser could not check microphone input.')+' You can still type or use keyboard dictation.');
      }
    }
    return {start,stop,devices,isActive:()=>active};
  }
  return {createCheck};
});
