'use strict';
const $=s=>document.querySelector(s);
const names={timer:'Kitchen timer',shopping:'Shopping list',notes:'Family notes',assistant:'Ask ChatGPT'};
const symbols={timer:'◷',shopping:'☑',notes:'▤',assistant:'✦'};
const read=(key,def)=>{try{return JSON.parse(localStorage.getItem('houseboard:'+key))??def}catch{return def}};
const save=(key,value)=>localStorage.setItem('houseboard:'+key,JSON.stringify(value));
const escapeHTML=s=>String(s).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
let layout=read('layout',Object.keys(names).map(id=>({id,widget:true})));
let timer=read('timer',{state:'idle',ms:300000}), conn=read('connection',null);
let pollBusy=false;
let records=conn?[]:read('records',[]), online=false, fetchSequence=0;
let audio, recognition, voiceStatus='', answer='', asking=false, noticeTimeout;
let question='', minuteField='5', draft={notes:'',shopping:''};
const app=()=>Object.hasOwn(names,location.hash.slice(1))?location.hash.slice(1):'';
function notify(text){$('#message').textContent=text;clearTimeout(noticeTimeout);noticeTimeout=setTimeout(()=>$('#message').textContent='',6500)}
function modal(html){$('#panel').innerHTML=html;if(!$('#dialog').open)$('#dialog').showModal()}
$('#close').onclick=()=>$('#dialog').close();
function sharingLabel(){$('#connect').setAttribute('aria-label','Household sharing settings');$('#connect').textContent=conn?(online?'Family connected':'Check connection'):'Device only'}
function listHTML(id){
 const list=records.filter(r=>r.kind===id);
 return list.length?list.map(r=>'<li class="record">'+(id==='shopping'?'<input type="checkbox" aria-label="Mark '+escapeHTML(r.text)+' purchased" data-check="'+r.id+'" '+(r.done?'checked':'')+'>':'')+'<span class="text '+(r.done?'done':'')+'">'+escapeHTML(r.text)+'</span>'+(id==='notes'?'<button data-edit="'+r.id+'">Edit</button>':'')+'<button aria-label="Delete item" data-delete="'+r.id+'">×</button></li>').join(''):'<li class="muted">'+(conn&&!online?'Waiting for the family list…':id==='shopping'?'Your shopping list is empty.':'No notes yet.')+'</li>';
}
function refreshLists(){for(const id of ['notes','shopping']){const node=$('#list-'+id);if(node){const html=listHTML(id);if(node._html!==html){node.innerHTML=html;node._html=html}}}sharingLabel()}
async function request(path,method='GET',body,connection=conn){
 const c=new AbortController(),timeout=setTimeout(()=>c.abort(),path==='/ask'?45000:12000);
 try{const res=await fetch(connection.url+path,{method,headers:{Authorization:'Bearer '+connection.key,...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined,signal:c.signal,cache:'no-store'});
 const data=await res.json();if(!res.ok)throw new Error(data.error||'The request failed.');return data;
 }catch(e){if(e instanceof TypeError||e.name==='AbortError')throw new Error('Cannot reach the family server. Check your connection.');throw e}finally{clearTimeout(timeout)}
}
async function sync(){
 if(!conn)return;
 const c=conn,n=++fetchSequence;
 try{const data=await request('/records');if(c!==conn||n!==fetchSequence)return;records=data;online=true}
 catch{if(c!==conn||n!==fetchSequence)return;online=false}refreshLists();
}
async function mutate(method,r){
 if(conn){try{await request('/records',method,r)}catch(e){await sync();throw e}await sync()}
 else{
 const all=read('records',[]),i=all.findIndex(x=>x.id===r.id);
 if(method!=='POST'&&(i<0||all[i].version!==r.version)){records=all;refreshLists();throw new Error('This item changed. Open it again.')}
 if(method==='POST')all.unshift({...r,version:1});else if(method==='DELETE')all.splice(i,1);else all[i]={...r,version:r.version+1};
 save('records',all);records=all;refreshLists();
 }
}
function recordBody(id){return '<small>'+(conn?'Shared household':'Saved on this device')+'</small><form class="form" data-add="'+id+'">'+(id==='notes'?'<textarea aria-label="New note" rows="2" maxlength="5000" placeholder="Leave a note…" required>'+escapeHTML(draft[id])+'</textarea>':'<input aria-label="Shopping item" maxlength="160" placeholder="Add an item…" value="'+escapeHTML(draft[id])+'" required>')+'<button class="primary">Add</button></form><ul id="list-'+id+'"></ul>'}
function timerBody(){return '<div class="hero" id="digits"></div><div class="row"><button class="primary" id="toggle"></button><button id="reset">Reset</button></div><div class="row toolbar"><label>Minutes <input id="minutes" type="number" min="0.1" max="1440" step="any" value="'+escapeHTML(minuteField)+'"></label>'+[5,10,20].map(n=>'<button data-preset="'+n+'">'+n+' min</button>').join('')+'</div><small>Keep the hub open and the iPad awake to hear the alarm.</small>'}
function assistantBody(){return '<p>Ask a question, or say “add milk to the shopping list”.</p><div class="row"><button class="primary" id="talk"></button><button id="repeat">Read answer</button></div><form class="form" id="askForm"><input maxlength="2000" id="question" aria-label="Your question or command" placeholder="Type a question…" value="'+escapeHTML(question)+'" required><button>Send</button></form><small id="voiceStatus" role="status"></small><p class="reply" id="answer"></p><a href="https://chatgpt.com/" target="_blank" rel="noopener">Open ChatGPT</a>'}
function render(){
 const id=app();$('#title').textContent=names[id]||'Family home';$('#grid').className=id?'single':'';$('#home').setAttribute('title','Return to the home screen');
 $('#grid').innerHTML=(id?[{id,widget:true}]:layout).map(({id,widget})=>widget?'<section class="card '+id+'"><div class="card-head"><h2>'+symbols[id]+' '+names[id]+'</h2><button data-open="'+(app()?'':id)+'">'+(app()?'Home':'Expand')+'</button></div><div class="body">'+(id==='timer'?timerBody():id==='assistant'?assistantBody():recordBody(id))+'</div></section>':'<button class="launch" data-open="'+id+'">'+symbols[id]+' '+names[id]+'</button>').join('');
 refreshLists();tick();updateVoice();
}
function updateVoice(){
 if(!$('#talk'))return;
 $('#talk').textContent=recognition?'Stop listening':'Talk to hub';$('#talk').disabled=asking;$('#askForm button').disabled=asking;
 $('#repeat').disabled=!answer;$('#answer').textContent=answer;$('#voiceStatus').textContent=voiceStatus;
}
function say(text){if(!window.speechSynthesis){notify('Spoken playback is unavailable on this device.');return}speechSynthesis.cancel();const u=new SpeechSynthesisUtterance(text);u.lang='en-AU';speechSynthesis.speak(u)}
function unlock(){try{audio||=new (window.AudioContext||window.webkitAudioContext)();audio.resume().catch(()=>{})}catch{}}
function ring(){if(!audio)return;for(let i=0;i<3;i++){const o=audio.createOscillator(),g=audio.createGain(),t=audio.currentTime+i*.45;o.frequency.value=740;g.gain.setValueAtTime(.12,t);g.gain.exponentialRampToValueAtTime(.001,t+.32);o.connect(g);g.connect(audio.destination);o.start(t);o.stop(t+.32)}}
function updateTimer(v){timer=v;save('timer',v);tick()}
function start(ms){if(!Number.isFinite(ms)||ms<1000||ms>86400000)throw new Error('Choose between 1 second and 24 hours.');unlock();updateTimer({state:'running',end:Date.now()+ms,ms})}
function tick(){
 const now=new Date();$('#date').textContent=now.toLocaleDateString('en-AU',{weekday:'long',day:'numeric',month:'long'});$('#clock').textContent=now.toLocaleTimeString('en-AU',{hour:'numeric',minute:'2-digit'});
 let ms=timer.state==='running'?Math.max(0,timer.end-now.getTime()):timer.ms;
 if(timer.state==='running'&&ms===0){timer={state:'finished',ms:0};save('timer',timer);ring()}
 $('#alarm').hidden=timer.state!=='finished';
 if($('#digits')){const s=Math.ceil(ms/1000);$('#digits').textContent=Math.floor(s/60)+':'+String(s%60).padStart(2,'0');$('#toggle').textContent=timer.state==='running'?'Pause':timer.state==='paused'?'Resume':'Start'}
}
function normaliseTimerWords(text){
 const words=['zero','one','two','three','four','five','six','seven','eight','nine','ten','eleven','twelve','thirteen','fourteen','fifteen','sixteen','seventeen','eighteen','nineteen','twenty'];
 return text.replace(/\b([a-z]+)(?=[ -](?:second|minute|hour)s?\b)/i,(match)=>{const n=words.indexOf(match.toLowerCase());return n<0?match:String(n)});
}
async function submitVoice(raw){
 if(asking)return;
 const text=raw.trim();if(!text)return;
 asking=true;voiceStatus='Working…';updateVoice();let reply='';
 try{
 let m=text.match(/^add (.+?) to (?:the |my |our )?shopping list[.!?]?$/i);
 if(m){if(m[1].length>160)throw new Error('Shopping items can have up to 160 characters.');await mutate('POST',{id:crypto.randomUUID(),kind:'shopping',text:m[1],done:0});reply='Added '+m[1]+' to the shopping list.'}
 else if((m=normaliseTimerWords(text).match(/^(?:set|start) (?:a |an )?(\d+(?:\.\d+)?)[ -](second|minute|hour)s? timer[.!?]?$/i))){start(Number(m[1])*({second:1000,minute:60000,hour:3600000})[m[2].toLowerCase()]);reply='Timer started.'}
 else if((m=text.match(/^(?:make a note|take a note|note)[: ,]+(.+)$/i))){await mutate('POST',{id:crypto.randomUUID(),kind:'notes',text:m[1],done:0});reply='Note saved.'}
 else{if(!conn)throw new Error('Connect your household in Sharing to ask ChatGPT.');reply=(await request('/ask','POST',{question:text})).answer}
 answer=reply;voiceStatus='';question='';if($('#question'))$('#question').value='';say(reply)
 }catch(e){voiceStatus=e.message;notify(e.message)}finally{asking=false;updateVoice()}
}
function listen(){
 if(recognition){recognition.stop();return}
 const Engine=window.SpeechRecognition||window.webkitSpeechRecognition;
 if(!Engine){voiceStatus='Use the microphone on your keyboard to dictate, then press Send.';updateVoice();$('#question')?.focus();return}
 unlock();window.speechSynthesis?.cancel();const r=new Engine();r.lang='en-AU';r.interimResults=false;recognition=r;voiceStatus='Listening…';updateVoice();
 r.onresult=e=>{question=e.results[0][0].transcript;if($('#question'))$('#question').value=question;void submitVoice(question)};
 r.onerror=e=>{voiceStatus='Microphone: '+e.error+'. You can type or use keyboard dictation.';updateVoice()};
 r.onend=()=>{recognition=null;if(voiceStatus==='Listening…')voiceStatus='';updateVoice()};
 try{r.start()}catch{recognition=null;voiceStatus='Microphone unavailable. Use the question field.';updateVoice()}
}
function layoutPanel(){
 modal('<h2>Home layout</h2><p>Choose a widget or a compact app button. Use Up or Down to reorder.</p>'+layout.map(({id,widget},i)=>'<div class="choice"><strong>'+names[id]+'</strong><select aria-label="'+names[id]+' display" data-mode="'+id+'"><option '+(widget?'selected':'')+'>Widget</option><option '+(!widget?'selected':'')+'>Button</option></select><button data-move="'+i+',-1" '+(!i?'disabled':'')+'>Up</button><button data-move="'+i+',1" '+(i===layout.length-1?'disabled':'')+'>Down</button></div>').join(''))
}
function sharingPanel(){modal('<h2>Household sharing</h2><p>Use the same server and family key on each phone or iPad. Device-only notes and lists stay on this device and reappear after disconnecting.</p><form id="connection"><label>Family server URL<input type="url" id="url" placeholder="https://your-hub.workers.dev" required></label><label>Family access key<input type="password" id="key" autocomplete="off" required></label><button class="primary">Connect</button></form><p role="status" id="connStatus"></p>'+(conn?'<button id="disconnect">Disconnect this device</button>':''));$('#url').value=conn?.url||window.HUB_API||''}
$('#home').onclick=()=>location.hash='';$('#layout').onclick=layoutPanel;$('#connect').onclick=sharingPanel;
window.addEventListener('hashchange',()=>{render();window.scrollTo(0,0)});
document.addEventListener('input',e=>{const f=e.target.closest('[data-add]');if(f)draft[f.dataset.add]=e.target.value;if(e.target.id==='question')question=e.target.value;if(e.target.id==='minutes')minuteField=e.target.value});
document.addEventListener('change',async e=>{
 if(e.target.dataset.mode){layout.find(x=>x.id===e.target.dataset.mode).widget=e.target.value==='Widget';save('layout',layout);render()}
 if(e.target.dataset.check){const r=records.find(x=>x.id===e.target.dataset.check);if(!r)return;const checked=e.target.checked;e.target.disabled=true;try{await mutate('PUT',{...r,done:+checked})}catch(err){notify(err.message)}finally{const list=$('#list-shopping');if(list)list._html=null;refreshLists()}}
});
let editing=null;
document.addEventListener('click',async e=>{
 const b=e.target.closest('button');if(!b)return;
 try{
 if('open' in b.dataset)location.hash=b.dataset.open;
 if(b.dataset.move){const [i,d]=b.dataset.move.split(',').map(Number);[layout[i],layout[i+d]]=[layout[i+d],layout[i]];save('layout',layout);layoutPanel();render()}
 if(b.dataset.preset){minuteField=b.dataset.preset;$('#minutes').value=minuteField;start(Number(minuteField)*60000)}
 if(b.id==='toggle'){if(timer.state==='running')updateTimer({state:'paused',ms:Math.max(0,timer.end-Date.now())});else start(timer.state==='paused'?timer.ms:Number(minuteField)*60000)}
 if(b.id==='reset'||b.id==='dismiss')updateTimer({state:'idle',ms:(Number(minuteField)>0?Number(minuteField):5)*60000});
 if(b.id==='talk')listen();if(b.id==='repeat')say(answer);
 if(b.dataset.edit){editing={...records.find(x=>x.id===b.dataset.edit)};modal('<h2>Edit note</h2><form id="editNote"><label>Note<textarea id="editText" maxlength="5000" rows="6" required></textarea></label><button class="primary">Save changes</button></form>');$('#editText').value=editing.text}
 if(b.dataset.delete){const r=records.find(x=>x.id===b.dataset.delete);if(r&&confirm('Delete this '+(r.kind==='notes'?'note':'shopping item')+'?'))await mutate('DELETE',r)}
 if(b.id==='disconnect'){conn=null;save('connection',null);records=read('records',[]);online=false;answer='';question='';voiceStatus='';$('#dialog').close();render()}
 }catch(err){notify(err.message)}
});
document.addEventListener('submit',async e=>{
 e.preventDefault();const f=e.target,btn=f.querySelector('button');if(btn.disabled)return;btn.disabled=true;
 try{
 if(f.dataset.add){const kind=f.dataset.add,input=f.querySelector('input,textarea'),text=input.value.trim();if(!text)return;await mutate('POST',{id:crypto.randomUUID(),kind,text,done:0});if(input.value.trim()===text){draft[kind]='';input.value=''}}
 if(f.id==='editNote'){await mutate('PUT',{...editing,text:$('#editText').value.trim()});$('#dialog').close()}
 if(f.id==='connection'){
 const url=new URL($('#url').value);if(url.protocol!=='https:'&&!['localhost','127.0.0.1'].includes(url.hostname))throw new Error('Use the HTTPS address of your own Worker.');
 const c={url:url.origin,key:$('#key').value.trim()};const rows=await request('/records','GET',null,c);
 conn=c;online=true;records=rows;save('connection',conn);$('#dialog').close();render();notify('Connected to your family hub.')
 }
 if(f.id==='askForm')await submitVoice(question);
 }catch(err){if(f.id==='connection')$('#connStatus').textContent=err.message;else notify(err.message)}finally{btn.disabled=false}
});
window.addEventListener('storage',e=>{if(e.key==='houseboard:timer'){timer=read('timer',timer);tick()}if(e.key==='houseboard:records'&&!conn){records=read('records',[]);refreshLists()}});
document.addEventListener('visibilitychange',()=>{if(!document.hidden){tick();void sync()}});
render();void sync();setInterval(async()=>{if(document.hidden||pollBusy)return;pollBusy=true;try{await sync()}finally{pollBusy=false}},6000);setInterval(tick,400);

