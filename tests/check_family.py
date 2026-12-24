"""Checks real lesson files, using disposable local browser profiles and no public relay."""
import json
import os
from pathlib import Path
from playwright.sync_api import sync_playwright
import fixtures

ROOT=Path(__file__).resolve().parents[1]
ADULT="modal.input=String(modal.ans);answerAdult()"
PARENT="openAdultGate('verifier');"+ADULT
TURN="""(v)=>{
 const m=modal,k=m.ticket
 m.readyAt=0
 LevelCheck.action(k,m.mode==='match'?(v?m.options.findIndex(x=>x.id===m.tile.id):'unsure'):(v?'yes':'no'))
}"""
EVIDENCE="""JSON.stringify([state.passed,state.earnedBadges,state.practice,state.reading,state.dailyQuestsDone,
Object.entries(state.tileMastery).filter(([,v])=>v.score||v.hits||v.mistakes)])"""


def run(pw,url):
    b=pw.chromium.launch(executable_path=os.getenv('CHROME'),args=['--autoplay-policy=no-user-gesture-required'])
    errors=[]
    def page(context=None,width=390,height=844,read=False):
        context=context or b.new_context(viewport={'width':width,'height':height},has_touch=True,is_mobile=True,service_workers='block')
        context.add_init_script("try{sessionStorage.setItem('alif.door','reading')}catch{}"); p=context.new_page()
        p.set_default_timeout(6500)
        p.on('pageerror',lambda e:errors.append(str(e)))
        p.goto(url+('?read' if read else ''))
        return p

    p=page(read=True)
    ev=p.evaluate
    assert ev("""()=>{
      const a=getClipMeta('c1_laa')
      customAudioCache.set('c1_laa',{ttsUsed:'لَا',mp3Base64:'old'})
      customAudioCache.set('c1_laa__darj',{mp3Base64:'old'})
      return TILES_BY_ID.c1_laa.tr==='Lām Alif'&&a.mp3Base64===getClipMeta('c2_la').mp3Base64&&
        a.mp3Base64!==getClipMeta('p24a_23__darj').mp3Base64&&getClipMeta(quizAudioKey('c1_laa'))===a
    }""")
    def click(action):
        p.locator('[data-do='+action+']').first.click()
    click('same')
    ev(ADULT)
    p.wait_for_selector('[data-do=start]')
    ev("""()=>{
       const r=state.reading
       for(const t of getChapter(1).islands.flatMap(i=>i.tiles)){
         if(t.id==='c1_laa')break
         r.cards[t.id]={score:1,cleanFinalHits:2,introduced:true}
       }
       window.spoken=[]
       const play=playClip
       playClip=(k,...args)=>{spoken.push(k);return play(k,...args)}
       saveState()
    }""")
    click('start')
    assert ev("spoken[0]==='c1_laa'")
    p.wait_for_function("!!activeBufferSource")
    assert p.locator('#reading .letter').inner_text().strip()=='لا'
    click('home')
    click('same')
    ev(ADULT)
    p.wait_for_selector('[data-do=start]')
    ev("""()=>{
      const r=state.reading
      r.current=null;r.run={day:todayIso(),warm:[],miss:{},good:[],beads:0}
      r.gate={queue:['order_0_1'],bad:[],n:1};saveState()
    }""")
    click('start')
    click('miss')
    p.wait_for_selector('#local-save')
    assert ev("state.reading.revisit.targets.length===2&&state.reading.round===1&&!state.reading.passed[1]")
    with p.expect_download() as d:
        click('backup')
    backup=Path(d.value.path()).read_text()
    assert json.loads(backup)['profileStore']['profiles']['khalid']['reading']['round']==1
    p.reload()
    assert ev("state.reading.round===1&&state.reading.revisit.targets.includes('c1_alif')&&!ProgressSafe.problem")
    print('PASS real Lām Alif in Together, stale retakes, long vowel, missed unfamiliar card, download and resume')

    p=page(width=768,height=1024)
    ev=p.evaluate
    ev("""()=>{
      const prior=playClip
      window.spoken=[]
      playClip=(k,...args)=>{spoken.push(k);return prior(k,...args)}
      state.reading={ch:1,round:7,cards:{},gates:[],passed:{},days:1,unseenShown:{}}
      getMastery('c1_alif').score=.41;saveState()
    }""")
    p.get_by_role('button',name='Parent Console').first.click()
    ev(ADULT)
    p.click('#open-level')
    p.get_by_text('I’ll listen',exact=True).click()
    original=ev(EVIDENCE)
    assert ev('spoken.length===0&&modal.stage==="question"')
    p.get_by_text('Hear example · counts as help',exact=True).click()
    assert ev("modal.help&&spoken.length===1")
    ev(TURN,True)
    assert ev("modal.missed.length===1&&modal.asked===1")
    ev("closeModal()")
    assert ev(EVIDENCE)==original
    ev("LevelCheck.open();LevelCheck.start('listen')")
    ev("""()=>{
      const k=modal.ticket;modal.readyAt=0
      LevelCheck.action(k,'yes');LevelCheck.action(k,'yes');LevelCheck.action(modal.ticket,'yes')
    }""")
    assert ev('modal.asked===1')
    while ev('modal.pos<3'):
        ev(TURN,True)
    ev(TURN,False)
    ev(TURN,False)
    assert ev("modal.stage==='result'&&modal.index===3&&modal.ch===1")
    assert ev(EVIDENCE)==original
    p.wait_for_timeout(550)
    p.get_by_text('Use this starting point',exact=True).click()
    p.reload()
    assert ev("state.soloPlacement.lesson==='c1_4'&&getNextRecommendedTarget().island.id==='c1_4'&&Practice.allowed(getChapter(1),getChapter(1).islands[3])")
    assert ev(EVIDENCE)==original
    print('PASS silent first read, helped answer, cancellation, double tap, mid-alphabet placement, no invented evidence')

    ev(PARENT)
    ev("LevelCheck.open();LevelCheck.start('match')")
    assert ev("!babaActive()&&modal.options.length>=3")
    ev(TURN,False)
    ev(TURN,True)
    ev(TURN,True)
    assert ev("modal.pos===1")
    assert ev("""()=>{
      const got=[]
      while(modal.stage==='question'&&got.length<80){
        const m=modal,t=m.tile; m.readyAt=0
        if(m.options.length<3||m.options.some(x=>cardsClash(x,t)))return false
        if(document.querySelector('.level-grid').scrollWidth>innerWidth)return false
        got.push(t.id)
        LevelCheck.action(m.ticket,m.options.findIndex(o=>o.id===t.id))
      }
      return got.includes('c1_laa')&&modal.stage==='handoff'
    }""")
    assert ev(EVIDENCE)==original
    p.get_by_text('Grown-up review',exact=True).click()
    assert ev("modal.type==='adult'")
    ev(ADULT)
    assert ev("modal.ch===33&&modal.mode==='match'&&!state.unlocked[33]")
    ev('closeModal();LevelCheck.open();LevelCheck.start("listen")')
    ev("""()=>{while(modal.stage==='question'&&modal.asked<80){modal.readyAt=0;LevelCheck.action(modal.ticket,'yes')}}""")
    assert ev("modal.ch===34&&modal.mode==='listen'&&modal.stage==='result'")
    assert ev(EVIDENCE)==original
    ev("""closeModal();state.practice.recheck[2]={misses:[],repairs:[],day:1};LevelCheck.open();LevelCheck.start('listen')""")
    ev("""()=>{while(modal.stage==='question'&&modal.plan[modal.pos].ch<5){modal.readyAt=0;LevelCheck.action(modal.ticket,'yes')}
      modal.readyAt=0;LevelCheck.action(modal.ticket,'stop')}""")
    assert ev("modal.reason==='due'&&modal.ch===2")
    ev("closeModal();delete state.practice.recheck[2];saveState()")
    print('PASS assisted vs matching evidence, slip confirmation, all skill bands, adult approval, outstanding review cap')

    ev("localStorage.setItem('alif.reader.khalid','pair-code-test');localStorage.setItem('alif_google_tts_key','secret-key-test')")
    with p.expect_download() as d:
        p.locator('#parent-backup .btn-primary').click()
    file=d.value.path()
    raw=Path(file).read_text()
    assert 'pair-code-test' not in raw and 'secret-key-test' not in raw
    assert ev("!parseBackupText(buildBackupText()).error")
    assert ev("""()=>{
      const corrupt=JSON.parse(buildBackupText())
      corrupt.profileStore.profiles.khalid.reading.cards={bad:1}
      return !!parseBackupText(JSON.stringify(corrupt)).error
    }""")
    ev("state.reading.round=9;saveState()")
    p.locator('#parent-backup input').set_input_files(file)
    p.get_by_text('Keep both · add a copy',exact=True).click()
    assert ev("state.reading.round===7&&profileStore.profiles.khalid.reading.round===9&&Object.keys(profileStore.profiles).length===2")
    p.reload()
    assert ev("Object.keys(profileStore.profiles).length===2&&!ProgressSafe.problem")
    ev(PARENT)
    ev("ProgressSafe.list()")
    p.wait_for_selector('.safe-copy')
    p.locator('.safe-copy').filter(has_text='Before last restore').first.click()
    p.get_by_text('Replace and restore',exact=True).click()
    assert ev("state.reading.round===9&&Object.keys(profileStore.profiles).length===1")
    print('PASS file import, preserve both copies, undo, no secrets and reject malformed nested data')

    p=page(width=320,height=568)
    ev=p.evaluate
    ev("state.dailyQuestsDone=31;saveState()")
    p.wait_for_function("ProgressSafe.hasCopy")
    ev("localStorage.clear()")
    p.reload()
    p.wait_for_selector('#prior-recovery:visible')
    p.click('#prior-recovery')
    ev(ADULT)
    p.get_by_text('Recovery copies',exact=True).click()
    p.locator('.safe-copy').first.click()
    p.get_by_text('Replace and restore',exact=True).click()
    assert ev('state.dailyQuestsDone===31')
    other=page(context=p.context)
    assert ev("state.dailyQuestsDone=32;saveState()")
    assert not other.evaluate("state.dailyQuestsDone=2;saveState()")
    assert other.evaluate("ProgressSafe.problem==='conflict'&&JSON.parse(localStorage.getItem(PROFILES_KEY)).profiles.khalid.dailyQuestsDone===32")
    other.wait_for_selector('#save-warning')
    other.close()
    ev("""()=>{
      const set=Storage.prototype.setItem
      Storage.prototype.setItem=function(k,v){if(k===PROFILES_KEY)throw new DOMException('quota','QuotaExceededError')
        return set.call(this,k,v)}
      state.dailyQuestsDone=33;saveState()
    }""")
    p.wait_for_selector('#save-warning')
    assert ev("JSON.parse(localStorage.getItem(PROFILES_KEY)).profiles.khalid.dailyQuestsDone===32")
    with p.expect_download() as d:
        p.click('#rescue-save')
    assert json.loads(Path(d.value.path()).read_text())['profileStore']['profiles']['khalid']['dailyQuestsDone']==33
    p.reload()
    ev("localStorage.setItem(PROFILES_KEY,'{broken')")
    p.reload()
    assert ev("ProgressSafe.problem==='damaged'&&localStorage.getItem(PROFILES_KEY)==='{broken'")
    p.click('#rescue-next')
    ev(ADULT)
    p.get_by_text('Recovery copies',exact=True).click()
    p.locator('.safe-copy').filter(has_not_text='Before').first.click()
    p.get_by_text('Replace and restore',exact=True).click()
    assert ev('!ProgressSafe.problem&&state.dailyQuestsDone===32')
    print('PASS automatic recovery, stale tab, quota failure, emergency export, damaged record and explicit restore')
    assert not errors, errors
    b.close()


if __name__=='__main__':
    server,url=fixtures.serve(ROOT)
    try:
        with sync_playwright() as pw:
            run(pw,url)
    finally:
        server.shutdown()
