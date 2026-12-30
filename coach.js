// The Solo lesson: what to bring back, what is new, how hard, and when to stop.
// It follows sounds, not cards. A word made only of sounds the child knows is reading practice, not something new to drill.
const Coach=(()=>{
 const LESSON=510,HALF=270                       // seconds of real work in a day's lesson, and its resting place
 const day=()=>Practice.day(),card=k=>Practice.memory().cards[k],learned=k=>isTileMastered(k)
 /** What the coach keeps about this child: today's clock, cards resting until tomorrow, and how well this child holds on to things. */
 function me(){
  const c=state.coach||={fit:1,rest:{}}
  if(c.day!==day()){c.day=day();c.sec=0;c.half=false;c.done=false;c.rest={}}
  return c
 }
 // ---- the sounds a card is made of
 let byAr
 const cache=new Map()
 function parts(t){
  if(!t)return []
  if(cache.has(t.id))return cache.get(t.id)
  if(!byAr){byAr={};for(const c of CHAPTERS)for(const i of c.islands)for(const x of i.tiles)byAr[x.ar]??=x.id}
  let out=[]
  if(t.segs?.length>1&&!isVerseTile(t)){out=t.segs.map(s=>byAr[s.t.replace(/ـ/g,'').trim()]).filter(k=>k&&k!==t.id);if(out.length!==t.segs.length)out=[]}
  else{const l=getBaseSingleLetter(t.ar),k=l&&byAr[l];if(k&&k!==t.id&&TILES_BY_ID[k].chapterId<t.chapterId)out=[k]}
  cache.set(t.id,out);return out
 }
 const isWord=t=>parts(t).length>1
 // Letters change shape when they join. A word is read on sight when its sounds are known and at most one joined shape in it is new.
 const joined=t=>(t.segs||[]).map(s=>s.t).filter(x=>x.includes('ـ')).map(x=>(x.startsWith('ـ')?'<':'')+x.match(/[\u0621-\u063a\u0641-\u064a\u0671]/)?.[0]+(x.endsWith('ـ')?'>':''))
 function readable(t){
  if(!isWord(t)||!parts(t).every(learned))return false
  const need=new Set(joined(t));if(need.size<2)return true
  for(const k in state.tileMastery)if(TILES_BY_ID[k]&&learned(k))for(const j of joined(TILES_BY_ID[k]))need.delete(j)
  return need.size<2
 }
 const heard=k=>{const c=state.reading?.cards?.[k];return !!c&&c.score>=.95&&c.cleanFinalHits>=1}
 // ---- memory. S is the number of days after which nine in ten would still be right.
 const recall=(t,s)=>Math.pow(1+(19/81)*t/s,-.5)
 const OLD=[1,3,7,14]
 /** Every answer teaches the memory something. `soft`: the sound was met inside a word, or the child judged it alone. */
 function review(k,ok,soft){
  const c=Practice.card(k),d=day(),m=me()
  if(c.s==null&&c.last!=null&&learned(k))c.s=OLD[c.level||0]
  if(!ok){
   if(c.s!=null&&c.last!==d&&!soft)m.fit=Math.max(.4,m.fit*Math.exp(-.25*recall(d-c.last,c.s*m.fit)))
   c.s=c.s==null?null:Math.max(.6,c.s*.4);c.level=0;c.due=d+1;c.hard=true;c.last=d
   return
  }
  if(c.s==null){if(!learned(k)){c.last=d;return} c.s=c.hard?1:2.5;c.due=d+1;c.last=d;return}
  if(c.last===d&&c.due>d)return
  const t=Math.max(0,d-(c.last??d)),R=recall(t,c.s*m.fit)
  if(t>=1&&!soft)m.fit=Math.min(2.5,m.fit*Math.exp(.12*(1-R)))
  if(t>=1)c.s*=1+(soft?.5:1)*15*Math.pow(c.s,-.14)*(Math.exp(.94*(1-R))-1)
  c.due=d+Math.max(1,Math.min(120,Math.round(c.s*m.fit)));c.last=d;c.hard=false;c.level=Math.min(3,(c.level||0)+1)
  if(c.help&&learned(k))delete c.help
 }
 /** A game or reading answer about a card, with what it says about the sounds inside it. */
 function answered(t,ok,soft){
  const c=Practice.card(t.id)
  if(isWord(t)){
   if(ok)for(const k of new Set(parts(t)))if(learned(k))review(k,true,true)
   if(ok&&!c.hard&&learned(t.id)){c.due=99999;c.last=day();return}     // read straight from its sounds: nothing to remember on its own
   if(c.due===99999&&!ok)c.s=1
  }
  review(t.id,ok,soft)
 }
 // ---- what comes back today: the most faded first, words that carry several faded sounds before single sounds
 function dueNow(chId,limit=99){
  const d=day(),m=me(),cards=Practice.memory().cards
  return Object.keys(cards).filter(k=>TILES_BY_ID[k]?.chapterId<=chId&&cards[k].due<=d&&(learned(k)||cards[k].help||cards[k].repair)&&m.rest[k]!==d)
   .map(k=>{const c=cards[k];return [k,recall(Math.max(0,d-(c.last??d-3)),(c.s??OLD[c.level||0])*m.fit)-(c.hard||c.repair?.3:0)]}).sort((a,b)=>a[1]-b[1]).slice(0,limit).map(x=>x[0])
 }
 function queue(chId,skip){
  const due=dueNow(chId,24).filter(k=>!skip.has(k)),left=new Set(due),out=[]
  const words=Practice.mix(CHAPTERS.filter(c=>c.id<=chId).flatMap(c=>c.islands.flatMap(i=>i.tiles)).filter(t=>isWord(t)&&learned(t.id)&&!skip.has(t.id)))
  while(left.size&&out.length<18){
   const best=words.map(t=>[t,new Set(parts(t).filter(k=>left.has(k))).size]).sort((a,b)=>b[1]-a[1])[0]
   if(best?.[1]>1&&!out.includes(best[0].id)){out.push(best[0].id);parts(best[0]).forEach(k=>left.delete(k));words.splice(words.indexOf(best[0]),1)}
   else{const k=due.find(x=>left.has(x));left.delete(k);out.push(k)}
  }
  return out
 }
 // ---- the clock. Only time at work counts, and only between cards.
 let tickAt=0,tickFor=null
 function tick(){
  const now=Date.now(),c=me()
  if(tickFor===session&&session)c.sec+=Math.min(40,Math.max(0,(now-tickAt)/1000))
  tickAt=now;tickFor=session
  if(session?.isDailyQuest)session.dailyBeads=Math.min(session.dailyBeadGoal,Math.floor(c.sec/LESSON*session.dailyBeadGoal))
 }
 function stop(){
  const c=me()
  if(!session.isDailyQuest||session.isBooster)return null
  if(c.sec>=LESSON&&!c.done)return 'done'
  if(c.sec>=HALF&&!c.half&&c.sec<LESSON-90)return 'half'
  return null
 }
 function paused(kind){
  const c=me();session.pauseKind=kind
  if(kind==='half')c.half=true
  else{c.done=c.half=true;recordHabitDay();state.dailyQuestsDone++;checkAndAwardBadges(false)}
  saveState();session.stepType='pause';playChime('win');render()
 }
 /** Going on after the day's lesson starts a new stretch. Nothing is lost by stopping. */
 function goOn(){const c=me();if(c.done){c.sec=0;c.half=c.done=false}tickAt=Date.now();session.dailyBeads=0}
 // ---- hard cards
 const resting=k=>me().rest[k]===day()
 const missed=k=>session?.sessionMistakes?.[k]||0
 function rest(k){
  const c=Practice.card(k);me().rest[k]=day()
  c.due=day()+1;c.hard=true
  if(c.restDay!==day()){c.restDay=day();c.rests=(c.rests||0)+1}
  if(c.rests>=2)c.help=true                    // two days is enough alone: the parent hears it, and the path goes on
 }
 const needsHelp=k=>!!card(k)?.help
 /** Two choices after a second miss, three while the lesson is going badly, four otherwise. */
 function choices(t){
  if(session.check)return 4
  if(missed(t.id)>=2)return 2
  const r=session.recent||[],a=r.length<6?1:r.filter(Boolean).length/r.length;return a<.6?2:a<.8?3:4       // aims for about five right out of six
 }
 function note(ok){(session.recent||=[]).push(ok);if(session.recent.length>8)session.recent.shift()}
 /** How a new card is first met: read it, try it, or be taught. */
 function way(t){
  if(session.isBooster||missed(t.id))return 'teach'
  if(heard(t.id))return 'try'
  if(readable(t))return 'read'
  const p=parts(t)
  if(p.length===1&&learned(p[0])&&(session.tryMiss||0)<2){
   const same=getChapter(t.chapterId).islands.flatMap(i=>i.tiles).filter(x=>parts(x).length===1&&learned(x.id)).length
   if(same>=4)return 'try'                     // the mark is understood: see whether this letter follows by itself
  }
  return 'teach'
 }
 function meet(t,idx){
  const w=way(t),m=getMastery(t.id)
  if(w==='teach')return launchLessonStep(idx,{spotlightUnlock:idx>0,afterAction:'adaptive'})
  ;(session.trial||={})[t.id]=w
  if(w==='read'){session.sightThen='coach';return launchSightDeck([t])}
  m.score=.74;launchQuizRound(t,'quiz',false,null)
 }
 /** A first try that went wrong: now it is taught. */
 function tryFailed(t){
  const w=session.trial?.[t.id];if(!w)return false
  delete session.trial[t.id];if(w==='try'&&parts(t).length===1)session.tryMiss=(session.tryMiss||0)+1
  getMastery(t.id).score=isWord(t)?.3:.1;return true
 }
 function afterRead(t,ok){
  const m=getMastery(t.id)
  if(ok){m.score=.74;return launchQuizRound(t,'quiz',false,null)}
  delete session.trial?.[t.id];m.score=.3;m.builtDone=false;pickNextAdaptiveStep()
 }
 // ---- the end of a chapter: words nobody has shown them, where the recorded sounds can build them
 const NEW={2:'نَصَرَ فَتَحَ دَخَلَ خَرَجَ جَلَسَ نَظَرَ غَسَلَ مَسَحَ نَزَلَ رَجَعَ وَصَلَ وَقَفَ سَكَنَ بَحَثَ طَبَخَ حَضَرَ',
  3:'شَهِدَ حَزِنَ تَعِبَ كَبِرَ سَلِمَ عَمِلَ فَهِمَ حَفِظَ مَرِضَ نَدِمَ غَرِقَ سَهِرَ لَبِسَ قَبِلَ',
  4:'كَرُمَ كَبُرَ صَغُرَ حَسُنَ بَعُدَ قَرُبَ سَهُلَ كَثُرَ ضَعُفَ رُفِعَ قُتِلَ خُلِقَ ذُكِرَ نُصِرَ'}
 const say={}
 function newWords(chId){
  parts({id:'',ar:''});const known=new Set(CHAPTERS.flatMap(c=>c.islands.flatMap(i=>i.tiles.map(t=>t.ar))))
  return (NEW[chId]||'').split(' ').filter(w=>w&&!known.has(w)).map((ar,i)=>{
   const segs=ar.match(/[^\u064b-\u0652][\u064b-\u0652]+/g),keys=segs.map(s=>byAr[s])
   if(!keys.every(k=>k&&clipSourceExists(quizAudioKey(k))))return null
   const id='new_'+chId+'_'+i;say[id]=keys
   const joins=s=>s&&!/^[اأإآءدذرزوؤىة]/.test(s)                 // drawn joined exactly like the book's words, so nothing marks them as new
   return TILES_BY_ID[id]||=({id,ar,k:'w',segs:segs.map((t,n)=>({t:(joins(segs[n-1])?'ـ':'')+t+(n<segs.length-1&&joins(t)?'ـ':''),c:'ink'})),darj:ar,tts:ar,chapterId:chId,d:[],fresh:true})
  }).filter(Boolean)
 }
 const spoken=k=>say[String(k).replace(/__darj$/,'')]
 const checkOf=ch=>(Practice.memory().check||={})[ch]||{tries:0}
 const checkReady=ch=>checkOf(ch).day!==day()
 function startCheck(chId){
  const ch=getChapter(chId),tiles=ch.islands.flatMap(i=>i.tiles),words=Practice.mix(newWords(chId)).filter(t=>say[t.id].every(learned)).slice(0,5)
  const hard=Practice.mix(tiles).sort((a,b)=>(getMastery(b.id).mistakes||0)-(getMastery(a.id).mistakes||0)).slice(0,8-words.length)
  startAdaptiveSession(chId,'ch'+chId+'_check',tiles,false,'check')
  session.check={list:Practice.mix([...hard,...words]).map(t=>t.id),at:0,right:0,missed:[],pool:[...tiles,...newWords(chId)]};pickNextAdaptiveStep()
 }
 function checkStep(){
  const c=session.check
  if(c.at<c.list.length)return launchQuizRound(TILES_BY_ID[c.list[c.at]],'quiz',true,null)
  const chId=session.chId,k=checkOf(chId),n=c.list.length;k.tries++;k.day=day();k.right=c.right;k.n=n
  // It opens the next chapter, or gives a day of practice first. It never closes the road: the third time it opens and the parent is told.
  k.pass=c.right>=n*.75||k.tries>=2&&c.right>=n*.6||k.tries>=3
  Practice.memory().check[chId]=k
  if(k.pass){const next=nextChapterId(chId);if(next)state.unlocked[next]=true}
  else me().done=me().half=true              // enough for today: it comes back tomorrow, after a warm-up of what was missed
  for(const id of c.missed)for(const p of spoken(id)||[id]){const m=Practice.card(p);m.due=day();m.repair=true;if(k.tries>=3)m.help=true}
  session.checkDone={...k};session.stepType='mastered';recordHabitDay();saveState();checkAndAwardBadges(true);playChime('win');render()
 }
 function checkTap(t,choice){
  const c=session.check,seq=session.roundSeq,ok=choice===t.id;session.interactions++;c.at++
  for(const k of spoken(t.id)||[t.id])if(ok&&learned(k))review(k,true,true)
  if(ok){c.right++;session.quizPhase='correct';session.feedbackId=choice;playChime('star');saveState();render();scheduleSessionTimer(()=>pickNextAdaptiveStep(),720,seq)}
  else{c.missed.push(t.id);saveState();runInPlaceRepair(t.id,choice)}
 }
 /** Whether the next chapter may open: the check was passed, a parent passed the chapter, or it was already open. */
 const cleared=ch=>!!(state.unlocked[nextChapterId(ch)]||state.passed[ch]||checkOf(ch).pass||state.isTest)
 // ---- one step of the lesson
 function next(){
  const s=session;tick()
  if(s.check)return checkStep()
  const open=s.tiles.filter(t=>!learned(t.id)&&!resting(t.id)&&!needsHelp(t.id)),all=s.tiles.every(t=>learned(t.id)||needsHelp(t.id))
  if(all){
   const deck=s.readAlone?[]:Practice.finalDeck(s)
   if(deck.length)return launchReadToMe(deck,'lesson')
   if(s.isBooster)delete state.boosters[s.chId]
   state.islandLessonDone[s.islId]=true;syncChapterProgression();saveState()
   if(s.isDailyQuest&&me().sec>=LESSON-45){me().done=true;recordHabitDay();state.dailyQuestsDone++}
   else if(!s.isDailyQuest)recordHabitDay()
   saveState();checkAndAwardBadges(true);s.stepType='mastered';playChime('win');return render()
  }
  const p=stop();if(p)return paused(p)
  if(!open.length)return paused('rest')
  // what faded comes first, then between the new cards
  if(s.isDailyQuest&&!s.queue)s.queue=queue(s.chId,new Set(s.tiles.filter(t=>!learned(t.id)).map(t=>t.id)))
  // Remembering comes before adding: with much to bring back, up to half the lesson goes to it.
  if(s.queue?.length&&((s.reviewed||0)<4||s.queue.length>(me().fit<.9?1:5)&&me().sec<LESSON*(me().fit<.9?.75:.5)||s.interactions-(s.lastReview??-9)>=4)){
   s.reviewed=(s.reviewed||0)+1;s.lastReview=s.interactions
   return launchQuizRound(TILES_BY_ID[s.queue.shift()],'quiz',true,null)
  }
  let live=s.tiles.slice(0,s.unlockedCount).filter(t=>open.includes(t))
  const fresh=live.find(t=>getMastery(t.id).score<=0)
  if(fresh)return meet(fresh,s.tiles.indexOf(fresh))
  if(s.unlockedCount<s.tiles.length&&live.every(t=>getMastery(t.id).score>=.5)&&live.filter(t=>getMastery(t.id).mistakes).length<2){
   const i=s.unlockedCount++;state.islandUnlock[s.islId]=s.unlockedCount;s.justUnlockedId=s.tiles[i].id;saveState()
   return next()
  }
  // the whole row once, when everything in it has been taught
  if(!state.islandLessonDone[s.islId]&&s.unlockedCount>=s.tiles.length){
   if(s.taught>=3)return launchReadRow()
   state.islandLessonDone[s.islId]=true
  }
  const ready=live.filter(t=>getMastery(t.id).cooldown<=0&&t.id!==s.lastTestedId)
  const build=ready.find(t=>{const m=getMastery(t.id);return !m.builtDone&&m.score>=.25&&m.score<.65&&((t.segs?.length>=2&&t.segs.length<=4&&!isVerseTile(t))||(isVerseTile(t)&&t.words?.length>=2))})
  if(build)return launchBuilderRound(build)
  const decode=ready.find(t=>{const m=getMastery(t.id);return chFlag(t.chapterId,'decode')&&!isVerseTile(t)&&t.segs?.length>=2&&!m.decodedDone&&m.score>=.45&&m.score<.9})
  if(decode)return launchSilentDecoder(decode)
  if(ready.length){
   ready.sort((a,b)=>getMastery(a.id).score-getMastery(b.id).score||(getMastery(a.id).lastSeenAt||0)-(getMastery(b.id).lastSeenAt||0))
   return launchQuizRound(ready[0],'quiz',false,s.lastConfusedWith[ready[0].id]||null)
  }
  // a breath between two tries of the same card
  if(s.queue?.length){s.lastReview=s.interactions;return launchQuizRound(TILES_BY_ID[s.queue.shift()],'quiz',true,null)}
  const other=Practice.mix([...s.tiles,...s.spiralPool].filter(t=>learned(t.id)&&t.id!==s.lastTestedId)).sort((a,b)=>(getMastery(a.id).lastSeenAt||0)-(getMastery(b.id).lastSeenAt||0))[0]||live.find(t=>t.id!==s.lastTestedId)||live[0]
  launchQuizRound(other,'quiz',learned(other.id),null)
 }
 /** Scores an answer in the matching game. Returns what should happen next for a wrong one. */
 function right(t,ms){
  const s=session,m=getMastery(t.id),was=learned(t.id);note(true)
  if(s.isSpiralRound&&was){answered(t,true);return}
  const quick=ms<2600&&!missed(t.id)&&!m.mistakes,need=!m.mistakes?1:m.mistakes<=2?2:3    // a card that was hard has to be right more than once
  if(s.stepType==='placement'){m.score=.5;m.cleanFinalHits=0}
  else if(s.roundCueLevel!=='none')m.score=quick?.74:Math.min(.74,+(m.score+.25).toFixed(3))
  else if((m.streak=(m.streak||0)+1)<need){m.score=.8;m.cleanFinalHits=1}
  else{m.score=1;m.cleanFinalHits=2;m.learnedOn=todayIso();if(s.trial?.[t.id]){delete s.trial[t.id];if(isWord(t))m.readFirst=true}}
  answered(t,true)
 }
 function wrong(t,choice){
  const s=session,m=getMastery(t.id);note(false)
  m.mistakes++;m.confusedWith[choice]=(m.confusedWith[choice]||0)+1;bumpPairEma(t.id,choice)
  s.lastConfusedWith[t.id]=choice
  if(s.isSpiralRound&&learned(t.id)){             // it faded: bring it back twice today and tomorrow. It is not taken away.
   answered(t,false);const again=(s.again||={});again[t.id]=(again[t.id]||0)+1
   if(again[t.id]<=2){(s.queue||=[]).splice(Math.min(1,s.queue.length),0,t.id)}
   for(const k of parts(t))if(card(k)?.due<=day()&&!s.queue.includes(k))s.queue.push(k)
   return
  }
  s.sessionMistakes[t.id]=missed(t.id)+1
  if(!tryFailed(t)){m.score=Math.max(.2,+(m.score-.22).toFixed(3));m.stage=Math.max(0,m.stage-1)}
  m.cleanFinalHits=0;m.streak=0;Practice.card(t.id).hard=true
 }
 /** After a correction: another way of learning the card, or rest. Returns true when it took over. */
 function another(t){
  if(session.check){pickNextAdaptiveStep();return true}
  const n=missed(t.id),m=getMastery(t.id)
  if(session.isSpiralRound)return false
  if(m.score<=.1){m.score=0;return false}         // a first try that failed: next() now teaches it
  if(n===3){
   const i=session.tiles.findIndex(x=>x.id===t.id)
   if(i>=0){if(chFlag(t.chapterId,'trace')&&getLetterAnatomy(t))launchTraceCanvas(t,'adaptive');else launchLessonStep(i,{afterAction:'adaptive'});session.teachAfterAction='adaptive';return true}
  }
  if(n>=5&&!session.isBooster){rest(t.id);saveState()}
  return false
 }
 // ---- what a parent and a child are told. `p` is any child's record, not only the one that is open.
 const got=(p,k)=>{const m=p.tileMastery?.[k];return !!m&&m.score>=.95&&m.cleanFinalHits>=1}
 function story(p){
  const ch=getChapter(p.activeChapterId||1),tiles=ch.islands.flatMap(i=>i.tiles),real=t=>t.k==='w',words=tiles.filter(real),sounds=tiles.filter(t=>!real(t))
  const n=l=>l.filter(t=>got(p,t.id)).length,since=new Date(Date.now()-6*864e5).toLocaleDateString('en-CA')
  const mix=Object.entries(p.pairEma||{}).flatMap(([a,o])=>Object.entries(o).map(([b,v])=>[a,b,v+(p.pairEma[b]?.[a]||0)])).filter(x=>x[2]>=1&&TILES_BY_ID[x[0]]&&TILES_BY_ID[x[1]]&&TILES_BY_ID[x[0]].k!=='w').sort((a,b)=>b[2]-a[2])[0]
  const cards=p.practice?.cards||{},read=p.reading?.cards||{}
  const hear=Object.keys(cards).filter(k=>TILES_BY_ID[k]&&!TILES_BY_ID[k].fresh&&(cards[k].help||cards[k].repair||cards[k].hard||got(p,k)))
   .map(k=>{const r=read[k],o=p.practice?.oral?.[k];return [k,(cards[k].help?100:0)+(cards[k].repair||cards[k].hard?40:0)+(r?.cleanFinalHits?0:20)+(TILES_BY_ID[k].chapterId===ch.id?10:0)-(o?.last===day()?200:0)+(cards[k].last||0)/1e6]}).filter(x=>x[1]>0).sort((a,b)=>b[1]-a[1]).slice(0,6).map(x=>x[0])
  return {ch,days:(p.habitDays||[]).filter(d=>d>=since).length,sounds:[n(sounds),sounds.length],words:[n(words),words.length],mix:mix?[mix[0],mix[1]]:null,hear,
   help:Object.keys(cards).filter(k=>cards[k].help&&TILES_BY_ID[k])}
 }
 /** Every word this child has learned to read, newest first. */
 const shelf=()=>CHAPTERS.flatMap(c=>c.islands.flatMap(i=>i.tiles)).filter(t=>t.k==='w'&&learned(t.id)).sort((a,b)=>(getMastery(b.id).lastSeenAt||0)-(getMastery(a.id).lastSeenAt||0))
 const today=()=>Object.keys(state.tileMastery).filter(k=>state.tileMastery[k].learnedOn===todayIso()&&TILES_BY_ID[k])
 return {me,parts,isWord,review,answered,dueNow,tick,paused,goOn,choices,resting,missed,meet,afterRead,startCheck,checkTap,checkReady,checkOf,cleared,next,right,wrong,another,spoken,story,shelf,today,needsHelp,LESSON,HALF}
})()
