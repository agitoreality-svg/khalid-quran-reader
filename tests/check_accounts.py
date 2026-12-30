#!/usr/bin/env python3
"""Families: one link per phone, one four-digit code per person, and nobody sees another family's record."""
import base64, json, os, threading, http.server
from playwright.sync_api import sync_playwright
import check_sync as S
SHOTS = os.environ.get('SHOTS_DIR'); n = 0
def ok(name, x, more=''):
    global n
    if not x: raise SystemExit('FAIL ' + name + ' :: ' + str(more)[:900])
    n += 1; print('ok', name)
class Site(http.server.SimpleHTTPRequestHandler):
    def __init__(s, *a, **k): super().__init__(*a, directory=str(S.ROOT), **k)
    def log_message(s, *a): pass
def serve(h): s = http.server.ThreadingHTTPServer(('127.0.0.1', 0), h); threading.Thread(target=s.serve_forever, daemon=True).start(); return 'http://127.0.0.1:%d/' % s.server_port
U, CLOUD = serve(Site), serve(S.Cloud) + 'v1'
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=os.getenv('CHROME'), args=['--autoplay-policy=no-user-gesture-required']); errs = []
    def phone(name, at='index.html', iphone=False):
        c = b.new_context(viewport={'width': 375, 'height': 700}, has_touch=True, is_mobile=True, device_scale_factor=2, service_workers='block')
        c.add_init_script("window.CLOUD_PROJECT='test-family';window.CLOUD_URL=%s;navigator.share=async x=>{window.shared=x.text};%s" % (json.dumps(CLOUD), "navigator.standalone=false" if iphone else ''))
        p = c.new_page(); p.set_default_timeout(15000); p.on('pageerror', lambda e: errs.append(name + ': ' + str(e))); p.on('dialog', lambda d: d.accept()); p.goto(at if at.startswith('http') else U + at); return p
    d = lambda p, a, i=0: p.locator(f'[data-door={a}]').nth(i).click()
    shot = lambda p, k: SHOTS and (p.wait_for_timeout(300), p.screenshot(path=f'{SHOTS}/a_{k}.png'))
    until = lambda p, js: p.wait_for_function(js, timeout=15000)
    def pin(p, c): p.wait_for_selector('.d-keys'); [p.click(f'[data-key="{x}"]') for x in c]
    here = "!document.getElementById('door')"
    solo = "ids=>{ids.forEach(id=>{const m=getMastery(id);m.score=1;m.cleanFinalHits=2;m.tracedDone=true;m.lastSeenAt=Date.now()});saveState();Sync.flush()}"
    learned = "id=>getMastery(id).score===1"
    def before(p, ids): p.evaluate("()=>{sessionStorage.setItem('alif.door','reading')}"); p.reload(); until(p, "typeof Reading==='object'"); p.evaluate(solo, ids); p.evaluate("sessionStorage.clear()"); p.reload()
    # ---- Baba's phone, with progress from before families, opens a link that sets everything up
    setup = base64.urlsafe_b64encode(json.dumps({'c': 'TESTFAMA', 'p': ['Baba', '1111'], 'k': [['Khalid', 'read', '2222'], ['Laila', 'quran', '3333']]}).encode()).decode().rstrip('=')
    baba = phone('baba'); before(baba, ['c1_alif', 'c1_baa']); baba.wait_for_selector('[data-door=old]'); ok('a phone with earlier progress can carry on without a family', 'Khalid' in baba.inner_text('[data-door=old]'))
    early = phone('early', 'index.html#f=TESTFAMA'); early.wait_for_selector('.d-note'); ok('a child who opens the link too soon is told why', 'isn’t ready yet' in early.inner_text('.d-note'))
    baba.goto('about:blank'); baba.goto(U + 'index.html#new=' + setup); baba.wait_for_selector('[data-door=share]'); ok('one link sets up the whole family', baba.evaluate("Account.kids().map(k=>k.name+k.does+k.pin).join()") == 'Khalidread2222,Lailaquran3333'); ok('the codes leave the address bar', '#new' not in baba.url, baba.url); shot(baba, 'made')
    d(baba, 'share'); link = baba.evaluate("shared.match(/http\\S+/)[0]"); ok('the message for the children has the link and no codes', link.endswith('#f=TESTFAMA') and not any(x in baba.evaluate("shared") for x in ('1111', '2222', '3333')))
    d(baba, 'parent'); shot(baba, 'parent'); ok('his page shows each child', [x.split('\n')[0] for x in baba.locator('.d-card').all_inner_texts()] == ['Khalid', 'Laila'], [baba.inner_text('#door'), baba.evaluate('Door.shown')])
    d(baba, 'see'); until(baba, here); ok('Khalid’s earlier progress is in the family', baba.evaluate(learned, 'c1_baa') and baba.evaluate("state.profileName") == 'Khalid' and baba.evaluate("screen") == 'verifier'); until(baba, "Sync.label().startsWith('In sync')")
    baba.goto('about:blank'); baba.goto(U + 'index.html#new=' + setup); baba.wait_for_selector('[data-door=teach]'); ok('opening the setup link again changes nothing', baba.evaluate("Account.kids().length") == 2)
    d(baba, 'teach'); until(baba, here); baba.wait_for_selector('#reading:not([hidden])'); ok('Teach is one tap from his page', 'Start reading' in baba.inner_text('#reading'), baba.inner_text('#reading')); baba.evaluate("Reading.home()"); ok('and Home brings him back', baba.locator('[data-door=teach]').count() == 1)
    # ---- Khalid's phone, with its own earlier progress
    kh = phone('khalid'); before(kh, ['c1_taa']); kh.wait_for_selector('[data-door=paste]'); d(kh, 'paste'); kh.fill('[name=link]', 'hello'); kh.click('#door .d-go'); kh.wait_for_selector('.d-note'); ok('a wrong link opens nothing', 'isn’t a family link' in kh.inner_text('.d-note')); d(kh, 'home'); d(kh, 'paste'); kh.fill('[name=link]', 'Alif to Ayah 1. Open this link: ' + link + '\n2. Type'); kh.click('#door .d-go')
    pin(kh, '2222'); until(kh, here + "&&getMastery('c1_baa').score===1"); ok('his code opens his page. His phone keeps its progress and gains Baba’s', kh.evaluate(learned, 'c1_taa') and kh.evaluate(learned, 'c1_alif') and kh.evaluate("!ProgressSafe.problem")); shot(kh, 'khalid')
    kh.goto(U + 'index.html'); until(kh, here); ok('next time it opens straight to him', kh.evaluate("state.profileName") == 'Khalid')
    ok('his page has no way into the parent pages without the code', kh.locator('[data-action=baba-home]').count() == 0); kh.evaluate("openAdultGate('verifier')"); pin(kh, '2222'); ok('a child’s code does not open them', kh.evaluate("screen") != 'verifier' and 'parent’s code' in kh.inner_text('.d-note')); d(kh, 'close'); ok('Back returns to where he was', kh.evaluate(here) and kh.evaluate("screen") == 'map')
    kh.click('[data-action=who]'); pin(kh, '1111'); kh.wait_for_selector('[data-door=lock]'); ok('Baba’s code opens his page on Khalid’s phone', True); d(kh, 'lock'); until(kh, here); kh.evaluate("openAdultGate('verifier')"); ok('Done locks it again', kh.locator('.d-keys').count() == 1); d(kh, 'close')
    kh.click('[data-action=who]'); [pin(kh, '9999') for _ in range(5)]; ok('five wrong codes make it wait', 'Wait' in kh.inner_text('.d-note') and kh.locator('[data-key="1"]').is_disabled()); kh.evaluate("localStorage.removeItem('alif.tries')")
    baba.evaluate("Sync.now()"); d(baba, 'see'); until(baba, "getMastery('c1_taa').score===1"); ok('Baba’s phone gains his', True)
    # ---- Laila tried it first without a family, on an iPhone, then gets the link
    la = phone('laila', iphone=True); d(la, 'try'); la.fill('[name=who]', 'Laila'); la.click('text=Start'); la.wait_for_selector('.today')
    def surah(p, s): p.click('[data-do=pickup]'); p.fill('#seek', str(s)); p.locator('.row').first.click()
    surah(la, 108); la.click('[data-do=new]'); la.click('[data-do=no]')
    for _ in range(60):
        if la.evaluate("Memorize.screen") != 'lesson': break
        if la.evaluate("Memorize.V.step.mode") == 'look': la.click('[data-do=ready]')
        else: la.click('[data-do=check]'); la.click('[data-do=marked]'); la.wait_for_timeout(1250)
    la.click('[data-do=home]'); la.goto(link); pin(la, '3333'); la.wait_for_selector('.today'); ok('her code opens Memorizing with what she already did', la.evaluate("Memorize.me().portions[0].s") == 108); ok('on an iPhone the address keeps the family link for the Home Screen icon', la.url.endswith('#f=TESTFAMA') and la.locator('[rel=manifest]').count() == 0, la.url)
    icon = phone('her icon', la.url); pin(icon, '3333'); icon.wait_for_selector('.today'); ok('the new icon asks for her code once and has her lessons', icon.evaluate("Memorize.me().portions.length") == 1)
    until(la, "document.getElementById('cloud').textContent==='Saved'"); la.wait_for_timeout(3600)
    baba.goto(U + 'index.html'); until(baba, "document.querySelector('#door').innerText.includes('1 lesson to hear')"); shot(baba, 'parent2'); ok('his page says a lesson is waiting', True); d(baba, 'listen'); baba.wait_for_selector('[data-do=back]'); baba.locator('[data-do=back]').first.click(); shot(baba, 'laila'); baba.wait_for_timeout(3600)
    la.goto(U + 'index.html'); la.wait_for_selector('.today'); until(la, "document.querySelector('main').innerText.includes('Review today')"); surah(la, 108); ok('what Baba decides reaches her phone', 'asked to hear' in la.inner_text('.today'), la.inner_text('.today'))
    # ---- two surahs open at once, on two phones
    surah(la, 112); la.click('[data-do=new]'); la.click('[data-do=ready]'); la.click('[data-do=leave]'); surah(la, 113); la.click('[data-do=new]'); la.click('[data-do=leave]'); la.wait_for_timeout(4500)
    icon.reload(); icon.wait_for_selector('.today'); until(icon, "document.querySelector('.today').innerText.includes('Al-Falaq')"); surah(icon, 112); icon.click('text=Continue'); icon.click('[data-do=no]') if icon.locator('[data-do=no]').count() else None; ok('she can leave a surah half done, start another, and find both on her other phone', icon.evaluate("Memorize.V.step.mode") == 'recall')
    # ---- changing codes, and a family for his sister
    baba.goto(U + 'index.html'); baba.wait_for_selector('[data-door=edit]'); d(baba, 'edit', 1); baba.fill('[name=pin]', '2222'); baba.click('#door .d-go'); ok('two people cannot share a code', 'same code' in baba.inner_text('.d-note')); baba.fill('[name=pin]', '4444'); baba.click('#door .d-go'); baba.wait_for_selector('[data-door=add]'); baba.wait_for_timeout(1200)
    icon.goto(U + 'index.html?who'); icon.wait_for_timeout(1500); pin(icon, '3333'); ok('the old code stops working', icon.locator('.d-keys').count() == 1); pin(icon, '4444'); icon.wait_for_selector('.today'); ok('the new one works', True)
    d(baba, 'extra'); shot(baba, 'more'); d(baba, 'other'); baba.fill('[name=parent]', 'Hooyo'); baba.fill('[name=mine]', '5555'); baba.locator('[name=kid]').first.fill('Khalid'); baba.locator('[name=pin]').first.fill('2222'); d(baba, 'more'); baba.locator('[name=kid]').nth(1).fill('Maryam'); baba.locator('[name=pin]').nth(1).fill('6666'); baba.locator('[name=does]').nth(1).select_option('both'); baba.click('#door .d-go'); baba.wait_for_selector('[data-door=share]')
    d(baba, 'share'); hers = baba.evaluate("shared"); ok('her message has her link and code, and nothing of his', '5555' in hers and 'TESTFAMA' not in hers and '1111' not in hers); d(baba, 'parent'); ok('Baba’s own family is unchanged', baba.locator('.d-card').count() == 2)
    theirs = [x for x in hers.split() if x.startswith('http')][0]; si = phone('sister', theirs); pin(si, '1111'); ok('his code does nothing in her family', si.locator('.d-keys').count() == 1); pin(si, '5555'); si.wait_for_selector('[data-door=teach]'); ok('her code opens her page', 'Hooyo' in si.inner_text('#door h1') and 'Maryam' in si.inner_text('#door') and 'Laila' not in si.inner_text('#door'), si.inner_text('#door'))
    d(si, 'see'); until(si, here); si.wait_for_timeout(1200); ok('her Khalid starts fresh: a same name does not share a record', not si.evaluate(learned, 'c1_baa') and si.evaluate("!ProgressSafe.meaningful(state)")); t = si.inner_text('#root'); ok('the app says Hooyo, not Baba', 'Hooyo' in t and 'Baba' not in t, t[:300])
    si.evaluate(solo, ['c1_jeem']); si.wait_for_timeout(1200); baba.goto(U + 'index.html'); baba.wait_for_timeout(2500); d(baba, 'see'); until(baba, here); ok('nothing of hers reaches his', not baba.evaluate(learned, 'c1_jeem') and baba.evaluate(learned, 'c1_taa'))
    si.goto(U + 'index.html'); si.wait_for_selector('[data-door=add]'); d(si, 'add'); si.fill('[name=kid]', 'Yusuf'); si.fill('[name=pin]', '7777'); si.click('#door .d-go'); si.wait_for_timeout(1500); ok('she can add a child herself', 'Yusuf' in si.inner_text('#door'))
    # ---- one phone for the whole family: she hands it to each child
    si.goto(U + 'index.html'); si.wait_for_selector('[data-door=solo]'); shot(si, 'cards'); ok('every child can do Solo from her page', si.locator('[data-door=solo]').count() == si.locator('.d-card').count() == 3)
    d(si, 'see'); until(si, here); si.click('text=‹ Hooyo'); d(si, 'solo'); until(si, here); shot(si, 'solo'); ok('Solo opens the child’s own page, not hers', si.evaluate("screen") == 'map' and si.inner_text('[data-action=who]') == 'Khalid' and not si.evaluate("babaActive()"))
    si.evaluate("startDailyQuest()"); ok('and a lesson starts', si.evaluate("!!session")); si.evaluate("exitSession()")
    si.click('[data-action=who]'); d(si, 'close'); ok('the child cannot get to her page without her code', si.evaluate(here) and si.evaluate("screen") == 'map'); si.reload(); until(si, here); ok('not by opening the app again either', si.evaluate("state.profileName") == 'Khalid' and not si.evaluate("Account.unlocked()"))
    si.click('[data-action=who]'); pin(si, '6666'); si.wait_for_selector('[data-door=quran]'); ok('a brother or sister can take over with their own code', 'Maryam' in si.inner_text('#door h1')); d(si, 'quran'); si.wait_for_selector('.today'); si.goto(U + 'memorize.html?kid=' + si.evaluate("Account.chosen().id") + '&parent'); si.wait_for_selector('.today'); ok('the memorizing page is a child’s page too', si.inner_text('.chip') == 'Maryam')
    si.click('.chip'); si.wait_for_selector('[data-door=pad]'); d(si, 'pad'); pin(si, '5555'); si.wait_for_selector('[data-door=teach]'); si.reload(); si.wait_for_selector('[data-door=teach]'); ok('her code gives her the phone back, and it is still hers', si.evaluate("Account.me()") == 'parent')
    ma = phone('maryam', theirs); pin(ma, '6666'); ma.wait_for_selector('[data-door=quran]'); ok('a child who does both is asked which', ma.locator('[data-door=read]').count() == 1); shot(ma, 'both'); d(ma, 'read'); until(ma, here); ma.click('[data-action=who]'); ok('and can change her mind', ma.locator('[data-door=quran]').count() == 1)
    # ---- a whole chapter in Solo on her phone, and the parent's step at the end of it
    si.wait_for_selector('[data-door=solo]'); d(si, 'solo'); until(si, here); si.evaluate("()=>{for(const i of getChapter(1).islands)for(const {id} of i.tiles){const m=getMastery(id);m.score=1;m.cleanFinalHits=3;m.tracedDone=true;m.lastSeenAt=Date.now()}saveState();render()}")
    gate = si.locator("[onclick*=\"openAdultGate('checkpoint')\"]"); ok('at the end of a chapter the parent is asked for', gate.count() >= 1, gate.count() or si.evaluate("[screen,state.profileName,state.activeChapterId,getChapterMasteryPct(getChapter(1)),chapterComplete(getChapter(1)),JSON.stringify(state.boosters),JSON.stringify(state.unlocked),getChapter(1).islands.map(isIslandMastered)]")); gate.first.click(); pin(si, '5555'); until(si, here + "&&modal?.type==='checkpoint'"); ok('her code opens that step only. The phone stays the child’s', si.evaluate("Account.lent()&&!Account.unlocked()")); si.evaluate("modal=null;render()"); ok('nothing on the child’s page says Baba in her family', 'بَابَا' not in si.inner_text('#root'))
    # ---- a second reading child, practising on another phone
    yu = phone('yusuf', theirs); pin(yu, '7777'); until(yu, here); yu.evaluate(solo, ['c1_alif', 'c1_baa']); until(yu, "Sync.label().startsWith('In sync')"); yu.wait_for_timeout(1500)
    si.click('[data-action=who]'); pin(si, '5555'); si.wait_for_selector('[data-door=teach]'); until(si, "[...document.querySelectorAll('.d-card')].find(c=>c.innerText.includes('Yusuf')).innerText.includes('Knows 2 of 30 letters')"); ok('her page sees a second child’s progress from his own phone', True)
    # ---- a family made by hand, no internet, leaving
    S.PLAN['status'] = 503; new = phone('new'); d(new, 'make'); new.fill('[name=parent]', 'Mama'); new.fill('[name=mine]', '1212'); new.fill('[name=kid]', 'Zayd'); new.fill('[name=pin]', '1212'); new.click('#door .d-go'); ok('the form catches a shared code', 'same code' in new.inner_text('.d-note')); new.fill('[name=pin]', '3434'); new.click('#door .d-go'); until(new, "document.querySelector('.d-note')?.textContent.includes('Could not reach')"); ok('no cloud: it says so and keeps what was typed', new.input_value('[name=kid]') == 'Zayd')
    kh.goto(U + 'index.html'); until(kh, here); ok('no cloud: lessons still open', kh.evaluate(learned, 'c1_taa')); S.PLAN['status'] = 0
    new.click('#door .d-go'); new.wait_for_selector('[data-door=share]'); d(new, 'parent'); d(new, 'extra'); d(new, 'leave'); new.wait_for_selector('[data-door=make]'); ok('a family can be taken off a phone', new.evaluate("!localStorage.getItem('alif.account.v1')"))
    raw = json.dumps([x['fields']['body']['stringValue'] for x in S.DOCS.values()]) + json.dumps(list(map(str, S.DOCS))); ok('the cloud holds no names and no family codes', not any(x in raw for x in ('Khalid', 'Laila', 'Hooyo', 'TESTFAMA')))
    ok('no errors on any phone', not errs, errs[:3]); b.close()
print(n, 'passed')
