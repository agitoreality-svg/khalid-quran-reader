"""Solo release checks run against the shipped app (no placeholder audio).
CHROME=/path/to/chromium python tests/check_solo.py
"""
from pathlib import Path
import json, os, unicodedata
from playwright.sync_api import sync_playwright
import fixtures

ROOT = Path(__file__).resolve().parents[1]
os.chdir(ROOT)


def run(pw, url):
    b = pw.chromium.launch(executable_path=os.getenv("CHROME"), args=["--autoplay-policy=no-user-gesture-required"])
    c = b.new_context(viewport={"width":360,"height":740}, has_touch=True, is_mobile=True)
    p = c.new_page()
    errors = []
    p.on("pageerror", lambda err: errors.append(str(err)))
    p.set_default_timeout(12000)
    p.goto(url)
    ev = p.evaluate
    assert ev("typeof Practice === 'object' && !state.earOn && !FEATURE_FLAGS.VOICE_INPUT_ENABLED")
    assert ev("document.querySelector('[data-action=baba-home]')!==null")
    assert ev("CHAPTERS.every(chapterComplete) && Object.keys(TILES_BY_ID).length===1409")
    assert ev("CHAPTERS.flatMap(ch=>ch.islands).length===321")
    assert ev("""()=>{
      localStorage.setItem('alif.reader.khalid','oldPair')
      profileStore.profiles.alt=makeEmptyChildState('Alt','✦','Baba')
      switchChildProfile('alt');Reading.home()
      const ok=!document.querySelector('#reading [data-do=reset]')
      document.querySelector('#reading [data-do=solo]').click()
      switchChildProfile('khalid');Reading.home()
      const paired=!!document.querySelector('#reading [data-do=reset]')
      document.querySelector('#reading [data-do=solo]').click()
      localStorage.removeItem('alif.reader.khalid')
      return ok&&paired
    }""")
    print("PASS switched profiles keep their own pairing")
    # Check real container data and every derived playback path.
    duration = ev("""async()=>{
      const ctx=getCtx(), results={},bad=[]
      for(const [id,meta] of Object.entries(EMBEDDED_CLIPS)){
        try{
          if(meta.note?.includes('placeholder for the checks')) throw Error()
          const buf=await ctx.decodeAudioData(Uint8Array.from(atob(meta.mp3Base64),c=>c.charCodeAt(0)).buffer)
          if(buf.duration<.05||!buf.getChannelData(0).some(x=>Math.abs(x)>.005))throw Error()
          results[id]=Math.round(buf.duration*1000)
        }catch{bad.push(id)}
      }
      for(const [k,v] of Object.entries(BOOK_SLICES)){
        if(!results[v.src]||v.startMs>=results[v.src]-50||v.startMs>=v.endMs)bad.push(k)
      }
      for(const k of Object.keys(TILES_BY_ID)){
        if(!getClipMeta(k)||!getClipMeta(quizAudioKey(k)))bad.push(k)
      }
      return [Object.keys(results).length,bad]
    }""")
    assert not duration[1],duration
    print("PASS decoded", duration[0],"recordings and checked all 1,409 lesson/quiz routes")
    assert ev("""()=>{openBookChart('chart37'); return document.querySelector('.chart-cell .arabic-display')?.textContent==='أً'}""")
    # Source verification for early Quran tokens. Exact reference text apart from NFC ordering.
    verses=json.load(open("content/mushaf_reference.json"))["verses"]
    for t in ev("Array.from({length:18},(_,i)=>Practice.fresh(i+1,100)).flat().filter(x=>x.ref)"):
        assert unicodedata.normalize("NFC",t["ar"]) in unicodedata.normalize("NFC",verses[t["ref"]]).split(), t
    assert ev("""()=>{openChapterBook(1);launchIsland(1,'c1_6'); return !session&&screen==='book'}""")
    assert ev("""()=>{openChapterBook(1); return !document.querySelector('.book-row-header button.btn-primary').disabled}""")
    print("PASS printed chart, early verse tokens and book locks")
    ev("""()=>{state=makeEmptyChildState('Trial','✦','Baba');saveState();screen='map';render()
      const scores=[];const card=TILES_BY_ID.c1_baa;
      startAdaptiveSession(1,'c1_1',getChapter(1).islands[0].tiles,false,'lesson')
      for(let i=0;i<5;i++){
        launchQuizRound(card,'quiz',false,null)
        unveilQuizBoardInPlace(session.roundSeq)
        session.openedAt=Date.now()-3900
        handleQuizCardTap(card.id,session.choices.findIndex(t=>t.id===card.id))
        scores.push(getMastery(card.id).score)
      }
      window.silent=scores;exitSession()
    }""")
    assert ev("silent.at(-1)===1&&Object.keys(Practice.memory().oral).length===0&&!state.reading"),ev("silent")
    ev("""()=>{const t=TILES_BY_ID.p15a_01
      const i=getChapter(2).islands.find(i=>i.tiles.includes(t))
      startAdaptiveSession(2,i.id,i.tiles,false,'lesson')
      launchSilentDecoder(t)
      session.decodeAudioPlayed=true;getMastery(t.id).score=.50
      markDecodeResult(true);markDecodeResult(true)
    }""")
    assert ev("session.dailyBeads===2 && getMastery('p15a_01').score===.5"),ev("[session.stepType,session.dailyBeads,getMastery('p15a_01')]")
    ev("exitSession()")
    print("PASS no oral evidence for taps and no duplicate self-credit")
    ev("""()=>{
      const k='c1_baa',t=TILES_BY_ID[k]
      Practice.match(t,false); Practice.memory().cards[k].due=Practice.day()-1
      saveState()
    }""")
    p.reload()
    p.locator('[data-action=daily-quest]').click()
    p.wait_for_selector('[data-action=sight-reveal]')
    assert ev("session.activeTile.id==='c1_baa'&&!document.querySelector('.mastery-ring-item')&&!session.sightRevealed")
    p.locator('[data-action=sight-reveal]').click()
    p.locator('[data-action=sight-pass]').click()
    assert ev("Practice.memory().cards.c1_baa.due===Practice.day()+1&&!state.reading")
    ev("exitSession()")
    assert ev("""()=>{
      const t=TILES_BY_ID.c1_baa, orig=todayIso
      let offset=0; todayIso=()=>new Date(Date.UTC(2026,0,1+offset)).toISOString().slice(0,10)
      const m=Practice.memory(),steps=[]
      let retained=[]
      for(const n of [0,0,1,4,11]){
        offset=n;Practice.adult(t,true,'reading')
        steps.push(m.oral[t.id].due-Practice.day())
        retained.push(!!m.oral[t.id].retained)
      }
      Practice.adult(t,false,'reading',true);todayIso=orig
      return steps.join()==='1,1,3,7,14'&&retained.join()==='false,false,true,true,true'&&!m.oral[t.id].retained
    }""")
    print("PASS cold review after reload, 1/3/7/14 spacing and help resets retention")
    ev("""()=>{
      state=makeEmptyChildState('Trial','✦','Baba');state.activeChapterId=19;state.unlocked[19]=true;render()
      for(const t of getChapter(19).islands.flatMap(i=>i.tiles))Object.assign(getMastery(t.id),{score:1,cleanFinalHits:2})
      openCheckpoint(19)
      for(const t of modal.tiles)modal.marks[t.id]='pass'
      for(const [i,u] of modal.unseenTiles.entries())modal.unseenMarks[u.id]=i?'pass':'flag'
      submitCheckpoint();closeModal()
    }""")
    p.reload()
    assert ev("getNextRecommendedTarget(19).kind==='booster' && state.boosters[19].length>0&&!state.passed[19]")
    assert ev("""()=>{
      const ids=state.boosters[19]
      ids.forEach(k=>Object.assign(getMastery(k),{score:1,cleanFinalHits:2}))
      delete state.boosters[19]
      const rec=getNextRecommendedTarget(19)
      const missed=Practice.memory().recheck[19].misses
      return rec.kind==='recheck'&&missed.length===1&&Practice.fresh(19,10).every(t=>!missed.includes(t.id))
    }""")
    print("PASS failed fresh check still requires adult recheck after repairs and reload")
    result=ev("""()=>{
      state=makeEmptyChildState('Trial','✦','Baba');screen='map';render()
      for(const c of CHAPTERS){
        if(!state.unlocked[c.id])return ['locked',c.id]
        for(const i of c.islands){
          if(!Practice.allowed(c,i))return ['closed',i.id]
          const next=getNextRecommendedTarget(c.id)
          if(next.island?.id!==i.id)return ['incorrect recommendation',next.island?.id,i.id]
          for(const t of i.tiles)Object.assign(getMastery(t.id),{score:1,cleanFinalHits:2})
        }
        const rec=getNextRecommendedTarget(c.id)
        if(c.id===34?rec.kind!=='mushaf_done':rec.chId!==c.id+1)return ['wrong transition',c.id]
      }
      return Object.keys(Practice.memory().oral).length===0&&!state.graduatedMushaf
    }""")
    assert result is True,result
    print("PASS 321 lesson recommendations and 34 chapter transitions, no oral credit or graduation")
    ev("""()=>{state.passed[34]=true;Practice.memory().recheck[17]={};openGraduationExam()}""")
    assert not p.locator('#paper-pass').count()
    ev("""()=>{delete Practice.memory().recheck[17];openGraduationExam()}""")
    def submit():
        for el in p.locator(".paper-check input").all():el.check()
        p.locator('#paper-pass').click()
    first=ev('modal.ref')
    submit()
    assert ev('!state.graduatedMushaf&&Practice.paperCount()===1&&!document.getElementById("paper-pass")')
    ev('Practice.memory().paper[0].day--;openGraduationExam()')
    assert ev('modal.ref')!=first
    submit()
    assert ev('state.graduatedMushaf')
    p.get_by_text('Undo',exact=True).first.click()
    assert ev('!state.graduatedMushaf')
    print("PASS paper assessment requires different days and passages and honors corrections")
    ev("navigator.serviceWorker.ready")
    c.set_offline(True)
    p.reload()
    assert ev("typeof Practice==='object'&&typeof Reading==='object' && !!document.querySelector('[data-action=daily-quest]')")
    p.goto(url.rsplit('/',1)[0]+'/read.html')
    p.wait_for_selector('#reading [data-do=solo]')
    assert ev('Practice.paperCount()===1')
    assert not errors,errors
    print("PASS Solo and Read with Baba load offline and share the correct profile")
    b.close()


if __name__=='__main__':
    server,url=fixtures.serve(str(ROOT))
    try:
        with sync_playwright() as pw:
            run(pw,url)
    finally:
        server.shutdown()
