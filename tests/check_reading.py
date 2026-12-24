"""Run with python tests/check_reading.py. Requires Playwright Chromium and Node aedes@0.51.3 + ws."""
from pathlib import Path
import os,subprocess,threading,http.server,time
from playwright.sync_api import sync_playwright
os.chdir(Path(__file__).resolve().parents[1])
http=http.server.ThreadingHTTPServer(('127.0.0.1',0),http.server.SimpleHTTPRequestHandler)
threading.Thread(target=http.serve_forever,daemon=True).start()
broker=subprocess.Popen(['node','-e',"""const aedes=require('aedes')(),ws=require('ws')
new ws.WebSocketServer({host:'127.0.0.1',port:9091}).on('connection',sock=>aedes.handle(ws.createWebSocketStream(sock)))"""])
def run(pw):
 b=pw.chromium.launch(executable_path=os.getenv('CHROME'),args=['--no-sandbox'])
 errors=[]
 def load():
  p=b.new_page(viewport={'width':360,'height':740},service_workers='block')
  p.route('https://ntfy.sh/**',lambda route:route.abort())
  p.on('dialog',lambda d:d.accept())
  p.on('pageerror',lambda e:errors.append(str(e)))
  p.route('**/reading.js',lambda route:route.fulfill(content_type='application/javascript',body=Path('reading.js').read_text().replace("['wss://broker.emqx.io:8084/mqtt','wss://broker.hivemq.com:8884/mqtt']","['ws://127.0.0.1:9091']")))
  p.set_default_timeout(15000)
  p.goto('http://127.0.0.1:%s/index.html?read&pair'%http.server_port)
  p.wait_for_selector('#reading')
  return p
 def click(p,k):
  p.locator('#reading [data-do='+k+']').first.click()
  if k=='same':
   p.evaluate("if(modal?.type==='adult'){modal.input=''+modal.ans;answerAdult()}")
   p.wait_for_selector('[data-do=start]')
 c=load();p=load()
 click(c,'child');c.evaluate("modal.input=''+modal.ans;answerAdult()")
 code=c.locator('#reading .code').inner_text()
 click(p,'parent');p.fill('#code',code);click(p,'pair');click(c,'approve');click(p,'start')
 click(p,'again');click(p,'miss');p.wait_for_timeout(750)
 p.wait_for_selector('[data-do=ok]:enabled')
 assert c.evaluate('state.reading.round')==1
 p.evaluate("const btn=document.querySelector('[data-do=ok]');btn.click();btn.click()")
 p.wait_for_selector('[data-do=ok]:enabled')
 assert c.evaluate('state.reading.round')==2
 old=c.evaluate('state.reading.current')
 p.reload();click(p,'parent');p.wait_for_selector('[data-do=ok]:enabled')
 assert c.evaluate('state.reading.current')==old
 for _ in range(9):click(p,'ok')
 p.wait_for_selector('[data-do=start]')
 assert c.evaluate("JSON.parse(buildBackupText()).profileStore.profiles.khalid.reading.summary.good>=2")
 print('PASS pairing / no score on repeat / duplicate / reconnect / 10 beads / backup')
 click(c,'home')
 c.evaluate('''()=>{const r=state.reading
 Object.assign(r,{cards:{},current:null,run:null,gate:null,round:0,ch:1})
 for(const k of ['c1_alif','c1_baa','c1_taa','c1_thaa'])Practice.tried(TILES_BY_ID[k],true)
 saveState();Reading.home()}''')
 click(c,'child');click(p,'short')
 p.wait_for_selector('[data-do=ok]:enabled')
 assert c.evaluate('state.reading.run.quick.length===5')
 for _ in range(5):click(p,'ok')
 p.wait_for_selector('[data-do=start]')
 assert c.evaluate('state.reading.round===5&&state.reading.ch===1&&state.practice.history.at(-1).fresh&&state.reading.summary.good===5')
 print('PASS two-device Solo handoff with four letters and a new order')
 click(c,'home');click(c,'same')
 c.evaluate("""()=>{const r=state.reading;r.ch=12;r.cards={};r.run=null;
 window.playChime=()=>{};window.playClip=(k,cb)=>cb?.()
 const wait=window.setTimeout;window.setTimeout=(f,t)=>wait(f,Math.min(15,t))}""")
 click(c,'start');c.wait_for_selector('[data-do=ok]')
 click(c,'home')
 for ch in range(1,35):
  click(c,'same')
  c.evaluate("""ch=>{let r=state.reading;Object.assign(r,{ch,run:null,gate:null,current:null,human:{[ch]:true},cards:{}})
  for(const t of getChapter(ch).allIslands.flatMap(i=>i.tiles))r.cards[t.id]={score:1,cleanFinalHits:2,introduced:true}}""",ch)
  click(c,'start')
  assert c.evaluate("state.reading.gate?.queue.length"),(ch,errors,c.evaluate("[state.reading.ch,state.reading.current,state.reading.run]"))
  c.evaluate("""async()=>{for(let i=0;i<400&&state.reading.gate;i++){
    document.querySelector('[data-do=ok]')?.click();await new Promise(r=>setTimeout(r,15))
  }}""")
  assert c.evaluate("state.reading.gates.at(-1).pass && !state.reading.gate"), (ch,errors)
  click(c,'home')
 print('PASS all 34 chapter gates with real lesson data')
 assert not errors,errors
try:
 with sync_playwright() as pw:run(pw)
finally:
 broker.terminate();http.shutdown()
