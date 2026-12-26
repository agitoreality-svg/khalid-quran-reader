#!/usr/bin/env python3
"""Reviewing any surah: by tapping always, and by voice when RECITATIONS points to 16 kHz recordings."""
import http.server, json, os, threading
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); REC = os.environ.get('RECITATIONS'); SHOTS = os.environ.get('SHOTS_DIR'); n = bad = 0
class H(http.server.SimpleHTTPRequestHandler):
    def __init__(s, *a, **k): super().__init__(*a, directory=ROOT, **k)
    def log_message(s, *a): pass
    def translate_path(s, p): return os.path.join(REC, p[6:]) if REC and p.startswith('/_rec/') else super().translate_path(p)
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), H); threading.Thread(target=srv.serve_forever, daemon=True).start(); U = 'http://127.0.0.1:%d/' % srv.server_port
def ok(name, x, more=''):
    global n, bad
    if x: n += 1; print('ok', name)
    else: bad += 1; print('FAIL', name, '::', str(more)[:600])
MIC = """(()=>{let c,d;navigator.mediaDevices.getUserMedia=async()=>{c||=new AudioContext();await c.resume();d=c.createMediaStreamDestination();const o=c.createConstantSource(),g=c.createGain();g.gain.value=1e-5;o.connect(g).connect(d);o.start();return d.stream}
 window.speak=async l=>{for(const u of l){const b=await c.decodeAudioData(await(await fetch('/_rec/'+u)).arrayBuffer());await new Promise(r=>{const s=c.createBufferSource();s.buffer=b;s.connect(d);s.onended=r;s.start()})}}})()"""
DAY = "(()=>{const D=Date,off=+(localStorage.getItem('test.off')||0)*864e5;if(off)window.Date=class extends D{constructor(...a){a.length?super(...a):super(D.now()+off)}static now(){return D.now()+off}}})()"
FAM = {'v': 1, 'code': 'TESTFAM2', 'parent': 'Baba', 't': 1, 'made': [], 'pin': '1111', 'kids': [{'id': 'kq', 'name': 'Test', 'does': 'quran', 'pin': '2222', 'sync': 'A'*26, 't': 1}]}
with sync_playwright() as pw:
    b = pw.chromium.launch(args=['--autoplay-policy=no-user-gesture-required']); c = b.new_context(viewport={'width': 390, 'height': 760}, has_touch=True, is_mobile=True, device_scale_factor=2, service_workers='block')
    c.add_init_script("window.CLOUD_PROJECT=''"); c.add_init_script(MIC); c.add_init_script(DAY); c.route('**/*', lambda r: r.abort() if '127.0.0.1' not in r.request.url and r.request.url.startswith('http') else r.fallback())
    p = c.new_page(); p.set_default_timeout(15000); errs = []; p.on('pageerror', lambda e: errs.append(str(e)))
    do = lambda a, i=0: p.locator(f'[data-do={a}]').nth(i).click(); ev = p.evaluate; shot = lambda k: SHOTS and (p.wait_for_timeout(350), p.screenshot(path=f'{SHOTS}/r_{k}.png', full_page=False))
    rev = lambda s: ev("s=>Memorize.me().reviews?.[s]", str(s)); screen = lambda x: p.wait_for_function("x=>Memorize.screen===x", arg=x, timeout=60000)
    p.goto(U + 'read.html'); ev("a=>localStorage.setItem('alif.account.v1',JSON.stringify(a))", FAM); p.goto(U + 'memorize.html?kid=kq'); ev("localStorage.setItem('alif.me','parent');localStorage.setItem('alif.hifz.tap','1')"); p.reload(); p.wait_for_selector('.today')
    def day(k): ev("k=>localStorage.setItem('test.off',k)", str(k)); p.reload(); p.wait_for_selector('.today')
    def pick(s):
        if ev("Memorize.screen") in ('result', 'lesson'): do('leave')
        elif ev("Memorize.screen") != 'home': do('home')
        do('pickup'); p.fill('#seek', str(s)); p.locator('.row').first.click()
    def tap(miss=()):
        while ev("Memorize.screen") == 'lesson':
            do('check'); [p.locator(f'.w[data-w="{i}"]').click() for i in miss]; miss = (); do('marked'); p.wait_for_timeout(1050)
    do('pickup'); p.fill('#seek', 'fil'); ok('any surah can be found by name', 'Al-Fil' in p.inner_text('#list'), p.inner_text('#list')); p.fill('#seek', ''); shot('pick'); p.fill('#seek', '105'); p.locator('.row').first.click(); shot('surah')
    do('test'); ok('the whole surah is covered', p.locator('.w.cover').count() == 23, p.locator('.w.cover').count()); tap([4]); screen('result'); shot('result')
    r = rev(105); ok('one missed word is "Almost", remembered, and due tomorrow', 'Almost' in p.inner_text('.score') and list(r['marks']) == ['1.5'] and r['level'] == 0, r)
    p.locator('.w.circled').click(); ok('tapping the mark says what happened', 'Left out' in p.inner_text('.tell')); shot('word'); do('word'); do('fixnew'); ok('fixing starts by looking at that ayah, the weak word tinted', p.locator('.page.look').count() == 1 and p.locator('.w.again').count() == 1)
    do('read'); do('check'); do('marked'); p.wait_for_function("Memorize.screen==='done'"); shot('fixed'); do('home')
    day(1); ok('the next day it is due', 'Al-Fil' in p.inner_text('main') and ('Ready to review' in p.inner_text('.today') or 'Al-Fil' in p.inner_text('.row.due'))); shot('home'); p.locator('.row.due').click() if p.locator('.row.due').count() else None; do('test'); tap(); screen('result'); ok('a clean recitation passes', 'Passed' in p.inner_text('.score') and rev(105)['level'] == 1); shot('pass')
    for k in (2, 5): day(k); pick(105); do('test'); tap(); screen('result')
    r = rev(105); ok('right on three later days: the mark is gone and the wait grows', r['marks'] == {} and r['level'] == 3, r)
    day(5); pick(78); do('test'); parts = ev("Memorize.V.parts"); ok('a long surah runs in parts', parts > 2 and 'Part 1 of' in p.inner_text('.ask')); do('hint'); tap(); screen('result'); ok('a hint counts as a mistake on that word', rev(78)['marks']['1.1']['kind'] == 'hint', rev(78))
    p.locator('.w.circled').first.click(); do('wasright'); ok('“I said it right” takes the mark back and regrades', 'Passed' in p.inner_text('.score') and rev(78)['marks'] == {} and len(rev(78)['tries']) == 1, rev(78))
    pick(78); p.click('text=See the page'); do('mid'); ok('A random ayah gives the first words and covers the rest', p.locator('.given').count() == 1 and ev("Memorize.V.p.units[0][0]") > 1); shot('mid'); do('leave'); do('pickup'); do('surprise'); ok('Surprise me picks one of hers', p.inner_text('.today h1') in ('Al-Fil', "An-Naba", "An-Naba'"), p.inner_text('.today'))
    p.goto(U + 'memorize.html?kid=kq&parent'); p.wait_for_selector('.card'); ok('Baba sees the reviews', 'Reviews' in p.inner_text('main') and 'Al-Fil' in p.inner_text('main')); do('home')
    if REC:
        ev("localStorage.removeItem('alif.hifz.tap');Memorize.ear.load()"); p.wait_for_function("Memorize.ear.state==='ready'", timeout=90000); f = lambda s, l: [f'{s:03}/{a:03}.wav' for a in l]
        def voice(s, files): pick(s); do('test'); p.wait_for_function("Memorize.V.state==='listening'"); ev("l=>speak(l)", files); p.wait_for_function("Memorize.screen==='result'||Memorize.V.state==='verdict'", timeout=420000)
        voice(105, f(105, [1,2,3,4,5])); ok('by voice: a whole surah, passed hands free', ev("Memorize.screen") == 'result' and 'Passed' in p.inner_text('.score'), ev("Memorize.V.L.got"))
        voice(107, f(107, [1,2,3,5,6,7])); ok('by voice: a skipped ayah is caught as that ayah', ev("Memorize.screen") == 'result' and '4.0' in ev("Memorize.V.L.got"), ev("Memorize.V.L.got")); shot('voice')
        if os.path.exists(REC + '/078/skip.wav'):
            voice(78, ['078/all.wav']); ok('by voice: An-Naba without a pause, at most one word doubted wrongly', ev("Memorize.screen") == 'result' and len([k for k, v in ev("Memorize.V.L.got").items() if v != 'again']) <= 1, ev("Memorize.V.L.got"))
            voice(78, ['078/skip.wav']); ok('by voice: one ayah left out of 40 is found', '25.0' in ev("Memorize.V.L.got") and len([1 for v in ev("Memorize.V.L.got").values() if v != 'again']) <= 2, ev("Memorize.V.L.got"))
    ok('no errors', not errs, errs[:3]); b.close()
print(n, 'passed', bad, 'failed'); raise SystemExit(bool(bad))
