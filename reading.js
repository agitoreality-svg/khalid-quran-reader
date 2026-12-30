// Read with Baba, on one screen: Baba listens and marks. Nothing here uses the network.
window.Reading=(()=>{
// Full printed rows remain available to a human teacher even when the
// original audio inventory is incomplete. Solo lesson availability is unchanged.
const printed=Object.fromEntries(CHAPTERS.flatMap(c=>c.allIslands.flatMap(i=>i.tiles.map(t=>[t.id,t]))))
const box=document.createElement('div')
box.id='reading';document.body.append(box)
const html=escHtml, rand=n=>crypto.getRandomValues(new Uint8Array(n)),
 hex=a=>Array.from(a,x=>x.toString(16).padStart(2,'0')).join(''),
 id=()=>hex(rand(12)),
 tile=k=>printed[k]||Practice.extra(k),
 msg=(a,b,c='')=>'<button data-do="'+a+'" class="'+c+'">'+b+'</button>',
 minor=(a,b)=>msg(a,b,'minor'), art='<div><img src="'+ART.lantern+'" alt=""></div>',
 shuffle=a=>a.map(v=>[Math.random(),v]).sort((x,y)=>x[0]-y[0]).map(x=>x[1])
let atHome=false,continueModel,modeled='',role='',screenData,rec,token='',phase='',timer,release,opening=0,quiet=false,locked=false
function paint(s){box.hidden=false;box.innerHTML='<main>'+Account.voice(s)+'</main>';box.scrollTop=0}
function leave(){opening++;locked=false;clearTimeout(timer);stopSpeech();release?.();release=null;role='';atHome=false;screenData=null;box.hidden=true;Handoff.apply();render();Sync.absorb()}
function home(){
 leave()
 if(Account.get()&&Account.unlocked())return Door.open('parent')
 if(location.hash&&!/^#f=/.test(location.hash))history.replaceState(null,'',location.pathname+'?read')
 if(state.isTest)return
 if(screen==='verifier'){lockBabaMode();backToKhalid()}
 const r=state.reading
 const retained=Object.values(Practice.memory().oral).filter(m=>m.retained).length
 const ready=Practice.readingList(getChapter(r?.ch||1)).length
 paint(art+'<h2>Read with Baba</h2><small>Alif to Ayah · '+html(state.profileName||'Khalid')+'</small>'+
 '<section><b>Reading aloud · Chapter '+(r?.ch||1)+'</b><p>'+retained+' retained on separate days</p>'+(ready?'<small>'+ready+' Solo items ready to hear</small>':'')+'</section>'+
 msg('same','Start with Baba')+
 minor('solo','Open solo practice')+
 Sync.badge())
 atHome=true
}
let short=false
function child(){
 modeled=''
 if(state.isTest){alert('Leave the test profile before reading.');return home()}
 const mine=++opening
 const run=()=>{
  if(!saveState())return
  const current=JSON.parse(localStorage.getItem(PROFILES_KEY)||'{}').profiles?.[profileStore.activeId]
  if(current?.reading)state.reading=current.reading
  if(current?.practice)state.practice=current.practice
  role='child';rec=state.reading||={v:1,ch:1,cards:{},gates:[],passed:{},round:0,days:0,unseenShown:{}}
  quiet=false
  show('ready')
  if(short){const cards=short;short=false;shortCheck(cards)}
 }
 if(navigator.locks)navigator.locks.request('alif-child',{ifAvailable:true},lock=>{
  if(mine!==opening)return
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
function shortCheck(cards){
 cards=cards?.filter(k=>TILES_BY_ID[k])
 if(cards?.length){                                  // the parent tapped these cards: exactly these, and a paused lesson waits behind them
  if(!rec.run?.quick&&(rec.gate||rec.current||rec.run))rec.aside={run:rec.run,gate:rec.gate,current:rec.current,ch:rec.ch}
  rec.gate=rec.current=null
  rec.run={day:todayIso(),warm:[],miss:{},good:[],beads:0,quick:cards,n:cards.length}
  return next()
 }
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
 if(rec.aside){if(!rec.run&&!rec.gate&&!rec.current&&rec.aside.ch===rec.ch)Object.assign(rec,rec.aside);if(!rec.run?.quick)delete rec.aside}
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
  state={...prior,samplingOral:true,tileMastery:structuredClone(rec.cards),pairEma:{},unseenShown:rec.unseenShown}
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
 screenData.quiet=true;draw()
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
   if(phase==='read'){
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
 draw()
}
function control(a){
 if(locked)return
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
 const {p,k,ch,lesson,beads,gate,summary}=screenData,t=k&&tile(k)
 const top='<header>'+minor('home','‹ Home')+'<span>Together</span> Chapter '+ch+'</header>'
 let s=top
 if(p==='permission'){
  s+='<h2>Learn with Baba</h2>'+'<p>Some teacher clips in this chapter are missing. Will you read those examples aloud?</p>'+msg('allow','I’ll teach those cards')
 }else if(['ready','pause'].includes(p)){
  s+=art+'<h2>'+(p==='pause'?'Reading paused':'Read with Baba')+'</h2><small>'+html(getChapter(ch).enTitle||'')+' · '+screenData.retained+' retained</small>'
  s+=Handoff.brief()
  if(screenData.offered)s+=msg('short','Hear Solo practice','alt')
  s+=msg('start',p==='pause'?'Continue':'Start reading')+minor('quiet',screenData.quiet?'Teacher sound off · Enable':'Teacher sound on · Mute')
 }else if(p==='end'){
  s+=art+'<h2>'+html(summary.title)+'</h2>'
  s+='<section>'+(summary.gate?summary.gate.right+' of '+summary.gate.n+' correct':summary.good+' read independently')+(summary.again.length?'<p>Revisit</p><div class="arabic-display" dir="rtl">'+summary.again.map(x=>html(tile(x).ar)).join(' · ')+'</div>':'')+'</section>'+msg('start',summary.gate?.pass&&summary.gate.ch<ch?'Start Chapter '+ch+' · '+html(getChapter(ch).enTitle):summary.gate&&!summary.gate.pass?'Practice missed cards':'Keep reading')+minor('end','Finish')
  s+='<small id="local-save" role="status">Saved on this device · '+rec.round+' reading turns</small>'+(Sync.on?'<small data-sync-note>'+html(Sync.label())+'</small>':'')+minor('backup','Save backup file')
 }else{
  s+=screenData.quick?'<b>Listening check · '+screenData.quick+' left</b>':gate?'<b>Chapter check · '+gate+' left</b>':'<div class="dots">'+'●'.repeat(beads)+'○'.repeat(10-beads)+'</div>'
  const size=t.ar.length<5?'min(34vw,145px)':t.ar.length<15?'min(17vw,78px)':t.ar.length<45?'min(10vw,46px)':'min(7vw,34px)'
  s+='<section><small>'+(lesson?'Lesson '+lesson+' · ':'')+({learn:'Listen and repeat',read:'Read aloud',yes:'Beautiful!',echo:'Once more'}[p])+'</small><div dir="rtl" class="arabic-display letter" style="font-size:'+size+'">'+html(t.ar)+'</div></section>'
  if(t.order&&gate&&p==='read')s+='<b>'+(gate===1?'Last pair':'Letter pair · '+gate+' left')+'</b>'
  if(!printed[k])s+='<small>'+html(t.tip||'Listen to the whole word.')+'</small>'
  if(p==='read')s+=msg('ok','✓  Got it')+msg('miss','↻  Needs practice','alt')+minor('again','Didn’t hear')
  else s+='<p class="glow">'+(p==='yes'?'✦':'♪')+'</p>'
  if(['learn','echo'].includes(p)&&(!printed[k]||screenData.quiet||!clipSourceExists(p==='learn'?k:quizAudioKey(k))))s+=msg('modeled','I read it · Continue')
  s+=minor('pause','Pause')
 }
 paint(s)
}
function action(a){
 if(a==='backup'&&phase==='end'){
  const label=box.querySelector('#local-save')
  try{ProgressSafe.download();noteBackupMade();label.textContent='Check Files or Downloads for your backup.'}
  catch{label.textContent='Try Copy backup in the Baba console.'}
  return
 }
 if(a==='home')return home()
 if(a==='solo')return leave()
 if(a==='same'){leave();openAdultGate('readTogether');return}
 control(a)
}
box.onclick=e=>{
 const b=e.target.closest('button')
 if(!b||b.disabled)return
 // FaceTime may interrupt the audio session. Marking never requires a working audio device.
 try{getCtx()}catch{}
 action(b.dataset.do)
}
window.addEventListener('pagehide',()=>{clearTimeout(timer);release?.();release=null})
window.addEventListener('pageshow',e=>{if(e.persisted)home()})
if(new URLSearchParams(location.search).has('read')){
 document.querySelector('[rel="manifest"]').href='reading.webmanifest'
 home()
}else box.hidden=true
return {home,close:leave,together:child,/** Straight to these cards. */ hear(cards){short=cards;openAdultGate('readTogether')},refresh:()=>{if(atHome)home()},get busy(){return role!==''}}
})()
