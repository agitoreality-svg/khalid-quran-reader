// Read with Baba. Only the learner owns the reading record.
window.Reading=(()=>{
// Full printed rows remain available to a human teacher even when the
// original audio inventory is incomplete. Solo lesson availability is unchanged.
const printed=Object.fromEntries(CHAPTERS.flatMap(c=>c.allIslands.flatMap(i=>i.tiles.map(t=>[t.id,t]))))
const box=document.createElement('div')
box.id='reading';document.body.append(box)
const html=escHtml, rand=n=>crypto.getRandomValues(new Uint8Array(n)),
 hex=a=>Array.from(a,x=>x.toString(16).padStart(2,'0')).join(''),
 id=()=>hex(rand(12)), tab=id(), pairKey=()=>'alif.reader.'+profileStore.activeId,
 parentKey='alif.baba.v1', alphabet='23456789ABCDEFGHJKLMNPQRSTUVWXYZ',
 tile=k=>printed[k]||Practice.extra(k),
 msg=(a,b,c='')=>'<button data-do="'+a+'" class="'+c+'">'+b+'</button>',
 minor=(a,b)=>msg(a,b,'minor'), art='<div><img src="'+ART.lantern+'" alt=""></div>',
 shuffle=a=>a.map(v=>[Math.random(),v]).sort((x,y)=>x[0]-y[0]).map(x=>x[1])
// Two-phone pairing is set aside. ?pair in the address brings its buttons back.
const pairing=new URLSearchParams(location.search).has('pair')
let atHome=false
let continueModel,modeled='',role='', local=false, screenData, rec, token='', phase='', timer, last=0, pending, remote='', pin='', expires=0,
 key,topic,clients=[],generation=0,seq=0,seen=0,peer='',release,paused=false,quiet=false,locked=false
function paint(s){box.hidden=false;box.innerHTML='<main>'+s+'</main>';box.scrollTop=0}
function leave(){useWeb=staged=false;disconnect();clearTimeout(timer);stopSpeech();release?.();release=null;local=false;role='';atHome=false;screenData=null;box.hidden=true;Handoff.apply();render();Sync.absorb()}
function home(){
 leave()
 if(location.hash)history.replaceState(null,'',location.pathname+'?read')
 if(state.isTest)return
 if(screen==='verifier'){lockBabaMode();backToKhalid()}
 const r=state.reading
 const retained=Object.values(Practice.memory().oral).filter(m=>m.retained).length
 const ready=Practice.readingList(getChapter(r?.ch||1)).length
 paint(art+'<h2>Read with Baba</h2><small>Alif to Ayah · '+html(state.profileName||'Khalid')+'</small>'+
 '<section><b>Reading aloud · Chapter '+(r?.ch||1)+'</b><p>'+retained+' retained on separate days</p>'+(ready?'<small>'+ready+' Solo items ready to hear</small>':'')+'</section>'+
 (pairing?msg('child',localStorage.getItem(pairKey())?'Read with Baba':'Pair this child’s device')+
 msg('parent','I’m Baba · Open remote','alt')+minor('same','Together on one device'):msg('same','Start with Baba'))+
 minor('solo','Open solo practice')+(localStorage.getItem(pairKey())?(pairing?minor('renew','Get a new code'):'')+minor('reset','Disconnect Baba'):'')+
 (Sync.on?'<small data-sync-note>'+html(Sync.label())+'</small>':''))
 atHome=true
}
function relayAllowed(store){
 const flag=store+'.consent'
 if(localStorage.getItem(flag)==='v2')return true
 if(!confirm('Allow two-device reading? Encrypted card IDs, progress counts and marks travel through public EMQX and HiveMQ relays, with ntfy.sh as an HTTPS backup. They can see IP addresses and traffic timing. No voice, names or full profiles are sent. This choice stays on this browser until you disconnect. Cancel for one-device reading.'))return false
 localStorage.setItem(flag,'v2')
 return true
}
function setup(fresh=false){
 fresh=fresh||newPair;newPair=false
 if(!fresh&&localStorage.getItem(pairKey())){
  if(!confirm('Disconnect this remote? Reading progress stays here.'))return home()
  localStorage.removeItem(pairKey());localStorage.removeItem(pairKey()+'.consent');return home()
 }
 if(!relayAllowed(pairKey()))return home()
 role='child'
 pin=Array.from(rand(16),v=>alphabet[v%32]).join('')
 const qr=qrcode(0,'M');qr.addData(new URL('join.html',location.href).href+'#'+pin);qr.make()
 paint('<h2>Pair Baba’s phone</h2><div>'+qr.createSvgTag(4,4)+'</div><p class="code">'+pin.match(/..../g).join(' ')+'</p><small>Scan with Baba’s camera or read these four groups over the phone. </small><div id="confirm"></div>'+recovery()+minor('home','Cancel'))
 connect(pin,true)
}
function parent(manual=false){
 disconnect();staged=false;screenData=null
 if(!relayAllowed(parentKey)){history.replaceState(null,'',location.pathname+'?read');return home()}
 role='parent'
 const code=location.hash.slice(1)
 if(code)history.replaceState(null,'',location.pathname+'?read')
 const saved=localStorage.getItem(parentKey)
 if(!code&&saved&&!manual)return join(saved)
 paint(art+'<h2>Baba’s remote</h2><small>Enter the four groups shown on the child’s screen.</small><input id="code" placeholder="XXXX XXXX XXXX XXXX" autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false" enterkeyhint="go" aria-label="Pairing code" maxlength="160">'+msg('pair','Connect')+(saved?minor('saved','Use saved connection')+minor('forget','Forget saved connection'):'')+minor('home','Back'))
 box.querySelector('#code').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();action('pair')}}
 if(code){box.querySelector('input').value=code;action('pair')}
}
// Only the two users can read these packets. The relays receive ciphertext.
const enc=new TextEncoder(),dec=new TextDecoder()
let newPair=false
let bridge=null, started=0, activeSecret='', approved='', lastFast=0, useWeb=false,
    pairReply='', handoff=0, retryAt=0, refused=false, webTimer=0, staged=false
const now=()=>performance.now()
function disconnect(){
 generation++
 clearTimeout(webTimer);clearTimeout(handoff);handoff=0
 const old=clients;clients=[]
 if(bridge){bridge.stream.close();bridge=null}
 old.forEach(c=>{try{c.end(true)}catch{}})
 key=null;peer='';pending=null;last=0;seen=expires=0;remote='';locked=false
 started=lastFast=0;approved=pairReply=activeSecret='';refused=false;retryAt=0
}
function status(){
 const el=box.querySelector('#link-status')
 if(!el||local||!started)return
 const age=now()-started
 const live=alive(),connected=clients.some(c=>c.readyForCards)||bridge?.up
 const note=!navigator.onLine?'Offline. Reconnect this phone to the internet.':
  refused&&!live?'Connection unavailable. Try mobile data or another Wi-Fi network.':
  !connected?age>9500?'No connection yet. Try mobile data or another Wi-Fi network.':'Checking the connection…':
  live?expires?(remote||pairReply?'Both phones found · finishing…':'Both phones found'):'Connected':
  expires?role==='parent'?'Online · check for Allow Baba on the child’s screen.':'Online · waiting for Baba to enter the code.':
  'Online · open the other phone and keep both screens awake.'
 el.textContent=note+(expires?' · '+Math.ceil(Math.max(0,expires-now())/1000)+'s':'')
 const fix=box.querySelector('#link-fix')
 if(fix)fix.hidden=age<9000||live
}
function recovery(){
 return '<small id="link-status" role="status">Checking the connection…</small><div id="link-fix" hidden>'+
  '<small>Still waiting? Check that both screens show the same new pairing. Close extra lesson tabs.</small>'+
  minor('retry','Try connection again')+(role==='parent'?minor('manual','Enter a new code'):minor('renew','Get a new code'))+
  minor('same','Together on one device')+'</div>'
}
function webStart(g,t,k){
 if(g!==generation||!key||bridge||!window.EventSource)return
 // Use standard HTTPS only if both direct relay paths have failed to find the other phone.
 const url='https://ntfy.sh/aa'+t.split('/')[1].slice(0,48)
 const stream=new EventSource(url+'/sse')
 const w=bridge={url,stream,up:false,sent:0,signature:null}
 stream.onopen=()=>{
  if(g!==generation||w.up)return
  w.up=true;w.signature=null;status();pulse()
 }
 stream.onerror=()=>{if(g===generation){w.up=false;status()}}
 stream.onmessage=e=>{
  if(g!==generation||e.data.length>22000)return
  try{
   const item=JSON.parse(e.data)
   if(item.event==='message'&&typeof item.message==='string')unpack(g,k,item.message,true)
  }catch{}
 }
}
async function unpack(g,k,data,web){
 if(g!==generation||data.length>16000)return
 let m
 try{
  const bytes=Uint8Array.from(atob(data.toString()),x=>x.charCodeAt(0))
  m=JSON.parse(dec.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.slice(0,12)},k,bytes.slice(12))))
 }catch{return}
 if(g!==generation||m.role!==(role==='parent'?'child':'parent')||m.to&&m.to!==tab||!m.tab||!Number.isSafeInteger(m.seq))return
 if(!!expires!==!!m.pair||expires&&now()>=expires||approved&&approved!==m.tab)return
 if(!web)lastFast=now()
 if(peer!==m.tab){
  if(peer&&now()-last<5000)return
  peer=m.tab;seen=0
 }
 if(m.seq<=seen)return
 seen=m.seq
 const lost=!alive()
 if(web)useWeb=true
 last=now()
 receive(m,lost)
 status()
}
async function connect(secret,pairing=false){
 disconnect()
 activeSecret=secret;started=now()
 const g=generation
 if(pairing)expires=now()+300000
 status()
 try{
  const hash=async x=>new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(x+secret)))
  const k=await crypto.subtle.importKey('raw',await hash('read-key-v1'),'AES-GCM',false,['encrypt','decrypt'])
  const t='alif1/'+hex(await hash('read-topic-v1'))
  if(g!==generation)return
  key=k;topic=t
  const urls=['wss://broker.emqx.io:8084/mqtt','wss://broker.hivemq.com:8884/mqtt']
  for(const url of urls){
   try{
    const c=mqtt.connect(url,{clientId:'ar'+hex(rand(9)),connectTimeout:7000,reconnectPeriod:3900,queueQoSZero:false,keepalive:20,resubscribe:false})
    clients.push(c)
    const down=()=>{c.readyForCards=false;if(g===generation)status()}
    c.on('error',down);c.on('close',down)
    c.on('connect',()=>c.subscribe(t,(err,grants)=>{
     if(g!==generation||err||grants?.[0]?.qos===128)return
     c.readyForCards=true;status();pulse()
    }))
    c.on('message',(_,data)=>unpack(g,k,data,false))
   }catch{}
  }
  webTimer=setTimeout(()=>{if(!alive()||useWeb)webStart(g,t,k)},useWeb?0:3800)
 }catch{
  if(g===generation){disconnect();paint('<h2>Open in your browser</h2><p>Use this lesson in Chrome or Safari over HTTPS for a private connection.</p>'+minor('home','Back'))}
 }
}
async function send(payload){
 if(!key)return
 const w=bridge, at=now(), f=clients.filter(c=>c.connected&&c.readyForCards)
 const signature=JSON.stringify(payload)
 // Deliver changed prompts immediately. On HTTPS, repeat only unacknowledged actions
 // or an infrequent keep-alive. Suppress background traffic when MQTT is healthy.
 const repeat=payload.cmd||payload.offer?4600:!last?6500:20000
 const viaWeb=w?.up&&at>retryAt&&(!lastFast||at-lastFast>5500)&&
   (signature!==w.signature||at-w.sent>repeat)
 if(!f.length&&!viaWeb)return
 if(viaWeb){w.signature=signature;w.sent=at}
 const g=generation,iv=rand(12),raw=enc.encode(JSON.stringify({...payload,role,tab,at:Date.now(),seq:++seq}))
 const data=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,raw)
 if(g!==generation)return
 const packet=btoa(String.fromCharCode(...iv,...new Uint8Array(data)))
 f.forEach(c=>{if(c.connected)c.publish(topic,packet)})
 if(viaWeb)try{
  const res=await fetch(w.url,{method:'POST',headers:{'X-Cache':'no','X-Firebase':'no'},body:packet,referrerPolicy:'no-referrer',credentials:'omit',cache:'no-store'})
  if(!res.ok&&g===generation){refused=true;retryAt=now()+(res.status===429?30000:4000);w.signature=null;status()}
 }catch{if(g===generation){refused=true;retryAt=now()+4000;w.signature=null;status()}}
}
const alive=()=>local||!!last&&now()-last<(useWeb&&(!lastFast||now()-lastFast>5500)?48000:8000)
function pulse(){
 if(!key)return
 if(expires){
  if(now()>expires){
   disconnect();paint('<h2>Code expired</h2>'+msg(role==='child'?'renew':'manual',role==='child'?'Get a new code':'Enter a new code')+minor('home','Home'));return
  }
  send({pair:true,offer:role==='child'?remote:'',accepted:!!pairReply,to:approved})
 }else if(role==='child')send({data:screenData,to:peer})
 else send({cmd:pending,to:peer})
}
function receive(m,lost){
 if(expires){
  if(role==='child'){
   if(remote&&m.accepted&&m.tab===approved){
    // Commit the new pairing only when the remote has received its key.
    localStorage.setItem(pairKey(),remote)
    clearTimeout(handoff)
    disconnect();child(false);return
   }
   const el=box.querySelector('#confirm')
   if(!remote&&el&&el.dataset.peer!==m.tab){
    el.dataset.peer=m.tab
    el.innerHTML=msg('approve','Allow Baba · '+html(m.tab.slice(-4).toUpperCase()))
    el.scrollIntoView({block:'nearest'})
   }
  }else if(/^[0-9a-f]{64}$/.test(m.offer)&&!pairReply){
   approved=m.tab;pairReply=m.offer
   pulse()
   const g=generation
   // Retransmit if an approval packet was lost. The peer ignores duplicate commands.
   setTimeout(()=>{if(g===generation&&pairReply){if(bridge)bridge.signature=null;pulse()}},950)
   handoff=setTimeout(()=>{
    if(g!==generation)return
    staged=true
    join(pairReply)
   },useWeb?2400:1700)
  }
  if(lost)pulse()
  return
 }
 if(role==='parent'){
  if(!m.data)return
  if(staged){localStorage.setItem(parentKey,activeSecret);staged=false}
  if(pending&&pending.token!==m.data.token)pending=null
  if(lost||screenData?.token!==m.data.token){screenData=m.data;draw()}
 }else{
  if(lost){draw();pulse()}
  if(m.cmd?.token===token&&m.to===tab)control(m.cmd.a)
 }
}
setInterval(()=>{
 if(!key)return
 if(!alive()&&now()-started>4000&&!bridge)webStart(generation,topic,key)
 pulse()
 if(!local&&role&&!expires&&last&&!alive()&&!box.querySelector('#lost')){pending=null;draw()}
 status()
},1250)
function join(secret){
 paint('<h2>Connecting…</h2><small>Keep Read with Baba open on both phones.</small>'+recovery()+minor('manual','Enter a new code')+minor('home','Back'))
 connect(secret)
}

function child(same){
 if(!same&&!relayAllowed(pairKey()))return home()
 modeled=''
 if(state.isTest){alert('Leave the test profile before reading.');return home()}
 const generationAtRequest=generation
 const run=()=>{
  if(!saveState())return
  const current=JSON.parse(localStorage.getItem(PROFILES_KEY)||'{}').profiles?.[profileStore.activeId]
  if(current?.reading)state.reading=current.reading
  if(current?.practice)state.practice=current.practice
  role='child';local=same;rec=state.reading||={v:1,ch:1,cards:{},gates:[],passed:{},round:0,days:0,unseenShown:{}}
  paused=false;quiet=false
  if(!same)connect(localStorage.getItem(pairKey()))
  show('ready')
 }
 if(navigator.locks)navigator.locks.request('alif-child',{ifAvailable:true},lock=>{
  if(generationAtRequest!==generation)return
  if(!lock){alert('Close the other reading tab first.');return home()}
  run();return new Promise(r=>release=r)
 })
 else run()
}
function save(){
 if(saveState())return true
 locked=true;clearTimeout(timer);stopSpeech()
 return false
}
const done=m=>m.score>=.95&&m.cleanFinalHits>=2
function card(k){return rec.cards[k]||={score:0,cleanFinalHits:0,mistakes:0,last:-10}}
const all=ch=>ch.islands.flatMap(i=>i.tiles)
// A check is learner-owned and resumable like a lesson. Do not overwrite a paused lesson.
function shortCheck(){
 if(rec.gate||rec.current||rec.run)return
 const keys=Practice.readingList(getChapter(rec.ch))
 if(!keys.length)return
 const order=rec.ch===1&&keys.length>=2?Practice.fresh(1,1,keys):[]
 const complete=getChapter(rec.ch).allIslands.every(i=>i.tiles.every(t=>rec.cards[t.id]?.introduced))
 const fresh=complete&&rec.ch>1?Practice.fresh(rec.ch,1):order
 const queue=shuffle(keys).concat(fresh.map(t=>t.id))
 rec.run={day:todayIso(),warm:[],miss:{},good:[],beads:0,quick:queue,n:queue.length}
 next()
}
function begin(){
 // A completed check starts the new material immediately. Keep scheduled warmups for the next session.
 const advance=!rec.run&&rec.summary?.gate?.pass&&rec.summary.gate.ch+1===rec.ch&&rec.summary.gate.at===rec.round
 if(rec.gate){
  // The saved queue is authoritative, including after a reload during feedback.
  rec.run||={day:todayIso(),warm:[],miss:{},good:[],beads:0}
  if(!rec.gate.queue.length)return endCheck(rec.gate)
  rec.current=rec.gate.queue[0]
  return next()
 }
 if(!rec.run||(!rec.run.quick&&!rec.gate&&!rec.current&&rec.run.day!==todayIso())){
  const history=Practice.memory().oral
  const due=Object.keys(history).filter(k=>printed[k]?.chapterId<=rec.ch&&history[k].due<=Practice.day())
    .sort((a,b)=>history[a].due-history[b].due)
  const previous=shuffle(Object.keys(rec.cards).filter(k=>printed[k]?.chapterId<=rec.ch&&card(k).tried&&card(k).day!==todayIso()))
  const warm=Array.from(new Set([...due,...previous])).slice(0,4)
  rec.run={day:todayIso(),warm:advance?[]:warm,miss:{},good:[],beads:0}
 }
 next()
}
function gate(ch){
 // Use the original quiz sampler with an isolated oral state.
 const original=ch.islands,waiting=ch.waiting
 const prior=state,oldModal=modal,oldSave=saveState,oldRender=render
 try{
  state={...prior,samplingOral:true,tileMastery:structuredClone(rec.cards),pairEma:{},unseenShown:rec.unseenShown,earOn:false}
  saveState=()=>{};render=()=>{}
  ch.islands=ch.allIslands;ch.waiting=0
  openCheckpoint(ch.id)
  rec.gate={queue:[...shuffle(modal.tiles),...modal.unseenTiles].map(t=>t.id),bad:[],n:modal.tiles.length+modal.unseenTiles.length}
 }finally{ch.islands=original;ch.waiting=waiting;state=prior;modal=oldModal;saveState=oldSave;render=oldRender}
}
function next(){
 const ch=getChapter(rec.ch),r=rec.run
 if(rec.current&&tile(rec.current))return present(rec.current)
 if(r.quick)return r.quick.length?present(r.quick[0]):finish('Listening check complete')
 if(r.beads>=10&&!rec.gate)return finish('Great work!')
 if(rec.gate)return present(rec.gate.queue[0])
 if(r.warm.length)return present(r.warm.shift())
 const island=ch.allIslands.find(i=>i.tiles.some(t=>!done(card(t.id))))
 if(ch.waiting&&!rec.human?.[rec.ch]&&(!island||!ch.islands.includes(island)))return show('permission')
 const older=Object.keys(rec.cards).filter(k=>card(k).tried&&(card(k).last??-10)<=rec.round-1&&(!island||!island.tiles.some(t=>t.id===k))&&!(r.miss[k]>=2))
 const review=shuffle(older).sort((a,b)=>Number(done(card(a)))-Number(done(card(b)))||card(a).last-card(b).last)
 if(!island){
  if(rec.passed[ch.id]){
   if(review.length)return present(review[0])
   return finish('Review complete')
  }
  gate(ch);return next()
 }
 const ids=island.tiles.map(t=>t.id)
 let n=Math.min(2,ids.length)
 while(n<ids.length&&(card(ids[n]).introduced||ids.slice(0,n).every(k=>card(k).score>=.5)))n++
 const group=ids.slice(0,n),fresh=group.filter(k=>!card(k).introduced)
 if(fresh.length){
  
  return teach(fresh)
 }
 const weak=group.filter(k=>!done(card(k))&&!(r.miss[k]>=2))
 if(!weak.length)return finish('Good practice!')
 if(rec.round&&rec.round%4===0&&review.length&&!weak.some(k=>card(k).score<.35))return present(review[0])
 const ready=shuffle(weak).filter(k=>k!==rec.last&&(card(k).last??-10)<=rec.round-1)
 const pick=ready.filter(k=>k!==modeled).sort((a,b)=>card(a).score-card(b).score||card(a).last-card(b).last)[0]||
  shuffle(group).find(k=>k!==modeled&&k!==rec.last&&!(r.miss[k]>=2)&&(card(k).last??-10)<=rec.round-1)||review[0]||ready[0]
 if(!pick)return finish('Good practice!')
 present(pick)
}
function present(k){
 if(!tile(k))return finish('Let’s try a new card')
 if(rec.current!==k)rec.echo=modeled===k
 modeled='';rec.current=k;Practice.expose(tile(k));show('read',k)
 sound('soft')
}
function teach(ids){
 const k=ids.shift();card(k).introduced=true;modeled=k;Practice.expose(tile(k));show('learn',k)
 const ticket=token
 const after=()=>{if(token!==ticket)return;timer=setTimeout(()=>{if(ticket===token)ids.length?teach(ids):next()},900)}
 if(quiet||!clipSourceExists(k))continueModel=after
 else try{playClip(k,after)}catch{quiet=true;continueModel=after;showManual()}

}
function showManual(){
 screenData.quiet=true;draw();pulse()
}
function endCheck(g){
 const ch=getChapter(rec.ch),pass=g.bad.length===0
 const missed=g.bad.filter(k=>!printed[k])
 const pairs=missed.filter(k=>tile(k)?.order)
 const repairs=pairs.flatMap(k=>k.split('_').slice(1).map(n=>all(ch)[Number(n)]?.id).filter(Boolean))
 const words=missed.filter(k=>!pairs.includes(k))
 const targets=[...new Set([...g.bad.filter(k=>printed[k]),...repairs,...(words.length?Practice.repairFor(ch,words):[])])]
 rec.gates.push({at:rec.round,ch:rec.ch,day:todayIso(),n:g.n,right:g.n-g.bad.length,pass})
 rec.gate=null;rec.current=null
 if(pass){
  rec.passed[ch.id]=true
  rec.ch=nextChapterId(ch.id)||ch.id
  rec.revisit=null
  if(Practice.memory().recheck[ch.id]){
   delete Practice.memory().recheck[ch.id];delete state.boosters[ch.id]
   state.passed[ch.id]=true
  }
 }else{
  for(const x of targets)Object.assign(card(x),{score:.2,cleanFinalHits:0,last:rec.round-1})
  rec.revisit={chapter:ch.id,missed,targets}
 }
 return finish(pass?'Chapter passed!':'Let’s practice again')
}
function sound(kind){
 if(!quiet)try{playChime(kind)}catch{}
}
function mark(ok,help=false){
 const k=rec.current,r=rec.run,g=rec.gate,m=g||!printed[k]?null:card(k)
 rec.current=null;rec.last=k;rec.round++
 const special=!printed[k]
 const echo=ok&&!!rec.echo
 rec.echo=false
 Practice.adult(tile(k),ok,g?'reading gate':r.quick?'quick check':'reading',help||echo,special,rec.ch)
 if(r.quick)r.quick.shift()
 if(g){
  g.queue.shift();if(!ok)g.bad.push(k)
  if(!g.queue.length)return endCheck(g)
  // Two-letter prompts have no model recording. Commit the next prompt directly.
  if(special&&ok){
   next()
   if(local&&phase==='read'){
    const buttons=box.querySelectorAll('[data-do=ok],[data-do=miss]')
    buttons.forEach(b=>b.disabled=true)
    setTimeout(()=>buttons.forEach(b=>b.disabled=false),360)
   }
   return
  }
 }else if(special){
  if(ok){r.beads++;r.good.push(k)}
  else r.miss[k]=1
 }else{
  if(r.quick)m.introduced=true
  m.last=rec.round;m.day=todayIso();m.tried=Date.now()
  if(echo){
   r.beads++
  }else if(ok){
   m.score=Math.min(1,+(m.score+.22).toFixed(2));m.cleanFinalHits=Math.min(2,m.cleanFinalHits+1)
   r.beads++;if(!r.good.includes(k))r.good.push(k)
  }else{
   const floor=done(m)?.55:.2
   if(!help)m.score=Math.min(m.score,Math.max(floor,+(m.score-(done(m)?.18:.22)).toFixed(2)))
   m.cleanFinalHits=0;m.mistakes++;r.miss[k]=(r.miss[k]||0)+1
  }
 }
 show(ok?'yes':'echo',k)
 const ticket=token
 const after=()=>{if(token===ticket)timer=setTimeout(()=>{if(token===ticket)next()},ok?650:2050)}
 if(ok){after();sound('star')}
 else if(special)continueModel=()=>{if(ticket===token)next()}
 else if(quiet||!clipSourceExists(quizAudioKey(k)))continueModel=after
 else try{playClip(quizAudioKey(k),after)}catch{quiet=true;continueModel=after;showManual()}
}
function finish(title){
 const r=rec.run
 rec.summary={title,good:r.good.length,gate:rec.gates.at(-1)?.at===rec.round?rec.gates.at(-1):null,again:(rec.revisit?.targets||Object.keys(r.miss)).filter(k=>!printed[k]||!done(card(k))).slice(0,6)}
 rec.sessions=(rec.sessions||0)+1;rec.run=null;rec.last=null
 show('end');sound('win');Sync.flush()
}
function show(p,k){
 continueModel=null;
 phase=p;token=id();rec.turn=token
 const ch=getChapter(rec.ch)
 screenData={token,p,k,ch:rec.ch,quick:rec.run?.quick?.length||0,
  offered:!rec.current&&!rec.run&&!rec.gate?Practice.readingList(ch).length:0,
  retained:Object.values(Practice.memory().oral).filter(m=>m.retained).length,lesson:ch.allIslands.findIndex(i=>i.tiles.some(t=>t.id===k))+1,
  beads:rec.run?.beads||0,gate:rec.gate?.queue.length,summary:p==='end'?rec.summary:null,quiet,mastered:Object.values(rec.cards).filter(done).length}
 if(!save()){token='';return}
 draw();pulse()
}
function control(a){
 if(!alive()||locked)return
 if(a==='short'&&['ready','end'].includes(phase))return shortCheck()
 if(a==='allow'&&phase==='permission'){(rec.human||={})[rec.ch]=true;next();return}
 if(a==='modeled'&&continueModel&&['echo','learn'].includes(phase)){
  const run=continueModel;continueModel=null;run();return
 }
 if(a==='start'&&['ready','end','pause'].includes(phase))begin()
 else if(a==='pause'){clearTimeout(timer);stopSpeech();show('pause')}
 else if(a==='quiet'){quiet=!quiet;show(phase,screenData.k)}
 else if(a==='end'){clearTimeout(timer);stopSpeech();show('ready')}
 else if(phase==='read'){
  if(a==='again')present(rec.current)
  if(['ok','miss','help'].includes(a))mark(a==='ok',a==='help')
 }
}
function draw(){
 if(!screenData)return
 const {p,k,ch,lesson,beads,gate,summary}=screenData,t=k&&tile(k),adult=local||role==='parent'
 const top='<header>'+minor('home','‹ Home')+'<span>'+(local?'Together':alive()?'● Connected':'Connecting…')+'</span> Chapter '+ch+'</header>'
 if(!alive())return paint(top+art+'<h2 id="lost">'+(last?'Reconnecting…':'Waiting for Baba…')+'</h2><small>Keep both screens open. Marking resumes when both are connected.</small>'+recovery()+minor('home','Back'))
 let s=top
 if(p==='permission'){
  s+='<h2>Learn with Baba</h2>'+(adult?'<p>Some teacher clips in this chapter are missing. Will you read those examples aloud?</p>'+msg('allow','I’ll teach those cards'):'<p>Waiting for Baba…</p>')
 }else if(['ready','pause'].includes(p)){
  s+=art+'<h2>'+(p==='pause'?'Reading paused':'Read with Baba')+'</h2><small>'+html(getChapter(ch).enTitle||'')+' · '+screenData.retained+' retained</small>'
  if(adult&&local)s+=Handoff.brief()
  if(adult&&screenData.offered)s+=msg('short','Hear Solo practice','alt')
  s+=adult?msg('start',p==='pause'?'Continue':'Start reading')+minor('quiet',screenData.quiet?'Teacher sound off · Enable':'Teacher sound on · Mute'):'<p>Baba will start the lesson.</p>'
 }else if(p==='end'){
  s+=art+'<h2>'+html(summary.title)+'</h2>'
  if(adult)s+='<section>'+(summary.gate?summary.gate.right+' of '+summary.gate.n+' correct':summary.good+' read independently')+(summary.again.length?'<p>Revisit</p><div class="arabic-display" dir="rtl">'+summary.again.map(x=>html(tile(x).ar)).join(' · ')+'</div>':'')+'</section>'+msg('start',summary.gate?.pass&&summary.gate.ch<ch?'Start Chapter '+ch+' · '+html(getChapter(ch).enTitle):summary.gate&&!summary.gate.pass?'Practice missed cards':'Keep reading')+minor('end','Finish')
  else s+='<p>أَحْسَنْتَ</p>'
  if(local)s+='<small id="local-save" role="status">Saved on this device · '+rec.round+' reading turns</small>'+(Sync.on?'<small data-sync-note>'+html(Sync.label())+'</small>':'')+minor('backup','Save backup file')
 }else{
  s+=screenData.quick?'<b>Listening check · '+screenData.quick+' left</b>':gate?'<b>Chapter check · '+gate+' left</b>':'<div class="dots">'+'●'.repeat(beads)+'○'.repeat(10-beads)+'</div>'
  const size=t.ar.length<5?'min(34vw,145px)':t.ar.length<15?'min(17vw,78px)':t.ar.length<45?'min(10vw,46px)':'min(7vw,34px)'
  s+='<section><small>'+(lesson?'Lesson '+lesson+' · ':'')+({learn:'Listen and repeat',read:'Read aloud',yes:'Beautiful!',echo:'Once more'}[p])+'</small><div dir="rtl" class="arabic-display letter" style="font-size:'+size+'">'+html(t.ar)+'</div>'+
  (role==='parent'&&t.tts&&t.tts!==t.ar?'<small>Expected · '+html(t.tts)+'</small>':'')+'</section>'
  if(adult&&t.order&&gate&&p==='read')s+='<b>'+(gate===1?'Last pair':'Letter pair · '+gate+' left')+'</b>'
  if(adult&&!printed[k])s+='<small>'+html(t.tip||'Listen to the whole word.')+'</small>'
  if(p==='read'){
   if(adult)s+=msg('ok','✓  Got it')+msg('miss','↻  Needs practice','alt')+minor('again','Didn’t hear')
   else if(!gate)s+=minor('help','🔊  Help me')
  }else s+='<p class="glow">'+(p==='yes'?'✦':'♪')+'</p>'
  if(adult&&['learn','echo'].includes(p)&&(!printed[k]||screenData.quiet||!clipSourceExists(p==='learn'?k:quizAudioKey(k))))s+=msg('modeled','I read it · Continue')
  s+=minor('pause','Pause')
 }
 paint(s)
 if(pending)box.querySelectorAll('button:not([data-do=home])').forEach(b=>b.disabled=true)
}
function action(a){
 if(a==='backup'&&local&&phase==='end'){
  const label=box.querySelector('#local-save')
  try{ProgressSafe.download();noteBackupMade();label.textContent='Check Files or Downloads for your backup.'}
  catch{label.textContent='Try Copy backup in the Baba console.'}
  return
 }
 if(a==='home')return home()
 if(a==='solo')return leave()
 if(a==='parent')return parent()
 if(a==='saved')return join(localStorage.getItem(parentKey))
 if(a==='manual')return parent(true)
 if(a==='renew'){leave();newPair=true;openAdultGate('pairRead');return}
 if(a==='retry'){
  if(expires){
   if(remote||pairReply)return role==='parent'?parent(true):setup(true)
   if(bridge)bridge.signature=null
   wake();return connect(activeSecret,true)
  }
  if(role==='parent')return join(activeSecret)
  const secret=activeSecret
  disconnect();draw();return connect(secret)
 }
 if(a==='forget'){localStorage.removeItem(parentKey);localStorage.removeItem(parentKey+'.consent');return home()}
 if(a==='same'){leave();openAdultGate('readTogether');return}
 if(a==='child'&&localStorage.getItem(pairKey()))return child(false)
 if(a==='child'||a==='reset'){newPair=false;leave();openAdultGate('pairRead');return}
 if(a==='pair'){
  const code=box.querySelector('input').value.split('#').pop().toUpperCase().replace(/[-\s\u200b-\u200f]/g,'')
  if(code.length!==16||[...code].some(c=>!alphabet.includes(c)))return alert('Check the four groups.')
  paint('<h2>Confirm on the child’s device</h2><p class="code">'+tab.slice(-4).toUpperCase()+'</p><small>Tap Allow Baba on the child’s phone only if these characters match.</small>'+recovery()+minor('home','Cancel'))
  return connect(code,true)
 }
 if(a==='approve'&&!alive()){
  const el=box.querySelector('#confirm')
  if(el){el.dataset.peer='';el.textContent='Waiting for Baba to reconnect…'}
  wake();return
 }
 if(a==='approve'&&!remote&&alive()){
  if(!peer||box.querySelector('#confirm')?.dataset.peer!==peer)return
  approved=peer;remote=hex(rand(32))
  paint('<h2>Pairing…</h2>'+recovery()+minor('home','Cancel'));pulse()
  handoff=setTimeout(()=>{if(remote&&expires){
   paint('<h2>Waiting for confirmation</h2><p>Use the updated Read with Baba link on both devices. No progress has changed.</p>'+msg('renew','Get a new code')+minor('home','Back'))
  }},16000);return
 }
 if(role==='parent'){
  if(pending||!alive())return
  pending={token:screenData.token,a};pulse();draw()
 }else control(a)
}
box.onclick=e=>{
 const b=e.target.closest('button')
 if(!b||b.disabled)return
 // FaceTime may interrupt the audio session. Marking never requires a working audio device.
 if(role!=='parent'&&!['parent','pair'].includes(b.dataset.do))try{getCtx()}catch{}
 action(b.dataset.do)
}
window.addEventListener('pagehide',()=>{clearTimeout(timer);disconnect();release?.();release=null})
function wake(){
 if(!key||local||document.hidden)return
 clients.forEach(c=>{if(!c.connected&&!c.disconnecting)try{c.reconnect()}catch{}})
 if(bridge)bridge.signature=null
 pulse();status()
}
window.addEventListener('online',wake)
document.addEventListener('visibilitychange',wake)
window.addEventListener('pageshow',e=>{if(e.persisted)home()})
if(new URLSearchParams(location.search).has('read')){
 document.querySelector('[rel="manifest"]').href='reading.webmanifest'
 if(location.hash||new URLSearchParams(location.search).has('baba')){
  if(localStorage.getItem(parentKey+'.consent')!=='v2'){
   paint(art+'<h2>Connect to the child’s phone</h2><p>Check that both phones are ready before you connect.</p>'+msg('manual','Open Baba’s remote')+minor('home','Back'))
  }else parent(true)
 }else home()
}else box.hidden=true
return {home,setup,together:()=>child(true),refresh:()=>{if(atHome)home()},get busy(){return role!==''}}
})()
