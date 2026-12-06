(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.HubHandsFree=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  function validateName(value){
    const name=typeof value==='string'?value.trim().replace(/\s+/g,' '):'';
    if(!name||name.length>40||!/[\p{L}]/u.test(name)||!/^[\p{L}\p{N} '’-]+$/u.test(name))throw Error('Choose a wake name of 1 to 40 characters using letters, numbers, spaces, apostrophes or hyphens.');
    return name;
  }
  function afterName(text,name){
    const escaped=validateName(name).replace(/[.*+?^${}()|[\]\\]/g,'\\$&').replace(/ /g,'\\s+');
    const match=new RegExp('(?:^|[^\\p{L}\\p{N}])'+escaped+'(?=$|[^\\p{L}\\p{N}])','iu').exec(text);
    return match?text.slice(match.index+match[0].length).replace(/^[\s,.:;!?—-]+/u,'').trim():null;
  }
  function speechSupport(environment,device={}){
    const Engine=typeof environment.SpeechRecognition==='function'?environment.SpeechRecognition:typeof environment.webkitSpeechRecognition==='function'?environment.webkitSpeechRecognition:null;
    const standalone=Boolean(device.standalone||(environment.matchMedia&&environment.matchMedia('(display-mode: standalone)').matches));
    const apple=/iPad|iPhone|iPod/.test(device.userAgent||'')||(device.platform==='MacIntel'&&device.maxTouchPoints>1);
    const secure=environment.isSecureContext!==false;
    let guidance='';
    if(!secure)guidance='Open Houseboard using HTTPS or localhost, then reload before starting voice.';
    else if(!Engine&&apple)guidance='This iPad browser context does not expose speech recognition. Open Houseboard directly in a Safari tab, rather than from a Home Screen icon or inside another app. Check that Siri is enabled, then reload. Keyboard dictation uses a separate feature and can work even when hands-free is unavailable.';
    else if(!Engine)guidance='This browser context does not expose speech recognition. Try opening Houseboard directly in Safari on iPad with Siri enabled, or another browser that supports speech recognition. Keyboard dictation remains available.';
    return {Engine:secure?Engine:null,standalone,apple,secure,guidance,
      summary:(standalone?'Home Screen app':'Browser tab')+' · Speech recognition: '+(Engine?'available':'unavailable')+' · Microphone capture: '+(device.mediaDevices&&typeof device.mediaDevices.getUserMedia==='function'?'available':'unavailable')+' · Secure context: '+(secure?'yes':'no')};
  }
  // Foreground, explicitly started browser speech recognition. No raw audio storage.
  function createListener(options){
    const later=options.setTimeout||setTimeout,cancel=options.clearTimeout||clearTimeout,now=options.now||Date.now;
    const publish=message=>options.onUpdate({enabled,message});
    let enabled=false,paused='',engine=null,restart=null,deadline=null,settle=null,commandDeadline=null;
    let armed=false,parts=[],processing=false,generation=0,shortSessions=0;
    function clearCommand(){cancel(settle);cancel(commandDeadline);settle=commandDeadline=null;armed=false;parts=[]}
    function release(){
      generation++;cancel(restart);cancel(deadline);restart=deadline=null;
      if(engine){const old=engine;engine=null;old.onresult=old.onend=old.onerror=old.onaudiostart=null;try{old.abort()}catch{try{old.stop()}catch{}}}
    }
    function stop(message='Hands-free is off. Tap Start hands-free to listen.'){
      enabled=false;release();clearCommand();publish(message);
    }
    function waiting(){return 'Listening for “'+options.getName()+'”… Say the name and your command, then pause.'}
    function schedule(){if(enabled&&!paused&&!processing){cancel(restart);restart=later(begin,500)}}
    function send(){
      const text=parts.join(' ').trim();
      if(!enabled||paused||processing||!text)return;
      clearCommand();release();const token=generation;processing=true;publish('Working on your spoken command…');
      Promise.resolve().then(()=>{if(enabled&&token===generation)return options.onCommand(text)}).catch(()=>stop('The spoken command failed. Tap Start hands-free to try again.')).finally(()=>{processing=false;if(enabled&&!paused)schedule()});
    }
    function accept(text){
      const suffix=afterName(text,options.getName());
      if(suffix!==null&&!armed){armed=true;text=suffix;commandDeadline=later(()=>{clearCommand();publish(waiting())},15000)}
      if(!armed)return;
      if(text.trim())parts.push(text.trim());
      if(parts.join(' ').length>2000){stop('That command was too long. Tap Start hands-free and try a shorter command.');return}
      publish(parts.length?'Heard: '+parts.join(' ')+' — pause to send.':'Heard “'+options.getName()+'”. What would you like?');
      cancel(settle);if(parts.length)settle=later(send,1400);
    }
    function begin(){
      restart=null;if(!enabled||paused||processing)return;
      release();const token=generation,started=now();let seen=0,received=false;
      function ended(){
        if(token!==generation)return;
        shortSessions=!received&&now()-started<5000?shortSessions+1:0;
        release();
        if(shortSessions>=3){stop('The browser keeps ending speech capture. Tap Start hands-free to retry, or use Talk to hub.');return}
        schedule();
      }
      try{
        const r=new options.Engine();engine=r;r.lang='en-AU';r.continuous=true;r.interimResults=true;
        publish('Starting hands-free microphone…');
        deadline=later(()=>stop('The browser did not start speech capture. Check Siri and microphone permission, then tap Start hands-free.'),8000);
        r.onaudiostart=()=>{if(token!==generation)return;cancel(deadline);publish(waiting());deadline=later(()=>{if(token!==generation)return;release();clearCommand();schedule()},65000)};
        r.onresult=event=>{
          if(token!==generation)return;
          for(let i=seen;i<event.results.length;i++){
            if(token!==generation)return;
            const result=event.results[i];
            if(!result.isFinal){cancel(settle);settle=null;break}
            received=true;shortSessions=0;
            seen=i+1;accept(result[0].transcript);
          }
        };
        r.onerror=event=>{
          if(token!==generation)return;
          if(event.error==='no-speech'){ended();return}
          const messages={
            'not-allowed':'Microphone permission was blocked.',
            'service-not-allowed':'The browser speech service is unavailable. On iPad, check that Siri is enabled.',
            'audio-capture':'The browser could not capture microphone audio.',
            network:'The browser could not reach its speech service.',
            'language-not-supported':'The browser does not support Australian English speech.'
          };
          stop((messages[event.error]||'Speech recognition stopped.')+' Tap Start hands-free to retry, or use Talk to hub.');
        };
        r.onend=ended;
        r.start();
      }catch{stop('Hands-free speech could not start. Tap Start hands-free to retry, or use Talk to hub.')}
    }
    function start(){
      stop('');
      try{validateName(options.getName())}catch(error){publish(error.message);return}
      if(!options.Engine){publish(options.unsupportedMessage||'This browser does not support hands-free speech. Open Houseboard directly in Safari on iPad with Siri enabled, then reload. Keyboard dictation is separate.');return}
      enabled=true;shortSessions=0;begin();
    }
    function setPaused(reason){
      if(reason===paused)return;paused=reason;
      if(!enabled)return;
      if(paused){release();clearCommand();publish('Hands-free paused: '+reason)}else schedule();
    }
    return {start,stop,setPaused,isEnabled:()=>enabled};
  }
  return {validateName,afterName,speechSupport,createListener};
});
