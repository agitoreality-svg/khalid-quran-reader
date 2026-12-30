#!/usr/bin/env python3
"""Before the new database rules are in place: the app opens the same way, without asking anyone. Families from the time of codes carry on."""
import base64, http.server, json, os, re, threading
from playwright.sync_api import sync_playwright
import check_sync as S
n = 0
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
    def phone(name, at='index.html', before=''):
        c = b.new_context(viewport={'width': 375, 'height': 700}, has_touch=True, is_mobile=True, service_workers='block')
        c.add_init_script("window.CLOUD_PROJECT='test-family';window.CLOUD_URL=%s;navigator.share=async x=>{window.shared=x.text};if(location.host&&!localStorage.getItem('t')){localStorage.setItem('t',1);%s}" % (json.dumps(CLOUD), before))
        p = c.new_page(); p.set_default_timeout(15000); p.on('pageerror', lambda e: errs.append(name + ': ' + str(e))); p.on('dialog', lambda d: d.accept()); p.goto(at if at.startswith('http') else U + at); return p
    d = lambda p, a, i=0: p.locator(f'[data-door={a}]').nth(i).click(); until = lambda p, js: p.wait_for_function(js, timeout=15000); here = "!document.getElementById('door')"; url = lambda p: re.search(r'http\S+', p.evaluate("shared")).group(0)
    learn = "ids=>{ids.forEach(id=>{const m=getMastery(id);m.score=1;m.cleanFinalHits=2;m.lastSeenAt=Date.now()});state.habitDays=[todayIso()];saveState();Sync.flush()}"
    # a phone with progress from before families
    p = phone('first'); p.evaluate("sessionStorage.setItem('alif.door','reading')"); p.reload(); until(p, "typeof Reading==='object'"); p.evaluate(learn, ['c1_alif', 'c1_baa']); name = p.evaluate("state.profileName"); p.evaluate("sessionStorage.clear()"); p.reload(); p.wait_for_selector('[data-door=old]'); ok('earlier progress on a phone is offered at once', name in p.inner_text('[data-door=old]'))
    p.fill('[name=kid]', name); p.click('text=Learn to read'); p.wait_for_selector('[data-door=solo]'); ok('without the new rules a family opens straight away, and no message is sent', p.evaluate("!window.shared")); until(p, "document.querySelector('#door').innerText.includes('Knows 2 of 30 letters')"); ok('and what was learned before is in it', p.locator('.d-card').count() == 1, (p.inner_text('#door'), p.evaluate('JSON.stringify(Account.get())')))
    p.wait_for_timeout(1500); d(p, 'tophone'); p.wait_for_timeout(400); k = phone('child'); k.goto('about:blank'); k.goto(url(p)); until(k, here + "&&getMastery('c1_baa').score===1"); ok('the child’s link opens his page with it', k.evaluate("Account.get().child&&!Account.unlocked()"))
    k.evaluate(learn, ['c1_taa']); k.wait_for_timeout(1500); p.reload(); until(p, "document.querySelector('#door').innerText.includes('Knows 3 of 30 letters')"); ok('and the parent sees what he adds', True)
    # his parent's phone from the time of codes, and the link that set the family up
    setup = base64.urlsafe_b64encode(json.dumps({'c': 'TESTFAMA', 'p': ['Baba', '1111'], 'k': [['Khalid', 'read', '2222'], ['Laila', 'quran', '3333']]}).encode()).decode().rstrip('=')
    s = phone('set-up link'); s.goto('about:blank'); s.goto(U + 'index.html#new=' + setup); s.wait_for_selector('[data-door=listen]'); ok('the old set-up link opens the parent’s page', [x.split('\n')[0] for x in s.locator('.d-card').all_inner_texts()] == ['Khalid', 'Laila'] and '#new' not in s.url)
    acc = s.evaluate("JSON.stringify({...Account.get(),pin:'1111'})")
    o = phone('parent from before', before="localStorage.setItem('alif.account.v1',%s);localStorage.setItem('alif.me','parent')" % json.dumps(acc)); o.wait_for_selector('[data-door=solo]'); ok('a parent’s phone from before opens his page without a code', o.locator('.d-keys').count() == 0)
    a = phone('admin too early', '?admin'); a.wait_for_selector('text=Not ready yet'); ok('the admin link says what is missing', 'Firestore Database' in a.inner_text('#door'))
    ok('no page errors', not errs, errs); b.close()
print(n, 'passed')
