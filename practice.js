// Solo practice and the short hand-off to a listening adult.
// Scores in tileMastery describe matching. Only an adult decision can update oral evidence.
const Practice = (() => {
  const gaps = [1,3,7,14]
  const day = () => Math.floor(Date.parse(todayIso()+'T00:00:00Z')/86400000)
  function mix(items) {
    const result = Array.from(items)
    for(let i=result.length-1;i>0;i--) {
      const j=Math.floor(Math.random()*(i+1))
      ;[result[i],result[j]]=[result[j],result[i]]
    }
    return result
  }
  function memory() {
    if (!state.practice) {
      state.practice={cards:{},seen:{},recheck:{},oral:{},paper:[],history:[]}
      // Keep recognition, badges, profiles and previous exam entries. They are not cold reads.
      for (const [k,m] of Object.entries(state.tileMastery)) {
        if (m.score>0||m.mistakes||m.lastSeenAt) {
          state.practice.cards[k]={due:day(),level:0,hard:!!m.mistakes,attempts:0}
          expose(TILES_BY_ID[k])
        }
      }
      for(const k of Object.values(state.unseenShown||{}).flat()) expose(extra(k))
      for(const k of Object.values(state.reading?.unseenShown||{}).flat()) expose(extra(k))
      for (const k of Object.keys(state.reading?.cards||{})) expose(TILES_BY_ID[k])
      if(state.graduatedMushaf) state.practice.legacyGraduation=true
      if(state.earnedBadges?.mushaf_graduate){
        state.practice.oldSeal=state.earnedBadges.mushaf_graduate
        delete state.earnedBadges.mushaf_graduate
      }
      state.graduatedMushaf=false
    }
    return state.practice
  }
  function allowed(ch,isl) {
    if(state.isTest) return true
    if(!state.unlocked[ch.id]) return false
    if(ch.id>Handoff.limit()) return isIslandMastered(isl)
    if(Object.keys(memory().recheck).some(n=>Number(n)<ch.id)&&!isIslandMastered(isl))return false
    const first=LevelCheck.nextIndex(ch)
    return isIslandMastered(isl)||first<0||ch.islands.indexOf(isl)<=Math.max(first,LevelCheck.floor(ch))
  }
  const fold=s=>s.normalize('NFC').replace(/[ـۖ-ۭ،.;:!?؟]/g,'').replace(/[ٱ]/g,'ا').replace(/\s+/g,' ').trim()
  function expose(t) {
    if(typeof t?.ar!=='string'||state.isTest)return
    const seen=memory().seen, line=fold(t.ar)
    seen[line]=1
    for(const word of line.split(' '))seen[word]=1
  }
  function card(k) {
    return memory().cards[k] ||= {level:0,attempts:0,due:day()+1}
  }
  function schedule(m,ok) {
    const now=day()
    if(!ok){m.level=0;m.due=now+1;m.hard=true;m.lastMiss=now}
    else if(!m.due||m.due<=now){
      m.due=now+gaps[m.level||0]
      m.level=Math.min(gaps.length-1,(m.level||0)+1)
      m.hard=false
    }
    m.last=now
  }
  function match(t,ok) {
    if(state.isTest)return
    expose(t)
    const m=card(t.id)
    m.solo=Date.now()
    if(!ok){schedule(m,false);m.repair=true}
    else {m.recognized=day();m.repair=false}
  }
  function tried(t,ok) {
    if(state.isTest)return
    expose(t)
    const m=card(t.id)
    m.attempts++; m.ask=true; m.solo=Date.now()
    Handoff.shown(t.id)
    schedule(m,ok)
    if(!ok)m.repair=true
  }
  function reviews(chId) {
    const items=memory().cards
    return Object.keys(items).filter(k=>TILES_BY_ID[k]?.chapterId<=chId&&items[k].due<=day())
      .sort((a,b)=>Number(!!items[b].hard)-Number(!!items[a].hard)||items[a].due-items[b].due)
      .map(k=>TILES_BY_ID[k])
  }
  function warmup() {
    if(!session.isDailyQuest||session.isBooster||state.isTest)return []
    const heard=Handoff.deck()
    if(heard.length){session.fromBaba=true;return heard}
    const due=reviews(session.chId).slice(0,3)
    return due.length ? due : mix(session.tiles.filter(t=>getMastery(t.id).score>=.5&&memory().cards[t.id]?.last!==day())).slice(0,2)
  }
  function readingList(ch) {
    const rec=state.reading, items=memory().cards
    const first=ch.allIslands.find(i=>i.tiles.some(t=>!rec?.cards[t.id]?.introduced||!rec.cards[t.id].cleanFinalHits))
    const visible=new Set(first?.tiles.map(t=>t.id))
    const candidates=Object.keys(items).filter(k=>{
      const t=TILES_BY_ID[k]
      if(!t||t.chapterId>ch.id)return false
      const r=rec?.cards?.[k],p=items[k]
      return (r?.introduced||visible.has(k)||t.chapterId<ch.id) &&
        (p.ask||p.repair||p.hard||p.recognized||getMastery(k).score>=.5) &&
        (!r?.day||r.day!==todayIso()||p.ask)
    })
    const weight=k=>{
      const p=items[k], oral=memory().oral[k]
      return (p.ask?20:0)+(p.hard||p.repair?40:0)+(oral?.due<=day()?80:0)+
        Math.min(8,getMastery(k).mistakes||0)-(oral?.last===day()?100:0)
    }
    const sorted=mix(candidates).sort((a,b)=>weight(b)-weight(a))
    const keys=sorted.slice(0,4)
    const steady=sorted.find(k=>!items[k].hard&&!items[k].repair)
    if(steady&&keys.length===4&&!keys.includes(steady))keys[3]=steady
    return keys
  }
  // Coverage is intentionally conservative. Tapping never counts. A lesson is retained
  // when a delayed first read was heard. A complete chapter also needs a new application.
  function coverage(ch) {
    const p=memory(), rows=ch.allIslands
    const heard=t=>!!p.oral[t.id]?.retained
    const complete=rows.filter(i=>ch.id===1 ? i.tiles.every(heard) : i.tiles.some(heard)).length
    const transfer=p.applied?.[ch.id]===true
    const failed=!!p.recheck[ch.id]||state.reading?.revisit?.chapter===ch.id
    const passed=!!(state.passed[ch.id]||state.reading?.passed?.[ch.id])
    const ready=complete===rows.length&&passed&&!failed
    return {complete,total:rows.length,transfer,ready:ready&&transfer}
  }
  function adult(t,ok,source,help=false,fresh=false,chId=t?.chapterId) {
    if(!t||state.isTest)return
    const p=memory(),k=t.id, now=day()
    const m=p.oral[k] ||= {level:0,count:0}
    if(TILES_BY_ID[k]){
      const a=card(k)
      a.ask=false
      if(!ok){a.hard=true;a.repair=true;a.due=now}
      else if(!help){a.hard=false;a.repair=false}
    }
    const independent=ok&&!help
    if(fresh&&chId){
      const applied=p.applied||={}
      applied[chId]=independent
    }
    const firstToday=m.last!==now
    const delayed=firstToday&&m.last!=null&&now>m.last
    if(!independent){m.count=0;m.retained=false}
    else if(firstToday) {
      m.count++
      m.retained=m.count>=2
    }
    schedule(m,independent)
    m.source=source
    p.history.push({k,day:now,ok:independent,firstToday,delayed,fresh,help,source})
    if(p.history.length>1000)p.history.shift()
    expose(t)
    recordHabitDay()
  }
  // Application exercises are stored separately from book cards. They cannot be drilled by Solo.
  // Unmarked sequences are shuffled names, the rest are fully marked Arabic reading exercises.
  const words={
    2:'كَتَبَ رَفَعَ سَجَدَ خَلَقَ حَسَدَ وَقَبَ حَمَلَ عَبَدَ قَطَعَ',
    3:'سَمِعَ عَلِمَ شَرِبَ لَعِبَ ضَحِكَ رَكِبَ فَرِحَ غَضِبَ',
    4:'كُتِبَ جُمِعَ غُسِلَ حُفِظَ زُرِعَ هُوَ ضُرِبَ نُشِرَ',
    5:['حَمَلَ كُتُبَهُ','غَسَلَ يَدَهُ','شَرِبَ وَلَدُهُ'],
    6:'كَاتَبَ شَارَكَ سَافَرَ حَاوَلَ قَاتَلَ سَاعَدَ بَارَكَ',
    7:'كَبِيرَ صَغِيرَ قَرِيبَ جَمِيلَ حَكِيمَ سَمِيعَ بَصِيرَ',
    8:'يَقُولُ يَسُوقُ يَزُورُ يَتُوبُ يَطُوفُ نُورُ قُلُوبُ',
    9:'قَلَمًا جَمَلًا بَابًا نُورًا كِتَابًا كَبِيرًا صَبَاحًا',
    10:'قَلَمٍ جَمَلٍ بَابٍ نُورٍ كِتَابٍ كَبِيرٍ صَبَاحٍ',
    11:'قَلَمٌ جَمَلٌ بَابٌ نُورٌ كِتَابٌ كَبِيرٌ صَبَاحٌ أَحَدٌ',
    12:'مَكْتَبٌ مَسْجِدٌ دَفْتَرٌ مَلْعَبٌ نَجْمٌ بَحْرٌ مِفْتَاحٌ',
    13:'بَيْتٌ غَيْمٌ مَوْجٌ يَوْمٌ زَيْتٌ نَوْمٌ لَيْلٌ صَوْتٌ',
    14:['فِي بَيْتٍ كَبِيرٍ','فَوْقَ مَكْتَبٍ','تَحْتَ شَجَرَةٍ','بَيْنَ بَيْتَيْنِ'],
    15:'عَلَّمَ سَلَّمَ رَتَّبَ حَدَّثَ كَبَّرَ سَبَّحَ نَظَّفَ',
    16:'يُعَلِّمُ يُسَلِّمُ يُرَتِّبُ يُحَدِّثُ يُكَبِّرُ يُسَبِّحُ يُنَظِّفُ',
    17:'يُحِبُّ يَمُرُّ يَشُدُّ يَعُدُّ يَمُدُّ يَرُدُّ يَدُلُّ',
    18:'حَقٌّ رَبٌّ ظِلٌّ سِرٌّ خَطٌّ حَبٌّ جَدٌّ'
  }
  // Verse references are only attached to exact tokens of the existing Hafs reference.
  const refs={'خَلَقَ':'113:2','وَقَبَ':'113:3','حَسَدَ':'113:5','هُوَ':'112:1','أَحَدٌ':'112:1'}
  let extras
  function bank(){
    if(extras)return extras
    extras={}
    for(const [ch,list] of Object.entries(words)){
      const values=typeof list==='string'?list.split(' '):list
      values.forEach((ar,i)=>{
        const ref=refs[ar],id='apply_'+ch+'_'+i
        extras[id]={id,ar,ch:+ch,ref,tip:ref?'Qur’an · '+ref+' · read this word in its connected form.':'Read the print without a model. Listen for every vowel.'}
      })
    }
    return extras
  }
  function extra(k){
    const u=UNSEEN_TRANSFER_BANK.find(u=>u.id===k)||bank()[k]
    if(u)return u
    if(!/^order_\d+_\d+$/.test(k))return
    const [a,b]=k.split('_').slice(1).map(Number),letters=getChapter(1).islands.flatMap(i=>i.tiles)
    if(!letters[a]||!letters[b])return
    return {id:k,ar:letters[a].ar+'   '+letters[b].ar,ch:1,tip:'Name the letters from right to left.',order:true}
  }
  function fresh(chId,limit=2,letters=null) {
    const ch=getChapter(chId), seen=memory().seen
    let pool
    if(chId===1){
      const tiles=ch.islands.flatMap(i=>i.tiles)
      pool=[]
      for(let a=0;a<tiles.length;a++)for(let b=0;b<tiles.length;b++){
        if(a===b||letters&&(!letters.includes(tiles[a].id)||!letters.includes(tiles[b].id)))continue
        pool.push(extra('order_'+a+'_'+b))
      }
    }else if(chId<=18) pool=Object.values(bank()).filter(t=>t.ch===chId)
    else if(chFlag(ch,'unseen'))pool=UNSEEN_TRANSFER_BANK.filter(t=>ch.oldId>=t.minCh&&ch.oldId<=t.maxCh)
    else return []
    const prior=new Set()
    if(chId!==1)for(const c of CHAPTERS){
      if(c.id>chId)break
      for(const i of c.allIslands)for(const t of i.tiles){
        const line=fold(t.ar)
        prior.add(line)
        line.split(' ').forEach(w=>prior.add(w))
      }
    }
    const result=[],used=new Set()
    for(const u of mix(pool).sort((a,b)=>Number(!!b.ref)-Number(!!a.ref))){
      const key=fold(u.ar)
      if(!key||seen[key]||prior.has(key)||used.has(key))continue
      used.add(key);result.push(u)
      if(result.length>=limit)break
    }
    return result
  }
  function repairFor(ch,misses) {
    const tiles=ch.islands.flatMap(i=>i.tiles)
    const keys=misses.map(x=>extra(x)).filter(Boolean).map(t=>fold(t.ar))
    const letters=s=>s.replace(/[\u064b-\u065f\u0670\s]/g,'')
    const overlap=t=>Math.max(...keys.map(s=>[...letters(t.ar)].filter(x=>letters(s).includes(x)).length / Math.max(1,letters(t.ar).length)))
    return tiles.sort((a,b)=>overlap(b)-overlap(a)).slice(0,2).map(t=>t.id)
  }
  function fail(ch,flagged,misses) {
    const p=memory()
    const repairs=Array.from(new Set([...flagged,...(misses.length?repairFor(ch,misses):[])]))
    p.recheck[ch.id]={misses,repairs,day:day()}
    delete state.passed[ch.id]
    for(const id of repairs) {
      const m=getMastery(id)
      Object.assign(m,{score:.2,cleanFinalHits:0,stage:0,cooldown:0,placedDone:true})
      m.mistakes++;syncMasteryHits(m)
      match(TILES_BY_ID[id],false)
    }
    state.boosters[ch.id]=repairs
    return repairs
  }
  function checkAgain(chId){
    exitSession()
    state.activeChapterId=chId
    screen='map';saveState();render()
    openAdultGate('checkpoint')
  }
  function beforeReveal(t) {
    if(t.parts) return t.parts.map(k=>TILES_BY_ID[k].ar).join(' ')
    return t.ar
  }
  function speak(t,callback){
    const s=session,seq=s?.roundSeq
    const list=t.parts||[t.id]
    function play(i){
      if(session!==s||session?.roundSeq!==seq)return
      playClip(quizAudioKey(list[i]),()=>i+1===list.length?callback():play(i+1))
    }
    play(0)
  }
  function finalDeck(s) {
    if(s.readFinish||state.isTest||s.quickPlacementActive)return []
    s.readFinish=true
    const groups={i29b_1:[[1,2],[3]],i29b_2:[[4,5]],i29b_3:[[6,7,8]]}
    if(groups[s.islId])return groups[s.islId].map(row=>{
      const parts=row.map(n=>'p29b_0'+n)
      return {parts,ar:parts.map(k=>TILES_BY_ID[k].ar).join(' ')}
    })
    const contrast={
      i24a_1:['p14a_02','p24a_02'],i26a_1:['p17a_02','p26a_02'],
      i28a_1:['p20a_02','p28a_02'],i30a_1:['p14a_02','p30a_02'],
      i41a_2:['p41a_07','p41a_08']
    }[s.islId]
    if(contrast?.every(k=>TILES_BY_ID[k]))return mix(contrast).map(k=>TILES_BY_ID[k])
    return mix(s.tiles).sort((a,b)=>getMastery(b.id).mistakes-getMastery(a.id).mistakes).slice(0,3)
  }
  function tip(ch) {
    return ({
      1:'Name the letter',2:'Say the sound',3:'Say the sound',4:'Say the sound',
      6:'Short or long?',7:'Short or long?',8:'Short or long?',9:'Listen for the ending',
      10:'Listen for the ending',11:'Listen for the ending',12:'Close the syllable',
      13:'Stretch or glide?',15:'Hold the doubled sound',16:'Hold the doubled sound',17:'Hold the doubled sound'
    })[ch]||'Read aloud'
  }
  function report(){
    const p=memory(), a=Object.values(p.oral)
    const recent=p.history.filter(h=>day()-h.day<=13&&h.firstToday)
    const rate=items=>items.length?items.filter(h=>h.ok).length+' of '+items.length:'—'
    const due=reviews(state.activeChapterId).length
    const todo=readingList(getChapter(state.reading?.ch||1)).length
    const progress=CHAPTERS.filter(ch=>ch.id<=(state.reading?.ch||1)||state.unlocked[ch.id]).map(ch=>{
      const c=coverage(ch)
      const status=c.ready?'Retained and applied':c.transfer?'New example read':'Practice'
      return '<p><strong>'+ch.id+' · '+escHtml(ch.enTitle)+'</strong><br>'+c.complete+' of '+c.total+' lessons retained · '+status+'</p>'
    }).join('')
    const checked=Object.values(EMBEDDED_CLIPS).filter(c=>c.verdict==='REVIEW'||c.verdict==='UNCHECKED').length
    return '<section class="practice-report"><div class="pr-tag">Reading aloud · Last 14 days</div>'+
      '<h3>What did '+escHtml(state.profileName)+' read?</h3><div class="pr-grid">'+
      [['First reads',rate(recent)],['New examples',rate(recent.filter(h=>h.fresh))],['On a later day',rate(recent.filter(h=>h.delayed))],['Solo review due',due]].map(([label,n])=>'<div><strong>'+n+'</strong>'+label+'</div>').join('')+
      '</div><p>'+a.filter(m=>m.retained).length+' items read independently on separate days. Solo stars measure matching and practice.</p>'+
      '<button class="btn-primary" onclick="Reading.home()">Read with Baba'+(todo?' · '+todo+' ready':'')+'</button>'+
      '<details><summary>Reading by chapter</summary><p>Each lesson needs a correct read on two different days. For letters, check every letter. A new example and a passed adult check show application. Familiar surahs lead to a separate paper check.</p>'+progress+'</details>'+
      '<details><summary>Teacher listening list · '+checked+' clips</summary><p>Check the slow sounds and quiz audio. The list includes edited and unchecked clips and automated warnings. Save your decision on this device.</p>'+
      '<div class="review-scroll">'+Object.entries(EMBEDDED_CLIPS).filter(([,c])=>['REVIEW','UNCHECKED'].includes(c.verdict)).sort(([a],[b])=>a.localeCompare(b)).map(([k,c])=>{
        const target=TILES_BY_ID[k.split('__')[0]], safe=escHtml(k)
        const status=p.audio?.[k]
        return '<div><b class="arabic-display" dir="rtl">'+escHtml(target?.ar||c.ttsUsed)+'</b><small>'+safe+'</small><button class="btn-sec" onclick="playClip(\''+safe+'\',null,1,true)">Listen</button>'+
        (getClipMeta(k+'__darj')?'<button class="btn-sec" onclick="playClip(\''+safe+'__darj\')">Quiz</button>':'')+
        '<select aria-label="Review '+safe+'" onchange="Practice.audio(this,\''+safe+'\')">'+['Pending','Approved','Redo'].map(v=>'<option '+(v===status?.value&&status.stamp===stamp(c,k)?'selected':'')+'>'+v+'</option>').join('')+'</select></div>'
      }).join('')+'</div></details></section>'
  }
  function stamp(c,key) {
    let x=0
    const contents=c.mp3Base64+'|'+c.ttsUsed+'|'+(TILES_BY_ID[key.split('__')[0]]?.ar||'')
    for(let i=0;i<contents.length;i++) x=(Math.imul(31,x)+contents.charCodeAt(i))|0
    return x
  }
  function audio(select,k) {
    const p=memory()
    ;(p.audio||={})[k]={value:select.value,stamp:stamp(EMBEDDED_CLIPS[k],k),day:todayIso()}
    saveState()
  }
  // References only. The child uses paper and the adult confirms a suitable start and stop.
  const selections=['96:1–5','90:1–4','91:1–5','95:1–3','100:1–5','101:1–5','99:1–5','87:1–5','88:1–7','93:1–5','94:1–4','97:1–3','89:1–5','86:1–4','82:1–5','84:1–5','85:1–3','92:1–4','78:1–5','79:1–5']
  function paperCount(){
    return new Set(memory().paper.filter(r=>r.pass).map(r=>r.day)).size
  }
  function paperReady(){
    return (state.reading?.passed?.[34]||state.passed[34])&&!state.reading?.revisit&&!Object.keys(memory().recheck).length
  }
  function paperAction(action,i){
    if(modal?.type!=='graduation'||state.isTest)return
    const p=memory()
    if(action==='undo'){
      if(p.paper[i])p.paper[i].pass=false
    }else if(paperReady()&&modal.ref&&selections.includes(modal.ref)&&!p.paper.some(r=>r.ref===modal.ref)){
      if(action==='pass'&&(!['new-print','first-try','joins','stop','restart'].every(id=>document.getElementById(id)?.checked)||p.paper.some(r=>r.pass&&r.day===day())))return
      p.paper.push({ref:modal.ref,pass:action==='pass',day:day(),date:todayIso(),result:action})
      modal.ref=null
    }
    state.graduatedMushaf=paperCount()>=2
    if(state.graduatedMushaf)state.earnedBadges.mushaf_graduate=true
    else delete state.earnedBadges.mushaf_graduate
    saveState();render()
  }
  function paper(){
    const p=memory()
    const ready=paperReady()
    const used=p.paper.map(r=>r.ref)
    if(!modal.ref)modal.ref=mix(selections.filter(ref=>!used.includes(ref)))[0]
    const tested=p.paper.some(r=>r.pass&&r.day===day())
    const action=a=>'onclick="Practice.paperAction(\''+a+'\')"'
    let form='<p>Finish the final chapter and any rechecks with an adult first.</p>'
    if(state.graduatedMushaf)form='<h3>★ Independent paper reading</h3><p>Celebrate both first readings. Keep working on tajwīd with a teacher.</p>'
    else if(tested) form='<p>Beautiful work. Return on another day for a different passage.</p>'
    else if(ready&&!state.isTest)form=modal.ref?'<h3>Open the printed muṣḥaf at '+modal.ref+'</h3><p>Choose suitable starting and stopping points. Keep this screen with the adult. Pick another passage if this one is memorized.</p>'+
      [['new-print','Unfamiliar passage'],['first-try','Accurate first reading without help'],['joins','Connected the words'],['stop','Stopped appropriately'],['restart','Read again from a second suitable starting point']].map(([k,v])=>'<label class="paper-check"><input type="checkbox" id="'+k+'" onchange="document.getElementById(\'paper-pass\').disabled=document.querySelectorAll(\'.paper-check input:checked\').length<4"> '+v+'</label>').join('')+
      '<div class="paper-buttons"><button class="btn-primary" id="paper-pass" disabled '+action('pass')+'>Read independently</button><button class="btn-sec" '+action('practice')+'>Needs practice</button><button class="btn-sec" '+action('skip')+'>Another passage</button></div>':'<p>All available passages have been shown. Ask a teacher for another unfamiliar passage.</p>'
    return '<div class="modal-bg"><div class="sheet practice-report" role="dialog"><div class="pr-tag">Paper reading · '+paperCount()+' of 2 days</div>'+form+
      p.paper.map((r,i)=>r.pass?'<p>'+escHtml(r.ref)+' · '+escHtml(r.date)+' <button class="btn-sec" onclick="Practice.paperAction(\'undo\','+i+')">Undo</button></p>':'').join('')+
      '<details><summary>Practice passages · 5</summary>'+MUSHAF_GRADUATION_PASSAGES.map(r=>'<p>'+escHtml(r.ref)+'</p><div class="arabic-display" style="font-size:26px;line-height:2" dir="rtl">'+r.ar+'</div>').join('')+
      '</details><button class="btn-gold" onclick="closeModal()">Done</button></div></div>'
  }
  // Slow recordings with a disputed component use the complete spoken word until reviewed.
  const wholeOnly=new Set(['p22a_19','p39b_01','p39b_08','p39b_17','p39b_24','p46a_17','p46b_16','p48a_01','p48b_01','p48b_07','p48b_16'])
  function sound(k){
    return wholeOnly.has(k)&&EMBEDDED_CLIPS[k]?.verdict==='REVIEW'&&getClipMeta(k+'__darj')?k+'__darj':k
  }
  return {mix,day,coverage,sound,allowed,memory,match,tried,expose,warmup,readingList,reviews,fresh,extra,adult,repairFor,fail,checkAgain,finalDeck,beforeReveal,speak,tip,report,audio,paper,paperCount,paperAction}
})()
