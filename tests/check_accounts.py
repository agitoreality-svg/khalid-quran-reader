#!/usr/bin/env python3
"""Families: one makes accounts for two homes, phones sign in with a code, and nobody sees another family's record."""
import json, os, threading, http.server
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
    b = pw.chromium.launch(executable_path=os.getenv('CHROME'), args=['--autoplay-policy=no-user-gesture-required']); errs = []; pages = {}
    def phone(name):
        c = b.new_context(viewport={'width': 375, 'height': 700}, has_touch=True, is_mobile=True, device_scale_factor=2, service_workers='block')
        c.add_init_script("window.CLOUD_PROJECT='test-family';window.CLOUD_URL=%s;navigator.share=async x=>{window.shared=x.text}" % json.dumps(CLOUD))
        p = c.new_page(); p.set_default_timeout(15000); p.on('pageerror', lambda e: errs.append(name + ': ' + str(e))); p.on('dialog', lambda d: d.accept()); p.goto(U + 'index.html'); return p
    d = lambda p, a, i=0: p.locator(f'[data-door={a}]').nth(i).click()
    shot = lambda p, k: SHOTS and (p.wait_for_timeout(300), p.screenshot(path=f'{SHOTS}/a_{k}.png'))
    names = lambda p: [x.split('\n')[0] for x in p.locator('[data-door=kid]').all_inner_texts()]
    until = lambda p, js: p.wait_for_function(js, timeout=15000)
    def code_in(p, code): p.fill('[name=code]', code); p.click('#door .d-go')
    def kid(p, name): p.goto(U + 'index.html?who'); p.locator('[data-door=kid]', has_text=name).click()
    solo = "ids=>{ids.forEach(id=>{const m=getMastery(id);m.score=1;m.cleanFinalHits=2;m.tracedDone=true;m.lastSeenAt=Date.now()});saveState();Sync.flush()}"
    learned = "id=>getMastery(id).score===1"
    # ---- Baba's phone, with progress from before accounts
    baba = phone('baba'); baba.wait_for_selector('[data-door=make]'); shot(baba, 'start')
    baba.evaluate("()=>{sessionStorage.setItem('alif.door','reading')}"); baba.reload(); until(baba, "typeof Reading==='object'"); baba.evaluate(solo, ['c1_alif', 'c1_baa']); baba.evaluate("()=>{saveState();sessionStorage.clear()}"); baba.reload()
    baba.wait_for_selector('[data-door=old]'); ok('a phone with earlier progress can carry on without an account', 'Khalid' in baba.inner_text('[data-door=old]'))
    d(baba, 'make'); ok('making the family starts from the child already there', baba.input_value('[name=parent]') == 'Baba' and baba.input_value('[name=kid]') == 'Khalid')
    d(baba, 'more'); baba.locator('[name=kid]').nth(1).fill('Laila'); baba.locator('[name=does]').nth(1).select_option('quran'); shot(baba, 'make'); baba.click('#door .d-go'); baba.wait_for_selector('.d-code')
    code = baba.inner_text('.d-code'); shot(baba, 'made'); ok('it gives one short code', len(code) == 9 and code[4] == '-', code); d(baba, 'who'); shot(baba, 'who')
    ok('the front page shows the two children', names(baba) == ['Khalid', 'Laila'], names(baba))
    d(baba, 'kid'); until(baba, "!document.getElementById('door')"); ok('Khalid goes straight to Reading with his progress', baba.evaluate(learned, 'c1_baa') and baba.evaluate("state.profileName") == 'Khalid')
    baba.evaluate("openAdultGate('verifier')"); ok('on his own phone Baba is not asked for the code', baba.evaluate("screen") == 'verifier'); until(baba, "Sync.label().startsWith('In sync')")
    # ---- Khalid's phone, with its own earlier progress
    kh = phone('khalid'); kh.evaluate("()=>{sessionStorage.setItem('alif.door','reading')}"); kh.reload(); until(kh, "typeof Reading==='object'"); kh.evaluate(solo, ['c1_taa']); kh.evaluate("sessionStorage.clear()"); kh.reload(); kh.wait_for_selector('[name=code]')
    code_in(kh, 'ZZZZ-ZZZZ'); kh.wait_for_selector('.d-note'); ok('a wrong code opens nothing', 'No family has that code' in kh.inner_text('.d-note'))
    code_in(kh, code.lower().replace('-', ' ')); kh.wait_for_selector('[data-door=kid]'); d(kh, 'kid'); until(kh, "!document.getElementById('door')&&getMastery('c1_baa').score===1")
    ok('his phone keeps its own progress and gains Baba’s', kh.evaluate(learned, 'c1_taa') and kh.evaluate(learned, 'c1_alif') and kh.evaluate("!ProgressSafe.problem"))
    baba.evaluate("()=>{screen='map';render();Sync.now()}"); until(baba, "getMastery('c1_taa').score===1"); ok('and Baba’s phone gains his', True)
    kh.evaluate("openAdultGate('verifier')"); kh.wait_for_selector('#door [name=code]'); shot(kh, 'ask'); code_in(kh, '12345678'); ok('on his phone the parent page needs the code', kh.evaluate("screen") != 'verifier' and 'isn’t the family code' in kh.inner_text('.d-note')); d(kh, 'close'); ok('Back returns to where he was', kh.locator('#door').count() == 0 and kh.evaluate("screen") == 'map')
    kh.evaluate("openAdultGate('verifier')"); code_in(kh, code); ok('the right code opens it', kh.evaluate("screen") == 'verifier' and kh.locator('#door').count() == 0)
    # ---- Laila's phone, then seen from Baba's
    la = phone('laila'); la.wait_for_selector('[name=code]'); code_in(la, code); la.wait_for_selector('[data-door=kid]'); d(la, 'kid', 1); la.wait_for_selector('#hello'); ok('Laila goes straight to Memorizing and is greeted by name', 'Laila' in la.inner_text('h1'))
    la.select_option('[name=s]', '108'); la.click('text=Begin'); la.click('[data-do=new]')
    for _ in range(60):
        if la.evaluate("Memorize.screen") != 'lesson': break
        if la.evaluate("Memorize.V.step.mode") == 'look': la.click('[data-do=ready]')
        else: la.click('[data-do=check]'); la.click('[data-do=marked]'); la.wait_for_timeout(1250)
    la.click('[data-do=home]'); until(la, "document.getElementById('cloud').textContent==='Saved'"); la.wait_for_timeout(3600)
    kid(baba, 'Laila'); baba.wait_for_selector('.today'); ok('her lesson shows on Baba’s phone by itself', baba.evaluate("Memorize.me().portions[0].s") == 108 and baba.locator('#hello').count() == 0)
    baba.click('[data-do=baba]'); baba.locator('[data-do=back]').first.click(); shot(baba, 'laila'); baba.wait_for_timeout(3600)
    la.reload(); la.wait_for_selector('.today'); until(la, "document.querySelector('.today').innerText.includes('asked to hear this one again')"); ok('what Baba decides reaches her phone', True)
    # ---- the sister's family, made by Baba
    baba.goto(U + 'index.html?who'); d(baba, 'parent'); shot(baba, 'parent'); baba.click('#door summary >> nth=0'); d(baba, 'other'); baba.fill('[name=parent]', 'Hooyo'); baba.locator('[name=kid]').first.fill('Khalid'); d(baba, 'more'); baba.locator('[name=kid]').nth(1).fill('Maryam'); baba.locator('[name=does]').nth(1).select_option('both'); baba.click('#door .d-go'); baba.wait_for_selector('.d-code')
    hers = baba.inner_text('.d-code'); d(baba, 'share'); ok('the message for her has the link and her code, not his', hers in baba.evaluate("shared") and code not in baba.evaluate("shared") and 'index.html' in baba.evaluate("shared")); d(baba, 'parent'); d(baba, 'who'); ok('Baba’s own family is unchanged', names(baba) == ['Khalid', 'Laila'])
    si = phone('sister'); si.wait_for_selector('[name=code]'); code_in(si, hers); si.wait_for_selector('[data-door=kid]'); ok('she sees only her children', names(si) == ['Khalid', 'Maryam']); d(si, 'kid'); until(si, "!document.getElementById('door')"); si.wait_for_timeout(1500)
    ok('her Khalid starts fresh: a same name does not share a record', not si.evaluate(learned, 'c1_baa') and si.evaluate("!ProgressSafe.meaningful(state)")); t = si.inner_text('#root'); ok('the app says Hooyo, not Baba', 'Hooyo' in t and 'Baba' not in t); shot(si, 'sister')
    si.evaluate(solo, ['c1_jeem']); si.wait_for_timeout(1200); baba.evaluate("0"); kid(baba, 'Khalid'); baba.wait_for_timeout(2500); ok('nothing of hers reaches his', not baba.evaluate(learned, 'c1_jeem') and baba.evaluate(learned, 'c1_taa'))
    si.goto(U + 'index.html?who'); d(si, 'parent'); code_in(si, code); ok('his code does not open her page', si.locator('.d-note').count() == 1); code_in(si, hers); si.wait_for_selector('[data-door=add]'); d(si, 'add'); si.fill('[name=kid]', 'Yusuf'); si.click('#door .d-go'); d(si, 'who'); ok('she can add a child herself', names(si) == ['Khalid', 'Maryam', 'Yusuf'])
    d(si, 'kid', 1); ok('a child who does both is asked which', si.locator('[data-door=read]').count() == 1 and si.locator('[data-door=quran]').count() == 1); shot(si, 'both')
    si.wait_for_timeout(1500); s2 = phone('sister two'); code_in(s2, hers); s2.wait_for_selector('[data-door=kid]'); ok('her second phone has all three', names(s2) == ['Khalid', 'Maryam', 'Yusuf'], names(s2))
    # ---- leaving, no internet, and what the cloud can see
    s2.goto(U + 'index.html?who'); d(s2, 'parent'); code_in(s2, hers); s2.click('#door summary >> nth=1'); d(s2, 'leave'); s2.wait_for_selector('[data-door=make]'); ok('a family can be taken off a phone', s2.evaluate("!localStorage.getItem('alif.account.v1')"))
    S.PLAN['status'] = 503; code_in(s2, hers); s2.wait_for_selector('.d-note'); ok('no cloud: it says so', 'Could not reach' in s2.inner_text('.d-note')); kh.goto(U + 'index.html?who'); d(kh, 'kid'); until(kh, "!document.getElementById('door')"); ok('no cloud: lessons still open', kh.evaluate(learned, 'c1_taa')); S.PLAN['status'] = 0
    raw = json.dumps([x['fields']['body']['stringValue'] for x in S.DOCS.values()]) + json.dumps(list(map(str, S.DOCS))); ok('the cloud holds no names and no codes', not any(x in raw for x in ('Khalid', 'Laila', 'Hooyo', code.replace('-', ''), hers.replace('-', ''))))
    ok('no errors on any phone', not errs, errs[:3]); b.close()
print(n, 'passed')
