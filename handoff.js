// FaceTime (Read with Baba) and Solo on one path.
// Reading aloud to Baba is the stronger evidence, so it moves Solo forward. Solo never moves the reading record.
const Handoff=(()=>{
 const HOUR=3600000
 const memory=()=>state.handoff||={credit:{},shown:{},pos:0,round:0}
 const inUse=()=>!state.isTest&&(state.reading?.round||0)>0
 const strong=c=>c.score>=.95&&c.cleanFinalHits>=2
 // The last chapter Solo may teach something new in. A new mark is met with Baba first, unless a parent lets Solo go ahead.
 // A chapter Baba passed at the Solo gate, or a starting lesson he chose, counts as his word too.
 function limit(){
  if(!inUse()||state.soloAhead)return LAST_CH_ID
  let n=state.reading.ch
  while(state.passed[n]&&nextChapterId(n))n=nextChapterId(n)
  return Math.max(n,state.soloPlacement?.ch||0)
 }

 function carry(){
  const r=state.reading,h=memory()
  if(!h.at){
   try{localStorage.setItem('alif_before_handoff',JSON.stringify(ProgressSafe.snapshot(profileStore)))}catch{}
   h.at=Date.now()
  }
  for(const [k,c] of Object.entries(r.cards)){
   if(!TILES_BY_ID[k]||!c.introduced&&!c.tried&&!c.score)continue
   const at=c.tried||1
   const m=getMastery(k)
   // Once per mark. A well-read card is raised again only if Solo has not tested it since.
   if((h.credit[k]||0)>=at&&!(strong(c)&&!isTileMastered(k)&&(m.lastSeenAt||0)<=at))continue
   h.credit[k]=at
   if(strong(c)){
    if(!isTileMastered(k)){m.score=1;m.cleanFinalHits=2;m.stage=Math.max(3,m.stage);m.cooldown=0}
   }else if(c.score>m.score)m.score=Math.min(.88,c.score)
   syncMasteryHits(m)
  }
  for(const id of Object.keys(r.passed))if(r.passed[id])state.passed[id]=true
  for(let id=1;id<=r.ch;id++)state.unlocked[id]=true
  for(const isl of getChapter(r.ch).islands){
   const met=isl.tiles.filter(t=>r.cards[t.id]?.introduced).length
   if(met<2&&met<isl.tiles.length)continue
   state.islandLessonDone[isl.id]=true
   state.islandUnlock[isl.id]=Math.max(state.islandUnlock[isl.id]||2,met)
  }
  // A new reading turn puts Solo in the chapter Baba stopped in.
  if(r.round>h.pos){
   h.pos=r.round
   // A starting lesson Baba chose after that reading stands.
   const read=Math.max(0,...Object.values(r.cards).map(c=>c.tried||0))
   if((state.soloPlacement?.at||0)<read||!state.soloPlacement){
    state.activeChapterId=state.soloAhead?Math.max(r.ch,state.activeChapterId):r.ch
    delete state.soloPlacement
   }
  }
 }
 function apply(){
  if(!inUse())return
  Sync.quiet(carry)
  saveState()
 }
 // What Solo opens with: the cards missed with Baba, then the cards of that day. Each is offered until it has been tried.
 function deck(){
  if(!inUse())return []
  const r=state.reading,h=memory()
  const rows=Object.entries(r.cards).filter(([k,c])=>c.tried&&TILES_BY_ID[k]&&clipSourceExists(quizAudioKey(k)))
  if(!rows.length)return []
  const last=Math.max(...rows.map(([,c])=>c.tried)),day=rows.find(([,c])=>c.tried===last)[1].day
  const open=rows.filter(([k,c])=>(h.shown[k]||0)<c.tried)
  const missed=open.filter(([,c])=>!c.cleanFinalHits&&c.mistakes>0&&last-c.tried<7*24*HOUR).sort((a,b)=>b[1].tried-a[1].tried).slice(0,4)
  const recent=h.round===r.round||Date.now()-last>14*24*HOUR?[]:open.filter(x=>x[1].day===day&&!missed.includes(x)).sort((a,b)=>a[1].score-b[1].score)
  h.round=r.round
  return [...missed,...recent].slice(0,6).map(([k])=>TILES_BY_ID[k])
 }
 const shown=k=>{if(state.handoff)state.handoff.shown[k]=Date.now()}
 // For Baba, before a call: what happened in Solo since the last reading.
 function since(){
  const last=Math.max(0,...Object.values(state.reading?.cards||{}).map(c=>c.tried||0))
  const items=Practice.memory().cards
  const keys=Object.keys(items).filter(k=>TILES_BY_ID[k]&&(items[k].solo||0)>last)
  return {n:keys.length,hard:keys.filter(k=>items[k].hard||items[k].repair).slice(0,8)}
 }
 function brief(){
  const s=since()
  if(!s.n)return ''
  return '<section id="solo-brief"><b>Solo since last time</b><p>'+s.n+(s.n===1?' card':' cards')+' practiced</p>'+
   (s.hard.length?'<small>Listen for these</small><div class="arabic-display" dir="rtl">'+s.hard.map(k=>escHtml(TILES_BY_ID[k].ar)).join(' · ')+'</div>':'<small>No misses recorded</small>')+'</section>'
 }
 function panel(){
  if(!inUse())return ''
  const r=state.reading
  return '<section class="verifier-card safe-tools" id="handoff-panel"><div class="safe-line"><h2>FaceTime and Solo</h2><span>'+(state.soloAhead?'Solo can go ahead':'Solo follows you')+'</span></div>'+
   '<p>You are in Chapter '+r.ch+' together. What '+escHtml(state.profileName)+' reads well to you is done in Solo, and Solo opens with the cards he missed. '+
   (state.soloAhead?'Solo may start new chapters on its own.':'Solo waits for you before a new chapter.')+'</p>'+
   '<button class="btn-sec" id="solo-ahead" onclick="Handoff.ahead('+!state.soloAhead+')">'+(state.soloAhead?'Make Solo wait for me':'Let Solo go ahead of me')+'</button></section>'
 }
 function ahead(on){if(!babaActive())return;state.soloAhead=!!on;saveState();render()}
 // Everything up to Baba's chapter is done. Review until the next lesson together.
 function review(ch){
  const pool=getChapter(ch).islands.flatMap(i=>i.tiles),due=Practice.reviews(ch)
  const tiles=[...new Map([...deck(),...due.slice(0,6),...Practice.mix(pool)].map(t=>[t.id,t])).values()].slice(0,6)
  startAdaptiveSession(ch,'ch'+ch+'_review',tiles,false,'sight')
 }
 return {apply,deck,shown,brief,since,panel,ahead,review,limit,inUse}
})()
