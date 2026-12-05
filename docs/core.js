(function(root, factory) {
  const core = factory();
  if (typeof module === 'object' && module.exports) module.exports = core;
  else root.HubCore = core;
})(typeof globalThis !== 'undefined' ? globalThis : this, function() {
  'use strict';
  const MAX_DURATION = 86400000;
  const numberWords = {
    zero:0, one:1, two:2, three:3, four:4, five:5, six:6, seven:7,
    eight:8, nine:9, ten:10, eleven:11, twelve:12, thirteen:13,
    fourteen:14, fifteen:15, sixteen:16, seventeen:17, eighteen:18,
    nineteen:19, twenty:20, thirty:30, forty:40, fifty:50, sixty:60,
    seventy:70, eighty:80, ninety:90
  };
  function normaliseNumbers(text) {
    return text.toLowerCase().replace(/\b(?:twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)[ -](?:one|two|three|four|five|six|seven|eight|nine)\b/g,
      match => String(match.split(/[ -]/).reduce((sum, word) => sum + numberWords[word], 0)))
      .replace(/\b(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)\b/g, word => String(numberWords[word]));
  }
  function parseDuration(raw) {
    const units='(hours?|hrs?|minutes?|mins?|seconds?|secs?)';
    const numbers=normaliseNumbers(raw).trim().replace(/([a-z0-9])-(?=[a-z0-9])/g,'$1 ')
      .replace(/^(hour|minute|second)(?=$|\s+and\s+(?:a\s+)?half\b)/,'1 $1')
      .replace(new RegExp('\\b(\\d+(?:\\.\\d+)?)\\s+and\\s+(?:a\\s+)?half\\s+'+units+'\\b','g'),(_,number,unit)=>(Number(number)+0.5)+' '+unit)
      .replace(new RegExp('\\b(\\d+(?:\\.\\d+)?)\\s+'+units+'\\s+and\\s+(?:a\\s+)?half\\b','g'),(_,number,unit)=>(Number(number)+0.5)+' '+unit)
      .replace(new RegExp('\\bhalf\\s+(?:of\\s+)?(?:an?\\s+)?'+units+'\\b','g'),'0.5 $1')
      .replace(new RegExp('\\b(?:a\\s+)?quarter\\s+(?:of\\s+)?(?:an?\\s+)?'+units+'\\b','g'),'0.25 $1')
      .replace(new RegExp('\\ban?\\s+'+units+'\\b','g'),'1 $1');
    if (/(?:^|\s)-\s*\d/.test(numbers)) return null;
    const text = numbers.replace(/-/g, ' ').replace(/\band\b/g, ' ').trim();
    const re = /(\d+(?:\.\d+)?)\s*(hours?|hrs?|minutes?|mins?|seconds?|secs?)\b/g;
    let match, total = 0, rest = text;
    while ((match = re.exec(text))) {
      total += Number(match[1]) * (/^h/.test(match[2]) ? 3600000 : /^m/.test(match[2]) ? 60000 : 1000);
      rest = rest.replace(match[0], '');
    }
    return !rest.trim() && total >= 1000 && total <= MAX_DURATION ? total : null;
  }
  function parseCommand(raw) {
    const text = raw.trim().replace(/[.!?]+$/, '');
    let m = text.match(/^add\s+(.+?)\s+to\s+(?:the |my |our )?(?:shopping|grocery) list$/i);
    if (m) return {type:'add_shopping_items', items:m[1].split(/,\s*(?:and\s+)?/i).map(item=>item.trim())};
    m = text.match(/^(?:make a note|take a note|note)[: ,]+(.+)$/is);
    if (m) return {type:'create_note', text:m[1].trim()};
    if (/^(?:what(?:'s| is) on (?:the|my|our) (?:shopping|grocery) list|(?:read|show)(?: me)? (?:the|my|our) (?:shopping|grocery) list)$/i.test(text)) return {type:'read_shopping'};
    if (/^(?:what timers are (?:running|active)|(?:read|show|list)(?: me)? (?:the |my |our )?timers|timer status)$/i.test(text)) return {type:'read_timers'};
    m = text.match(/^mark\s+(.+?)\s+(?:as\s+)?(?:bought|purchased)$/i);
    if(m)return {type:'complete_shopping_by_name',text:m[1].trim()};
    m = text.match(/^add\s+(.+?)\s+to\s+(?:(?:the|my)\s+)?(?:(.+?)\s+)?timer$/i);
    if(m){const duration=parseDuration(m[1]);if(duration!==null)return {type:'extend_timer',duration_seconds:duration/1000,label:m[2]||null}}
    m = text.match(/^(pause|resume|cancel|stop)\s+(?:(?:the|my)\s+)?(?:(.+?)\s+)?timer$/i);
    if (m) return {type:'control_timer',operation:m[1].toLowerCase()==='stop'?'cancel':m[1].toLowerCase(),label:m[2]||null};
    m = text.match(/^(?:set|start)\s+(?:a |an )?(.+?)\s+timer(?:\s+(?:called|named)\s+(.+))?$/i);
    if (!m) m = text.match(/^(?:set|start)\s+(?:a |an )?timer\s+for\s+(.+?)(?:\s+(?:called|named)\s+(.+))?$/i);
    if (m) {
      const duration_ms = parseDuration(m[1]);
      if (duration_ms !== null) return {type:'start_timer', duration_seconds:duration_ms/1000, label:(m[2] || 'Kitchen timer').trim()};
    }
    return null;
  }
  function remaining(timer, now = Date.now()) {
    return timer.state === 'running' ? Math.max(0, timer.end - now) : timer.ms;
  }
  function formatDuration(ms) {
    const seconds = Math.ceil(Math.max(0, ms)/1000);
    if (seconds >= 3600) return Math.floor(seconds/3600)+':'+String(Math.floor(seconds/60)%60).padStart(2,'0')+':'+String(seconds%60).padStart(2,'0');
    return Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
  }
  function validTimer(timer) {
    return timer && typeof timer.id === 'string' && /^[-a-zA-Z0-9]{1,64}$/.test(timer.id) &&
      typeof timer.label === 'string' && timer.label.length > 0 && timer.label.length <= 80 &&
      ['running','paused','finished'].includes(timer.state) &&
      Number.isFinite(timer.ms) && timer.ms >= 0 && timer.ms <= MAX_DURATION &&
      (timer.state !== 'running' || (Number.isFinite(timer.end) && timer.end >= 0));
  }
  function restoreTimers(saved, legacy, makeId) {
    if (Array.isArray(saved)) {
      const seen = new Set();
      return saved.filter(timer => {if(!validTimer(timer)||seen.has(timer.id))return false;seen.add(timer.id);return true}).slice(0,20).map(timer=>{
        const restored={...timer,revision:Number.isInteger(timer.revision)&&timer.revision>=0?timer.revision:0};
        if(!Number.isFinite(restored.duration_ms)||restored.duration_ms<1000||restored.duration_ms>MAX_DURATION)delete restored.duration_ms;
        return restored;
      });
    }
    if (!legacy || !['running','paused','finished'].includes(legacy.state)) return [];
    const timer = {...legacy, id:makeId(), label:'Kitchen timer',revision:0};
    return validTimer(timer) ? [timer] : [];
  }
  function validateBackup(value) {
    if (!value || value.format !== 'houseboard-device-backup' || value.version !== 1 || !Array.isArray(value.records) || value.records.length > 5000) throw new Error('Choose a Houseboard device backup (version 1, up to 5000 records).');
    if(value.favourites!==undefined&&(!Array.isArray(value.favourites)||value.favourites.length>20||value.favourites.some(text=>typeof text!=='string'||!text.trim()||text.length>160)))throw new Error('This backup contains invalid favourites. Nothing was imported.');
    const seen = new Set();
    const records = value.records.map(record => {
      if (!record || typeof record.id !== 'string' || !/^[-a-zA-Z0-9]{10,64}$/.test(record.id) || seen.has(record.id) ||
          !['shopping','notes'].includes(record.kind) || typeof record.text !== 'string' || !record.text.trim() ||
          record.text.length > (record.kind === 'shopping' ? 160 : 5000) || ![0,1].includes(record.done)) throw new Error('This backup contains invalid or duplicate records. Nothing was imported.');
      seen.add(record.id);
      const clean={id:record.id, kind:record.kind, text:record.text.trim(), done:record.done, version:1};
      if(record.kind==='notes'){
        if(record.author!==undefined&&record.author!==null){
          if(typeof record.author!=='string'||!record.author.trim()||record.author.trim().length>60||/[\u0000-\u001f\u007f]/.test(record.author))throw new Error('This note has an invalid author. Nothing was imported.');
          clean.author=record.author.trim();
        }
        if(record.created!==undefined&&record.created!==null){
          if(!Number.isSafeInteger(record.created)||record.created<0||record.created>8640000000000000)throw new Error('This note has an invalid creation time. Nothing was imported.');
          clean.created=record.created;
        }
      }
      return clean;
    });
    return records;
  }
  function restoreLayout(saved, ids) {
    const seen = new Set();
    const layout = (Array.isArray(saved) ? saved : []).filter(item => {
      if(!item || !ids.includes(item.id) || seen.has(item.id))return false;
      seen.add(item.id);return true;
    }).map(item => ({id:item.id,widget:item.widget!==false}));
    for(const id of ids)if(!seen.has(id))layout.push({id,widget:true});
    return layout;
  }
  function chatHistory(messages) {
    const history=[];let size=0;
    for(const message of messages.slice(-10).reverse()){
      const content=message.content.slice(0,4000);
      if(size+content.length>20000)break;
      history.unshift({role:message.role,content});size+=content.length;
    }
    return history;
  }
  function validateRecords(value) {
    if(!Array.isArray(value)||value.length>5000)throw new Error('The family server returned an invalid list.');
    const records=validateBackup({format:'houseboard-device-backup',version:1,records:value});
    return records.map((record,index)=>{
      if(!Number.isInteger(value[index].version)||value[index].version<1)throw new Error('The family server returned an invalid item version.');
      return {...record,version:value[index].version};
    });
  }
  function createStorage(provider, onFailure=()=>{}) {
    const temporary=new Map(),failedReads=new Set();
    return {
      read(key,fallback){
        if(temporary.has(key))return temporary.get(key);
        try{const value=JSON.parse(provider().getItem('houseboard:'+key));failedReads.delete(key);return value===null?fallback:value}
        catch{failedReads.add(key);onFailure();return fallback}
      },
      write(key,value){
        try{provider().setItem('houseboard:'+key,JSON.stringify(value));temporary.delete(key);return true}
        catch{temporary.set(key,value);onFailure();return false}
      },
      forget(key){temporary.delete(key)},
      hadReadError(key){return failedReads.has(key)},
      isTemporary(key){return temporary.has(key)}
    };
  }
  function validateProposals(value) {
    if(value===undefined)return [];
    if(!Array.isArray(value)||value.length>5)throw new Error('The family server returned invalid suggested actions.');
    return value.map(action=>{
      if(!action||typeof action!=='object')throw new Error('Invalid suggested action.');
      if(action.type==='add_shopping_items'&&Array.isArray(action.items)&&action.items.length>0&&action.items.length<=20&&action.items.every(item=>typeof item==='string'&&item.trim()&&item.length<=160))return {type:action.type,items:action.items.map(item=>item.trim())};
      if(action.type==='create_note'&&typeof action.text==='string'&&action.text.trim()&&action.text.length<=5000)return {type:action.type,text:action.text.trim()};
      if(action.type==='start_timer'&&typeof action.label==='string'&&action.label.trim()&&action.label.length<=80&&Number.isInteger(action.duration_seconds)&&action.duration_seconds>=1&&action.duration_seconds<=86400)return {type:action.type,label:action.label.trim(),duration_seconds:action.duration_seconds};
      const validId=typeof action.id==='string'&&/^[-a-zA-Z0-9]{1,64}$/.test(action.id);
      if(action.type==='complete_shopping_item'&&validId&&Number.isSafeInteger(action.version)&&action.version>0)return {type:action.type,id:action.id,version:action.version};
      if(action.type==='control_timer'&&validId&&['pause','resume','cancel'].includes(action.operation)&&Number.isSafeInteger(action.expected_revision)&&action.expected_revision>=0)return {type:action.type,id:action.id,operation:action.operation,expected_revision:action.expected_revision};
      throw new Error('The family server suggested an unsupported or invalid action. Nothing was changed.');
    });
  }
  function normaliseFavourites(value) {
    const seen=new Set();
    return (Array.isArray(value)?value:[]).filter(text=>{
      if(typeof text!=='string'||!text.trim()||text.length>160)return false;
      const key=text.trim().toLowerCase();if(seen.has(key))return false;seen.add(key);return true;
    }).slice(0,20).map(text=>text.trim());
  }
  return {MAX_DURATION, parseDuration, parseCommand, remaining, formatDuration, validTimer, restoreTimers, validateBackup, restoreLayout, chatHistory, validateRecords, createStorage, validateProposals, normaliseFavourites};
});
