// Read together and Solo: each keeps its own place. They share what was learned, never where the child is.
// Reading aloud to a parent is the stronger evidence. In Solo such a card gets one quick check instead of a lesson (see coach.js).
const Handoff=(()=>{
 const HOUR=3600000
 const memory=()=>state.handoff||={credit:{},shown:{},pos:0,round:0}
 const inUse=()=>!state.isTest&&(state.reading?.round||0)>0
 const apply=()=>{}
 // What Solo opens with: up to four cards missed with the parent in the last week. Each is offered until it has been tried.
 function deck(){
  if(!inUse())return []
  const h=memory(),rows=Object.entries(state.reading.cards).filter(([k,c])=>c.tried&&TILES_BY_ID[k]&&clipSourceExists(quizAudioKey(k)))
  return rows.filter(([k,c])=>(h.shown[k]||0)<c.tried&&!c.cleanFinalHits&&c.mistakes>0&&Date.now()-c.tried<7*24*HOUR).sort((a,b)=>b[1].tried-a[1].tried).slice(0,4).map(([k])=>TILES_BY_ID[k])
 }
 const shown=k=>{if(state.handoff)state.handoff.shown[k]=Date.now()}
 // For the parent, before reading: what happened in Solo since the last time together.
 function since(){
  const last=Math.max(0,...Object.values(state.reading?.cards||{}).map(c=>c.tried||0))
  const items=Practice.memory().cards
  const keys=Object.keys(items).filter(k=>TILES_BY_ID[k]&&(items[k].solo||0)>last)
  return {n:keys.length,learned:keys.filter(isTileMastered).length,hard:keys.filter(k=>items[k].help||items[k].hard||items[k].repair).sort((a,b)=>Number(!!items[b].help)-Number(!!items[a].help)).slice(0,8)}
 }
 function brief(){
  const s=since()
  if(!s.n)return ''
  return '<section id="solo-brief"><b>Solo since last time</b><p>'+s.n+(s.n===1?' card':' cards')+' practiced, '+s.learned+' learned</p>'+
   (s.hard.length?'<small>Listen for these</small><div class="arabic-display" dir="rtl">'+s.hard.map(k=>escHtml(TILES_BY_ID[k].ar)).join(' · ')+'</div>':'<small>No misses recorded</small>')+'</section>'
 }
 function panel(){
  if(!inUse())return ''
  const r=state.reading,name=escHtml(state.profileName),gap=state.activeChapterId-r.ch
  return '<section class="verifier-card safe-tools" id="handoff-panel"><div class="safe-line"><h2>Together and Solo</h2></div>'+
   '<p>Together you are in Chapter '+r.ch+'. In Solo '+name+' is in Chapter '+state.activeChapterId+'. Each keeps its own place.</p>'+
   (gap>2?'<p><b>'+name+' is '+gap+' chapters ahead of what you have heard.</b> Hear a few cards when you can.</p>':'')+'</section>'
 }
 return {apply,deck,shown,brief,since,panel,inUse}
})()
