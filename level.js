// Collect evidence in memory. Placement changes the next Solo lesson, never a score or a reading record.
const LevelCheck=(()=>{
 let serial=0,draft=null
 function floor(ch){
  const p=state.soloPlacement
  if(p?.ch!==ch.id||state.practice?.recheck?.[ch.id]||state.boosters?.[ch.id]?.length)return 0
  return Math.max(0,ch.islands.findIndex(i=>i.id===p.lesson))
 }
 function nextIndex(ch){
  const start=floor(ch)
  const next=ch.islands.findIndex((i,n)=>n>=start&&!isIslandMastered(i))
  // Come back to untested lessons before a chapter check.
  return next===-1&&start?ch.islands.findIndex(i=>!isIslandMastered(i)):next
 }
 function panel(){
  return '<section class="verifier-card safe-tools"><div class="safe-line"><h2>Solo level check</h2><span>Optional</span></div>'+
   '<p>Returning without a backup? Find a starting lesson for '+escHtml(state.profileName)+'. For exact progress, restore a backup below.</p>'+
   '<button class="btn-sec" id="open-level" onclick="LevelCheck.open()">Find a starting lesson</button></section>'
 }
 function open(){
  if(state.isTest)return
  if(!babaActive())return openAdultGate('level')
  stopSpeech();draft=null
  modal={type:'placement_check',stage:'intro',owner:profileStore.activeId}
  render()
 }
 const current=()=>modal?.type==='placement_check'&&modal.owner===profileStore.activeId&&!state.isTest
 const letters=()=>getChapter(1).islands
 const unique=tiles=>Array.from(new Map(tiles.map(t=>[t.ar.normalize('NFC'),t])).values())
 const pool=ch=>unique(getChapter(ch).islands.flatMap(i=>i.tiles).filter(t=>clipSourceExists(quizAudioKey(t.id))))
 function start(mode){
  if(!current()||modal.stage!=='intro'||!babaActive()||!['listen','match'].includes(mode))return
  const plan=[]
  // Sample each alphabet family in order, including the ligature. Follow each slip with two new examples.
  for(const [index,i] of letters().entries()){
   const deck=Practice.mix(unique(i.tiles))
   const names=deck.filter(t=>t.id!=='c1_laa')
   if(names.length>=3){
    if(deck.some(t=>t.id==='c1_laa'))names.splice(1,0,TILES_BY_ID.c1_laa)
    plan.push({ch:1,index,deck:names})
   }
  }
  // Test successive skills within each book band. Never infer an entire band from its final card.
  const last=LAST_CH_ID-1
  let limit=1
  for(let ch=2;ch<=last;ch++){
   const cards=pool(ch)
   if(!chapterComplete(getChapter(ch))||cards.length<3)break
   const deck=Practice.mix(cards)
   // Short vowels must work in isolation and inside a word.
   if(ch<=4){
    const short=deck.filter(t=>t.ar.length<=3),words=deck.filter(t=>t.ar.length>3)
    if(short.length>=3&&words.length>=3){
     plan.push({ch,index:0,deck:short},{ch,index:0,deck:words})
     limit=ch;continue
    }
   }
   plan.push({ch,index:0,deck})
   limit=ch
  }
  const m=modal
  if(mode==='match')lockBabaMode()
  modal=Object.assign(m,{stage:'question',mode,plan,limit,pos:0,asked:0,missed:[],attempt:0,wrong:0,used:[]})
  ask()
 }
 function ask(){
  const m=modal,g=m.plan[m.pos]
  if(!g)return finish(Math.min(m.limit+1,LAST_CH_ID),0,'complete')
  const t=g.deck.find(t=>!m.used.includes(t.id))
  if(!t)return finish(g.ch,g.index,'practice')
  m.tile=t;m.used.push(t.id);m.ticket=++serial;m.help=false
  m.readyAt=performance.now()+420
  if(m.mode==='match'){
   const all=pool(g.ch), target=quizAudioKey(t.id)
   const foils=Practice.mix(all.filter(v=>!cardsClash(v,t)&&quizAudioKey(v.id)!==target))
   const cost=v=>Math.abs(v.ar.length-t.ar.length)+(sameCardKind(t,v)?0:100)
   foils.sort((a,b)=>cost(a)-cost(b))
   const options=[t]
   for(const v of foils){
    if(!options.some(o=>cardsClash(o,v)))options.push(v)
    if(options.length===4)break
   }
   if(options.length<3)return finish(g.ch,g.index,'early')
   m.options=Practice.mix(options)
  }
  render()
  if(m.mode==='match')playClip(quizAudioKey(t.id))
 }
 function action(ticket,key){
  if(!current()||modal.stage!=='question'||modal.ticket!==ticket)return
  const m=modal,g=m.plan[m.pos]
  if(key==='model'){
   if(m.mode==='listen'){m.help=true;render()}
   playClip(quizAudioKey(m.tile.id));return
  }
  if(performance.now()<m.readyAt)return
  if(m.mode==='listen'&&!babaActive())return lockBabaMode()
  if(key==='stop'){
   if(!m.asked)return closeModal()
   return finish(g.ch,g.index,'early')
  }
  const ok=m.mode==='match'?m.options[key]?.id===m.tile.id:key==='yes'&&!m.help
  m.ticket=null;stopSpeech();m.asked++;m.attempt++
  if(!ok){
   m.wrong++
   m.missed.push({ch:g.ch,index:g.index,id:m.tile.id,band:PLACEMENT_ANCHORS.find(a=>a.chId>=g.ch)?.chId||g.ch})
   const first=m.missed.find(x=>x.band===m.missed.at(-1).band)
   if(m.wrong>=2||m.missed.filter(x=>x.band===first.band).length>=2)return finish(first.ch,first.index,'practice')
  }
  const minimum=g.ch===1||g.ch===LAST_CH_ID-1?2:1
  if(m.attempt>=(m.wrong?3:minimum)){m.pos++;m.attempt=0;m.wrong=0}
  ask()
 }
 function finish(ch,index,reason){
  stopSpeech()
  const m=modal
  if(reason==='early'&&m.wrong)reason='practice'
  if(m.mode==='match'&&ch===LAST_CH_ID){
   ch=LAST_CH_ID-1;index=0;reason='listen'
  }
  const due=CHAPTERS.find(c=>c.id<=ch&&(state.practice?.recheck?.[c.id]||state.boosters?.[c.id]?.length))
  if(due){ch=due.id;index=0;reason='due'}
  const c=getChapter(ch)
  const i=c.islands[index]||c.islands[0]
  if(!i)return closeModal()
  const result={type:m.type,owner:m.owner,stage:'result',approveAt:performance.now()+500,ch,lesson:i.id,index,reason,asked:m.asked,missed:m.missed,mode:m.mode}
  if(m.mode==='match'){
   draft=result
   modal={type:m.type,owner:m.owner,stage:'handoff'}
  }else modal=result
  render()
 }
 function review(){
  if(!babaActive()||!draft||draft.owner!==profileStore.activeId||state.isTest)return lockBabaMode()
  screen='verifier';modal=draft;draft=null;render()
 }
 function apply(){
  if(!current()||modal.stage!=='result'||!babaActive()||performance.now()<modal.approveAt)return
  const m=modal
  if(!ProgressSafe.beforeChange('alif_before_placement')){
   m.error='There was no room for an undo copy. Your starting point is unchanged.'
   render();return
  }
  const prev={...state}
  state.unlocked={...state.unlocked}
  for(let ch=1;ch<=m.ch;ch++)state.unlocked[ch]=true
  state.activeChapterId=state.verifierChapterId=m.ch
  state.soloPlacement={ch:m.ch,lesson:m.lesson,mode:m.mode,at:Date.now()}
  if(!saveState()){state=profileStore.profiles[profileStore.activeId]=prev;return}
  screen='map';session=null;modal=null;lockBabaMode();window.scrollTo(0,0)
 }
 function view(){
  const m=modal
  const btn=(s,fn,style='btn-sec')=>'<button class="'+style+'" onclick="'+fn+'">'+s+'</button>'
  const cancel=btn('Cancel','closeModal()','level-close')
  const head=title=>'<div class="safe-line"><h2>'+title+'</h2>'+cancel+'</div>'
  let html=''
  if(m.stage==='intro')html=head('Find a starting lesson')+
   '<p>Try a few letters first. The check moves on while the answers are steady. You can finish early or cancel at any time.</p>'+
   '<p><b>Read aloud with an adult</b><br>Listen first. Mark each response or play the example if help is needed.</p>'+
   btn('I’ll listen','LevelCheck.start(\'listen\')','btn-primary')+
   '<p><b>Match on my own</b><br>Hear a sound and choose the matching card. This checks recognition only. An adult reviews the result.</p>'+
   btn('Start Solo matching','LevelCheck.start(\'match\')')+
   '<small>Neither check awards stars, passes chapters or changes Read with Baba.</small>'
  if(m.stage==='handoff')html='<h2>All done for now</h2><p>Give the screen back to '+escHtml(state.parentLabel)+'.</p>'+
   btn('Grown-up review','openAdultGate(\'reviewLevel\')','btn-primary')+btn('Leave without changing anything','closeModal()')
  if(m.stage==='question'){
   const t=m.tile,matching=m.mode==='match',name=m.plan[m.pos].ch===1
   const act=k=>"LevelCheck.action("+m.ticket+",'"+k+"')"
   html=head('Card '+(m.asked+1))
   if(matching){
    const long=m.options.some(t=>t.ar.length>10)
    html+=btn('Hear again',act('model'),'btn-primary')+'<div class="level-grid'+(long?' long':'')+'">'+m.options.map((v,i)=>btn(escHtml(v.ar),act(i),'arabic-display')).join('')+'</div>'+
     btn('I’m not sure',act('unsure'))
   }else{
    html+='<p>'+(name?'Say the letter name.':'Read aloud.')+'</p><div class="level-letter arabic-display" lang="ar" dir="rtl" style="font-size:'+(t.ar.length>16?29:t.ar.length>5?46:82)+'px">'+escHtml(t.ar)+'</div>'+
     (m.help?'<p>With help · try another example next.</p>'+btn('Continue',act('no'),'btn-primary'):'<div class="safe-line">'+btn('Got it',act('yes'),'btn-primary')+btn('Needs practice',act('no'))+'</div>')+
     btn(m.help?'Hear again':'Hear example · counts as help',act('model'),'level-close')
   }
   if(m.asked)html+=btn('Finish here',act('stop'),'level-close')
  }
  if(m.stage==='result'){
   const reason={listen:'Read Al-Fatihah together before moving into complete surahs. Matching alone cannot check fluency.',practice:'Start here to review the first area that needs practice.',due:'An earlier review is due. Complete it before moving ahead.',early:'This is the skill you stopped on. Later lessons were not checked.',complete:'Ready to try the next lesson. Read it together to check fluency.'}
   const c=getChapter(m.ch),sample=c.islands[m.index].tiles.slice(0,m.ch>=14?1:3).map(t=>t.ar).join('   ·   ')
   const visited=m.missed.map(x=>TILES_BY_ID[x.id].ar).slice(0,3)
   html=head('Suggested Solo start')+'<p>'+escHtml(state.profileName)+' · '+(m.mode==='match'?'Matching only':'Read aloud')+' · '+m.asked+' checked</p>'+
    '<div class="safe-target"><b>Chapter '+m.ch+' · Lesson '+(m.index+1)+'</b><h3>'+escHtml(c.enTitle)+'</h3><div class="arabic-display" lang="ar" dir="rtl">'+escHtml(sample)+'</div></div>'+
    (visited.length?'<p>Review <span class="arabic-display" dir="rtl">'+escHtml(visited.join(' · '))+'</span></p>':'')+
    '<p>'+reason[m.reason]+'</p><small>Currently on Chapter '+state.activeChapterId+'. Only the Solo starting point changes. Earlier lessons stay open and unfinished work returns for review. All earned progress stays.</small>'+
    (m.error?'<p role="alert">'+m.error+'</p>':'')+
    btn('Use this starting point','LevelCheck.apply()','btn-primary')+btn('Keep current progress','closeModal()')
  }
  return '<div class="modal-bg level-layer"><section class="sheet safe-tools level-card" role="dialog" aria-modal="true" aria-label="Solo level check">'+html+'</section></div>'
 }
 return {floor,nextIndex,panel,open,start,action,review,apply,view}
})()
