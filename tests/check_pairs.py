"""Resume the last two alphabet pairs, including a phone audio interruption."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright
import fixtures

server,url=fixtures.serve(Path(__file__).resolve().parents[1])
try:
 with sync_playwright() as pw:
  browser=pw.chromium.launch(executable_path=os.getenv("CHROME"))
  for passed in (True,False):
   page=browser.new_page(service_workers="block",viewport={"width":375,"height":667},has_touch=True,is_mobile=True)
   page.add_init_script("try{sessionStorage.setItem('alif.door','reading')}catch{}")
   page.set_default_timeout(5000)
   errors=[]
   page.on("pageerror",lambda e:errors.append(str(e)))
   ev=page.evaluate
   def click(key):
    page.locator('[data-do='+key+']').first.click()
   def together():
    click('same')
    ev("modal.input=String(modal.ans);answerAdult()")
    page.wait_for_selector('[data-do=start]')
   page.goto(url+'?read')
   together()
   ev("""()=>{
    const r=state.reading,letters=getChapter(1).allIslands.flatMap(i=>i.tiles)
    for(const t of letters)r.cards[t.id]={introduced:true,score:1,cleanFinalHits:2}
    const id=k=>letters.findIndex(t=>t.id===k)
    r.gate={queue:['order_0_1','order_'+id('c1_haa')+'_'+id('c1_faa')],n:32,bad:[]}
    r.run={day:todayIso(),warm:[],miss:{},good:[],beads:2}
    r.round=175;saveState()
   }""")
   click('start')
   click('ok')
   assert ev('state.reading.round===176&&state.reading.gate.queue.length===1')
   page.reload()
   together()
   click('start')
   assert page.locator('#reading .letter').inner_text().split()==['ح','ف']
   ev("getCtx=()=>{throw Error('audio interrupted')};void 0")
   click('ok' if passed else 'miss')
   page.wait_for_selector('#local-save')
   assert ev("state.reading.round===177&&state.reading.gates.length===1&&!state.reading.gate")
   assert ev('state.reading.ch')==(2 if passed else 1)
   if passed:
    assert 'Start Chapter 2' in page.locator('[data-do=start]').inner_text()
    click('start')
    page.wait_for_selector('[data-do=modeled]')
    assert ev("state.reading.ch===2&&state.reading.passed[1]")
    print('PASS interrupted audio, restored Haa/Faa, start Fatha')
   else:
    assert ev('state.reading.revisit.targets')==['c1_haa','c1_faa']
    click('start')
    page.wait_for_selector('[data-do=ok]')
    print('PASS Haa/Faa miss, correct two letters queued, review playable')
   assert not errors,errors
   page.close()
  browser.close()
finally:
 server.shutdown()
