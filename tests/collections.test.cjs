const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const {readFileSync}=require('node:fs');
const collections=require('../docs/collections.js');
const calendar='family@example.com';
const spotify='https://open.spotify.com/album/1ATL5GLyefJaxhQzSPVrLX';

test('calendar connection accepts IDs and canonical embed URLs, rejects secret feeds and foreign embeds',()=>{
  assert.equal(collections.calendarId(' family@example.com '),calendar);
  assert.equal(collections.calendarId('https://calendar.google.com/calendar/embed?src=family%40example.com'),calendar);
  for(const bad of ['https://calendar.google.com.evil.test/calendar/embed?src=family@example.com','https://calendar.google.com/calendar/ical/private-secret/basic.ics','<script>@example.com','family','https://user:pass@calendar.google.com/calendar/embed?src=family@example.com'])assert.throws(()=>collections.calendarId(bad));
  const links=collections.calendarLinks(calendar,'Australia/Sydney','MONTH');
  const embed=new URL(links.embed);
  assert.equal(embed.origin,'https://calendar.google.com');
  assert.equal(embed.searchParams.get('src'),calendar);
  assert.equal(embed.searchParams.get('ctz'),'Australia/Sydney');
  assert.equal(embed.searchParams.get('mode'),'MONTH');
  assert.equal(atob(new URL(links.open).searchParams.get('cid')),calendar);
  assert.throws(()=>collections.calendarLinks(calendar,'Not/A_Timezone'));
});

test('birthday drafts preserve local calendar dates through leap days and add yearly recurrence',()=>{
  const url=new URL(collections.eventLink({calendar,title:'Birthday & cake',date:'2028-02-29',yearly:true}));
  assert.equal(url.searchParams.get('dates'),'20280229/20280301');
  assert.equal(url.searchParams.get('recur'),'RRULE:FREQ=YEARLY');
  assert.equal(url.searchParams.get('src'),calendar);
  assert.equal(url.searchParams.get('text'),'Birthday & cake');
  const multi=new URL(collections.eventLink({calendar,title:'Holiday',date:'2026-12-31',endDate:'2027-01-02'}));
  assert.equal(multi.searchParams.get('dates'),'20261231/20270103');
  for(const date of ['2027-02-29','2026-13-01','bad'])assert.throws(()=>collections.eventLink({calendar,title:'Bad date',date}));
});

test('timed drafts use calendar timezone and reject inverted or incomplete ranges',()=>{
  const draft={calendar,title:'Dinner',date:'2027-01-03',time:'18:30',endTime:'20:00',timezone:'Pacific/Auckland'};
  const url=new URL(collections.eventLink(draft));
  assert.equal(url.searchParams.get('dates'),'20270103T183000/20270103T200000');
  assert.equal(url.searchParams.get('ctz'),'Pacific/Auckland');
  assert.equal(url.searchParams.has('recur'),false);
  assert.throws(()=>collections.eventLink({...draft,endTime:'18:00'}),/end after/);
  assert.throws(()=>collections.eventLink({...draft,endTime:''}),/both/);
  assert.throws(()=>collections.eventLink({...draft,date:'2027-01-04',endDate:'2027-01-03'}),/end after/);
  assert.throws(()=>collections.eventLink({...draft,title:' '}),/title/);
});

test('Spotify links are allowlisted, canonicalized and cannot create arbitrary iframe sources',()=>{
  const source=collections.musicSource(spotify+'?si=tracking');
  assert.equal(source.url,spotify);
  assert.equal(source.embed,spotify.replace('/album/','/embed/album/'));
  assert.equal(source.category,'album');
  assert.equal(collections.musicSource(source.embed).url,spotify);
  assert.equal(collections.musicSource('https://music.example/song.mp3').type,'audio');
  assert.equal(collections.musicSource('https://open.spotify.com.evil.test/album/anything').type,'audio');
  for(const bad of ['javascript:alert(1)','http://music.example/song.mp3','https://user:secret@music.example/song.mp3','https://open.spotify.com/anything','https://open.spotify.com/album/too-short'])assert.throws(()=>collections.musicSource(bad));
});

test('library restoration validates data, deduplicates canonical Spotify URLs and preserves audio metadata',()=>{
  const library=collections.cleanLibrary([
    {name:'Album',url:spotify},{name:'Duplicate',url:spotify+'?si=abc'},null,
    {name:'Bad',url:'javascript:alert(1)'},
    {name:' Song ',url:'https://music.example/song.mp3',kind:'track',artist:'Artist',album:'Album'},
    {name:'Radio',url:'https://music.example/live',kind:'station'}
  ]);
  assert.deepEqual(library.map(x=>x.kind),['album','track','station']);
  assert.equal(library[1].name,'Song');assert.equal(library[1].album,'Album');
  assert.equal(collections.cleanLibrary(null).length,0);
});

test('radio results reject insecure and malformed streams while retaining bounded station metadata',()=>{
  const stations=collections.stationResults([
    {name:'Station',url_resolved:'https://radio.example/live',countrycode:'AU',codec:'MP3',stationuuid:'00000000-0000-0000-0000-000000000001'},
    {name:'Insecure',url:'http://radio.example/live'},null,{name:'No URL'},
    {name:'Credentials',url:'https://user:pass@radio.example/live'}
  ]);
  assert.equal(stations.length,1);assert.equal(stations[0].kind,'station');assert.equal(stations[0].artist,'AU · MP3');
  assert.equal(stations[0].uuid,'00000000-0000-0000-0000-000000000001');
  assert.throws(()=>collections.stationResults({error:'invalid'}));
});

function harness({saved={},fetcher=async()=>{throw Error('Offline')},calendarUI=false,media=null}={}){
  const nodes=new Map(),values={...saved},notifications=[],audios=[],requests=[];
  function node(selector){
    if(!nodes.has(selector))nodes.set(selector,{innerHTML:'',textContent:'',value:'',hidden:false,disabled:false,dataset:{},elements:{country:{value:'AU'},allDay:{checked:true}},values:{},querySelectorAll(){return []},focus(){this.focused=true},reset(){this.values={}},setAttribute(name,value){this[name]=value}});
    return nodes.get(selector);
  }
  const document={querySelector(selector){
    if(selector==='#calendarSettings'&&!calendarUI)return null;
    if(selector==='#streamAudio'){
      const audio={src:'',paused:true,play:async function(){this.paused=false},pause(){this.paused=true},removeAttribute(){this.src=''},load(){this.loaded=true}};
      audios.push(audio);return audio;
    }
    return node(selector);
  }};
  class Data{constructor(form){this.values=form.values}get(key){return this.values[key]??null}has(key){return Object.hasOwn(this.values,key)}}
  const context=vm.createContext({document,navigator:{mediaSession:media},MediaMetadata:class{constructor(value){Object.assign(this,value)}},URL,URLSearchParams,Intl,btoa,FormData:Data,AbortController,setTimeout,clearTimeout,fetch:async(url,options)=>{requests.push({url,options});return fetcher(url,options)}});
  vm.runInContext(readFileSync(new URL('../docs/collections.js',`file://${__filename.replace(/\\/g,'/')}`),'utf8'),context);
  const controller=context.HubCollections.createController({read:(key,fallback)=>values[key]??fallback,save:(key,value)=>{values[key]=JSON.parse(JSON.stringify(value));return true},notify:text=>notifications.push(text)});
  controller.mount();
  const event={preventDefault(){},stopPropagation(){}};
  const click=dataset=>node('#musicApp').onclick({target:{closest:()=>({dataset})}});
  return {controller,node,values,notifications,audios,requests,click,submit:selector=>node(selector).onsubmit(event)};
}
const settle=async()=>{for(let i=0;i<30;i++)await Promise.resolve()};

test('library add, search, filtering, removal and reload use actual controller state without HTML injection',()=>{
  const app=harness();
  app.node('#musicAdd').values={name:'<b>Album</b>',url:spotify,artist:'Family'};app.submit('#musicAdd');
  assert.equal(app.values.musicLibrary.length,1);
  assert.match(app.node('#musicLibrary').innerHTML,/&lt;b&gt;Album&lt;\/b&gt;/);
  assert.doesNotMatch(app.node('#musicLibrary').innerHTML,/<b>Album/);
  app.node('#librarySearch').value='missing';app.node('#librarySearch').oninput();
  assert.match(app.node('#musicLibrary').innerHTML,/No matches/);
  app.node('#librarySearch').value='family';app.node('#librarySearch').oninput();
  assert.match(app.node('#musicLibrary').innerHTML,/Album/);
  app.click({musicFilter:'station'});assert.match(app.node('#musicLibrary').innerHTML,/No matches/);
  app.click({musicFilter:'album'});assert.match(app.node('#musicLibrary').innerHTML,/Album/);
  const restored=harness({saved:app.values});assert.match(restored.node('#musicLibrary').innerHTML,/Album/);
  restored.click({musicRemove:'0'});assert.deepEqual(restored.values.musicLibrary,[]);
});

test('radio directory fails over, filters invalid streams and saves a selected station',async()=>{
  let attempts=0;
  const app=harness({fetcher:async()=>{if(++attempts===1)throw Error('Mirror offline');return {ok:true,json:async()=>[{name:'Kitchen FM',url:'https://radio.example/live',countrycode:'AU',codec:'MP3'},{name:'Insecure',url:'http://radio.example/live'}]}}});
  app.node('#radioSearch').values={name:'Kitchen',country:'AU'};app.submit('#radioSearch');await settle();
  assert.equal(attempts,2);assert.match(app.node('#radioStatus').textContent,/1 secure stations/);
  for(const {url} of app.requests){const parsed=new URL(url);assert.equal(parsed.searchParams.get('countrycode'),'AU');assert.equal(parsed.searchParams.get('name'),'Kitchen');assert.equal(parsed.searchParams.get('hidebroken'),'true')}
  app.click({radioSave:'0'});assert.equal(app.values.musicLibrary[0].name,'Kitchen FM');
});

test('a stale directory result cannot replace a newer search and outage leaves saved music playable',async()=>{
  let finishOld;
  const app=harness({saved:{musicLibrary:[{name:'Saved',url:'https://radio.example/saved',kind:'station'}]},fetcher:async url=>{
    if(new URL(url).searchParams.get('name')==='old')return new Promise(resolve=>{finishOld=resolve});
    return {ok:true,json:async()=>[{name:'New result',url:'https://radio.example/new'}]};
  }});
  app.node('#radioSearch').values={name:'old'};app.submit('#radioSearch');
  app.node('#radioSearch').values={name:'new'};app.submit('#radioSearch');await settle();
  finishOld({ok:true,json:async()=>[{name:'Old result',url:'https://radio.example/old'}]});await settle();
  assert.match(app.node('#radioResults').innerHTML,/New result/);assert.doesNotMatch(app.node('#radioResults').innerHTML,/Old result/);
  const offline=harness({saved:app.values});offline.submit('#radioSearch');await settle();
  assert.match(offline.node('#radioStatus').textContent,/Cannot reach/);assert.match(offline.node('#musicLibrary').innerHTML,/Saved/);
});

test('switching players releases audio and ignores late playback errors from previous sources',async()=>{
  const app=harness({saved:{musicLibrary:[{name:'Radio',url:'https://radio.example/live',kind:'station'},{name:'Album',url:spotify}]}});
  app.click({musicPlay:'0',radio:'false'});await settle();
  const first=app.audios[0];assert.equal(first.paused,false);
  app.click({musicPlay:'1',radio:'false'});await settle();
  assert.equal(first.paused,true);assert.equal(first.src,'');assert.equal(first.loaded,true);
  assert.match(app.node('#musicPlayback').innerHTML,/open.spotify.com\/embed\/album/);
  const status=app.node('#playbackStatus').innerHTML;first.onerror();assert.equal(app.node('#playbackStatus').innerHTML,status);
  app.controller.stop();assert.equal(app.node('#musicPlayer').hidden,true);assert.equal(app.node('#musicPlayer').innerHTML,'');
});

test('calendar setup errors preserve configuration and birthday drafts remain unsaved links',()=>{
  const app=harness({calendarUI:true});
  app.node('#calendarSettings').values={calendar,timezone:'Australia/Sydney'};app.submit('#calendarSettings');
  assert.equal(app.values.calendar.id,calendar);
  app.node('#calendarSettings').values={calendar:'https://evil.test/feed',timezone:'Australia/Sydney'};app.submit('#calendarSettings');
  assert.equal(app.values.calendar.id,calendar);assert.match(app.node('#calendarError').textContent,/Calendar ID|embed URL/);
  app.node('#calendarEvent').values={title:'Birthday',date:'2027-05-02',allDay:'on',yearly:'on'};app.submit('#calendarEvent');
  assert.match(app.node('#eventDraft').innerHTML,/RRULE%3AFREQ%3DYEARLY/);assert.match(app.node('#eventDraft').innerHTML,/Nothing has been saved/);
  app.node('#calendarEvent').oninput();assert.equal(app.node('#eventDraft').innerHTML,'');
  app.node('#forgetCalendar').onclick();assert.equal(app.values.calendar,null);
  assert.equal(app.requests.length,0);
});

test('direct audio albums group by artist, expose individual songs and advance through an album',async()=>{
  const musicLibrary=collections.cleanLibrary([
    {name:'First',artist:'Artist',album:'Kitchen songs',url:'https://music.example/one.mp3'},
    {name:'Second',artist:'Artist',album:'Kitchen songs',url:'https://music.example/two.mp3'},
    {name:'Other album',artist:'Other',album:'Kitchen songs',url:'https://music.example/other.mp3'}
  ]);
  const groups=collections.albumGroups(musicLibrary);assert.equal(groups.length,2);assert.equal(groups[0].tracks.length,2);
  const app=harness({saved:{musicLibrary}});app.click({musicFilter:'album'});
  assert.match(app.node('#musicLibrary').innerHTML,/2 songs/);
  app.click({musicAlbum:'0'});assert.match(app.node('#musicLibrary').innerHTML,/First/);assert.match(app.node('#musicLibrary').innerHTML,/Second/);assert.doesNotMatch(app.node('#musicLibrary').innerHTML,/Other album/);
  app.click({musicPlay:'0',radio:'false'});await settle();
  assert.match(app.node('#musicPlayback').innerHTML,/Song 1 of 2/);
  const first=app.audios[0];first.onended();await settle();
  assert.equal(first.paused,true);assert.equal(app.audios[1].src,'https://music.example/two.mp3');
  assert.match(app.node('#musicPlayback').innerHTML,/Song 2 of 2/);
  app.node('#previousTrack').onclick();await settle();assert.equal(app.audios[2].src,'https://music.example/one.mp3');
  const current=app.audios[2];app.controller.stop();first.onended();current.onended();await settle();assert.equal(app.audios.length,3);
});

test('cross-tab library and calendar changes update visible state without starting playback or loading private embeds',()=>{
  const app=harness({calendarUI:true});
  app.values.musicLibrary=[{name:'Another tab',url:spotify}];app.controller.reload('houseboard:musicLibrary');
  assert.match(app.node('#musicLibrary').innerHTML,/Another tab/);
  app.values.calendar={id:calendar,timezone:'Australia/Sydney'};app.controller.reload('houseboard:calendar');
  assert.match(app.controller.body('calendar'),new RegExp(btoa(calendar).replace(/[+]/g,'\\+')));
  assert.doesNotMatch(app.node('#calendarFrame').innerHTML,/<iframe/);
  assert.equal(app.requests.length,0);assert.equal(app.audios.length,0);
});

test('minimising retains audio and system media actions control only the current native source',async()=>{
  const actions=new Map(),media={setActionHandler:(action,handler)=>actions.set(action,handler)};
  const app=harness({media,saved:{musicLibrary:[{name:'Radio',url:'https://radio.example/live',kind:'station'},{name:'Album',url:spotify}]}});
  app.click({musicPlay:'0',radio:'false'});await settle();const audio=app.audios[0];audio.onplaying();
  assert.equal(media.playbackState,'playing');assert.equal(media.metadata.title,'Radio');
  app.node('#collapseMusic').onclick();assert.equal(app.node('#musicPlayback').hidden,true);assert.equal(audio.paused,false);
  actions.get('pause')();audio.onpause();assert.equal(audio.paused,true);assert.equal(media.playbackState,'paused');
  actions.get('play')();await settle();assert.equal(audio.paused,false);
  app.click({musicPlay:'1',radio:'false'});await settle();
  assert.equal(media.metadata,null);assert.equal(actions.get('play'),null);assert.equal(audio.paused,true);
  app.controller.stop();
  const unsupported=harness({media:{setActionHandler(){throw Error('Unsupported')}}});
  assert.doesNotThrow(()=>unsupported.controller.stop());
});
