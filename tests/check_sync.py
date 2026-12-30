"""FaceTime to Solo handoff, and two phones kept in sync.

Google's database is played by a small server in this file. It answers the four calls sync.js makes, in Firestore's
own format, and applies the same limits as firestore.rules. The real Firestore is not contacted.
"""
import base64, http.server, json, os, re, threading, urllib.parse
from playwright.sync_api import sync_playwright
import fixtures

ROOT = fixtures.ROOT
DOCS, LOG, PLAN = {}, [], {'down': False, 'status': 0, 'slow': 0}
PATH = re.compile(r'^f/([0-9a-f]{64})/p(?:/([0-9A-Z]{12}))?$')
ROOTPATH = 'projects/test-family/databases/(default)/documents'


class Cloud(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def reply(self, code, body):
        raw = json.dumps(body).encode()
        self.send_response(code); self.send_header('Content-Type', 'application/json'); self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Content-Length', str(len(raw))); self.end_headers()
        try: self.wfile.write(raw)
        except OSError: pass      # the page was closed first
    def refused(self):
        if PLAN['slow']: threading.Event().wait(PLAN['slow'])
        if PLAN['status']: self.reply(PLAN['status'], {'error': {}}); return True
    def do_GET(self):
        if self.refused(): return
        u = urllib.parse.urlparse(urllib.parse.unquote(self.path)); q = urllib.parse.parse_qs(u.query)
        m = PATH.match(u.path.split(ROOTPATH + '/', 1)[-1]); LOG.append(('GET', u.path[-12:], len(q)))
        if not m: return self.reply(403, {'error': {}})
        fam, phone = m.groups()
        if phone:
            d = DOCS.get((fam, phone)); return self.reply(200, d) if d else self.reply(404, {'error': {}})
        assert q['mask.fieldPaths'] == ['n']
        rows = [{'name': d['name'], 'fields': {'n': d['fields']['n']}} for (f, _), d in DOCS.items() if f == fam]
        self.reply(200, {'documents': rows} if rows else {})
    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers['Content-Length'])))
        if self.refused(): return
        assert self.path.endswith(urllib.parse.quote(ROOTPATH, safe='/()') + ':commit') or self.path.endswith(ROOTPATH + ':commit'), self.path
        assert self.headers['Content-Type'].startswith('text/plain')
        for w in body['writes']:
            name = w.get('delete') or w['update']['name']; m = PATH.match(name.split(ROOTPATH + '/', 1)[-1])
            if not m or not m.group(2): return self.reply(403, {'error': {}})
            if 'delete' in w: DOCS.pop(m.groups(), None); continue
            f = w['update']['fields']
            if set(f) != {'v', 'n', 'body'} or len(f['body']['stringValue']) >= 950000: return self.reply(403, {'error': {}})
            DOCS[m.groups()] = {'name': name, 'fields': f}; LOG.append(('PUT', m.group(2), len(f['body']['stringValue'])))
        self.reply(200, {'writeResults': [{}]})


passed = 0
def ok(name, cond, info=''):
    global passed
    if not cond: raise SystemExit('FAIL ' + name + ' :: ' + str(info)[:900])
    passed += 1; print('ok   ' + name)

GATE = "modal.input=String(modal.ans);answerAdult()"
QUIET = "window.playChime=()=>{};playClip=(k,cb)=>{setTimeout(()=>cb&&cb(),5);return 5}"
# What a FaceTime lesson leaves behind: real marks through the app's own buttons.
READ = """async (plan)=>{
  const sleep=t=>new Promise(r=>setTimeout(r,t)), real=window.setTimeout
  window.setTimeout=(f,t)=>real(f,Math.min(t,12))
  const press=a=>document.querySelector('#reading [data-do='+a+']:not([disabled])')?.click()
  for(let i=0,n=0;n<plan.n&&i<4000;i++){
    if(document.querySelector('#reading [data-do=ok]:not([disabled])')){const k=state.reading.current;press(plan.miss.includes(k)?'miss':'ok');n++}
    else if(document.querySelector('#reading [data-do=start]'))press('start')
    else if(document.querySelector('#reading [data-do=modeled]'))press('modeled')
    await sleep(3)
  }
  window.setTimeout=real
}"""


def run(pw, url, cloud):
    b = pw.chromium.launch(executable_path=os.getenv('CHROME'), args=['--autoplay-policy=no-user-gesture-required'])
    errors, outside = [], []
    def phone(sync=True, width=390, height=844, path=''):
        c = b.new_context(viewport={'width': width, 'height': height}, has_touch=True, is_mobile=True, service_workers='block')
        if sync: c.add_init_script("window.CLOUD_PROJECT='test-family';window.CLOUD_URL=%s" % json.dumps(cloud))
        else: c.add_init_script("window.CLOUD_PROJECT=''")
        c.add_init_script("try{sessionStorage.setItem('alif.door','reading')}catch{}"); p = c.new_page(); p.set_default_timeout(9000)
        p.on('pageerror', lambda e: errors.append(str(e))); p.on('dialog', lambda d: d.accept())
        p.on('request', lambda r: None if r.url.startswith((url.rsplit('/', 1)[0], cloud, 'data:', 'blob:')) else outside.append(r.url))
        p.goto(url + path); p.evaluate(QUIET); return p
    def together(p):
        p.evaluate("Reading.home()"); p.locator('#reading [data-do=same]').click(); p.evaluate(GATE); p.wait_for_selector('#reading [data-do=start]')
    def console(p): p.evaluate("openAdultGate('verifier');" + GATE); p.wait_for_selector('#parent-backup')
    def settle(p, js, ms=9000): p.wait_for_function(js, timeout=ms)

    # ------------------------------------------------------------- one phone: Read together and Solo each keep their place
    p = phone(sync=False); ev = p.evaluate
    ok('with no cloud project the app is as before: no sync panel, nothing sent', ev("!Sync.on&&Sync.panel()===''"))
    ok('Solo alone is unchanged: no reading record, no From Baba cards', ev("!Handoff.inUse()&&!Handoff.deck().length&&Handoff.panel()===''"))
    ev("Reading.home()")
    ok('the reading screen has one start button and no sync line without a project', ev("[...document.querySelectorAll('#reading button')].map(b=>b.dataset.do).join()") == 'same,solo')
    together(p); ev(READ, {'n': 40, 'miss': ['c1_thaa']})
    r = ev("({round:state.reading.round,done:Object.entries(state.reading.cards).filter(([,c])=>c.score>=.95&&c.cleanFinalHits>=2).map(x=>x[0]),thaa:state.reading.cards.c1_thaa})")
    ok('a lesson read to Baba leaves cards learned and one missed', len(r['done']) >= 3 and r['thaa']['mistakes'] >= 1, r)
    ev("document.querySelector('#reading [data-do=home]').click()"); ev("document.querySelector('#reading [data-do=solo]').click()")
    s = ev("(done)=>({solo:done.some(isTileMastered),ch:state.activeChapterId,next:getNextRecommendedTarget().island.id})", r['done'])
    ok('reading to Baba does not mark anything as finished in Solo, and Solo stays where the child left it', not s['solo'] and s['ch'] == 1 and s['next'] == 'c1_1', s)
    ev("startDailyQuest()")
    w = ev("({step:session.stepType,deck:session.sightDeck.map(t=>t.id),tag:document.querySelector('.pr-tag').innerText})")
    ok('Solo starts with the cards missed with Baba, four at most', w['step'] == 'sight' and w['deck'][0] == 'c1_thaa' and len(w['deck']) <= 4 and 'from baba' in w['tag'].lower(), w)
    n = len(w['deck'])
    for _ in range(n):
        ev("revealSightAudio()"); settle(p, "!session.sightBusy"); ev("markSightSelfCheck(true)")
    a = ev("({after:session.stepType,left:Handoff.deck().length,round:state.reading.round,oral:JSON.stringify(state.practice.oral),read:JSON.stringify(state.reading.cards)})")
    ok('after those cards the lesson goes on, and they are not asked again until Baba marks them again', a['after'] != 'sight' and a['left'] == 0, a)
    q = ev("({step:session.stepType,id:session.activeTile.id})"); ok('a card read well to Baba gets one quick check instead of a lesson', q['step'] == 'quiz' and q['id'] in r['done'], q)
    ev("session.tiles.forEach(t=>{const m=getMastery(t.id);m.score=1;m.cleanFinalHits=2;m.lastSeenAt=Date.now()});exitSession()")
    z = ev("({round:state.reading.round,oral:JSON.stringify(state.practice.oral),read:JSON.stringify(state.reading.cards)})")
    ok('nothing in Solo changes the reading record', z['round'] == a['round'] and z['oral'] == a['oral'] and z['read'] == a['read'])
    ev("()=>{const m=getMastery('c1_alif');m.score=.4;m.cleanFinalHits=0;m.lastSeenAt=Date.now()+5;saveState()}")
    ok('a Solo miss stands: the reading mark does not cover it', not ev("isTileMastered('c1_alif')"))
    b4 = ev("JSON.stringify([state.tileMastery,state.reading.cards,state.practice.cards])"); p.reload(); ev(QUIET)
    ok('all of it survives a reload', ev("JSON.stringify([state.tileMastery,state.reading.cards,state.practice.cards])") == b4 and ev("!ProgressSafe.problem"))
    together(p)
    t = p.locator('#solo-brief').inner_text()
    ok('before the next call Baba sees what was practiced in Solo', str(n) + ' card' in t and 'practiced' in t, t)
    ev("Reading.home();document.querySelector('#reading [data-do=solo]').click()")
    # Tonight's cards: exactly those, and a paused lesson is still there afterwards
    ev("()=>{state.reading.run={day:todayIso(),warm:[],miss:{},good:[],beads:4};state.reading.current=null;saveState();Reading.hear(['c1_haa','c1_taa'])}"); p.evaluate(GATE); p.wait_for_function("document.querySelector('#reading')?.innerText.includes('2 left')")
    q = ev("({q:state.reading.run.quick.join(),beads:state.reading.aside.run.beads})"); ok('the cards on the parent’s page are the cards that open, nothing added', q == {'q': 'c1_haa,c1_taa', 'beads': 4}, q)
    ev(READ, {'n': 2, 'miss': []}); p.wait_for_selector('#reading [data-do=start],#reading [data-do=same]'); ok('the check ends after them', ev("!state.reading.run&&state.reading.aside.run.beads===4"))
    p.locator('#reading [data-do=start]').first.click(); ok('and the paused lesson goes on where it stopped', ev("state.reading.run.beads===4&&!state.reading.aside")); ev("Reading.home()"); ev("document.querySelector('#reading [data-do=solo]').click()")
    # Solo goes on alone
    ev("()=>{getChapter(1).islands.flatMap(i=>i.tiles).forEach(t=>{const m=getMastery(t.id);m.score=1;m.cleanFinalHits=2;m.lastSeenAt=Date.now()+9});state.passed={};state.unlocked={1:true};saveState();render()}")
    g = ev("({k:getNextRecommendedTarget().kind,open:!!state.unlocked[2],read:state.reading.ch})")
    ok('when a chapter is learned Solo offers its check, without waiting for Baba', g == {'k': 'check', 'open': False, 'read': 1}, g)
    ev("()=>{(Practice.memory().check||={})[1]={pass:true,tries:1};syncChapterProgression()}"); ok('and the next chapter opens while Baba is still in chapter 1', ev("getNextRecommendedTarget().kind==='next_chapter'&&state.reading.ch===1"))
    ev("()=>{const r=state.reading;r.passed[1]=true;r.ch=5;r.run=r.gate=r.current=null;r.round++;saveState();Handoff.apply();render()}")
    ok('when Baba moves on, Solo does not jump', ev("state.activeChapterId===1&&!state.unlocked[5]"))
    console(p); ok('Baba’s page says where each of them is', 'Chapter 5' in p.locator('#handoff-panel').inner_text() and 'Chapter 1' in p.locator('#handoff-panel').inner_text())
    p.context.close()

    # ------------------------------------------------------------- two phones
    baba = phone(); kid = phone()
    together(baba); baba.evaluate(READ, {'n': 40, 'miss': ['c1_thaa']})
    baba.evaluate("document.querySelector('#reading [data-do=home]').click()"); baba.evaluate("document.querySelector('#reading [data-do=solo]').click()")
    ok('before linking nothing has left either phone', not DOCS and all(x[1].endswith('/app/status') for x in LOG), LOG)
    kid.evaluate("()=>{for(const k of ['c1_haa','c1_jeem'].filter(k=>TILES_BY_ID[k]).concat(getChapter(1).islands[1].tiles.map(t=>t.id)).slice(0,3)){const m=getMastery(k);m.score=.66;m.lastSeenAt=Date.now();Practice.match(TILES_BY_ID[k],true)};saveState()}")
    kid_cards = kid.evaluate("Object.keys(state.practice.cards)")
    console(baba); baba.locator('#sync-start').click(); settle(baba, "Sync.label().startsWith('In sync')")
    code = baba.evaluate("JSON.parse(localStorage.getItem('alif.sync.khalid')).code")
    raw = base64.b64decode(next(iter(DOCS.values()))['fields']['body']['stringValue'])
    key = next(iter(DOCS))
    ok('the cloud holds one page, encrypted: no name, no cards, no code', len(DOCS) == 1 and b'Khalid' not in raw and b'c1_' not in raw and code not in json.dumps(list(DOCS.values())) and code.lower() not in key[0], key)
    baba.wait_for_selector('#sync-waiting')
    ok('after step 1 the page says this phone is saved, what to do next, and that it is waiting', 'This phone is saved in the cloud' in baba.locator('#sync-panel').inner_text() and baba.locator('#sync-copy').is_visible())
    os.makedirs('/tmp/sync', exist_ok=True); baba.locator('#sync-panel').screenshot(path='/tmp/sync/panel.png')
    link = baba.evaluate("new URL('family.html?sync#'+JSON.parse(localStorage.getItem('alif.sync.khalid')).code,location.href).href")
    kid.goto(link); kid.wait_for_url('**/index.html'); kid.evaluate(QUIET)
    ok('the link asks for a grown-up first and leaves no code in the address', kid.evaluate("modal.type==='adult'&&!location.hash"))
    before = kid.evaluate("JSON.stringify([state.reading||0,Object.entries(state.tileMastery).filter(([,m])=>m.score)])")
    kid.evaluate(GATE); kid.wait_for_selector('#sync-combine')
    t = kid.locator('.sheet').inner_text(); kid.screenshot(path='/tmp/sync/combine.png')
    ok('it shows both records and changes nothing until Combine is tapped', '40 turns' in t and ', 0 turns' in t and kid.evaluate("JSON.stringify([state.reading||0,Object.entries(state.tileMastery).filter(([,m])=>m.score)])") == before, t)
    kid.locator('#sync-combine').click(); settle(kid, "Sync.label().startsWith('In sync')")
    ok('his phone says so when both are linked', 'Both phones are linked' in kid.locator('#sync-toast').inner_text() and 'Phones linked' in kid.locator('#sync-panel').inner_text())
    settle(baba, "document.querySelector('#sync-panel h2').textContent==='Phones linked'&&!!document.getElementById('sync-toast')", 12000); baba.screenshot(path='/tmp/sync/linked.png')
    ok('and Baba’s waiting page tells him by itself, without a tap', 'Both phones are linked' in baba.locator('#sync-toast').inner_text())
    k = kid.evaluate("({round:state.reading.round,baa:isTileMastered('c1_baa'),own:Object.keys(state.practice.cards),deck:Handoff.deck().map(t=>t.id),copy:!!localStorage.getItem(PRE_RESTORE_KEY)})")
    ok('Khalid’s phone now has the FaceTime record and kept its own Solo cards', k['round'] == 40 and set(kid_cards) <= set(k['own']) and k['copy'], k)
    ok('and his Solo opens with the card he missed on Baba’s phone', k['deck'][0] == 'c1_thaa', k)
    kid.evaluate("lockBabaMode();backToKhalid()"); baba.evaluate("lockBabaMode();backToKhalid()")
    kid.screenshot(path='/tmp/sync/home.png'); ok('the home screen always shows that the phones are in sync', 'Phones in sync' in kid.locator('.sync-badge').inner_text() and '2 phones' in kid.locator('.sync-badge').inner_text())
    # the day after: another lesson on Baba's phone reaches a kid's phone that is just opened
    baba.evaluate("Reading.home();Reading.hear(['c1_taa','c1_baa'])"); baba.evaluate(GATE); baba.wait_for_function("document.querySelector('#reading')?.innerText.includes('2 left')"); baba.evaluate(READ, {'n': 12, 'miss': ['c1_taa']}); turns = baba.evaluate("state.reading.round")
    baba.evaluate("Reading.home();document.querySelector('#reading [data-do=solo]').click()"); baba.evaluate("Sync.now()"); settle(baba, "Sync.label().startsWith('In sync')"); baba.wait_for_timeout(300)
    PLAN['slow'] = .25
    kid.reload(); kid.evaluate(QUIET); kid.evaluate("startDailyQuest()"); settle(kid, "!!session"); PLAN['slow'] = 0
    k = kid.evaluate("({round:state.reading.round,deck:(session.sightDeck||[]).map(t=>t.id)})")
    ok('tapping play the moment the app opens still starts from the latest FaceTime lesson', k['round'] == turns and 'c1_taa' in k['deck'], k)
    # news never lands in the middle of a lesson
    kid.evaluate("window.__s=session"); baba.evaluate("()=>{getMastery('c1_waaw');Practice.match(TILES_BY_ID.c1_waaw,false);saveState();Sync.now()}"); settle(baba, "Sync.label().startsWith('In sync')"); baba.wait_for_timeout(200)
    kid.evaluate("Sync.now()"); kid.wait_for_timeout(700)
    mid = kid.evaluate("session===window.__s&&!state.practice.cards.c1_waaw"); kid.evaluate("exitSession();Sync.absorb()")
    ok('news from the other phone waits until his lesson is closed', mid and kid.evaluate("state.practice.cards.c1_waaw?.repair===true"))
    # Solo goes back to Baba
    kid.evaluate("()=>{Practice.tried(TILES_BY_ID.c1_alif,false);saveState();Sync.now()}"); settle(kid, "Sync.label().startsWith('In sync')"); kid.wait_for_timeout(300)
    baba.evaluate("Sync.now()"); baba.wait_for_timeout(900); together(baba)
    t = baba.locator('#solo-brief').inner_text(); baba.screenshot(path='/tmp/sync/brief.png')
    ok('Baba’s phone shows what he found hard in Solo', 'ا' in t, t); baba.evaluate("Reading.home();document.querySelector('#reading [data-do=solo]').click()")
    # both offline, both change, both come back
    PLAN['status'] = 503
    kid.evaluate("()=>{const m=getMastery('c1_daal');m.score=.5;m.lastSeenAt=Date.now();saveState();Sync.now()}"); kid.wait_for_timeout(500)
    ok('with no cloud the lesson is saved on the phone and the note says so plainly', kid.evaluate("Sync.label()").startswith('Offline') and kid.evaluate("JSON.parse(localStorage.getItem(PROFILES_KEY)).profiles.khalid.tileMastery.c1_daal.score") == .5)
    baba.evaluate("()=>{const r=state.reading;r.round++;r.cards.c1_raa={score:.22,cleanFinalHits:1,mistakes:0,introduced:true,tried:Date.now(),day:todayIso(),last:r.round};saveState()}")
    PLAN['status'] = 0
    for _ in range(3):
        for x in (kid, baba): x.evaluate("Sync.now()"); x.wait_for_timeout(500)
    # a card that was shown but never read has an empty entry on one phone only; there is nothing in it to sync
    same = "JSON.stringify([Object.entries(state.reading.cards).filter(([,c])=>c.last>=0||c.introduced||c.score||c.mistakes).sort(),Object.entries(state.practice.oral).sort(),Object.entries(state.practice.cards).sort(),Object.entries(state.tileMastery).filter(([,m])=>m.score).map(([k,m])=>[k,m.score,m.cleanFinalHits]).sort(),state.reading.round,state.reading.ch,state.practice.history.length])"
    ok('two phones that both worked offline end up with the same record, with both changes in it', kid.evaluate(same) == baba.evaluate(same) and kid.evaluate("state.reading.cards.c1_raa.score===.22") and baba.evaluate("getMastery('c1_daal').score===.5"), (kid.evaluate(same)[:400], baba.evaluate(same)[:400]))
    puts = len([1 for x in LOG if x[0] == 'PUT'])
    for x in (kid, baba, kid, baba): x.evaluate("Sync.now()"); x.wait_for_timeout(350)
    ok('when nothing is new nothing is written: the phones do not answer each other for ever', len([1 for x in LOG if x[0] == 'PUT']) == puts, (puts, LOG[-6:]))
    # a chapter passed on one phone
    baba.evaluate("()=>{const r=state.reading;r.passed[1]=true;r.ch=2;r.run=r.gate=r.current=null;r.round++;saveState();Handoff.apply();Sync.now()}"); baba.wait_for_timeout(600)
    kid.evaluate("()=>{state.reading.run={day:todayIso(),warm:[],miss:{},good:[],beads:3};state.reading.gate={queue:['c1_alif'],bad:[],n:1};Sync.now()}"); settle(kid, "state.reading.ch===2")
    ok('a chapter passed with Baba moves reading together on both phones, leaves Solo alone, and closes an older check', kid.evaluate("state.activeChapterId===1&&!state.reading.gate&&!state.reading.run&&!!state.reading.passed[1]"))
    # restoring an old file cannot undo the other phone
    console(kid); old = kid.evaluate("()=>{const x=JSON.parse(buildBackupText());const s=x.profileStore.profiles.khalid;s.reading.cards={c1_alif:{score:.22,cleanFinalHits:1,mistakes:0,introduced:true,tried:5}};s.reading.round=1;s.reading.ch=1;return JSON.stringify(x)}")
    kid.evaluate("t=>{offerRestore(t);confirmRestore()}", old); kid.evaluate("lockBabaMode();backToKhalid();Sync.now()"); settle(kid, "state.reading.ch===2&&Object.keys(state.reading.cards).length>=5")
    ok('restoring an old file on one phone brings back the newer shared record, and the other phone is not set back', baba.evaluate("Sync.now()||state.reading.ch===2&&state.reading.cards.c1_alif.score>.5"))
    # a new phone
    new = phone(); ok('an unlinked phone says so on the home screen', 'not linked' in new.locator('.sync-badge').inner_text()); new.locator('.sync-badge').first.click(); new.evaluate(GATE); new.wait_for_selector('#sync-code')
    ok('a copy of the app with no progress says so and does not offer to start there', new.locator('#sync-empty').is_visible() and not new.locator('#sync-start').count()); new.screenshot(path='/tmp/sync/empty.png')
    new.fill('#sync-code', ' '.join(re.findall('.{1,5}', code.lower()))); new.locator('#sync-join').click(); new.wait_for_selector('#sync-combine'); new.locator('#sync-combine').click(); settle(new, "Sync.label().startsWith('In sync')")
    ok('a replacement phone gets everything back from the code, typed in groups or small letters', new.evaluate(same) == baba.evaluate(same), (new.evaluate(same)[:300], baba.evaluate(same)[:300]))
    new.evaluate("lockBabaMode();backToKhalid()")
    # wrong code, refused rules, broken page
    other = phone(); console(other); other.evaluate("Sync.find('SHORT')"); ok('a mistyped code is caught', 'Check the code' in other.locator('#sync-panel').inner_text())
    other.evaluate("Sync.find('2'.repeat(26))"); other.wait_for_selector('.sheet [role=alert]'); ok('an unknown code finds nothing and changes nothing', 'No progress' in other.locator('.sheet').inner_text() and not other.evaluate("localStorage.getItem('alif.sync.khalid')")); other.evaluate("closeModal()")
    PLAN['status'] = 403; other.evaluate("()=>{state.reading={v:1,ch:1,cards:{},gates:[],passed:{},round:3,days:0};saveState();render()}"); other.locator('#sync-start').click(); other.wait_for_timeout(500); ok('a database that refuses is explained', 'Not saving' in other.evaluate("Sync.label()")); PLAN['status'] = 0
    bad = baba.evaluate("""()=>{const was=JSON.stringify(state);state.__proto__;return was.length>0}"""); ok('records stay readable to the app', bad and all(x.evaluate("ProgressSafe.usable(profileStore)&&!ProgressSafe.problem") for x in (baba, kid, new)))
    ok('the sync code is never in a backup file', code not in baba.evaluate("buildBackupText()"))
    n = len(DOCS); console(new); new.evaluate("Sync.stop()"); new.wait_for_timeout(500)
    ok('stopping on one phone deletes its cloud page, keeps its progress, and leaves the others linked', len(DOCS) == n - 1 and new.evaluate("state.reading.ch===2&&!Sync.on") and baba.evaluate("Sync.on"))
    for w, h in ((320, 568), (768, 1024)):
        q = phone(width=w, height=h); q.evaluate("()=>{state.reading={v:1,ch:1,cards:{},gates:[],passed:{},round:3,days:0};saveState()}"); console(q)
        q.locator('#sync-start').click(); settle(q, "Sync.label().startsWith('In sync')"); q.wait_for_selector('#sync-shown')
        ok('the page fits a %d px screen' % w, q.evaluate("document.documentElement.scrollWidth<=innerWidth")); q.context.close()
    ok('nothing else on the internet was contacted, and there was no script error', not outside and not errors, (outside[:3], errors[:3]))
    b.close()


if __name__ == '__main__':
    server, url = fixtures.serve(ROOT)
    http.server.ThreadingHTTPServer.daemon_threads = True
    db = http.server.ThreadingHTTPServer(('127.0.0.1', 0), Cloud); threading.Thread(target=db.serve_forever, daemon=True).start()
    with sync_playwright() as pw: run(pw, url, 'http://127.0.0.1:%d/v1' % db.server_port)
    print(passed, 'passed, 0 failed')
