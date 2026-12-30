#!/usr/bin/env python3
"""A phone that has an older version gets this one by itself: opened once, kept open, nothing tapped."""
import hashlib, http.server, os, re, subprocess, tempfile, threading
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); at = {'d': ROOT}; sent = []
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(s, *a): pass
    def translate_path(s, p): s.directory = at['d']; return super().translate_path(p)
    def copyfile(s, a, b): d = a.read(); sent.append((s.path, len(d))); b.write(d)
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), H); threading.Thread(target=srv.serve_forever, daemon=True).start(); U = 'http://127.0.0.1:%d/' % srv.server_port
sw = open(ROOT + '/sw.js').read(); now = re.search(r"reading-\d+", sw)[0]
for f, h in re.findall(r"'\./([^']+)':'([0-9a-f]{64})'", sw): assert hashlib.sha256(open(f'{ROOT}/{f}', 'rb').read()).hexdigest() == h, f + ' changed: update its fingerprint in sw.js'
assert re.search(r'VERSION=(\d+)', open(ROOT + '/update.js').read())[1] == now.split('-')[1], 'the version numbers in sw.js and update.js differ'; print('ok fingerprints and version numbers match')
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=os.getenv('CHROME'))
    for rev in ('20b414a', '6d0e4f5', 'db0c8ce', 'd747de8', 'dfa6fd8', '81f6580', '5d65708', '6daa34d', '40983e4'):
        old = tempfile.mkdtemp(); subprocess.run(f'git -C {ROOT} archive {rev} | tar -x -C {old}', shell=True, check=True)
        c = b.new_context(viewport={'width': 390, 'height': 844}); c.add_init_script("window.CLOUD_PROJECT=''"); p = c.new_page(); errs = []; p.on('pageerror', lambda e: errs.append(str(e))); at['d'] = old
        p.goto(U + 'index.html'); p.wait_for_function("navigator.serviceWorker.controller", timeout=60000)
        p.evaluate("()=>{const m=getMastery('c1_alif');m.score=1;m.cleanFinalHits=2;m.lastSeenAt=5;saveState()}")
        at['d'] = ROOT; sent.clear(); p.reload()                    # she opens the app once: the old copy shows first
        p.wait_for_function("v=>typeof Update==='object'&&Update.VERSION===v&&typeof Reading==='object'", arg=int(now.split('-')[1]), timeout=60000); p.wait_for_selector('#door [data-door=old]'); p.wait_for_timeout(500)
        mb = sum(n for _, n in sent) / 1e6; names = p.evaluate("caches.keys()"); kept = p.evaluate("getMastery('c1_alif').score===1")
        assert names == ['alif-to-ayah-' + now] and kept and not errs, (names, kept, errs[:2]); assert mb < 5, mb
        print(f'ok from {rev}: the new front page appears by itself, progress kept, {mb:.1f} MB downloaded'); c.close()
    # from this version on: the page itself notices, and never interrupts a lesson
    d = tempfile.mkdtemp(); subprocess.run(f'cd {ROOT} && tar --exclude=.git --exclude=memorize/v6 -c . | tar -x -C {d}', shell=True, check=True)
    c = b.new_context(viewport={'width': 390, 'height': 844}); c.add_init_script("window.CLOUD_PROJECT=''"); p = c.new_page(); at['d'] = d
    p.goto(U + 'index.html'); p.wait_for_function("navigator.serviceWorker.controller", timeout=60000)
    p.evaluate("()=>{const m=getMastery('c1_alif');m.score=1;m.lastSeenAt=5;saveState()}"); p.reload(); p.wait_for_selector('[data-door=old]'); p.click('[data-door=old]'); p.evaluate("startDailyQuest()"); p.evaluate("window.here=1"); assert p.evaluate("!!session")
    s = open(d + '/sw.js').read(); open(d + '/sw.js', 'w').write(s.replace(now, 'reading-99')); p.evaluate("Update.check()"); p.wait_for_selector('text=A new version is ready', timeout=60000); p.wait_for_timeout(5000)
    assert p.evaluate("window.here===1&&!!session"); print('ok a lesson that is open is not interrupted, and Update is offered')
    p.evaluate("exitSession()"); p.wait_for_function("window.here===undefined", timeout=20000); print('ok it refreshes once the lesson is over'); b.close()
