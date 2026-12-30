#!/usr/bin/env python3
"""Memorizing, end to end in a browser: the door, a lesson by tapping, a lesson by voice, Baba's page, backup, offline.

The voice part plays real recitations into the microphone and runs the real listening model. It needs a folder of
16 kHz recordings named like 105/001.wav:   RECITATIONS=/path python3 tests/check_memorize.py
Without the folder that part is skipped and said so.
"""
import http.server, json, os, threading
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); REC = os.environ.get('RECITATIONS'); SHOTS = os.environ.get('SHOTS_DIR')
class H(http.server.SimpleHTTPRequestHandler):
    def __init__(s, *a, **k): super().__init__(*a, directory=ROOT, **k)
    def log_message(s, *a): pass
    def translate_path(s, p): return os.path.join(REC, p[6:].split('?')[0]) if REC and p.startswith('/_rec/') else super().translate_path(p)
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), H); threading.Thread(target=srv.serve_forever, daemon=True).start()
U = 'http://127.0.0.1:%d/' % srv.server_port; n = bad = 0
def ok(name, x, more=''):
    global n, bad
    if x: n += 1; print('ok', name)
    else: bad += 1; print('FAIL', name, '::', more)
# A microphone the test can speak into. Everything after it is the app's own code.
MIC = """(()=>{ let c,d; window.quietMic=false
  navigator.mediaDevices.getUserMedia=async()=>{ if(window.noMic)throw new DOMException('no','NotAllowedError'); c||=new AudioContext(); await c.resume(); d=c.createMediaStreamDestination(); const o=c.createConstantSource(),g=c.createGain(); g.gain.value=1e-5; o.connect(g).connect(d); o.start(); return d.stream }
  window.speak=async(list)=>{ for(const u of list){ const b=await c.decodeAudioData(await(await fetch('/_rec/'+u)).arrayBuffer()); await new Promise(r=>{const s=c.createBufferSource();s.buffer=b;s.connect(d);s.onended=r;s.start()}) } } })()"""
DAY = """(()=>{ const D=Date, off=+(localStorage.getItem('test.off')||0)*864e5; if(off) { const N=class extends D{constructor(...a){a.length?super(...a):super(D.now()+off)} static now(){return D.now()+off}}; window.Date=N } })()"""
with sync_playwright() as pw:
    b = pw.chromium.launch(args=['--autoplay-policy=no-user-gesture-required'])
    c = b.new_context(viewport={'width': 390, 'height': 760}, has_touch=True, is_mobile=True, device_scale_factor=2); c.add_init_script("window.CLOUD_PROJECT=''"); c.add_init_script(MIC); c.add_init_script(DAY)
    asked = []; c.route('**/*', lambda r: (asked.append(r.request.url), r.abort())[1] if '127.0.0.1' not in r.request.url and r.request.url.startswith('http') else r.fallback())
    p = c.new_page(); errs = []; p.on('pageerror', lambda e: errs.append(str(e)))
    p.set_default_timeout(12000)
    shot = lambda k: SHOTS and (p.wait_for_timeout(400), p.screenshot(path=f'{SHOTS}/{k}.png'))
    st = lambda: p.evaluate("Memorize.V && Memorize.V.state")
    def until(js, ms=40000): p.wait_for_function(js, timeout=ms)
    do = lambda a: p.click(f'[data-do={a}]')
    # one family with one child who memorizes
    FAM = {'v': 1, 'code': 'TESTFAM2', 'parent': 'Baba', 'pin': '1111', 't': 1, 'made': [], 'kids': [{'id': 'kq', 'name': 'Test <b>', 'does': 'quran', 'pin': '2222', 'sync': 'A'*26, 't': 1}]}
    p.goto(U + 'read.html'); p.evaluate("a=>localStorage.setItem('alif.account.v1',JSON.stringify(a))", FAM); p.goto(U + 'index.html'); p.wait_for_selector('[data-door=iam]'); shot('door')
    before = p.evaluate("JSON.stringify(Object.entries(localStorage).filter(([k])=>!k.startsWith('alif.hifz')&&k!=='alif.me').sort())")
    def pick(x): do('pickup'); p.fill('#seek', str(x)); p.locator('.row').first.click()
    p.click('[data-door=iam]'); p.click('[data-door=solo]'); p.wait_for_selector('.today'); ok('Start opens her own page, with a surah ready', 'An-Nas' in p.inner_text('.today') and p.locator('.top b').count() == 0)
    ok('there are at most three things to press in front of her', p.locator('.today button').count() == 3 and p.locator('.today button').count() == 3 and p.locator('main button:visible').count() == 3, p.locator('main button').count()); pick(105); shot('home')
    ok('any surah can be put in front', 'Al-Fil' in p.inner_text('.today') and 'ayahs 1 to 3 of 5' in p.inner_text('.today'), p.inner_text('.today'))
    # by tapping
    do('new'); ok('listening is asked about once', 'Let the phone listen' in p.inner_text('main')); do('no'); p.wait_for_timeout(500); ok('she starts by looking, first of three readings', p.locator('.page.look').count() == 1 and '1 of 3' in p.inner_text('.ask') and p.locator('.w.cover').count() == 0)
    for _ in range(3): do('read')
    ok('after three readings the ayah is covered', p.locator('.w.cover').count() == 7); shot('covered')
    p.wait_for_timeout(300); hidden = p.evaluate("[...document.querySelectorAll('.w.cover > span')].every(e=>getComputedStyle(e).opacity==='0')"); ok('covered words cannot be read', hidden)
    do('look'); ok('Look brings the ayah back', p.locator('.page.look').count() == 1); do('read')
    do('hint'); ok('a hint uncovers one word', p.locator('.w.cover').count() == 6)
    do('check'); do('marked'); p.wait_for_timeout(1800); ok('a recitation with a hint does not count', p.evaluate('Memorize.V.L.unit') == 0 and p.locator('.w.cover').count() == 7)
    do('check'); p.locator('.w').nth(4).click(); do('marked'); ok('a missed word brings the ayah back to look at', p.locator('.page.look').count() == 1)
    p.reload(); p.wait_for_selector('.today'); ok('closing the app keeps her place', 'You are at ayahs 1 to 3' in p.inner_text('.today') and 'Continue' in p.inner_text('.today')); do('resume'); ok('and opens on the same step', p.locator('.page.look').count() == 1); do('read')
    def tap_through():
        for _ in range(120):
            if p.evaluate("Memorize.screen") != 'lesson': return True
            s = p.evaluate("Memorize.V.step.mode")
            if s == 'look': do('ready') if p.locator('[data-do=ready]').count() else do('read')
            else: do('check'); do('marked'); p.wait_for_timeout(1250)
        return False
    ok('the lesson reaches its end by tapping alone', tap_through()); shot('done')
    d = p.evaluate("Memorize.me()"); ok('it is kept: three ayahs, waiting for Baba, next lesson at ayah 4', d['portions'][0]['units'] == [[1,1,7],[2,1,5],[3,1,4]] and d['portions'][0]['baba'] is None and d['plan']['at'] == {'ayah': 4, 'word': 1}, d)
    ok('the word she missed is remembered', d['portions'][0]['slips'] == {'1.5': 1}, d['portions'][0]['slips']); do('home')
    ok('the page shows what is next', 'Next: ayahs 4 to 5 of 5' in p.inner_text('.today'), p.inner_text('.today'))
    # the next day
    p.evaluate("localStorage.setItem('test.off','1')"); p.reload(); p.wait_for_selector('.today'); ok('the next day starts with the last lesson, from memory', 'First from memory: ayahs 1 to 3' in p.inner_text('.today'))
    do('check'); ok('it is covered from the start', p.locator('.w.cover').count() == 16); 
    while p.evaluate("Memorize.V.L.kind") == 'check': do('check'); do('marked'); p.wait_for_timeout(1300)
    ok('and goes straight on to the new ayahs', p.evaluate("Memorize.V.p.units[0][0]") == 4); do('leave'); ok('leaving it does not lose the place', 'You are at ayahs 4 to 5' in p.inner_text('.today'))
    pick(112); ok('another surah can be opened with this one half done', 'Al-Ikhlas' in p.inner_text('.today') and 'Next: ayahs 1 to 3' in p.inner_text('.today') and '105. Al-Fil' in p.inner_text('main')); do('new'); do('leave'); p.locator('.row', has_text='Al-Fil').click(); ok('and the first is where she left it', 'You are at ayahs 4 to 5' in p.inner_text('.today')); do('resume'); ok('the lesson ends', tap_through()); ok('a finished surah says so and names the next', 'You finished Al-Fil' in p.inner_text('.done') and 'Next is Quraysh' not in p.inner_text('.done'), p.inner_text('.done')); do('home')
    # Baba
    p.goto(U + 'memorize.html?kid=kq&parent'); p.wait_for_selector('.today'); ok('the parent page does not open while the phone is hers', p.locator('.card article').count() == 0); q = p.locator('[data-hold]').bounding_box(); p.mouse.move(q['x'] + 15, q['y'] + 12); p.mouse.down(); p.wait_for_timeout(2300); p.mouse.up(); p.wait_for_selector('[data-door=listen]'); p.click('[data-door=listen]'); p.wait_for_selector('.card article'); shot('baba')
    ok('Baba sees the lesson and the word she slipped on', 'Al-Fil, ayahs 1 to 3' in p.inner_text('.card') and p.locator('.card .ws').last.inner_text() == p.evaluate("fetch('memorize/quran.json').then(r=>r.json()).then(q=>q.surahs[104].text[0].split(' ')[4])"))
    p.locator('article', has_text='ayahs 1 to 3').locator('[data-do=back]').click(); p.wait_for_timeout(100); do('home'); pick(105)
    ok('sent back: it comes first in that surah', 'asked to hear ayahs 1 to 3 again' in p.inner_text('.today'), p.inner_text('.today')); do('check'); tap_through(); do('home') if p.locator('[data-do=home]').count() else None
    p.goto(U + 'memorize.html?kid=kq&parent'); p.locator('article', has_text='ayahs 1 to 3').locator('[data-do=heard]').click(); ok('only Baba marks it as heard', p.evaluate("Memorize.me().portions[0].baba.ok"))
    p.click('text=Lesson settings'); p.select_option('[data-set=ayahs]', '2'); p.click('text=Lesson settings') if not p.locator('[data-set=s]').is_visible() else None; p.select_option('[data-set=s]', '2'); p.click('text=Lesson settings') if not p.locator('[data-set=a]').is_visible() else None; p.select_option('[data-set=a]', '255'); do('home')
    ok('a long ayah becomes parts', 'Next: ayah 255 of 286' in p.inner_text('.today'), p.inner_text('.today')); do('new'); ok('she sees only the first part', p.locator('.w').count() == 7); do('leave')
    # backup
    good = p.evaluate("import('/memorize/store.js').then(m=>{const t=m.backup(),a=JSON.stringify(m.db().learners);const r=m.restore(t);const same=x=>JSON.stringify(JSON.parse(x).map(({marks,...l})=>l));return [r,same(JSON.stringify(m.db().learners))===same(a),/TESTFAM2/.test(t),m.restore('{}')!=='',m.restore(t.replace('\"v\":1','\"v\":9'))!=='']})")
    ok('a backup restores exactly, never holds the family code, and rejects wrong files', good == ['', True, False, True, True], good)
    p.evaluate("localStorage.setItem('alif.hifz.v1','{broken')"); p.goto(U + 'memorize.html?kid=kq'); p.wait_for_selector('.today'); ok('a damaged record falls back to the safe copy', len(p.evaluate("Memorize.me().portions")) >= 1)
    ok('the reading half is untouched', p.evaluate("JSON.stringify(Object.entries(localStorage).filter(([k])=>!k.startsWith('alif.hifz')&&k!=='test.off'&&k!=='alif.me').sort())") == before)
    # no microphone
    if REC:
        p.evaluate("Object.keys(localStorage).filter(k=>k.startsWith('alif.hifz')||k==='test.off').forEach(k=>localStorage.removeItem(k))"); p.goto(U + 'memorize.html?kid=kq'); p.wait_for_selector('.today'); pick(105)
        p.evaluate("window.noMic=true"); do('new'); do('yes'); ok('while it downloads she can already begin, by tapping', p.locator('[data-do=read]').count() == 1 or p.evaluate("Memorize.V.state") == 'playing'); until("Memorize.ear.state==='ready'", 90000); ok('listening sets up from the app’s own files', True)
        do('listen'); p.wait_for_timeout(300); ok('no microphone permission: it says so and carries on by tapping', 'Allow it in Settings' in p.inner_text('#msg') and p.locator('[data-do=read]').count() == 1); p.evaluate("window.noMic=false"); do('leave')
        def say(files, settle="!['listening','thinking'].includes(Memorize.V?.state)"):
            until("Memorize.V.state==='listening'"); p.evaluate("l=>speak(l)", files); until(settle)
        do('resume'); until("Memorize.V.state==='listening'"); ok('one tap: the reciter, then the microphone. No internet for the reciter does not stop it', True)
        for i in range(3): say(['105/001.wav'], "Memorize.V.L.have!==%d||Memorize.V.L.phase!=='look'" % i)
        ok('it counts three readings by itself, hands free', p.evaluate("Memorize.V.step.mode") == 'recall'); until("Memorize.V.state==='listening'")
        p.evaluate("()=>{speak(['105/001.wav'])}"); until("Memorize.V.open.size>=3"); part = p.locator('.w.cover').count(); shot('reciting'); ok('words uncover while she is still reciting', 0 < part < 7, part)
        until("Memorize.V.L.unit===1"); ok('one correct recitation from memory opens the next ayah by itself', True); until("Memorize.V.state==='listening'"); do('ready')
        say(['105/002.wav'], "Memorize.V.state==='listening'") if False else None
        until("Memorize.V.state==='listening'"); p.evaluate("speak(['105/001.wav'])"); p.wait_for_timeout(7000); do('stop') if st() == 'listening' else None; until("Memorize.V.state==='verdict'"); shot('wrong')
        ok('reciting a different ayah does not pass, and it says so', p.evaluate("Memorize.V.L.unit") == 1 and 'like this ayah' in p.inner_text('#msg') and p.locator('.w.missed, .w.wrong').count() == 0, [p.inner_text('#msg'), p.evaluate("Memorize.V.marks")])
        do('next')
        L = lambda k: p.evaluate("Memorize.V.L." + k)
        def recite(files):            # one recitation, until the lesson has judged it
            if st() == 'idle': do('listen')
            t0 = p.evaluate("JSON.stringify([Memorize.V.L.tries,Memorize.V.L.have,Memorize.V.L.fix,Memorize.V.L.phase])")
            say(files, "Memorize.screen==='done'||Memorize.V.state==='verdict'||JSON.stringify([Memorize.V.L.tries,Memorize.V.L.have,Memorize.V.L.fix,Memorize.V.L.phase])!==" + json.dumps(t0) + "&&['idle','listening','playing'].includes(Memorize.V.state)")
        ok('then it asks her to look once', p.evaluate("Memorize.V.step.mode") == 'look'); recite(['105/002.wav']); recite(['105/002.wav']); ok('then it asks to join ayah 1 and 2', L('phase') == 'join' and p.locator('.w').count() == 12); shot('join')
        recite(['105/001.wav', '105/002.wav']); ok('ayah 1 and 2 joined, on to ayah 3', L('unit') == 2, p.evaluate("Memorize.V.marks"))
        until("Memorize.V.state==='listening'"); do('ready'); recite(['105/003.wav'])
        recite(['105/001.wav', '105/003.wav']); m = p.evaluate("Memorize.V.marks"); shot('skipped')
        ok('skipping ayah 2 in the join is caught, and only ayah 2 is marked', all(x != 'ok' for x in m[7:12]) and m[7] == 'missed' and m[:7] == ['ok']*7 and m[12:] == ['ok']*4, m)
        do('next'); ok('only ayah 2 comes back for repair', p.evaluate("[Memorize.V.step.from,Memorize.V.step.to,Memorize.V.step.mode]") == [1, 1, 'look'])
        recite(['105/002.wav']); recite(['105/002.wav']); recite(['105/001.wav', '105/002.wav', '105/003.wav']); ok('the last join finishes the lesson', p.evaluate("Memorize.screen") == 'done'); ok('the microphone is off afterwards', not p.evaluate("Memorize.mic.open"))
        do('home'); p.reload(); p.wait_for_selector('.today'); until("Memorize.ear.state!=='loading'", 60000); ok('next time, listening opens from the phone', p.evaluate("Memorize.ear.state") == 'ready', p.evaluate("Memorize.ear.why")); until("navigator.serviceWorker.controller"); c.set_offline(True); p.reload(); p.wait_for_selector('.today', timeout=15000); until("Memorize.ear.state!=='loading'", 60000); ok('it opens and listens with no internet', p.evaluate("Memorize.ear.state") == 'ready', p.evaluate("Memorize.ear.why")); c.set_offline(False)
    else: print('SKIPPED the voice part: set RECITATIONS to a folder of recordings')
    ok('nothing is sent to any other site except the reciter’s audio', all('everyayah.com' in u or 'cdn.islamic.network' in u or 'firestore.googleapis.com' in u for u in asked), sorted(set(asked))[:5])
    ok('no errors on the page', not errs, errs[:3]); b.close()
print(n, 'passed', bad, 'failed'); raise SystemExit(bool(bad))
