(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.HubCollections=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const escape=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const RADIO_SERVERS=['https://de1.api.radio-browser.info','https://nl1.api.radio-browser.info'];
  function httpsURL(value){
    let url;try{url=new URL(value)}catch{throw Error('Enter a complete HTTPS link.');}
    if(url.protocol!=='https:'||url.username||url.password||value.length>2048)throw Error('Use an HTTPS link without a username or password.');
    return url;
  }
  function calendarId(value){
    let id=String(value||'').trim();
    if(id.startsWith('https://')){
      const url=httpsURL(id);
      if(url.hostname!=='calendar.google.com'||url.pathname!=='/calendar/embed')throw Error('Use the Calendar ID or Google Calendar embed URL from Integrate calendar.');
      id=url.searchParams.get('src')||'';
    }
    if(!/^[a-zA-Z0-9_.+@-]{3,256}$/.test(id)||!id.includes('@'))throw Error('Copy the Calendar ID from Google Calendar → Settings → Integrate calendar. Do not use a secret iCal link.');
    return id;
  }
  function calendarLinks(value,timezone='Australia/Sydney',mode='AGENDA'){
    const id=calendarId(value);
    try{new Intl.DateTimeFormat('en',{timeZone:timezone}).format()}catch{throw Error('Enter a valid timezone, such as Australia/Sydney.');}
    const embed=new URL('https://calendar.google.com/calendar/embed');
    embed.search=new URLSearchParams({src:id,ctz:timezone,mode:mode==='MONTH'?'MONTH':'AGENDA',showTitle:'0',showPrint:'0',showCalendars:'0',showTz:'1'}).toString();
    const open=new URL('https://calendar.google.com/calendar/u/0/r');
    open.searchParams.set('cid',btoa(id));
    return {embed:embed.href,open:open.href};
  }
  function dateOnly(value){
    if(!/^\d{4}-\d{2}-\d{2}$/.test(value))throw Error('Choose a valid date.');
    const date=new Date(value+'T12:00:00Z');
    if(!Number.isFinite(date.getTime())||date.toISOString().slice(0,10)!==value)throw Error('Choose a valid date.');
    return date;
  }
  function eventLink({calendar,title,date,endDate,time='',endTime='',yearly=false,details='',location='',timezone='Australia/Sydney'}){
    const id=calendarId(calendar);calendarLinks(id,timezone);
    title=String(title||'').trim();
    if(!title||title.length>160)throw Error('Enter an event title (up to 160 characters).');
    dateOnly(date);dateOnly(endDate||date);
    let dates;
    if(time){
      if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(endTime))throw Error('Choose both a start and end time.');
      if((endDate||date)+'T'+endTime<=date+'T'+time)throw Error('The event must end after it starts.');
      dates=date.replace(/-/g,'')+'T'+time.replace(':','')+'00/'+(endDate||date).replace(/-/g,'')+'T'+endTime.replace(':','')+'00';
    }else{
      const end=dateOnly(endDate||date);
      if(end.getTime()<dateOnly(date).getTime())throw Error('The end date must be on or after the start date.');
      end.setUTCDate(end.getUTCDate()+1);
      dates=date.replace(/-/g,'')+'/'+end.toISOString().slice(0,10).replace(/-/g,'');
    }
    const url=new URL('https://calendar.google.com/calendar/render');
    url.search=new URLSearchParams({action:'TEMPLATE',src:id,text:title,dates,ctz:timezone,details:String(details).slice(0,2000),location:String(location).slice(0,300)}).toString();
    if(yearly)url.searchParams.set('recur','RRULE:FREQ=YEARLY');
    return url.href;
  }
  function musicSource(value){
    const url=httpsURL(String(value||'').trim());
    if(url.hostname==='open.spotify.com'){
      const match=url.pathname.match(/^\/(?:embed\/)?(track|album|playlist|artist|episode|show)\/([A-Za-z0-9]{22})\/?$/);
      if(!match)throw Error('Paste a Spotify track, album, playlist, artist, show or episode link.');
      return {type:'spotify',category:match[1],url:'https://open.spotify.com/'+match[1]+'/'+match[2],embed:'https://open.spotify.com/embed/'+match[1]+'/'+match[2]};
    }
    return {type:'audio',category:'audio',url:url.href};
  }
  function cleanLibrary(value){
    const seen=new Set();
    return (Array.isArray(value)?value:[]).slice(0,200).flatMap(item=>{
      try{
        if(!item||typeof item.name!=='string'||!item.name.trim()||item.name.length>120)return [];
        const source=musicSource(item.url);
        if(seen.has(source.url))return [];seen.add(source.url);
        return [{name:item.name.trim(),url:source.url,kind:source.type==='spotify'?source.category:['station','track'].includes(item.kind)?item.kind:'track',artist:typeof item.artist==='string'?item.artist.slice(0,120):'',album:typeof item.album==='string'?item.album.slice(0,120):''}];
      }catch{return []}
    });
  }
  function stationResults(value){
    if(!Array.isArray(value))throw Error('The radio directory returned an invalid response.');
    return value.slice(0,100).flatMap(station=>{
      try{
        if(!station||typeof station.name!=='string'||!station.name.trim())return [];
        const url=httpsURL(station.url_resolved||station.url).href;
        return [{name:station.name.trim().slice(0,120),url,kind:'station',artist:[station.countrycode,station.codec].filter(x=>typeof x==='string').join(' · ').slice(0,120),album:'',uuid:/^[a-f0-9-]{36}$/i.test(station.stationuuid)?station.stationuuid:''}];
      }catch{return []}
    });
  }
  function albumGroups(library){
    const groups=new Map();
    for(const track of library){
      if(track.kind!=='track'||!track.album.trim())continue;
      const key=(track.artist.trim()+'\n'+track.album.trim()).toLocaleLowerCase();
      if(!groups.has(key))groups.set(key,{name:track.album.trim(),artist:track.artist,kind:'collection',key,tracks:[]});
      groups.get(key).tracks.push(track);
    }
    return [...groups.values()];
  }
  function validateBackupExtras(backup){
    const result={};
    if(backup.musicLibrary!==undefined){
      if(!Array.isArray(backup.musicLibrary)||backup.musicLibrary.length>200)throw Error('This backup contains an invalid music library. Nothing was imported.');
      for(const item of backup.musicLibrary)if(cleanLibrary([item]).length!==1)throw Error('This backup contains an invalid music link. Nothing was imported.');
      result.musicLibrary=cleanLibrary(backup.musicLibrary);
    }
    if(backup.calendar!==undefined){
      if(backup.calendar===null)result.calendar=null;
      else{
        try{const next={id:calendarId(backup.calendar.id),timezone:backup.calendar.timezone};if(typeof next.timezone!=='string'||next.timezone.length>80)throw Error();calendarLinks(next.id,next.timezone);result.calendar=next;}
        catch{throw Error('This backup contains invalid calendar settings. Nothing was imported.');}
      }
    }
    return result;
  }
  function createController({read,save,notify}){
    const $=s=>document.querySelector(s);
    let calendar=read('calendar',null),library=cleanLibrary(read('musicLibrary',[]));
    try{calendar={id:calendarId(calendar.id),timezone:calendar.timezone||'Australia/Sydney'};calendarLinks(calendar.id,calendar.timezone)}catch{calendar=null}
    let radio=[],radioMessage='Choose a mood, or search by station name. Results come from Radio Browser.',radioBusy=false,radioSequence=0,radioController=null,radioServer=RADIO_SERVERS[0];
    let filter='all',query='',active=null,playSequence=0,calendarLoaded=false,calendarMode='AGENDA',selectedAlbum='',queue=[],queueIndex=-1;
    let audio=null,playerCollapsed=false;
    const mediaSession=typeof navigator!=='undefined'?navigator.mediaSession:null;
    function mediaState(state){try{if(mediaSession)mediaSession.playbackState=state}catch{/* Optional on older Safari. */}}
    function mediaHandlers(item=null){
      if(!mediaSession)return;
      for(const action of ['play','pause','stop','previoustrack','nexttrack']){
        try{
          let handler=null;
          if(item&&action==='play')handler=()=>{if(audio)void audio.play().catch(()=>notify('Press Play in Houseboard to resume audio.'))};
          if(item&&action==='pause')handler=()=>audio?.pause();
          if(item&&action==='stop')handler=()=>stopPlayer();
          if(item&&action==='previoustrack'&&queueIndex>0)handler=()=>{void playItem(queue[--queueIndex]).catch(error=>notify(error.message))};
          if(item&&action==='nexttrack'&&queueIndex>=0&&queueIndex<queue.length-1)handler=()=>{void playItem(queue[++queueIndex]).catch(error=>notify(error.message))};
          mediaSession.setActionHandler(action,handler);
        }catch{/* Some browsers expose only a subset of media actions. */}
      }
      try{mediaSession.metadata=item&&typeof MediaMetadata!=='undefined'?new MediaMetadata({title:item.name,artist:item.artist||'Houseboard',album:item.album|| (item.kind==='station'?'Live radio':'')}):null}catch{/* Metadata is optional. */}
    }
    const link=(url,text)=>'<a class="action-link" href="'+escape(url)+'" target="_blank" rel="noopener noreferrer">'+text+'</a>';
    function calendarBody(){
      return '<div id="calendarApp" class="collection-app"><p class="eyebrow">A place for everyone’s plans</p>'+
      (calendar?'<div class="row">'+link(calendarLinks(calendar.id,calendar.timezone).open,'Open Google Calendar')+'<button id="loadCalendar">'+(calendarLoaded?'Refresh calendar':'Show calendar')+'</button><button id="calendarMode">'+(calendarMode==='AGENDA'?'Month view':'Agenda view')+'</button></div><p class="muted">Shared through Google · '+escape(calendar.timezone)+'</p><div id="calendarFrame"></div><details><summary>Add an event or birthday</summary><p>Prepare a draft, then check the selected calendar and press Save in Google. Family members need editing permission to save to this calendar.</p>'+eventForm()+'</details>':'<div class="collection-empty"><span aria-hidden="true">▦</span><h3>Bring the family together</h3><p>Connect a Google Calendar for birthdays, school dates and plans. Invite family to view or edit it in Google Calendar.</p></div>')+
      '<details '+(!calendar?'open':'')+'><summary>'+ (calendar?'Calendar settings & family sharing':'Set up your family calendar')+'</summary><ol><li>On a computer, open Google Calendar. Under Other calendars, choose + → Create new calendar.</li><li>Open its Settings and sharing → Shared with → Add people and groups. Choose “See event details” for viewers, or an editing permission for people adding events. They accept Google’s invitation.</li><li>Under Integrate calendar, copy the Calendar ID and paste it below. Keep your calendar private; there is no need to make family events public.</li></ol><form id="calendarSettings" class="collection-form"><label>Calendar ID or embed URL<input name="calendar" required maxlength="2048" placeholder="…@group.calendar.google.com" value="'+escape(calendar?calendar.id:'')+'"></label><label>Calendar timezone<input name="timezone" required maxlength="80" value="'+escape(calendar?calendar.timezone:Intl.DateTimeFormat().resolvedOptions().timeZone||'Australia/Sydney')+'"></label><div class="row"><button class="primary">Save calendar</button>'+(calendar?'<button type="button" id="forgetCalendar">Disconnect on this device</button>':'')+'</div><p class="collection-error" id="calendarError" role="alert"></p></form>'+link('https://calendar.google.com/calendar/u/0/r/settings/createcalendar','Create a Google Calendar')+' '+link('https://support.google.com/calendar/answer/37082','Google sharing help')+'<p class="muted">The calendar setting is saved on this device. Enter the same ID on each family device. Google controls event sharing and sign-in. If a private calendar cannot load here, open Google Calendar and sign in with an invited account. Never paste a secret iCal URL.</p></details></div>';
    }
    function eventForm(){
      return '<form id="calendarEvent" class="collection-form"><label>Event title<input name="title" required maxlength="160" placeholder="Birthday, family dinner, school concert…"></label><div class="collection-columns"><label>Start date<input name="date" type="date" required></label><label>End date (optional)<input name="endDate" type="date"></label></div><label class="check-label"><input name="allDay" type="checkbox" checked> All day</label><div class="collection-columns" id="eventTimes" hidden><label>Start time<input name="time" type="time" value="09:00"></label><label>End time<input name="endTime" type="time" value="10:00"></label></div><label class="check-label"><input name="yearly" type="checkbox"> Repeat every year (birthdays & anniversaries)</label><label>Location (optional)<input name="location" maxlength="300"></label><label>Details (optional)<textarea name="details" maxlength="2000" rows="2"></textarea></label><button class="primary">Prepare Google Calendar draft</button><p id="eventError" class="collection-error" role="alert"></p><div id="eventDraft" role="status"></div></form>';
    }
    function musicBody(){
      return '<div id="musicApp" class="collection-app"><div class="music-hero"><p class="eyebrow">Soundtrack your home</p><h3>Press play. Stay a while.</h3><p>Live radio, favourite albums and songs in one place.</p></div><div class="row music-tabs" role="group" aria-label="Music library filter">'+[['all','Your library'],['station','Radio'],['album','Albums'],['track','Songs'],['playlist','Playlists']].map(([id,name])=>'<button data-music-filter="'+id+'" aria-pressed="'+(filter===id)+'">'+name+'</button>').join('')+'</div><label class="collection-search">Find in your library<input type="search" id="librarySearch" maxlength="160" placeholder="Song, artist, album or station" value="'+escape(query)+'"></label><p class="muted">Saved on this device · Spotify plays in its own player. Other sources use the audio player.</p><div id="musicLibrary" class="music-cards"></div><details><summary>Add music or a station</summary><form id="musicAdd" class="collection-form"><label>Name<input name="name" required maxlength="120" placeholder="Album, song or station name"></label><label>Spotify link or direct HTTPS audio URL<input name="url" type="url" required maxlength="2048" placeholder="https://open.spotify.com/album/…"></label><div class="collection-columns"><label>Artist (optional)<input name="artist" maxlength="120"></label><label>Album (optional, for your audio tracks)<input name="album" maxlength="120"></label></div><label>Direct audio type<select name="kind"><option value="track">Song / audio file</option><option value="station">Live radio station</option></select></label><button class="primary">Add to library</button><p id="musicError" class="collection-error" role="alert"></p></form><p class="muted">Paste Spotify Share → Copy link for a track, album or playlist. Spotify determines playback, previews and sign-in. Direct audio must be a stream/file you have permission to play, not a station’s website or an M3U/PLS playlist. Internet streams of FM and digital stations work; this device is not an FM/DAB tuner.</p>'+link('https://open.spotify.com/search','Browse Spotify')+'</details><section class="radio-browser" aria-label="Discover radio"><h3>Find your frequency</h3><p>Discover live stations and genre radio from the open Radio Browser directory.</p><form id="radioSearch" class="collection-form"><div class="collection-columns"><label>Station name<input name="name" maxlength="100" placeholder="Search stations…"></label><label>Country<select name="country"><option value="AU">Australia</option><option value="">Worldwide</option><option value="NZ">New Zealand</option><option value="GB">United Kingdom</option><option value="US">United States</option></select></label></div><button>Search radio</button></form><div class="row mood-buttons">'+['Popular','Jazz','Classical','Rock','Chill','Pop'].map(tag=>'<button data-radio-tag="'+tag.toLowerCase()+'">'+tag+'</button>').join('')+'</div><p id="radioStatus" role="status"></p><div id="radioResults" class="music-cards"></div><small>Searching contacts Radio Browser; playing contacts the selected provider. Stations can be unavailable or region restricted. Only secure HTTPS streams are listed. Audio continues while moving between Houseboard apps; background playback depends on your device.</small></section></div>';
    }
    function cards(items,fromRadio=false){
      return items.map((item,index)=>'<article class="music-card"><div class="cover '+(item.kind==='station'?'radio-cover':'')+'" aria-hidden="true">'+(item.kind==='station'?'◉':item.tracks?'▣':musicSource(item.url).type==='spotify'?'♫':'♪')+'</div><div class="music-card-copy"><small>'+escape(item.kind==='station'?'LIVE RADIO':item.tracks?'YOUR AUDIO ALBUM':item.kind.toUpperCase())+'</small><h4>'+escape(item.name)+'</h4><p>'+escape(item.tracks?(item.artist?item.artist+' · ':'')+item.tracks.length+' songs':[item.artist,item.album].filter(Boolean).join(' · ')||'Ready when you are')+'</p></div><div class="row"><button class="primary" data-music-play="'+index+'" data-radio="'+fromRadio+'" aria-label="Play '+escape(item.name)+'">Play</button>'+(fromRadio?'<button data-radio-save="'+index+'" '+(library.some(x=>x.url===item.url)?'disabled':'')+'>'+(library.some(x=>x.url===item.url)?'Saved':'Save')+'</button>':item.tracks?'<button data-music-album="'+index+'" aria-label="Browse '+escape(item.name)+' songs">Browse songs</button>':'<button data-music-remove="'+index+'" aria-label="Remove '+escape(item.name)+' from library">Remove</button>')+'</div></article>').join('');
    }
    function shown(){
      let items=library;
      const groups=albumGroups(library),album=groups.find(item=>item.key===selectedAlbum);
      if(filter==='album')items=album?album.tracks:[...library.filter(item=>item.kind==='album'),...groups];
      else if(filter!=='all')items=library.filter(item=>item.kind===filter||(filter==='track'&&item.kind==='episode'));
      return items.filter(item=>!query||[item.name,item.artist,item.album].join(' ').toLocaleLowerCase().includes(query.toLocaleLowerCase()));
    }
    function refreshLibrary(){const node=$('#musicLibrary');if(node){const album=filter==='album'&&albumGroups(library).find(item=>item.key===selectedAlbum);node.innerHTML=(album?'<div class="album-heading"><button id="backToAlbums">Back to albums</button><h3>'+escape(album.name)+'</h3><p>'+escape(album.artist)+' · '+album.tracks.length+' songs</p></div>':'')+(cards(shown())||'<p class="collection-empty muted">'+(library.length?'No matches. Try another filter or search.':'Your library starts here. Save a radio station below, or add a Spotify album, playlist or song.')+'</p>')}}
    function refreshRadio(){const node=$('#radioResults');if(node)node.innerHTML=cards(radio,true);const status=$('#radioStatus');if(status)status.textContent=radioMessage;const button=$('#radioSearch button');if(button){button.disabled=radioBusy;button.textContent=radioBusy?'Searching…':'Search radio'}}
    function persistLibrary(){const persisted=save('musicLibrary',library);refreshLibrary();refreshRadio();return persisted;}
    function storeItem(item){
      if(library.some(x=>x.url===item.url))throw Error('Already in your library.');
      if(library.length>=200)throw Error('Your library holds up to 200 entries. Remove one before adding another.');
      const clean=cleanLibrary([item])[0];if(!clean)throw Error('Enter a valid music name and link.');library.push(clean);return persistLibrary();
    }
    function renderCalendarFrame(){
      const node=$('#calendarFrame');if(!node||!calendar)return;
      node.innerHTML=calendarLoaded?'<iframe class="calendar-frame" title="Shared family Google Calendar" src="'+escape(calendarLinks(calendar.id,calendar.timezone,calendarMode).embed)+'" loading="lazy" referrerpolicy="no-referrer"></iframe><p class="muted">Can’t see your events? Open Google Calendar above and sign in. Private embeds may be blocked by browser cookie settings.</p>':'<p class="muted">Choose Show calendar to load the view from Google. Events stay in Google Calendar.</p>';
    }
    function refreshCalendar(){const node=$('#calendarApp');if(node){node.outerHTML=calendarBody();mountCalendar()}}
    function mountCalendar(){
      const form=$('#calendarSettings');if(!form)return;
      form.onsubmit=event=>{event.preventDefault();event.stopPropagation();try{const data=new FormData(form),next={id:calendarId(data.get('calendar')),timezone:String(data.get('timezone')).trim()};calendarLinks(next.id,next.timezone);calendar=next;const persisted=save('calendar',calendar);calendarLoaded=false;refreshCalendar();$('#loadCalendar')?.focus();notify(persisted?'Calendar saved on this device.':'Calendar is available for this page only. Browser storage is unavailable.')}catch(error){$('#calendarError').textContent=error.message}};
      const disconnect=$('#forgetCalendar');if(disconnect)disconnect.onclick=()=>{calendar=null;calendarLoaded=false;save('calendar',null);refreshCalendar();notify('Calendar disconnected on this device. Google events and sharing are unchanged.')};
      const load=$('#loadCalendar');if(load)load.onclick=()=>{calendarLoaded=true;renderCalendarFrame();load.textContent='Refresh calendar'};
      const mode=$('#calendarMode');if(mode)mode.onclick=()=>{calendarMode=calendarMode==='AGENDA'?'MONTH':'AGENDA';calendarLoaded=true;renderCalendarFrame();mode.textContent=calendarMode==='AGENDA'?'Month view':'Agenda view'};
      const eventForm=$('#calendarEvent');if(eventForm){
        eventForm.elements.allDay.onchange=()=>{$('#eventTimes').hidden=eventForm.elements.allDay.checked};
        eventForm.oninput=()=>{$('#eventDraft').innerHTML=''};
        eventForm.onsubmit=event=>{event.preventDefault();event.stopPropagation();try{
          const data=new FormData(eventForm),allDay=data.has('allDay');
          const url=eventLink({calendar:calendar.id,timezone:calendar.timezone,title:data.get('title'),date:data.get('date'),endDate:data.get('endDate'),time:allDay?'':data.get('time'),endTime:allDay?'':data.get('endTime'),yearly:data.has('yearly'),details:data.get('details'),location:data.get('location')});
          $('#eventError').textContent='';$('#eventDraft').innerHTML=link(url,'Open draft in Google Calendar')+'<p>Nothing has been saved yet. Review the calendar, date, time and repeat settings in Google, then Save.</p>';
        }catch(error){$('#eventError').textContent=error.message;$('#eventDraft').innerHTML=''}};
      }
      renderCalendarFrame();
    }
    async function searchRadio({name='',tag='',country='AU'}={}){
      const sequence=++radioSequence;if(radioController)radioController.abort();radioController=typeof AbortController!=='undefined'?new AbortController():null;
      radioBusy=true;radio=[];radioMessage='Searching Radio Browser…';refreshRadio();
      const params=new URLSearchParams({limit:'36',hidebroken:'true',order:'clickcount',reverse:'true'});
      if(name)params.set('name',name.slice(0,100));if(tag&&tag!=='popular')params.set('tag',tag);if(country)params.set('countrycode',country);
      try{
        let result,lastError;
        const servers=[...RADIO_SERVERS].sort(()=>Math.random()-.5);
        for(const server of servers){
          if(sequence!==radioSequence)return;
          let timer;
          try{
            const controller=typeof AbortController!=='undefined'?new AbortController():null;
            radioController=controller;
            const timeout=new Promise((resolve,reject)=>{timer=setTimeout(()=>{if(controller)controller.abort();reject(Error('Radio directory timed out.'));},8000)});
            result=await Promise.race([fetch(server+'/json/stations/search?'+params,{signal:controller?controller.signal:undefined,referrerPolicy:'no-referrer'}).then(async response=>{if(!response.ok)throw Error('Radio directory is unavailable.');return stationResults(await response.json())}),timeout]);
            radioServer=server;break;
          }catch(error){lastError=error}finally{clearTimeout(timer)}
        }
        if(sequence!==radioSequence)return;
        if(!result)throw lastError||Error('Radio directory is unavailable.');
        radio=result;radioMessage=radio.length?radio.length+' secure stations · Play to listen, Save to keep.':'No secure streams found. Try Worldwide or another name/mood.';
      }catch{if(sequence===radioSequence)radioMessage='Cannot reach the radio directory. Try again, play a saved station, or add a direct stream link.'}
      finally{if(sequence===radioSequence){radioBusy=false;radioController=null;refreshRadio()}}
    }
    function stopPlayer(clearQueue=true){
      playSequence++;if(audio){audio.pause();audio.removeAttribute('src');audio.load();audio=null;}
      mediaHandlers();mediaState('none');
      const player=$('#musicPlayer');if(player){player.innerHTML='';player.hidden=true;}active=null;if(clearQueue){queue=[];queueIndex=-1;}
    }
    function selectItem(item){
      if(!item)return;
      if(item.tracks){queue=[...item.tracks];queueIndex=0;return playItem(queue[0]);}
      if(item.kind==='track'&&musicSource(item.url).type==='audio'){
        queue=shown().filter(track=>track.kind==='track'&&musicSource(track.url).type==='audio');queueIndex=queue.findIndex(track=>track.url===item.url);
      }else{queue=[];queueIndex=-1;}
      return playItem(item);
    }
    async function playItem(item){
      if(!item)return;const source=musicSource(item.url);stopPlayer(false);active=item;
      const sequence=playSequence,player=$('#musicPlayer');if(!player)return;
      player.hidden=false;
      player.innerHTML='<div class="player-heading"><div><small>'+(source.type==='spotify'?'SPOTIFY':'NOW PLAYING')+'</small><strong>'+escape(item.name)+'</strong></div><div class="row"><button id="collapseMusic" aria-expanded="'+!playerCollapsed+'" aria-controls="musicPlayback">'+(playerCollapsed?'Show player':'Minimise')+'</button><button id="stopMusic" aria-label="Stop and close music player">Stop & close</button></div></div><div id="musicPlayback" '+(playerCollapsed?'hidden':'')+'></div><p id="playbackStatus" role="status"></p>';
      $('#stopMusic').onclick=()=>{stopPlayer();($('#librarySearch')||$('#home'))?.focus();};
      $('#collapseMusic').onclick=()=>{playerCollapsed=!playerCollapsed;$('#musicPlayback').hidden=playerCollapsed;$('#collapseMusic').textContent=playerCollapsed?'Show player':'Minimise';$('#collapseMusic').setAttribute('aria-expanded',String(!playerCollapsed));};
      if(source.type==='spotify'){
        $('#musicPlayback').innerHTML='<iframe class="spotify-frame '+(['album','playlist','artist','show'].includes(source.category)?'expanded':'')+'" title="Spotify player: '+escape(item.name)+'" src="'+escape(source.embed)+'" allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture" loading="lazy" referrerpolicy="no-referrer"></iframe>';
        $('#playbackStatus').innerHTML='Press Play in Spotify. Playback and sign-in are managed by Spotify. '+link(source.url,'Open Spotify');
        return;
      }
      $('#musicPlayback').innerHTML='<audio id="streamAudio" controls preload="none"></audio>'+(queue.length>1?'<div class="row queue-controls"><button id="previousTrack" '+(queueIndex<=0?'disabled':'')+'>Previous song</button><span>Song '+(queueIndex+1)+' of '+queue.length+'</span><button id="nextTrack" '+(queueIndex>=queue.length-1?'disabled':'')+'>Next song</button></div>':'');
      const next=$('#nextTrack'),previous=$('#previousTrack');
      if(next)next.onclick=()=>{if(queueIndex<queue.length-1)void playItem(queue[++queueIndex]).catch(error=>notify(error.message));};
      if(previous)previous.onclick=()=>{if(queueIndex>0)void playItem(queue[--queueIndex]).catch(error=>notify(error.message));};
      audio=$('#streamAudio');audio.src=source.url;
      mediaHandlers(item);
      const element=audio,status=$('#playbackStatus');status.textContent='Connecting…';
      const update=message=>{if(sequence===playSequence&&audio===element)status.textContent=message};
      element.onplaying=()=>{if(sequence!==playSequence)return;mediaState('playing');update(item.kind==='station'?'Live stream · '+(item.artist||'Internet radio'):'Playing · '+(item.artist||item.name));};
      element.onpause=()=>{if(sequence!==playSequence)return;mediaState('paused');update('Paused. Press Play to resume.');};element.onwaiting=()=>update('Buffering…');
      element.onerror=()=>{if(sequence!==playSequence)return;mediaState('paused');update('This source could not play. It may be offline, region restricted or an unsupported format. Try another station or link.');};
      element.onended=()=>{if(sequence!==playSequence||audio!==element)return;if(queueIndex>=0&&queueIndex<queue.length-1)void playItem(queue[++queueIndex]).catch(error=>notify(error.message));else{mediaState('paused');update('Playback finished. Choose another song from your library.');}};
      try{await element.play()}catch{update('Playback did not start. Press Play in the audio controls, or try another source.');}
      if(item.uuid&&sequence===playSequence)void fetch(radioServer+'/json/url/'+item.uuid,{referrerPolicy:'no-referrer'}).catch(()=>{});
    }
    function mountMusic(){
      const root=$('#musicApp');if(!root)return;
      refreshLibrary();refreshRadio();
      const search=$('#librarySearch');search.oninput=()=>{query=search.value;refreshLibrary()};
      root.onclick=event=>{const button=event.target.closest('button');if(!button)return;
        try{
          if(button.dataset.musicFilter){filter=button.dataset.musicFilter;selectedAlbum='';root.querySelectorAll('[data-music-filter]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.musicFilter===filter)));refreshLibrary()}
          if(button.id==='backToAlbums'){selectedAlbum='';refreshLibrary();$('#librarySearch').focus()}
          if('musicAlbum' in button.dataset){const album=shown()[Number(button.dataset.musicAlbum)];if(album&&album.tracks){selectedAlbum=album.key;query='';$('#librarySearch').value='';refreshLibrary();$('#backToAlbums').focus()}}
          if('musicPlay' in button.dataset)void selectItem((button.dataset.radio==='true'?radio:shown())[Number(button.dataset.musicPlay)])?.catch(error=>notify(error.message));
          if('musicRemove' in button.dataset){const item=shown()[Number(button.dataset.musicRemove)];if(item){library=library.filter(x=>x.url!==item.url);persistLibrary();$('#librarySearch').focus();notify('Removed from your device library.')}}
          if('radioSave' in button.dataset){const item=radio[Number(button.dataset.radioSave)];if(item){const persisted=storeItem(item);$('#librarySearch').focus();notify(persisted?'Station saved on this device.':'Station kept for this page only. Browser storage is unavailable.')}}
          if(button.dataset.radioTag)void searchRadio({tag:button.dataset.radioTag,country:$('#radioSearch').elements.country.value});
        }catch(error){notify(error.message)}
      };
      const add=$('#musicAdd');add.onsubmit=event=>{event.preventDefault();event.stopPropagation();try{const data=new FormData(add),source=musicSource(data.get('url'));const name=String(data.get('name')||'').trim();if(!name)throw Error('Enter a name.');const persisted=storeItem({name,url:source.url,kind:source.type==='spotify'?source.category:data.get('kind'),artist:String(data.get('artist')||''),album:String(data.get('album')||'')});add.reset();$('#musicError').textContent='';notify(persisted?'Saved to your device library.':'Kept for this page only. Browser storage is unavailable.')}catch(error){$('#musicError').textContent=error.message}};
      const radioForm=$('#radioSearch');radioForm.onsubmit=event=>{event.preventDefault();event.stopPropagation();const data=new FormData(radioForm);void searchRadio({name:String(data.get('name')||'').trim(),country:String(data.get('country')||'')})};
    }
    return {body:id=>id==='calendar'?calendarBody():musicBody(),mount(){mountCalendar();mountMusic()},stop:stopPlayer,
      backup:()=>({musicLibrary:library.map(item=>({...item})),calendar:calendar?{...calendar}:null}),
      prepareImport(backup){
        const extra=validateBackupExtras(backup),existing=new Set(library.map(item=>item.url));
        const additions=(extra.musicLibrary||[]).filter(item=>!existing.has(item.url));
        if(additions.length+library.length>200)throw Error('Import would exceed 200 music entries. Nothing was imported.');
        return {library:[...library,...additions],calendar:calendar||extra.calendar||null,added:additions.length,calendarKept:Boolean(calendar&&extra.calendar&&calendar.id!==extra.calendar.id)};
      },
      applyImport(plan){library=plan.library;calendar=plan.calendar;save('musicLibrary',library);save('calendar',calendar);calendarLoaded=false;refreshLibrary();refreshRadio();refreshCalendar();return ' '+plan.added+' music entries added.'+(plan.calendarKept?' Your existing calendar connection was kept.':' Calendar settings retained.');},
      reload(key){
      if(key==='houseboard:musicLibrary'){library=cleanLibrary(read('musicLibrary',[]));refreshLibrary();refreshRadio();}
      if(key==='houseboard:calendar'){
        const next=read('calendar',null);try{calendarLinks(next.id,next.timezone);calendar={id:calendarId(next.id),timezone:next.timezone};}catch{calendar=null;}
        calendarLoaded=false;refreshCalendar();
      }
    }};
  }
  return {httpsURL,calendarId,calendarLinks,eventLink,musicSource,cleanLibrary,stationResults,albumGroups,validateBackupExtras,createController};
});
