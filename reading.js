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
let continueModel,modeled='',role='', local=false, screenData, rec, token='', phase='', timer, last=0, pending, remote='', pin='', expires=0,
 key,topic,clients=[],generation=0,seq=0,seen=0,peer='',release,paused=false,quiet=false,locked=false
function paint(s){box.hidden=false;box.innerHTML='<main>'+s+'</main>';box.scrollTop=0}
function leave(){disconnect();clearTimeout(timer);stopSpeech();release?.();release=null;local=false;role='';screenData=null;box.hidden=true;render()}
function home(){
 leave()
 if(state.isTest)return
 if(screen==='verifier'){lockBabaMode();backToKhalid()}
 const r=state.reading
 const retained=Object.values(Practice.memory().oral).filter(m=>m.retained).length
 const ready=Practice.readingList(getChapter(r?.ch||1)).length
 paint(art+'<h2>Read with Baba</h2><small>Alif to Ayah · '+html(state.profileName||'Khalid')+'</small>'+
 '<section><b>Reading aloud · Chapter '+(r?.ch||1)+'</b><p>'+retained+' retained on separate days</p>'+(ready?'<small>'+ready+' Solo items ready to hear</small>':'')+'</section>'+
 msg('child',localStorage.getItem(pairKey())?'Read with Baba':'Pair this child’s device')+
 msg('parent','I’m Baba · Open remote','alt')+minor('same','Together on one device')+
 minor('solo','Open solo practice')+(localStorage.getItem(pairKey())?minor('reset','Change or disconnect Baba'):''))
}
function relayAllowed(store){
 const flag=store+'.consent'
 if(localStorage.getItem(flag)==='yes')return true
 if(!confirm('Allow two-device reading? Encrypted card IDs, progress counts and marks travel through public EMQX and HiveMQ relays. They can see IP addresses and traffic timing. No voice, names or full profiles are sent. This choice stays on this browser until you disconnect. Cancel for one-device reading.'))return false
 localStorage.setItem(flag,'yes')
 return true
}
function setup(){
 if(localStorage.getItem(pairKey())){
  if(!confirm('Disconnect this remote? Reading progress stays here.'))return home()
  localStorage.removeItem(pairKey());localStorage.removeItem(pairKey()+'.consent');return home()
 }
 if(!relayAllowed(pairKey()))return home()
 role='child'
 pin=Array.from(rand(16),v=>alphabet[v%32]).join('')
 const qr=qrcode(0,'M');qr.addData(new URL('read.html',location.href).href+'#'+pin);qr.make()
 paint('<h2>Pair Baba’s phone</h2><div>'+qr.createSvgTag(4,4)+'</div><p class="code">'+pin.match(/..../g).join(' ')+'</p><small>Scan with Baba’s camera or read these four groups over the phone. Private for 5 minutes.</small><div id="confirm">Waiting for Baba…</div>'+minor('home','Cancel'))
 connect(pin,true)
}
function parent(){
 if(!relayAllowed(parentKey)){history.replaceState(null,'',location.pathname);return home()}
 role='parent'
 const code=location.hash.slice(1)
 if(code)history.replaceState(null,'',location.pathname)
 const saved=localStorage.getItem(parentKey)
 if(!code&&saved)return join(saved)
 paint(art+'<h2>Baba’s remote</h2><small>Enter the four groups shown on the child’s screen.</small><input id="code" placeholder="XXXX XXXX XXXX XXXX" autocomplete="off" maxlength="22">'+msg('pair','Connect')+minor('home','Back'))
 if(code){box.querySelector('input').value=code;action('pair')}
}
// Encrypted topic, independent IV per message. Repeated snapshots tolerate packet loss.
// Pairing exchanges a fresh persistent key, never used as a topic or stored in a backup.
const enc=new TextEncoder(),dec=new TextDecoder()
function disconnect(){
 // Sequence numbers stay monotonic across trips home while the other phone stays open.
 generation++;clients.forEach(c=>c.end(true));clients=[];key=null;peer='';pending=null;last=0;seen=expires=0;remote='';locked=false
}
async function connect(secret,pairing=false){
 disconnect()
 const g=generation
 if(pairing)expires=Date.now()+300000
 const hash=async x=>new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(x+secret)))
 const k=await crypto.subtle.importKey('raw',await hash('read-key-v1'), 'AES-GCM',false,['encrypt','decrypt'])
 const t='alif1/'+hex(await hash('read-topic-v1'))
 if(g!==generation)return
 key=k;topic=t
 const urls=['wss://broker.emqx.io:8084/mqtt','wss://broker.hivemq.com:8884/mqtt']
 for(const url of urls){
  const c=mqtt.connect(url,{clientId:'ar'+hex(rand(9)),connectTimeout:8500,reconnectPeriod:4500,queueQoSZero:false,keepalive:20})
  clients.push(c);c.on('error',()=>{})
  c.on('connect',()=>c.subscribe(t,()=>pulse()))
  c.on('message',async(_,data)=>{
   if(g!==generation||data.length>16000)return
   try{
    const bytes=Uint8Array.from(atob(data.toString()),x=>x.charCodeAt(0))
    const m=JSON.parse(dec.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.slice(0,12)},k,bytes.slice(12))))
    if(g!==generation||m.role===role||m.to&&m.to!==tab||Math.abs(Date.now()-m.at)>90000)return
    if(peer!==m.tab){if(peer&&Date.now()-last<5500)return;peer=m.tab;seen=0}
    if(m.seq<=seen)return
    seen=m.seq
    const lost=!alive();last=Date.now()
    receive(m,lost)
   }catch(e){if(e instanceof TypeError)console.warn(e)}
  })
 }
}
async function send(payload){
 if(!key||!clients.some(c=>c.connected))return
 const g=generation,iv=rand(12), raw=enc.encode(JSON.stringify({...payload,role,tab,at:Date.now(),seq:++seq}))
 const data=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,raw)
 if(g!==generation)return
 const packet=btoa(String.fromCharCode(...iv,...new Uint8Array(data)))
 clients.forEach(c=>{if(c.connected)c.publish(topic,packet)})
}
const alive=()=>local||Date.now()-last<6000
function pulse(){
 if(!key)return
 if(expires){
  if(Date.now()>expires){disconnect();paint('<h2>Code expired</h2>'+msg('home','Start again'));return}
  send({pair:true,offer:role==='child'?remote:'',to:remote?peer:''})
 }else if(role==='child')send({data:screenData,to:peer})
 else send({cmd:pending,to:peer})
}
function receive(m,lost){
 if(expires){
  if(!m.pair)return
  if(role==='child'){
   if(!remote&&box.querySelector('#confirm').dataset.peer!==m.tab){const el=box.querySelector('#confirm');el.dataset.peer=m.tab;el.innerHTML=msg('approve','Allow Baba · '+m.tab.slice(-4))}
  }else if(m.offer){
   localStorage.setItem(parentKey,m.offer);join(m.offer)
  }
  return
 }
 if(m.pair)return
 if(role==='parent'){
  if(!m.data)return
  if(pending&&pending.token!==m.data.token)pending=null
  if(lost||screenData?.token!==m.data.token){screenData=m.data;draw()}
 }else{
  if(lost){draw();pulse()}
  if(m.cmd?.token===token&&m.to===tab)control(m.cmd.a)
 }
}
setInterval(()=>{
 pulse()
 if(!local&&role&&!expires&&last&&!alive()&&!box.querySelector('#lost')){pending=null;draw()}
},1300)
function join(secret){
 paint('<h2>Connecting…</h2><small>Open Read with Baba on both phones. Keep the app in front.</small>'+minor('home','Back')+(role==='parent'?minor('forget','Pair another device'):''))
 connect(secret)
}
function child(same){
 if(!same&&!relayAllowed(pairKey()))return home()
 modeled=''
 if(state.isTest){alert('Leave the test profile before reading.');return home()}
 const run=()=>{
  const current=JSON.parse(localStorage.getItem(PROFILES_KEY)||'{}').profiles?.[profileStore.activeId]
  if(current?.reading)state.reading=current.reading
  if(current?.practice)state.practice=current.practice
  role='child';local=same;rec=state.reading||={v:1,ch:1,cards:{},gates:[],passed:{},round:0,days:0,unseenShown:{}}
  paused=false;quiet=false
  show('ready')
  if(!same)connect(localStorage.getItem(pairKey()))
 }
 if(navigator.locks)navigator.locks.request('alif-child',{ifAvailable:true},lock=>{
  if(!lock){alert('Close the other reading tab first.');return home()}
  run();return new Promise(r=>release=r)
 })
 else run()
}
function save(){
 saveState()
 try{if(JSON.parse(localStorage.getItem(PROFILES_KEY)).profiles[profileStore.activeId].reading.turn!==rec.turn)throw Error()}
 catch{locked=true;clearTimeout(timer);paint('<h2>Storage full</h2><p>Free some space and reopen this lesson.</p>');throw Error('Save failed')}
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
 if(!rec.run||(!rec.run.quick&&!rec.gate&&!rec.current&&rec.run.day!==todayIso())){
  const history=Practice.memory().oral
  const due=Object.keys(history).filter(k=>printed[k]?.chapterId<=rec.ch&&history[k].due<=Practice.day())
    .sort((a,b)=>history[a].due-history[b].due)
  const previous=shuffle(Object.keys(rec.cards).filter(k=>printed[k]?.chapterId<=rec.ch&&card(k).tried&&card(k).day!==todayIso()))
  const warm=Array.from(new Set([...due,...previous])).slice(0,4)
  rec.run={day:todayIso(),warm,miss:{},good:[],beads:0}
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
 const older=Object.keys(rec.cards).filter(k=>card(k).tried&&card(k).last<=rec.round-1&&(!island||!island.tiles.some(t=>t.id===k))&&!(r.miss[k]>=2))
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
 const ready=shuffle(weak).filter(k=>k!==rec.last&&card(k).last<=rec.round-1)
 const pick=ready.filter(k=>k!==modeled).sort((a,b)=>card(a).score-card(b).score||card(a).last-card(b).last)[0]||
  shuffle(group).find(k=>k!==modeled&&k!==rec.last&&!(r.miss[k]>=2)&&card(k).last<=rec.round-1)||review[0]||ready[0]
 if(!pick)return finish('Good practice!')
 present(pick)
}
function present(k){
 if(!tile(k))return finish('Let’s try a new card')
 if(rec.current!==k)rec.echo=modeled===k
 modeled='';rec.current=k;Practice.expose(tile(k));show('read',k)
 if(!quiet)playChime('soft')
}
function teach(ids){
 const k=ids.shift();card(k).introduced=true;modeled=k;Practice.expose(tile(k));show('learn',k)
 const ticket=token
 const after=()=>{if(token!==ticket)return;timer=setTimeout(()=>{if(ticket===token)ids.length?teach(ids):next()},900)}
 if(quiet||!clipSourceExists(k))continueModel=after;else playClip(k,after)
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
  if(!g.queue.length){
   const ch=getChapter(rec.ch),pass=g.bad.length===0
   rec.gates.push({at:rec.round,ch:rec.ch,day:todayIso(),n:g.n,right:g.n-g.bad.length,pass})
   if(pass){rec.passed[rec.ch]=true;if(nextChapterId(rec.ch))rec.ch++}
   else {
    const missed=g.bad.filter(x=>!printed[x])
    const targets=[...g.bad.filter(x=>printed[x]),...(missed.length?Practice.repairFor(getChapter(rec.ch),missed):[])]
    for(const x of targets)Object.assign(card(x),{score:.2,cleanFinalHits:0})
    rec.revisit={chapter:rec.ch,missed,targets}
   }
   if(pass){
    rec.revisit=null
    if(Practice.memory().recheck[ch.id]){
      delete Practice.memory().recheck[ch.id];delete state.boosters[ch.id]
      state.passed[ch.id]=true
    }
   }
   rec.gate=null
   return finish(pass?'Chapter passed!':'Let’s practice again')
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
 if(ok){if(!quiet)playChime('star');after()}
 else if(special||quiet||!clipSourceExists(quizAudioKey(k)))continueModel=after
 else playClip(quizAudioKey(k),after)
}
function finish(title){
 const r=rec.run
 rec.summary={title,good:r.good.length,gate:rec.gates.at(-1)?.at===rec.round?rec.gates.at(-1):null,again:Object.keys(r.miss).filter(k=>!printed[k]||!done(card(k))).slice(0,6)}
 rec.sessions=(rec.sessions||0)+1;rec.run=null;rec.last=null
 show('end');if(!quiet)playChime('win')
}
function show(p,k){
 continueModel=null;
 phase=p;token=id();rec.turn=token
 const ch=getChapter(rec.ch)
 screenData={token,p,k,ch:rec.ch,quick:rec.run?.quick?.length||0,
  offered:!rec.current&&!rec.run&&!rec.gate?Practice.readingList(ch).length:0,
  retained:Object.values(Practice.memory().oral).filter(m=>m.retained).length,lesson:ch.allIslands.findIndex(i=>i.tiles.some(t=>t.id===k))+1,
  beads:rec.run?.beads||0,gate:rec.gate?.queue.length,summary:p==='end'?rec.summary:null,quiet,mastered:Object.values(rec.cards).filter(done).length}
 save();draw();pulse()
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
 if(!alive())return paint(top+art+'<h2 id="lost">'+(last?'Reconnecting…':'Waiting for Baba…')+'</h2><small>Keep both screens open. No marks will count until you reconnect.</small>'+minor('home','Back'))
 let s=top
 if(p==='permission'){
  s+='<h2>Learn with Baba</h2>'+(adult?'<p>Some teacher clips in this chapter are missing. Will you read those examples aloud?</p>'+msg('allow','I’ll teach those cards'):'<p>Waiting for Baba…</p>')
 }else if(['ready','pause'].includes(p)){
  s+=art+'<h2>'+(p==='pause'?'Reading paused':'Read with Baba')+'</h2><small>'+html(getChapter(ch).enTitle||'')+' · '+screenData.retained+' retained</small>'
  if(adult&&screenData.offered)s+=msg('short','Hear Solo practice','alt')
  s+=adult?msg('start',p==='pause'?'Continue':'Start reading')+minor('quiet',screenData.quiet?'Teacher sound off · Enable':'Teacher sound on · Mute'):'<p>Baba will start the lesson.</p>'
 }else if(p==='end'){
  s+=art+'<h2>'+html(summary.title)+'</h2>'
  if(adult)s+='<section>'+(summary.gate?summary.gate.right+' of '+summary.gate.n+' correct':summary.good+' read independently')+(summary.again.length?'<p>Revisit</p><div class="arabic-display" dir="rtl">'+summary.again.map(x=>html(tile(x).ar)).join(' · ')+'</div>':'')+'</section>'+msg('start','Keep reading')+minor('end','Finish')
  else s+='<p>أَحْسَنْتَ</p>'
 }else{
  s+=screenData.quick?'<b>Listening check · '+screenData.quick+' left</b>':gate?'<b>Chapter check · '+gate+' left</b>':'<div class="dots">'+'●'.repeat(beads)+'○'.repeat(10-beads)+'</div>'
  const size=t.ar.length<5?'min(34vw,145px)':t.ar.length<15?'min(17vw,78px)':t.ar.length<45?'min(10vw,46px)':'min(7vw,34px)'
  s+='<section><small>'+(lesson?'Lesson '+lesson+' · ':'')+({learn:'Listen and repeat',read:'Read aloud',yes:'Beautiful!',echo:'Once more'}[p])+'</small><div dir="rtl" class="arabic-display letter" style="font-size:'+size+'">'+html(t.ar)+'</div>'+
  (role==='parent'&&t.tts&&t.tts!==t.ar?'<small>Expected · '+html(t.tts)+'</small>':'')+'</section>'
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
 if(a==='home')return home()
 if(a==='solo')return leave()
 if(a==='parent')return parent()
 if(a==='forget'){localStorage.removeItem(parentKey);localStorage.removeItem(parentKey+'.consent');return home()}
 if(a==='same'){leave();openAdultGate('readTogether');return}
 if(a==='child'&&localStorage.getItem(pairKey()))return child(false)
 if(a==='child'||a==='reset'){leave();openAdultGate('pairRead');return}
 if(a==='pair'){
  const code=box.querySelector('input').value.toUpperCase().replace(/[-\s]/g,'')
  if(code.length!==16||[...code].some(c=>!alphabet.includes(c)))return alert('Check the four groups.')
  paint('<h2>Confirm on the child’s device</h2><p class="code">'+tab.slice(-4)+'</p><small>Only approve if the numbers and letters match.</small>'+minor('home','Cancel'))
  return connect(code,true)
 }
 if(a==='approve'&&!remote&&alive()){
  remote=hex(rand(32));localStorage.setItem(pairKey(),remote)
  paint('<h2>Pairing…</h2>');pulse()
  timer=setTimeout(()=>child(false),3600);return
 }
 if(role==='parent'){
  if(pending||!alive())return
  pending={token:screenData.token,a};pulse();draw()
 }else control(a)
}
box.onclick=e=>{
 const b=e.target.closest('button')
 if(!b||b.disabled)return
 if(role!=='parent'&&!['parent','pair'].includes(b.dataset.do))getCtx()
 action(b.dataset.do)
}
window.addEventListener('pagehide',()=>{disconnect();release?.()})
window.addEventListener('pageshow',e=>{if(e.persisted)home()})
if(new URLSearchParams(location.search).has('read')){
 document.querySelector('[rel="manifest"]').href='reading.webmanifest'
 if(location.hash)parent();else home()
}else box.hidden=true
return {home,setup,together:()=>child(true)}
})()
