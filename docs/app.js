'use strict';
const $=s=>document.querySelector(s);
function setText(node,text){if(node.textContent!==text)node.textContent=text}
const names={timer:'Kitchen timers',shopping:'Shopping list',notes:'Family notes',assistant:'Ask ChatGPT',calendar:'Family calendar',music:'Music & radio'};
const symbols={timer:'◷',shopping:'☑',notes:'▤',assistant:'✦',calendar:'▦',music:'♫'};
const core=window.HubCore;
function showStorageWarning(text){const status=$('#storageStatus');if(status){status.hidden=false;status.textContent=text}}
const storage=core.createStorage(()=>window.localStorage,()=>showStorageWarning('Browser storage is unavailable, full, or unreadable. Some changes may last only until this page closes. Download a device backup in Settings before leaving.'));
const read=(key,def)=>storage.read(key,def);
let deviceRecordsError='';
function readDeviceRecords(){
 try{const raw=read('records',[]);if(storage.hadReadError('records'))throw new Error('Unreadable records');const value=core.validateRecords(raw);deviceRecordsError='';return value}
 catch{deviceRecordsError='Saved device records could not be read. They have been preserved; device-list changes are disabled.';showStorageWarning(deviceRecordsError);return []}
}
function newId(){
 const bytes=window.crypto.getRandomValues(new Uint8Array(16));
 bytes[6]=(bytes[6]&15)|64;
 bytes[8]=(bytes[8]&63)|128;
 const hex=Array.from(bytes,byte=>byte.toString(16).padStart(2,'0')).join('');
 return hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/,'$1-$2-$3-$4-$5');
}
const save=(key,value)=>storage.write(key,value);
const escapeHTML=s=>String(s).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
let layout=core.restoreLayout(read('layout',null),Object.keys(names));
let timers=core.restoreTimers(read('timers',null),read('timer',null),newId), conn=read('connection',null);
if(conn&&(typeof conn.url!=='string'||typeof conn.key!=='string'||!conn.key))conn=null;
if(conn&&!conn.cacheId){conn.cacheId=newId();save('connection',conn)}
save('timers',timers);
let pollBusy=false,pendingWrites=0;
const pendingForms=new Set(),addAttempts=new Map();
let records=conn?[]:readDeviceRecords(), online=false, fetchSequence=0,connectionError='',lastSynced=0;
let lastDeletion=null;
function restoreConnectionRecords(){lastSynced=0;connectionError='';records=conn?[]:readDeviceRecords();if(conn){const cache=read('householdCache',null);if(cache&&cache.cacheId===conn.cacheId&&cache.url===conn.url){try{records=core.validateRecords(cache.records);lastSynced=cache.savedAt}catch{}}}}
restoreConnectionRecords();
const activeRequests=new Map();
const noteServers=new WeakSet();
let noteAuthor=read('noteAuthor','');if(typeof noteAuthor!=='string')noteAuthor='';
let audio, recognition=null, recognitionTimeout, voiceStatus='', answer='', asking=false, noticeTimeout;
let microphoneCheck=null;
let wakeName=read('wakeName','Izzy');
try{wakeName=window.HubHandsFree.validateName(wakeName)}catch{wakeName='Izzy'}
let handsFree=null,handsFreeMessage='Hands-free is off.',spokenReply=null;
function updateHandsFree(state){
 if(state)handsFreeMessage=state.message;
 const enabled=Boolean(handsFree&&handsFree.isEnabled());
 for(const id of ['handsFreeToggle','settingsHandsFree']){const button=$('#'+id);if(button){button.textContent=enabled?'Stop hands-free':'Start hands-free';button.setAttribute('aria-pressed',String(enabled));button.disabled=!enabled&&(asking||applying)}}
 for(const id of ['handsFreeStatus','settingsVoiceStatus']){const status=$('#'+id);if(status)status.textContent=handsFreeMessage}
 const label=$('#handsFreeName');if(label)label.textContent='Wake name: '+wakeName;
 const stopReply=$('#stopReply');if(stopReply)stopReply.hidden=!spokenReply;
}
function syncHandsFree(){
 if(handsFree)handsFree.setPaused(document.hidden?'Houseboard is hidden.':!$('#overlay').hidden?'a dialog is open.':asking||applying?'working on a command.':spokenReply?'reading the answer aloud.':'');
 updateHandsFree();
}
function stopHandsFree(message){if(handsFree)handsFree.stop(message)}
function toggleHandsFree(){
 if(handsFree&&handsFree.isEnabled()){stopHandsFree();return}
 if(asking||applying)return;
 const support=window.HubHandsFree.speechSupport(window,navigator);
 if(!support.Engine){handsFreeMessage=support.guidance;settingsPanel();updateHandsFree();return}
 stopListening();stopMicrophoneCheck();cancelSpeech();unlock();
 if(!$('#overlay').hidden)closeModal();
 handsFree=window.HubHandsFree.createListener({Engine:support.Engine,getName:()=>wakeName,onUpdate:updateHandsFree,onCommand:text=>submitVoice(text)});
 handsFree.start();syncHandsFree();
}
function updateSpeechSupport(){
 const support=window.HubHandsFree.speechSupport(window,navigator);
 const summary=$('#speechSupport'),guidance=$('#speechGuidance');
 if(summary)summary.textContent=support.summary;
 if(guidance){guidance.textContent=support.guidance;guidance.hidden=!support.guidance}
}
function cancelSpeech(){spokenReply=null;if(window.speechSynthesis)window.speechSynthesis.cancel();syncHandsFree()}

let question='', minuteField='5', timerLabel='', draft={notes:'',shopping:''};
let shoppingFilter='remaining', conversation=[], proposals=[], speakReplies=read('speakReplies',true), applying=false;
let questionSequence=0,activeQuestion=null;
const listSearch={shopping:'',notes:''};
let favourites=core.normaliseFavourites(read('favourites',[]));
const favouritePending=new Set();
const commandExamples=['Add milk, bread, and eggs to the shopping list','Start a ten-minute timer called Pasta','Add one minute to the Pasta timer','Start a timer for half an hour called Roast','Pause the Pasta timer','Resume the Pasta timer','What timers are running?','What is on my shopping list?','Mark milk as purchased','Note: Bring the reusable bags'];
let keepAwake=read('keepAwake',false),wakeLock=null,wakeBusy=false,wakeMessage='';
let offlineReady=false;
const app=()=>Object.prototype.hasOwnProperty.call(names,location.hash.slice(1))?location.hash.slice(1):'';
function notify(text){$('#message').textContent=text;clearTimeout(noticeTimeout);noticeTimeout=setTimeout(()=>$('#message').textContent='',6500)}
const collections=window.HubCollections?window.HubCollections.createController({read,save,notify}):null;
let previousFocus,previousFocusKey,modalRevision=0;
function focusKey(node){
 if(!node||!node.getAttribute)return null;
 for(const attribute of ['id','data-check','data-edit','data-delete','data-favourite-save','data-timer-toggle','data-timer-extend','data-timer-repeat','data-timer-edit','data-timer-remove']){
  const value=node.getAttribute(attribute);if(value!==null)return {attribute,value};
 }
 return null;
}
function focusMatching(key){
 if(!key)return false;
 const node=Array.from(document.querySelectorAll('['+key.attribute+']')).find(node=>node.getAttribute(key.attribute)===key.value);
 if(!node||node.disabled||node.hidden)return false;
 node.focus();return true;
}
function modal(html){
 modalRevision++;
 stopMicrophoneCheck(undefined,true);
 if(recognition){stopListening();voiceStatus='Microphone stopped while a dialog is open.';updateVoice()}
 const overlay=$('#overlay');
 if(overlay.hidden){previousFocus=document.activeElement;previousFocusKey=focusKey(previousFocus)}
 $('#panel').innerHTML=html;
 if($('#dialogError'))$('#dialogError').textContent='';
 overlay.hidden=false;
 const heading=$('#panel h2');if(heading){heading.id='dialogTitle';$('#dialog').setAttribute('aria-labelledby','dialogTitle')}
 $('#close').focus();
 $('#shell').setAttribute('aria-hidden','true');
 $('#shell').setAttribute('inert','');
 syncHandsFree();
}
function closeModal(){
 modalRevision++;
 stopMicrophoneCheck(undefined,true);
 $('#overlay').hidden=true;
 $('#shell').removeAttribute('aria-hidden');
 $('#shell').removeAttribute('inert');
 syncHandsFree();
 if(previousFocus&&document.contains(previousFocus)&&!previousFocus.disabled)previousFocus.focus();else if(!focusMatching(previousFocusKey))$('#home').focus();
}
$('#close').onclick=closeModal;
$('#overlay').addEventListener('click',event=>{if(event.target===$('#overlay'))closeModal()});
document.addEventListener('keydown',event=>{
 if($('#overlay').hidden)return;
 if(event.key==='Escape')closeModal();
 if(event.key!=='Tab')return;
 const controls=Array.from($('#dialog').querySelectorAll('button,input,textarea,select,a[href],[tabindex]')).filter(control=>!control.disabled&&!control.hidden&&control.type!=='hidden'&&control.tabIndex!==-1&&(!control.getClientRects||control.getClientRects().length));
 const first=controls[0],last=controls[controls.length-1];
 if(!first){event.preventDefault();$('#close').focus();return}
 if(!controls.includes(document.activeElement)){event.preventDefault();(event.shiftKey?last:first).focus();return}
 if(event.shiftKey && document.activeElement===first){event.preventDefault();last.focus()}
 if(!event.shiftKey && document.activeElement===last){event.preventDefault();first.focus()}
});
function sharingLabel(){$('#connect').setAttribute('aria-label','Household sharing settings');$('#connect').textContent=conn?(online?'Family connected':'Check connection'):'Device only';$('#connect').disabled=asking||applying||pendingWrites>0}
function visibleRecords(id){
 const query=listSearch[id].trim().toLocaleLowerCase();
 return records.filter(r=>r.kind===id&&(id!=='shopping'||shoppingFilter==='all'||Boolean(r.done)===(shoppingFilter==='purchased'))&&(!query||(r.text+(id==='notes'?' '+(r.author||''):'')).toLocaleLowerCase().includes(query)));
}
function listHTML(id){
 const list=visibleRecords(id);
 if(list.length)return list.map(r=>'<li class="record '+(id==='shopping'?'shopping-record':'note-record')+'">'+(id==='shopping'?'<label class="record-check"><input type="checkbox" aria-label="Mark '+escapeHTML(r.text)+(r.done?' needed':' purchased')+'" data-check="'+r.id+'" '+(r.done?'checked':'')+'></label>':'')+'<span class="text '+(r.done?'done':'')+'">'+escapeHTML(r.text)+(id==='notes'?noteMetaHTML(r):'')+'</span><span class="record-actions">'+(id==='shopping'?favouriteButton(r):'')+'<button aria-label="Edit '+escapeHTML(r.text)+'" data-edit="'+r.id+'">Edit</button><button class="delete-record" aria-label="Delete '+escapeHTML(r.text)+'" data-delete="'+r.id+'">Delete</button></span></li>').join('');
 const message=conn&&!online&&!lastSynced?'Waiting for the family list…':listSearch[id].trim()?'No '+(id==='shopping'?'items':'notes')+' match “'+listSearch[id].trim()+'”. Clear the search to see the list.':id==='shopping'?(shoppingFilter==='purchased'?'No purchased items.':shoppingFilter==='remaining'?'Nothing left to buy.':'Your shopping list is empty.'):'No notes yet. Leave a message for your household above.';
 return '<li class="muted empty-state">'+escapeHTML(message)+'</li>';
}
function noteMetaHTML(record){
 const author=record.author||'Author not recorded';
 const time=Number.isSafeInteger(record.created)?'<time datetime="'+new Date(record.created).toISOString()+'">'+escapeHTML(new Date(record.created).toLocaleString('en-AU',{year:'numeric',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}))+'</time>':'Date/time not recorded';
 return '<small class="note-meta">'+escapeHTML(author)+' · '+time+'</small>';
}
function requireNoteAuthor(value=noteAuthor,persist=true){
 const author=typeof value==='string'?value.trim():'';
 if(!author||author.length>60||/[\u0000-\u001f\u007f]/.test(author))throw new Error('Enter your name in Family notes or Settings before adding a note (1 to 60 characters).');
 if(persist){noteAuthor=author;save('noteAuthor',author)}return author;
}
async function ensureNoteServer(connection){
 if(noteServers.has(connection))return;
 let capabilities;try{capabilities=await request('/capabilities','GET',null,connection)}catch{throw new Error('Your family server needs the note-author update before new shared notes can be saved. Existing notes remain available.')}
 if(!capabilities||capabilities.note_metadata!==1)throw new Error('Update the family server to save note authors and creation times.');
 if(connection!==conn)throw new Error('Household changed. The note was not sent.');
 noteServers.add(connection);
}
function favouriteIndex(text){return favourites.findIndex(item=>item.toLowerCase()===text.trim().toLowerCase())}
function favouritesPanel(){modal('<h2>Shopping favourites</h2><p>These quick-add items belong to this device. Removing a favourite leaves the shopping list unchanged.</p>'+(favourites.length?'<ul>'+favourites.map((text,index)=>'<li class="record"><span class="text">'+escapeHTML(text)+'</span><button data-favourite-remove="'+index+'" aria-label="Remove favourite '+escapeHTML(text)+'">Remove</button></li>').join('')+'</ul>':'<p>No favourites saved. Tap ☆ beside a shopping item to save it.</p>'))}
function commandsPanel(){modal('<h2>Things you can say</h2><p>These commands work without ChatGPT. Tap an example to put it in the question field, then change it and press Send.</p><div class="command-examples">'+commandExamples.map((text,index)=>'<button data-command-suggestion="'+index+'">'+escapeHTML(text)+'</button>').join('')+'</div><p>For suggested actions from ChatGPT, say “apply actions” or “discard actions”.</p><small>Set a wake name in Settings and tap Start hands-free to speak commands without the keyboard. Use Talk to hub for push-to-talk. If speech recognition is unavailable, use keyboard dictation or type.</small>')}
function favouriteButton(record){const saved=favouriteIndex(record.text)>=0;return '<button class="favourite-toggle" aria-label="'+(saved?'Remove '+escapeHTML(record.text)+' from favourites':'Save '+escapeHTML(record.text)+' as a favourite')+'" aria-pressed="'+saved+'" data-favourite-save="'+record.id+'">'+(saved?'★':'☆')+'</button>'}
function refreshFavourites(){const node=$('#favourites');if(!node)return;const html=favourites.length?'<small>Quick add favourites · saved on this device</small><button id="manageFavourites" class="quiet">Manage favourites</button><div class="row favourite-chips">'+favourites.map((text,index)=>'<button data-favourite-add="'+index+'" aria-label="Add favourite '+escapeHTML(text)+'">'+escapeHTML(text)+'</button>').join('')+'</div>':'<small>Tap ☆ beside an item to save it as a quick-add favourite.</small>';if(node._html!==html){node.innerHTML=html;node._html=html}}
function refreshLists(){
 refreshFavourites();
 for(const id of ['notes','shopping']){
  const node=$('#list-'+id);if(node){const html=listHTML(id);if(node._html!==html){node.innerHTML=html;node._html=html}}
  const clear=$('[data-clear-search="'+id+'"]');if(clear)clear.disabled=!listSearch[id];
 }
 const count=$('#shoppingCount');if(count){const items=records.filter(r=>r.kind==='shopping');setText(count,items.filter(r=>!r.done).length+' to buy · '+items.filter(r=>r.done).length+' purchased'+(listSearch.shopping.trim()?' · '+visibleRecords('shopping').length+' shown':''))}
 const noteCount=$('#notesCount');if(noteCount){const count=records.filter(r=>r.kind==='notes').length;setText(noteCount,count+' note'+(count===1?'':'s')+(listSearch.notes.trim()?' · '+visibleRecords('notes').length+' shown':''))}
 sharingLabel();updateSyncStatus();
}
function searchBody(id){return '<div class="list-search" role="search" aria-label="Search '+names[id].toLowerCase()+'"><input type="search" id="search-'+id+'" data-list-search="'+id+'" aria-label="Search '+names[id].toLowerCase()+'" placeholder="'+(id==='shopping'?'Find an item…':'Find a note…')+'" maxlength="160" value="'+escapeHTML(listSearch[id])+'"><button data-clear-search="'+id+'" '+(!listSearch[id]?'disabled':'')+'>Clear</button></div>'}
function updateSyncStatus(){
 const panel=$('#syncStatus');panel.hidden=!conn||online;
 if(conn&&!online){setText($('#syncMessage'),(connectionError||'Connecting to your family server…')+(lastSynced?' Showing a read-only copy from '+new Date(lastSynced).toLocaleString('en-AU')+'.':' Your shared list will appear after connecting.'));}
 document.querySelectorAll('[data-add] button,[data-check],[data-edit],[data-delete],[data-favourite-add]').forEach(control=>control.disabled=Boolean(pendingWrites||(conn?!online:deviceRecordsError)));
 document.querySelectorAll('[data-storage-label]').forEach(label=>label.textContent=conn?(online?'Shared household':'Last synced household copy'):storage.isTemporary('records')?'Temporary on this page':'Saved on this device');
 updateUndoDelete();
}
function updateUndoDelete(){
 if(lastDeletion&&lastDeletion.connection!==conn)lastDeletion=null;
 const panel=$('#undoReceipt');if(!panel)return;panel.hidden=!lastDeletion;if(!lastDeletion)return;
 const label=lastDeletion.record.text.length>80?lastDeletion.record.text.slice(0,80)+'…':lastDeletion.record.text;
 setText($('#undoReceiptText'),'Deleted “'+label+'”.');
 $('#undoDelete').disabled=lastDeletion.restoring||pendingWrites>0||Boolean(conn&&!online);
 $('#undoDelete').textContent=lastDeletion.restoring?'Restoring…':'Undo deletion';
}
async function undoDelete(){
 const attempt=lastDeletion;if(!attempt||attempt.restoring||attempt.connection!==conn)return;
 attempt.restoring=true;updateUndoDelete();
 try{
  const restored={...attempt.record,id:attempt.restoreId};if(restored.kind==='notes')delete restored.created;
  await mutate('POST',restored);
  if(attempt.connection===conn){if(lastDeletion===attempt)lastDeletion=null;notify(attempt.record.kind==='notes'?'Note restored.':'Shopping item restored.')}
 }catch(error){if(attempt.connection===conn)notify(error.message)}
 finally{attempt.restoring=false;updateUndoDelete()}
}
function cacheHousehold(){if(conn)save('householdCache',{cacheId:conn.cacheId,url:conn.url,records,savedAt:lastSynced})}
async function request(path,method='GET',body,connection=conn,operation=null){
 const controller=window.AbortController?new AbortController():null;
 if(controller)activeRequests.set(controller,connection);
 let timeout;
 const deadline=new Promise((resolve,reject)=>{
  timeout=setTimeout(()=>{
   if(controller)controller.abort();
   reject(new Error('Cannot reach the family server. Check your connection.'));
  },path==='/ask'?45000:12000);
 });
 try{const authorization=/^[\x21-\x7e]+$/.test(connection.key)?'Bearer '+connection.key:'Houseboard '+encodeURIComponent(connection.key);
 const response=fetch(connection.url+path,{method,headers:{Authorization:authorization,...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined,signal:controller?controller.signal:undefined,cache:'no-store'}).then(async res=>{
  let data;try{data=await res.json()}catch{throw new Error('The family server did not return a valid response. Check the Worker URL and deployment.')}
  if(!res.ok)throw new Error(data.error||'The request failed.');
  return data;
 });
 const candidates=[response,deadline];
 if(operation)candidates.push(new Promise((resolve,reject)=>{operation.cancel=()=>{if(controller)controller.abort();reject(new Error('Question cancelled.'))}}));
 return await Promise.race(candidates);
 }catch(e){if(e instanceof TypeError||e.name==='AbortError')throw new Error('Cannot reach the family server. Check your connection.');throw e}finally{clearTimeout(timeout);if(controller)activeRequests.delete(controller);if(operation)operation.cancel=null}
}
async function sync(){
 if(!conn)return;
 const c=conn,n=++fetchSequence;
 try{const data=core.validateRecords(await request('/records','GET',null,c));if(c!==conn||n!==fetchSequence)return;records=data;online=true;connectionError='';lastSynced=Date.now();cacheHousehold()}
 catch(error){if(c!==conn||n!==fetchSequence)return;online=false;connectionError=error.message}refreshLists();
}
async function mutate(method,r){
 if(conn&&!online)throw new Error('Your household list is read-only until the family server reconnects. Nothing was saved.');
 if(method==='POST'&&r.kind==='notes')r={...r,author:requireNoteAuthor(r.author===undefined?noteAuthor:r.author,r.author===undefined),created:r.created===undefined?Date.now():r.created};
 pendingWrites++;sharingLabel();updateSyncStatus();
 try{
 if(conn){const c=conn;if(method==='POST'&&r.kind==='notes')await ensureNoteServer(c);try{await request('/records',method,r,c)}catch(e){
  if(c===conn){await sync();const current=records.find(record=>record.id===r.id);if(online&&method==='POST'&&current&&current.version===1&&current.kind===r.kind&&current.text===r.text.trim()&&current.done===r.done&&(r.kind!=='notes'||current.author===r.author))return}
  throw e;
 }if(c===conn)await sync()}
 else{
 const all=readDeviceRecords();if(deviceRecordsError)throw new Error(deviceRecordsError);const i=all.findIndex(x=>x.id===r.id);
 if(method!=='POST'&&(i<0||all[i].version!==r.version)){records=all;refreshLists();throw new Error('This item changed. Open it again.')}
 if(method==='POST'){
  if(i>=0){if(all[i].version===1&&all[i].kind===r.kind&&all[i].text===r.text.trim()&&all[i].done===r.done&&(r.kind!=='notes'||all[i].author===r.author)){records=all;refreshLists();return}throw new Error('This item already exists with different content.')}
  if(all.length>=5000)throw new Error('This device list is full (5000 items). Back up and remove unneeded items before adding more.');
  all.unshift({...r,version:1});
 }else if(method==='DELETE')all.splice(i,1);else all[i]={...r,...(all[i].kind==='notes'?{author:all[i].author,created:all[i].created}:{}),version:r.version+1};
 save('records',all);records=all;refreshLists();
 }
 }finally{pendingWrites--;sharingLabel();updateSyncStatus()}
}
function recordBody(id){return (id==='shopping'?'<div id="favourites"></div>':'')+'<small data-storage-label>'+(conn?'Shared household':'Saved on this device')+'</small><form class="form '+(id==='notes'?'note-form':'')+'" data-add="'+id+'">'+(id==='notes'?'<textarea aria-label="New note" rows="2" maxlength="5000" placeholder="Leave a note…" required>'+escapeHTML(draft[id])+'</textarea><label class="note-author-label">Your name<input id="noteAuthor" aria-label="Note author name" maxlength="60" autocomplete="given-name" value="'+escapeHTML(noteAuthor)+'" placeholder="Who is adding this note?" required></label>':'<input aria-label="Shopping item" maxlength="160" placeholder="Add an item…" value="'+escapeHTML(draft[id])+'" required>')+'<button class="primary">'+(id==='notes'?'Save note':'Add')+'</button></form>'+searchBody(id)+(id==='shopping'?'<div class="row shopping-tools"><label>Show <select id="shoppingFilter">'+['remaining','purchased','all'].map(value=>'<option value="'+value+'" '+(shoppingFilter===value?'selected':'')+'>'+({remaining:'To buy',purchased:'Purchased',all:'All items'})[value]+'</option>').join('')+'</select></label><small id="shoppingCount" role="status"></small></div>':'<small id="notesCount" role="status"></small>')+'<ul id="list-'+id+'"></ul>'}
function timerBody(){return '<form id="timerForm"><div class="row"><label class="grow">Timer name<input id="timerLabel" maxlength="80" placeholder="e.g. Pasta" value="'+escapeHTML(timerLabel)+'"></label><label>Minutes<input id="minutes" type="number" min="0.016666666666666666" max="1440" step="any" value="'+escapeHTML(minuteField)+'" required></label><button class="primary">Start timer</button></div></form><div class="row toolbar">'+[5,10,20].map(n=>'<button data-preset="'+n+'">'+n+' min</button>').join('')+'<button id="testAlarm">Test sound</button></div><ul id="timerList"></ul><small>Timers belong to this device. Keep the hub open and awake to hear alarms.</small>'}
function assistantBody(){return '<p>Try “add milk to the shopping list” or “start a ten-minute timer called Pasta”.</p><div class="row"><button class="primary" id="talk"></button><button id="cancelQuestion" hidden>Cancel question</button><button id="repeat">Read answer</button><button id="clearChat">Clear chat</button><button id="commandHelp">Commands</button><button id="microphoneHelp">Check microphone</button></div><label class="check-label"><input type="checkbox" id="speakReplies" '+(speakReplies?'checked':'')+'> Speak replies</label><form class="form" id="askForm"><input maxlength="2000" id="question" aria-label="Your question or command" placeholder="Ask or give a command…" value="'+escapeHTML(question)+'" required><button>Send</button></form><small id="voiceStatus" role="status"></small><small>Talk to hub uses your browser’s speech recognition service. If it cannot hear you, use keyboard dictation in the question field, then press Send.</small><div id="conversation" role="log" aria-label="Conversation"></div><div id="proposals"></div><small>Built-in commands work on this device. General questions and suggested actions use your connected family server. Recent chat and relevant list/timer context are sent with each question.</small><p><a href="https://chatgpt.com/" target="_blank" rel="noopener">Open ChatGPT</a></p>'}
function render(){
 const id=app();
 $('#title').textContent=names[id]||'Family home';
 $('#grid').className=id?'single':'';
 $('#rail').hidden=Boolean(id);
 $('#rail').innerHTML=layout.map(item=>
  '<button class="tile '+item.id+'" data-open="'+item.id+'"><span class="tile-icon" aria-hidden="true">'+symbols[item.id]+'</span><span>'+names[item.id]+'</span><span class="tile-arrow" aria-hidden="true">↗</span></button>'
 ).join('');
 $('#grid').innerHTML=(id?[{id,widget:true}]:layout).filter(item=>item.widget).map(({id})=>
  '<section class="card '+id+'"><div class="card-head"><h2>'+names[id]+'</h2><button data-open="'+(app()?'':id)+'">'+(app()?'Home':'Expand')+'</button></div><div class="body">'+(id==='timer'?timerBody():id==='assistant'?assistantBody():['calendar','music'].includes(id)?collections?collections.body(id):'<p>Reload to load this app.</p>':recordBody(id))+'</div></section>'
 ).join('');
 refreshLists();renderTimers();tick();updateVoice();if(collections)collections.mount();
}
function updateVoice(){
 sharingLabel();syncHandsFree();
 if(!$('#talk'))return;
 $('#talk').textContent=recognition?'Stop listening':'Talk to hub';$('#talk').disabled=!recognition&&(asking||applying);$('#talk').setAttribute('aria-pressed',String(Boolean(recognition)));$('#askForm button').disabled=asking||applying;
 $('#repeat').disabled=!answer;$('#clearChat').disabled=asking||applying;$('#voiceStatus').textContent=voiceStatus;
 $('#cancelQuestion').hidden=!activeQuestion;
 $('#conversation').innerHTML=conversation.map(message=>'<div class="chat-message '+message.role+'"><strong>'+(message.role==='user'?'You':'Houseboard')+'</strong><p>'+escapeHTML(message.content)+'</p></div>').join('');
 $('#proposals').innerHTML=proposals.length?'<div class="action-preview"><strong>Suggested household actions</strong><ul>'+proposals.map(action=>'<li>'+escapeHTML(describeAction(action))+'</li>').join('')+'</ul><div class="row"><button class="primary" id="applyActions" '+(applying?'disabled':'')+'>'+(applying?'Applying…':'Apply actions')+'</button><button id="discardActions" '+(applying?'disabled':'')+'>Discard</button></div><small>Review before applying, or say “apply actions” / “discard actions”. Only outstanding actions are shown.</small></div>':'';
}
function say(text){
 if(!window.speechSynthesis){notify('Spoken playback is unavailable on this device.');return}
 cancelSpeech();const u=new SpeechSynthesisUtterance(text);u.lang='en-AU';spokenReply=u;syncHandsFree();
 const finished=()=>{if(spokenReply!==u)return;spokenReply=null;syncHandsFree()};u.onend=finished;u.onerror=finished;
 try{speechSynthesis.speak(u)}catch{finished()}
}
function unlock(){try{if(!audio)audio=new (window.AudioContext||window.webkitAudioContext)();audio.resume().catch(()=>{})}catch(error){}}
function ring(){if(!audio)return;for(let i=0;i<3;i++){const o=audio.createOscillator(),g=audio.createGain(),t=audio.currentTime+i*.45;o.frequency.value=740;g.gain.setValueAtTime(.12,t);g.gain.exponentialRampToValueAtTime(.001,t+.32);o.connect(g);g.connect(audio.destination);o.start(t);o.stop(t+.32)}}
function persistTimers(){save('timers',timers);renderTimers();tick()}
function renderTimers(){
 const list=$('#timerList');if(!list)return;
 const key=list.contains&&list.contains(document.activeElement)?focusKey(document.activeElement):null;
 list.innerHTML=timers.length?timers.map(timer=>'<li class="timer-entry '+timer.state+'"><div class="timer-heading"><strong>'+escapeHTML(timer.label)+'</strong><span class="timer-state">'+({running:'Running',paused:'Paused',finished:'Finished'})[timer.state]+'</span></div><div class="timer-digits" data-digits="'+timer.id+'">'+core.formatDuration(core.remaining(timer))+'</div><div class="row">'+(timer.state!=='finished'?'<button data-timer-toggle="'+timer.id+'">'+(timer.state==='running'?'Pause':'Resume')+'</button><button data-timer-extend="'+timer.id+'" aria-label="Add one minute to '+escapeHTML(timer.label)+' timer">+1 min</button>':timer.duration_ms?'<button data-timer-repeat="'+timer.id+'" aria-label="Repeat '+escapeHTML(timer.label)+' timer for '+core.formatDuration(timer.duration_ms)+'">Repeat '+core.formatDuration(timer.duration_ms)+'</button>':'')+'<button aria-label="Rename '+escapeHTML(timer.label)+' timer" data-timer-edit="'+timer.id+'">Rename</button><button aria-label="Remove '+escapeHTML(timer.label)+' timer" data-timer-remove="'+timer.id+'">'+(timer.state==='finished'?'Dismiss':'Remove')+'</button></div></li>').join(''):'<li class="muted empty-state">No active timers. Start one above.</li>';
 focusMatching(key);
}
function start(ms,label=timerLabel||'Kitchen timer'){
 if(!Number.isFinite(ms)||ms<1000||ms>core.MAX_DURATION)throw new Error('Choose between 1 second and 24 hours.');
 if(timers.length>=20)throw new Error('Dismiss or remove a timer before adding another (20 maximum).');
 label=label.trim();if(!label||label.length>80)throw new Error('Use a timer name of 1 to 80 characters.');
 unlock();timers.push({id:newId(),label,state:'running',end:Date.now()+ms,ms,duration_ms:ms,revision:0});persistTimers();
}
function extendTimer(timer,ms=60000){
 if(!['running','paused'].includes(timer.state))throw new Error('That timer has finished. Use Repeat to start it again.');
 if(!Number.isFinite(ms)||ms<1000||ms>core.MAX_DURATION)throw new Error('Choose an extension between 1 second and 24 hours.');
 const remaining=core.remaining(timer)+ms;
 if(remaining>core.MAX_DURATION)throw new Error('A timer can have at most 24 hours remaining.');
 if(timer.state==='running')timer.end=Date.now()+remaining;else timer.ms=remaining;
 timer.revision++;persistTimers();notify('Extended '+timer.label+' by '+core.formatDuration(ms)+'.');
}
function repeatTimer(timer){
 if(timer.state!=='finished')throw new Error('Only finished timers can be repeated.');
 if(!Number.isFinite(timer.duration_ms)||timer.duration_ms<1000||timer.duration_ms>core.MAX_DURATION)throw new Error('This older timer has no saved starting duration. Start a new timer above.');
 unlock();timer.ms=timer.duration_ms;timer.end=Date.now()+timer.duration_ms;timer.state='running';timer.revision++;persistTimers();notify(timer.label+' restarted for '+core.formatDuration(timer.duration_ms)+'.');
}
function controlTimer(timer,operation){
 if(operation==='cancel'){timers=timers.filter(item=>item.id!==timer.id);persistTimers();return}
 if(operation==='pause'){
  if(timer.state!=='running')throw new Error(timer.label+' is not running.');
  timer.ms=core.remaining(timer);timer.state=timer.ms?'paused':'finished';delete timer.end;
 }else if(operation==='resume'){
  if(timer.state!=='paused')throw new Error(timer.label+' is not paused.');
  unlock();timer.end=Date.now()+timer.ms;timer.state='running';
 }else throw new Error('Unknown timer control.');
 timer.revision++;persistTimers();
}
function tick(){
 const now=new Date();setText($('#date'),now.toLocaleDateString('en-AU',{weekday:'long',day:'numeric',month:'long'}));setText($('#clock'),now.toLocaleTimeString('en-AU',{hour:'numeric',minute:'2-digit'}));
 let expired=false;
 for(const timer of timers){if(timer.state==='running'&&core.remaining(timer,now.getTime())===0){timer.state='finished';timer.ms=0;timer.revision++;delete timer.end;expired=true}}
 if(expired){save('timers',timers);ring();renderTimers()}
 const finished=timers.filter(timer=>timer.state==='finished');
 $('#alarm').hidden=!finished.length;setText($('#alarmText'),finished.map(timer=>timer.label).join(', ')+(finished.length===1?' has finished.':' have finished.'));
 const running=timers.filter(timer=>timer.state==='running').sort((a,b)=>a.end-b.end),paused=timers.filter(timer=>timer.state==='paused');
 $('#timerSummary').hidden=!timers.length||app()==='timer';
 if(running.length){const next=running[0],label=next.label.length>32?next.label.slice(0,32)+'…':next.label;setText($('#timerSummaryText'),'Next timer: '+label+' · '+core.formatDuration(core.remaining(next,now.getTime()))+(running.length>1?' · '+running.length+' running':''))}
 else setText($('#timerSummaryText'),paused.length?paused.length+' paused timer'+(paused.length===1?'':'s'):finished.length+' finished timer'+(finished.length===1?'':'s'));
 document.querySelectorAll('[data-digits]').forEach(node=>{const timer=timers.find(timer=>timer.id===node.dataset.digits);if(timer)node.textContent=core.formatDuration(core.remaining(timer,now.getTime()))});
}
function describeAction(action){
 if(action.type==='add_shopping_items')return 'Add to shopping: '+action.items.slice(action.completed_items||0).join(', ');
 if(action.type==='start_timer')return 'Start '+action.label+' for '+core.formatDuration(action.duration_seconds*1000);
 if(action.type==='create_note')return 'Save note: '+action.text;
 if(action.type==='complete_shopping_item'){const item=records.find(record=>record.id===action.id);return 'Mark purchased: '+(item?item.text:'Item no longer available')}
 if(action.type==='control_timer'){const timer=timers.find(timer=>timer.id===action.id);return action.operation.charAt(0).toUpperCase()+action.operation.slice(1)+' timer: '+(timer?timer.label:'Timer no longer available')}
 return 'Unknown action';
}
async function executeAction(action){
 const targetConnection=conn;
 if(action.type==='complete_shopping_by_name'){
  const matches=records.filter(record=>record.kind==='shopping'&&!record.done&&record.text.toLowerCase()===action.text.toLowerCase());
  if(matches.length!==1)throw new Error(matches.length?'More than one shopping item has that name. Tick the intended item in the list.':'No remaining shopping item exactly matches “'+action.text+'”. Use the item name shown in the list.');
  return executeAction({type:'complete_shopping_item',id:matches[0].id,version:matches[0].version});
 }
 if(action.type==='read_shopping'){
  if(conn&&!online&&!lastSynced)throw new Error('Your household list has not been loaded on this device. Reconnect before reading the shopping list.');
  if(!conn&&deviceRecordsError)throw new Error(deviceRecordsError);
  const items=records.filter(record=>record.kind==='shopping'&&!record.done),shown=items.slice(0,20);
  return (conn&&!online?'Last synced list: ':'')+(items.length?'Still to buy: '+shown.map(item=>item.text).join(', ')+'.'+(items.length>shown.length?' There are '+(items.length-shown.length)+' more items. Open Shopping list to see them all.':''):'There is nothing left to buy.');
 }
 if(action.type==='read_timers'){tick();return timers.length?timers.map(timer=>timer.label+': '+timer.state+(timer.state!=='finished'?', '+core.formatDuration(core.remaining(timer))+' remaining':'')+'.').join(' '):'There are no active timers.'}
 if(action.type==='control_timer'||action.type==='extend_timer'){
  const matches=action.id?timers.filter(timer=>timer.id===action.id):timers.filter(timer=>!action.label||timer.label.toLowerCase()===action.label.toLowerCase());
  if(!matches.length)throw new Error('No matching timer. Use its name, for example “pause the Pasta timer”.');
  if(matches.length>1)throw new Error('More than one timer matches. Give each timer a different name, then say which one.');
  const timer=matches[0];if(action.expected_revision!==undefined&&timer.revision!==action.expected_revision)throw new Error('That timer changed. Ask again using its current state.');
  if(action.type==='extend_timer'){extendTimer(timer,action.duration_seconds*1000);return timer.label+' timer extended by '+core.formatDuration(action.duration_seconds*1000)+'.'}
  controlTimer(timer,action.operation);return timer.label+' timer '+({pause:'paused',resume:'resumed',cancel:'cancelled'})[action.operation]+'.';
 }
 if(action.type==='add_shopping_items'){
  if(!Array.isArray(action.items)||!action.items.length||action.items.length>20||action.items.some(text=>typeof text!=='string'||!text.trim()||text.length>160))throw new Error('Shopping items must have 1 to 160 characters.');
  if(!action.record_ids)action.record_ids=action.items.map(()=>newId());
  if(!action.completed_items)action.completed_items=0;
  try{while(action.completed_items<action.items.length){if(targetConnection!==conn)throw new Error('Household changed. Outstanding additions were cancelled.');const i=action.completed_items;await mutate('POST',{id:action.record_ids[i],kind:'shopping',text:action.items[i].trim(),done:0});action.completed_items++}}
  catch(error){throw new Error((action.completed_items?'Confirmed '+action.completed_items+' of '+action.items.length+' shopping additions. ':'')+error.message)}
  return 'Added '+action.items.join(', ')+' to the shopping list.';
 }
 if(action.type==='start_timer'){start(action.duration_seconds*1000,action.label);return action.label+' timer started for '+core.formatDuration(action.duration_seconds*1000)+'.'}
 if(action.type==='create_note'){
  if(typeof action.text!=='string'||!action.text.trim()||action.text.length>5000)throw new Error('Notes must have 1 to 5000 characters.');
  if(!action.author)action.author=requireNoteAuthor();if(action.created===undefined)action.created=Date.now();
  if(!action.record_id)action.record_id=newId();await mutate('POST',{id:action.record_id,kind:'notes',text:action.text.trim(),done:0,author:action.author,created:action.created});return 'Note saved.';
 }
 if(action.type==='complete_shopping_item'){
  const item=records.find(record=>record.id===action.id&&record.kind==='shopping');
  if(!item||item.version!==action.version)throw new Error('That shopping item changed. Ask again using the latest list.');
  await mutate('PUT',{...item,done:1});return 'Marked '+item.text+' purchased.';
 }
 throw new Error('This action is not supported.');
}
function addMessage(role,content){conversation.push({role,content});conversation=conversation.slice(-12)}
function discardProposals(){proposals=[];answer='Outstanding suggested actions discarded.';addMessage('assistant',answer);updateVoice();if(speakReplies)say(answer)}
async function applyProposals(){
 if(applying||asking||!proposals.length)return;
 const targetConnection=conn;
 applying=true;voiceStatus='Applying actions…';updateVoice();const results=[];
 try{while(proposals.length){if(targetConnection!==conn)return;results.push(await executeAction(proposals[0]));if(targetConnection!==conn)return;proposals.shift()}answer=results.join(' ');voiceStatus='';}
 catch(error){if(targetConnection!==conn)return;answer=(results.length?results.join(' ')+' ':'')+error.message+' Unconfirmed actions remain below. Use Retry connection if needed, then apply again.';voiceStatus=error.message;notify(error.message)}
 finally{if(targetConnection===conn)addMessage('assistant',answer);applying=false;updateVoice();if(targetConnection===conn&&speakReplies)say(answer)}
}
function assistantContext(){return {timers:timers.map(timer=>({id:timer.id,label:timer.label,state:timer.state,revision:timer.revision,remaining_seconds:Math.ceil(core.remaining(timer)/1000)}))}}
function cancelQuestion(){
 if(!activeQuestion)return;
 questionSequence++;
 if(activeQuestion.cancel)activeQuestion.cancel();
 activeQuestion=null;asking=false;voiceStatus='Question cancelled. Edit your question or send it again.';
 addMessage('assistant','Question cancelled. No suggested actions were applied.');updateVoice();
 if($('#question'))$('#question').focus();
}
async function submitVoice(raw){
 if(asking||applying)return;
 const text=raw.trim();if(!text)return;
 stopListening();
 if(text.length>2000){voiceStatus='Use a question or command of up to 2000 characters.';updateVoice();return}
 if(proposals.length){
  const confirmation=text.toLowerCase().replace(/[.!?]+$/,'');
  if(['apply actions','apply those actions','yes apply actions'].includes(confirmation)){addMessage('user',text);question='';if($('#question'))$('#question').value='';await applyProposals();return}
  if(['discard actions','discard those actions','cancel actions'].includes(confirmation)){addMessage('user',text);question='';if($('#question'))$('#question').value='';discardProposals();return}
  notify('Say “apply actions” or “discard actions”, or use the buttons below.');return;
 }
 const c=conn,turn=++questionSequence;asking=true;voiceStatus='Working…';const history=core.chatHistory(conversation);addMessage('user',text);updateVoice();let reply='',command=null;
 try{
 command=core.parseCommand(text);
 if(command)reply=await executeAction(command);
 else{if(!conn)throw new Error('Connect your household in Sharing to ask ChatGPT.');activeQuestion={};updateVoice();const result=await request('/ask','POST',{question:text,history,context:assistantContext()},c,activeQuestion);if(c!==conn||turn!==questionSequence)return;if(!result||typeof result.answer!=='string'||result.answer.length>12000)throw new Error('The family server returned an invalid answer. Try again.');const actions=core.validateProposals(result.actions);reply=result.answer;proposals=actions}
 if(c!==conn||turn!==questionSequence)return;answer=reply;addMessage('assistant',reply);voiceStatus='';if(question.trim()===text){question='';if($('#question'))$('#question').value=''}if(speakReplies)say(reply)
 }catch(e){if(c!==conn||turn!==questionSequence)return;if(command&&(command.record_ids||command.record_id))proposals=[command];voiceStatus=e.message;addMessage('assistant',e.message);notify(e.message)}finally{if(turn===questionSequence){asking=false;activeQuestion=null;updateVoice()}}
}
function listen(){
 if(recognition){stopListening();voiceStatus='Microphone stopped.';updateVoice();return}
 if(asking||applying)return;
 stopHandsFree('Hands-free stopped for Talk to hub. Tap Start hands-free to resume.');
 stopMicrophoneCheck();
 const Engine=window.SpeechRecognition||window.webkitSpeechRecognition;
 if(!Engine){voiceStatus=window.HubHandsFree.speechSupport(window,navigator).guidance+' You can use the microphone on your keyboard to dictate, then press Send.';updateVoice();if($('#question'))$('#question').focus();return}
 const fallback=' Type or use keyboard dictation in the question field, then press Send.';
 const finish=message=>{if(recognition!==r)return;stopListening();voiceStatus=message;updateVoice()};
 let r;
 try{
  unlock();cancelSpeech();r=new Engine();r.lang='en-AU';r.continuous=false;r.interimResults=true;recognition=r;
  voiceStatus='Starting microphone…';updateVoice();
  recognitionTimeout=setTimeout(()=>finish('The browser did not start microphone capture.'+fallback),8000);
  r.onaudiostart=()=>{if(recognition!==r)return;clearTimeout(recognitionTimeout);voiceStatus='Listening… Speak now; tap Stop listening to cancel.';updateVoice();recognitionTimeout=setTimeout(()=>finish('No completed speech was received. The browser speech service may be unavailable.'+fallback),30000)};
  r.onresult=e=>{
   if(recognition!==r)return;
   const fragments=[];let final=e.results.length>0;
   for(let i=0;i<e.results.length;i++){fragments.push(e.results[i][0].transcript.trim());final=final&&e.results[i].isFinal}
   question=fragments.filter(Boolean).join(' ');if($('#question'))$('#question').value=question;
   if(final&&question){const text=question;finish('');void submitVoice(text)}
  };
  r.onerror=e=>{
   const messages={
    'not-allowed':'Microphone access was blocked. Check site permission and your operating system microphone privacy settings.',
    'service-not-allowed':'This browser does not allow its speech recognition service. Try a browser with speech recognition support.',
    'audio-capture':'The browser could not capture microphone audio. Check its selected input and whether another app is using it.',
    'network':'The browser could not reach its speech recognition service. Microphone permission alone does not enable that service.',
    'no-speech':'No speech was detected. Check the selected microphone and input level.',
    'language-not-supported':'The browser speech service does not support Australian English.',
    'aborted':'Speech recognition was cancelled.'
   };
   finish((messages[e.error]||'Speech recognition failed ('+e.error+').')+fallback);
  };
  r.onend=()=>finish('No completed speech was received.'+fallback);
  r.start();
 }catch(error){stopListening();voiceStatus='Speech recognition could not start.'+fallback;updateVoice()}
}
function stopListening(){
 clearTimeout(recognitionTimeout);recognitionTimeout=null;
 if(recognition){const r=recognition;recognition=null;r.onaudiostart=null;r.onresult=null;r.onerror=null;r.onend=null;try{if(r.abort)r.abort();else r.stop()}catch{try{r.stop()}catch{}}}
}
function stopMicrophoneCheck(message,dispose=false){if(microphoneCheck){microphoneCheck.stop(message);if(dispose)microphoneCheck=null}}
function microphonePanel(){
 if(recognition){stopListening();voiceStatus='Microphone stopped.';updateVoice()}
 modal('<h2>Check your microphone</h2><p>Speak normally and watch the input meter. This check stays on this device: audio is not recorded or sent.</p><label>Input for this check<select id="micInput"><option value="">Browser default</option></select></label><p><small>The selection applies to this check. Talk to hub uses your browser’s speech input.</small></p><p id="micDevice" class="mic-support"></p><label for="micLevel">Microphone input level</label><meter id="micLevel" min="0" max="100" value="0" aria-label="Microphone input level"></meter><p id="micStatus" role="status">Press Start check to request microphone access. The check stops automatically after 30 seconds.</p><button class="primary" id="micCheckToggle" aria-pressed="false">Start check</button><p class="mic-support">'+((window.SpeechRecognition||window.webkitSpeechRecognition)?'This browser exposes speech recognition. If input activity is detected here but Talk to hub fails, check its speech-service error message.':'This browser does not expose speech recognition. Use keyboard dictation in the question field, then press Send.')+'</p>');
 const revision=modalRevision;
 if(!window.HubMicrophone){$('#micStatus').textContent='Microphone checks are unavailable. Reload Houseboard online to update its files.';$('#micCheckToggle').disabled=true;return}
 microphoneCheck=window.HubMicrophone.createCheck({
  mediaDevices:navigator.mediaDevices,AudioContext:window.AudioContext||window.webkitAudioContext,
  onUpdate:status=>{
   if(revision!==modalRevision||!$('#micStatus'))return;
   setText($('#micStatus'),status.message);$('#micLevel').value=status.level;
   setText($('#micDevice'),status.inputName?'Checking input: '+status.inputName:'');
   $('#micCheckToggle').textContent=status.active?'Stop check':'Start check';$('#micCheckToggle').setAttribute('aria-pressed',String(status.active));$('#micInput').disabled=status.active;
  },
  onDevices:devices=>{
   if(revision!==modalRevision||!$('#micInput'))return;
   const input=$('#micInput'),selected=input.value;
   input.innerHTML='<option value="">Browser default</option>'+devices.map(device=>'<option value="'+escapeHTML(device.id)+'">'+escapeHTML(device.label)+'</option>').join('');
   input.value=devices.some(device=>device.id===selected)?selected:'';
  }
 });
 void microphoneCheck.devices();
}
function layoutPanel(){
 modal('<h2>Home layout</h2><p>Choose which apps show controls on Home. Use Up or Down to reorder the apps.</p>'+layout.map(({id,widget},i)=>'<div class="choice"><strong>'+names[id]+'</strong><select aria-label="'+names[id]+' display" data-mode="'+id+'"><option '+(widget?'selected':'')+'>Widget</option><option '+(!widget?'selected':'')+'>Button</option></select><button data-move="'+i+',-1" '+(!i?'disabled':'')+'>Up</button><button data-move="'+i+',1" '+(i===layout.length-1?'disabled':'')+'>Down</button></div>').join(''))
}
function sharingPanel(){modal('<h2>Household sharing</h2><p>Use the same server and family key on each phone or iPad. Device-only notes and lists stay on this device and reappear after disconnecting.</p><form id="connection"><label>Family server URL<input type="url" id="url" placeholder="https://your-hub.workers.dev" required></label><label>Family access key<input type="password" id="key" autocomplete="off" autocapitalize="none" spellcheck="false" required></label><label class="check-label"><input type="checkbox" id="showKey"> Show access key</label><small>Paste the exact key, including any spaces you originally saved. This device stores it to reconnect.</small><button class="primary">Connect</button></form><p role="status" id="connStatus"></p>'+(conn?'<button id="disconnect">Disconnect this device</button>':''));$('#url').value=(conn&&conn.url)||window.HUB_API||''}
function updateWakeStatus(){const status=$('#wakeStatus');if(status)status.textContent=!navigator.wakeLock?'This browser cannot keep the screen awake.':wakeLock?'Screen staying awake while Houseboard is visible.':wakeMessage||(keepAwake?'Screen wake lock will resume when Houseboard is visible.':'Screen uses your normal device settings.')}
async function ensureAwake(){
 if(!keepAwake||document.hidden||wakeLock||wakeBusy||!navigator.wakeLock){updateWakeStatus();return}
 wakeBusy=true;
 try{const lock=await navigator.wakeLock.request('screen');if(!keepAwake){await lock.release();return}wakeLock=lock;wakeMessage='';lock.addEventListener('release',()=>{if(wakeLock===lock)wakeLock=null;updateWakeStatus()})}
 catch{wakeMessage='Could not keep the screen awake. Check battery-saving settings or keep the device awake manually.'}
 finally{wakeBusy=false;updateWakeStatus()}
}
function updateOfflineStatus(){const status=$('#offlineStatus');if(status)status.textContent=offlineReady?'Dashboard saved for offline use. Shared lists are read-only until reconnected.':'Offline dashboard is not ready yet. Open Houseboard online in a supported browser first.'}
function settingsPanel(){modal('<h2>Device settings</h2><h3>Hands-free voice</h3><p id="speechSupport"></p><p id="speechGuidance" role="status"></p><form id="wakeNameForm"><label>Wake name<input id="wakeNameInput" maxlength="40" autocomplete="off" value="'+escapeHTML(wakeName)+'" required></label><button>Save wake name</button></form><p>Say “'+escapeHTML(wakeName)+', add milk” and pause to send. You can also say the name, pause, then give your command.</p><button id="settingsHandsFree" type="button" aria-pressed="false">Start hands-free</button><p id="settingsVoiceStatus" role="status"></p><small>Tap Start once and allow microphone access. Keep Houseboard visible and the iPad awake; start again after leaving or reloading. Listening pauses while editing or reading replies. Your browser’s speech service may process audio while listening, including speech before the wake name. Houseboard sends only the command after the name to the family assistant. On iPad, Siri must be enabled.</small><h3>Your name</h3><form id="authorProfile"><label>Name for notes<input id="profileName" maxlength="60" autocomplete="given-name" value="'+escapeHTML(noteAuthor)+'" required></label><button>Save name</button></form><small>This name is remembered on this device. Shared devices should select the person writing each note.</small><label class="check-label"><input type="checkbox" id="keepAwake" '+(keepAwake?'checked':'')+' '+(!navigator.wakeLock?'disabled':'')+'> Keep the kitchen screen awake</label><p id="wakeStatus" role="status"></p><p id="offlineStatus" role="status"></p><h3>Device backup</h3><p>Back up shopping items, notes, favourites, music links and calendar settings saved on this device. Household records, access keys, conversations and Google events are excluded. Audio URLs are included; store this file privately.</p><button id="exportBackup">Download device backup</button><label>Restore device backup<input type="file" id="importBackup" accept="application/json,.json"></label><small>Import merges new items and music links. Existing entries and any calendar connection are preserved. Older backups remain supported. Imported data is never uploaded to your family server.</small><p id="backupStatus" role="status"></p>');updateWakeStatus();updateOfflineStatus();updateHandsFree();updateSpeechSupport()}
$('#home').onclick=()=>location.hash='';$('#layout').onclick=layoutPanel;$('#connect').onclick=sharingPanel;$('#settings').onclick=settingsPanel;
window.addEventListener('hashchange',()=>{if(recognition){stopListening();voiceStatus='Microphone stopped because you changed views.'}if(!$('#overlay').hidden)closeModal();render();window.scrollTo(0,0);$('#title').focus()});
document.addEventListener('input',e=>{const f=e.target.closest('[data-add]');if(e.target.id==='noteAuthor')noteAuthor=e.target.value;else if(f)draft[f.dataset.add]=e.target.value;if(e.target.dataset.listSearch&&Object.prototype.hasOwnProperty.call(listSearch,e.target.dataset.listSearch)){listSearch[e.target.dataset.listSearch]=e.target.value;refreshLists()}if(e.target.id==='question')question=e.target.value;if(e.target.id==='minutes')minuteField=e.target.value;if(e.target.id==='timerLabel')timerLabel=e.target.value});
document.addEventListener('change',async e=>{
 if(e.target.id==='keepAwake'){keepAwake=e.target.checked;save('keepAwake',keepAwake);wakeMessage='';if(!keepAwake&&wakeLock){await wakeLock.release();wakeLock=null}await ensureAwake()}
 if(e.target.id==='shoppingFilter'){shoppingFilter=e.target.value;refreshLists()}
 if(e.target.id==='speakReplies'){speakReplies=e.target.checked;save('speakReplies',speakReplies);if(!speakReplies)cancelSpeech()}
 if(e.target.id==='showKey')$('#key').type=e.target.checked?'text':'password';
 if(e.target.id==='importBackup'){
  const input=e.target,status=$('#backupStatus');
  try{
   const file=input.files[0];if(!file)return;if(file.size>160*1024*1024)throw new Error('Choose a backup smaller than 160 MB.');
   const backup=JSON.parse(await file.text()),imported=core.validateBackup(backup),collectionPlan=collections?collections.prepareImport(backup):null,all=readDeviceRecords();if(deviceRecordsError)throw new Error(deviceRecordsError);const ids=new Set(all.map(record=>record.id));
   const additions=imported.filter(record=>!ids.has(record.id));if(additions.length+all.length>5000)throw new Error('Import would exceed 5000 device items. Nothing was imported.');save('records',[...additions,...all]);
   favourites=core.normaliseFavourites([...favourites,...(backup.favourites||[])]);save('favourites',favourites);
   if(!conn)records=readDeviceRecords();refreshLists();
   const collectionMessage=collections&&collectionPlan?collections.applyImport(collectionPlan):'';
   status.textContent='Imported '+additions.length+' new device-only items. '+(imported.length-additions.length)+' existing items skipped.'+collectionMessage;
  }catch(error){status.textContent=error instanceof SyntaxError?'That file is not valid JSON. Nothing was imported.':error.message}
  input.value='';
  return;
 }
 if(e.target.dataset.mode){layout.find(x=>x.id===e.target.dataset.mode).widget=e.target.value==='Widget';save('layout',layout);render()}
 if(e.target.dataset.check){const r=records.find(x=>x.id===e.target.dataset.check);if(!r)return;const checked=e.target.checked;e.target.disabled=true;try{await mutate('PUT',{...r,done:+checked})}catch(err){notify(err.message)}finally{const list=$('#list-shopping');if(list)list._html=null;refreshLists()}}
});
let editing=null,editingTimer=null,deleting=null;
document.addEventListener('click',async e=>{
 const b=e.target.closest('button');if(!b)return;
 try{
 if('open' in b.dataset)location.hash=b.dataset.open;
 if(b.id==='openTimers')location.hash='timer';
 if(b.id==='manageFavourites')favouritesPanel();
 if(b.id==='handsFreeToggle'||b.id==='settingsHandsFree')toggleHandsFree();
 if(b.id==='handsFreeSettings')settingsPanel();
 if(b.id==='stopReply')cancelSpeech();
 if(b.id==='commandHelp')commandsPanel();
 if(b.id==='microphoneHelp')microphonePanel();
 if(b.id==='micCheckToggle'&&microphoneCheck){if(microphoneCheck.isActive())microphoneCheck.stop();else void microphoneCheck.start($('#micInput').value)}
 if(b.dataset.clearSearch&&Object.prototype.hasOwnProperty.call(listSearch,b.dataset.clearSearch)){const id=b.dataset.clearSearch;listSearch[id]='';const input=$('#search-'+id);if(input){input.value='';input.focus()}refreshLists()}
 if('commandSuggestion' in b.dataset){question=commandExamples[Number(b.dataset.commandSuggestion)]||'';closeModal();if($('#question')){$('#question').value=question;$('#question').focus()}}
 if('favouriteRemove' in b.dataset){favourites.splice(Number(b.dataset.favouriteRemove),1);save('favourites',favourites);refreshLists();favouritesPanel()}
 if(b.dataset.favouriteSave){const record=records.find(record=>record.id===b.dataset.favouriteSave);if(record){const i=favouriteIndex(record.text);if(i>=0)favourites.splice(i,1);else{if(favourites.length>=20)throw new Error('You can save up to 20 favourites. Remove one before adding another.');favourites.push(record.text)}save('favourites',favourites);refreshLists()}}
 if('favouriteAdd' in b.dataset){
  const text=favourites[Number(b.dataset.favouriteAdd)];if(!text)return;
  if(favouritePending.has(text))return;
  if(records.some(record=>record.kind==='shopping'&&!record.done&&record.text.toLowerCase()===text.toLowerCase())){notify(text+' is already on the to-buy list.');return}
  favouritePending.add(text);b.disabled=true;try{await mutate('POST',{id:newId(),kind:'shopping',text,done:0});notify('Added '+text+'.')}finally{favouritePending.delete(text);updateSyncStatus()}
 }
 if(b.dataset.move){const [i,d]=b.dataset.move.split(',').map(Number);[layout[i],layout[i+d]]=[layout[i+d],layout[i]];save('layout',layout);layoutPanel();render()}
 if(b.dataset.preset){minuteField=b.dataset.preset;$('#minutes').value=minuteField;start(Number(minuteField)*60000)}
 if(b.dataset.timerToggle){const timer=timers.find(timer=>timer.id===b.dataset.timerToggle);if(timer)controlTimer(timer,timer.state==='running'?'pause':'resume')}
 if(b.dataset.timerExtend){const timer=timers.find(timer=>timer.id===b.dataset.timerExtend);if(timer)extendTimer(timer)}
 if(b.dataset.timerRepeat){const timer=timers.find(timer=>timer.id===b.dataset.timerRepeat);if(timer)repeatTimer(timer)}
 if(b.dataset.timerRemove){timers=timers.filter(timer=>timer.id!==b.dataset.timerRemove);persistTimers()}
 if(b.dataset.timerEdit){const timer=timers.find(timer=>timer.id===b.dataset.timerEdit);if(timer){editingTimer={id:timer.id,revision:timer.revision};modal('<h2>Rename timer</h2><form id="editTimer"><label>Timer name<input id="editTimerLabel" maxlength="80" required></label><button class="primary">Save timer name</button></form>');$('#editTimerLabel').value=timer.label}}
 if(b.id==='dismiss'){timers=timers.filter(timer=>timer.state!=='finished');persistTimers()}
 if(b.id==='testAlarm'){unlock();ring();notify('Test alarm played. Check your device volume.')}
 if(b.id==='retrySync'){b.disabled=true;try{await sync()}finally{b.disabled=false}}
 if(b.id==='talk')listen();if(b.id==='repeat')say(answer);
 if(b.id==='clearChat'){stopListening();conversation=[];proposals=[];answer='';voiceStatus='';cancelSpeech();updateVoice()}
 if(b.id==='cancelQuestion')cancelQuestion();
 if(b.id==='undoDelete')await undoDelete();
 if(b.id==='dismissUndo'){lastDeletion=null;updateUndoDelete()}
 if(b.id==='cancelDelete')closeModal();
 if(b.id==='discardActions')discardProposals();
 if(b.id==='applyActions')await applyProposals();
 if(b.id==='exportBackup'){
  const deviceRecords=readDeviceRecords();if(deviceRecordsError)throw new Error(deviceRecordsError);
  const backup={format:'houseboard-device-backup',version:1,exported_at:new Date().toISOString(),records:core.validateBackup({format:'houseboard-device-backup',version:1,records:deviceRecords}),favourites,...(collections?collections.backup():{})};
  const url=URL.createObjectURL(new Blob([JSON.stringify(backup,null,2)],{type:'application/json'})),link=document.createElement('a');link.href=url;link.download='houseboard-device-'+new Date().toISOString().slice(0,10)+'.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
 if(b.dataset.edit){editing={...records.find(x=>x.id===b.dataset.edit)};modal('<h2>Edit '+(editing.kind==='notes'?'note':'shopping item')+'</h2><form id="editRecord"><label>'+(editing.kind==='notes'?'Note':'Shopping item')+'<textarea id="editText" maxlength="'+(editing.kind==='notes'?5000:160)+'" rows="'+(editing.kind==='notes'?6:2)+'" required></textarea></label><button class="primary">Save changes</button></form>');$('#editText').value=editing.text}
 if(b.dataset.delete){
  const record=records.find(item=>item.id===b.dataset.delete);
  if(record){deleting={...record};const kind=record.kind==='notes'?'note':'shopping item';modal('<h2>Delete '+(conn?'shared ':'')+kind+'?</h2><p>'+(conn?'This removes it from the household list on every connected device.':'This removes it from this device’s list.')+' You can undo the last deletion while this page stays open.</p><blockquote class="delete-preview">'+escapeHTML(record.text)+'</blockquote><form id="deleteRecord" class="row"><button class="danger">Delete '+kind+'</button><button type="button" id="cancelDelete">Keep '+kind+'</button></form>')}
 }
 if(b.id==='disconnect'){stopHandsFree('Household changed. Tap Start hands-free to listen.');stopListening();conn=null;save('connection',null);records=readDeviceRecords();online=false;answer='';question='';voiceStatus='';conversation=[];proposals=[];closeModal();render()}
 }catch(err){notify(err.message)}
});
document.addEventListener('submit',async e=>{
 e.preventDefault();const f=e.target,btn=f.querySelector('button'),formKey=f.dataset.add?'add:'+f.dataset.add:modalRevision+':'+f.id;
 if(!btn||btn.disabled||pendingForms.has(formKey))return;
 const revision=modalRevision,originalButtonText=btn.textContent,targetConnection=conn;
 pendingForms.add(formKey);btn.disabled=true;if(f.id!=='askForm')btn.textContent=f.id==='connection'?'Connecting…':f.id==='deleteRecord'?'Deleting…':'Saving…';
 if($('#dialogError')&&revision===modalRevision)$('#dialogError').textContent='';
 try{
 if(f.dataset.add){
  const kind=f.dataset.add,input=f.querySelector('input,textarea'),text=input.value.trim(),submittedDraft=draft[kind];if(!text)return;
  const author=kind==='notes'?requireNoteAuthor():null;
  let attempt=addAttempts.get(kind);
  if(!attempt||attempt.connection!==conn||attempt.text!==text||attempt.author!==author){attempt={connection:conn,text,id:newId(),author,created:Date.now()};addAttempts.set(kind,attempt)}
  await mutate('POST',{id:attempt.id,kind,text,done:0,...(kind==='notes'?{author:attempt.author,created:attempt.created}:{})});
  if(targetConnection===conn){addAttempts.delete(kind);if(input.value.trim()===text&&draft[kind]===submittedDraft){draft[kind]='';input.value='';const current=$('[data-add="'+kind+'"] input,[data-add="'+kind+'"] textarea');if(current&&current.value.trim()===text)current.value=''}notify(kind==='notes'?'Note saved.':'Added '+text+'.')}
 }
 if(f.id==='editRecord'){const text=$('#editText').value.trim();if(!text)throw new Error('Enter some text before saving.');await mutate('PUT',{...editing,text});if(revision===modalRevision)closeModal();if(targetConnection===conn)notify('Changes saved.')}
 if(f.id==='wakeNameForm'){const next=window.HubHandsFree.validateName($('#wakeNameInput').value);stopHandsFree('Wake name changed. Tap Start hands-free to listen.');wakeName=next;save('wakeName',wakeName);closeModal();render();notify('Wake name saved: '+wakeName+'.')}
 if(f.id==='authorProfile'){requireNoteAuthor($('#profileName').value);closeModal();render();notify('Your note author name was saved on this device.')}
 if(f.id==='deleteRecord'){
  const record={...deleting};await mutate('DELETE',record);
  if(targetConnection===conn){lastDeletion={record,connection:conn,restoreId:newId(),restoring:false};updateUndoDelete();if(revision===modalRevision){closeModal();$('#undoDelete').focus()}}
 }
 if(f.id==='timerForm')start(Number(minuteField)*60000);
 if(f.id==='editTimer'){const timer=timers.find(timer=>timer.id===editingTimer.id),label=$('#editTimerLabel').value.trim();if(!timer||timer.revision!==editingTimer.revision)throw new Error('That timer changed. Open it again.');if(!label)throw new Error('Enter a timer name.');timer.label=label;timer.revision++;persistTimers();if(revision===modalRevision)closeModal()}
 if(f.id==='connection'){
 const url=new URL($('#url').value);if(!['http:','https:'].includes(url.protocol)||(url.protocol!=='https:'&&!['localhost','127.0.0.1'].includes(url.hostname))||url.username||url.password)throw new Error('Use the HTTPS address of your own Worker.');
 if(!$('#key').value)throw new Error('Enter your family access key.');
 const key=$('#key').value,c={url:url.origin,key,cacheId:conn&&conn.url===url.origin&&conn.key===key?conn.cacheId:newId()};const rows=core.validateRecords(await request('/records','GET',null,c));
 if(revision!==modalRevision||targetConnection!==conn)return;
 stopHandsFree('Household changed. Tap Start hands-free to listen.');stopListening();conn=c;online=true;records=rows;connectionError='';lastSynced=Date.now();save('connection',conn);cacheHousehold();conversation=[];proposals=[];answer='';closeModal();render();notify('Connected to your family hub.')
 }
 if(f.id==='askForm')await submitVoice(question);
 }catch(err){
  if(f.id==='connection'){if(revision===modalRevision&&$('#connStatus'))$('#connStatus').textContent=err.message}
  else if(['editRecord','editTimer','deleteRecord','wakeNameForm'].includes(f.id)&&revision===modalRevision&&$('#dialogError'))$('#dialogError').textContent=err.message;
  else if(targetConnection===conn)notify(err.message);
 }finally{pendingForms.delete(formKey);btn.disabled=false;btn.textContent=originalButtonText;updateSyncStatus();if(f.id==='askForm')updateVoice()}
});
window.addEventListener('storage',async e=>{if(e.key&&e.key.startsWith('houseboard:'))storage.forget(e.key.slice(11));if(collections)collections.reload(e.key);if(e.key==='houseboard:connection'){
 const next=read('connection',null);
 const valid=next&&typeof next.url==='string'&&typeof next.key==='string'&&next.key;
 const changed=Boolean(conn)!==Boolean(valid)||(valid&&(!conn||conn.url!==next.url||conn.key!==next.key||conn.cacheId!==next.cacheId));
 if(changed){const previous=conn;stopHandsFree('Household changed. Tap Start hands-free to listen.');stopListening();conn=valid?next:null;if(conn&&!conn.cacheId){conn.cacheId=newId();save('connection',conn)}fetchSequence++;for(const [controller,connection] of activeRequests)if(connection===previous)controller.abort();online=false;restoreConnectionRecords();conversation=[];proposals=[];answer='';question='';voiceStatus='';if(!$('#overlay').hidden)closeModal();render();await sync();notify('Household sharing changed in another tab. This page now uses the selected household.')}
 }if(e.key==='houseboard:timers'){timers=core.restoreTimers(read('timers',[]),null,newId);renderTimers();tick()}if(e.key==='houseboard:favourites'){favourites=core.normaliseFavourites(read('favourites',[]));refreshLists()}if(e.key==='houseboard:records'&&!conn){records=readDeviceRecords();refreshLists()}});
window.addEventListener('online',()=>{void sync()});
window.addEventListener('offline',()=>{if(conn){online=false;connectionError='This device is offline.';refreshLists()}});
document.addEventListener('visibilitychange',()=>{if(document.hidden){stopHandsFree('Houseboard was hidden. Tap Start hands-free to listen again.');cancelSpeech();stopMicrophoneCheck('Microphone check stopped because Houseboard is hidden.');if(recognition){stopListening();voiceStatus='Microphone stopped because Houseboard is hidden.';updateVoice()}}if(!document.hidden){tick();void sync();void ensureAwake()}});
window.addEventListener('pagehide',()=>{stopHandsFree();cancelSpeech();stopListening();stopMicrophoneCheck()});
render();void sync();void ensureAwake();setInterval(async()=>{if(document.hidden||pollBusy)return;pollBusy=true;try{await sync()}finally{pollBusy=false}},6000);setInterval(tick,400);
if('serviceWorker' in navigator){navigator.serviceWorker.register('sw.js',{scope:'./'}).then(()=>navigator.serviceWorker.ready).then(()=>{offlineReady=true;updateOfflineStatus()}).catch(()=>{offlineReady=false;updateOfflineStatus()})}

