#!/usr/bin/env python3
"""One link for everyone: asking to join, approval, a new phone by number, and the owner's page.
The cloud is tests/cloud.mjs, which runs the real firestore.rules."""
import http.server, json, os, re, subprocess, threading, time, urllib.error, urllib.request
from playwright.sync_api import sync_playwright
import fixtures
ROOT = fixtures.ROOT; SHOTS = os.environ.get('SHOTS_DIR'); n = 0
def ok(name, x, more=''):
    global n
    if not x: raise SystemExit('FAIL ' + name + ' :: ' + str(more)[:900])
    n += 1; print('ok', name)
class Site(http.server.SimpleHTTPRequestHandler):
    def __init__(s, *a, **k): super().__init__(*a, directory=str(ROOT), **k)
    def log_message(s, *a): pass
site = http.server.ThreadingHTTPServer(('127.0.0.1', 0), Site); threading.Thread(target=site.serve_forever, daemon=True).start(); U = 'http://127.0.0.1:%d/' % site.server_port
srv = subprocess.Popen(['node', str(ROOT / 'tests/cloud.mjs') if not isinstance(ROOT, str) else ROOT + '/tests/cloud.mjs', os.path.join(str(ROOT), 'firestore.rules')], stdout=subprocess.PIPE, text=True)
import atexit; atexit.register(srv.kill)
C = 'http://127.0.0.1:%s' % srv.stdout.readline().strip(); BASE = C + '/v1/projects/test-family/databases/(default)/documents'
def http_(url, body=None, token=None):
    r = urllib.request.Request(url, None if body is None else json.dumps(body).encode(), {'Authorization': 'Bearer ' + token} if token else {})
    try: return 200, json.load(urllib.request.urlopen(r))
    except urllib.error.HTTPError as e: return e.code, json.load(e)
ctl = lambda **k: http_(C + '/_test', k)[1]
OWNER, WORD = 'baba@alif.admin', 'a long owner password'
ctl(user={'email': OWNER, 'password': WORD})
new = lambda: (lambda x: (x['localId'], x['idToken']))(http_(C + '/auth/accounts:signUp', {})[1])
boss = http_(C + '/auth/accounts:signInWithPassword', {'email': OWNER, 'password': WORD})[1]['idToken']
v = lambda x: {'integerValue': str(x)} if isinstance(x, int) else {'stringValue': x}
def write(token, path, o, time_=None, only=False):
    w = {'update': {'name': BASE.split('/v1/')[1] + '/' + path, 'fields': {k: v(x) for k, x in o.items()}}}
    if time_: w['updateTransforms'] = [{'fieldPath': time_, 'setToServerValue': 'REQUEST_TIME'}]
    if only: w['updateMask'] = {'fieldPaths': list(o)}
    return http_(BASE + ':commit', {'writes': [w]}, token)[0]
rm = lambda t, p: http_(BASE + ':commit', {'writes': [{'delete': BASE.split('/v1/')[1] + '/' + p}]}, t)[0]
get = lambda t, p: http_(BASE + '/' + p, token=t)[0]
A, B, H, K = 'a' * 64, 'b' * 64, 'c' * 64, 'd' * 64; PH = 'ABCDEFGHJKLM'; page = {'v': 1, 'n': 1, 'body': 'x'}; note = {'at': 1, 'v': 20, 'who': 'parent', 'kind': 'iPhone', 'err': ''}
def rules():
    (a, ta), (b, tb), (z, tz) = new(), new(), new()
    req = lambda f: {'fam': f, 'code': 'TESTFAMA', 'parent': 'Amina', 'note': 'cousin', 'kids': 2, 'at': 1, 'status': 'wait'}
    ok('anyone may see that the new rules are on, and nothing else', get(None, 'app/status') == 404 and get(None, 'fam/' + A) == 403 and get(None, 'ask') == 403 and get(None, 'f/' + H) == 403)
    ok('a phone can ask for itself only, and cannot let itself in', write(ta, 'ask/' + a, req(A)) == 200 and write(ta, 'ask/' + b, req(A)) == 403 and write(ta, 'ask/' + a, {**req(A), 'status': 'ok'}) == 403 and write(ta, 'fam/' + A, {'parent': 'x', 'code': 'TESTFAMA', 'status': 'ok', 'at': 1}) == 403 and write(ta, f'fam/{A}/m/{a}', note) == 403)
    ok('nobody but the owner lists requests or families', [get(ta, 'ask'), get(ta, 'fam'), get(ta, 'f'), get(tb, 'ask/' + a)] == [403] * 4 and get(boss, 'ask') == 200)
    fake = http_(C + '/auth/accounts:signUp', {})[1]
    ctl(user={'uid': 'eve', 'email': 'eve@x.y', 'password': 'p'}); eve = http_(C + '/auth/accounts:signInWithPassword', {'email': 'eve@x.y', 'password': 'p'})[1]['idToken']
    ok('another password account is not the owner', get(eve, 'fam') == 403 and write(eve, 'fam/' + A, {'status': 'ok'}) == 403)
    ok('the owner lets a family in', write(boss, 'fam/' + A, {'parent': 'Amina', 'code': 'TESTFAMA', 'status': 'ok', 'at': 1}) == 200)
    ok('its phone signs in, claims its shelf and writes', write(ta, f'fam/{A}/m/{a}', note) == 200 and write(ta, 'f/' + H, {'fam': A}) == 200 and write(ta, f'f/{H}/p/{PH}', page) == 200 and get(ta, f'f/{H}/p') == 200)
    ok('a phone without that family can neither read, write nor take the shelf', [get(tb, f'f/{H}/p'), get(tb, f'f/{H}/p/{PH}'), write(tb, f'f/{H}/p/{PH}', page), rm(tb, f'f/{H}/p/{PH}'), write(tb, 'f/' + H, {'fam': B}), get(None, f'f/{H}/p')] == [403] * 6)
    ok('a phone cannot give a shelf to a family it is not in', write(tb, 'f/' + K, {'fam': A}) == 403)
    ok('a family cannot change its own standing', write(ta, 'fam/' + A, {'status': 'ok'}, only=True) == 403 and rm(ta, 'fam/' + A) == 403)
    ok('a phone’s line holds only what is allowed', write(ta, f'fam/{A}/m/{a}', {**note, 'name': 'Sami'}) == 403 and write(ta, f'fam/{A}/m/{a}', {**note, 'err': 'x' * 301}) == 403)
    ok('a new phone shows a number for itself', write(tb, 'join/123456', {'uid': b}, 'at') == 200 and write(tz, 'join/123456', {'uid': z}, 'at') == 403 and write(tz, 'join/222222', {'uid': b}, 'at') == 403)
    ok('only a phone of the family can answer it', write(tz, 'join/123456', {'fam': A, 'code': 'TESTFAMA'}, only=True) == 403 and write(ta, 'join/123456', {'fam': A, 'code': 'TESTFAMA', 'uid': z}, only=True) == 403 and write(ta, 'join/123456', {'fam': A, 'code': 'TESTFAMA'}, only=True) == 200)
    ok('and only the new phone reads the answer, once given', get(tz, 'join/123456') == 403 and get(tb, 'join/123456') == 200 and write(ta, 'join/123456', {'fam': A, 'code': 'OTHERONE'}, only=True) == 403)
    write(tb, 'join/333333', {'uid': b}, 'at'); ctl(shift=11 * 60000)
    ok('after ten minutes a number is dead, and free again', write(ta, 'join/333333', {'fam': A, 'code': 'TESTFAMA'}, only=True) == 403 and write(tz, 'join/333333', {'uid': z}, 'at') == 200); ctl(shift=0)
    write(boss, 'fam/' + A, {'status': 'pause'}, only=True)
    ok('a paused family is stopped by the cloud itself', get(ta, f'f/{H}/p') == 403 and write(ta, f'f/{H}/p/{PH}', page) == 403 and get(boss, f'f/{H}/p') == 200)
    ok('families from before go on without asking, for now', write(None, f'f/{K}/p/{PH}', page) == 200 and get(None, f'f/{K}/p') == 200)
    ctl(shift=int((time.mktime((2027, 3, 2, 0, 0, 0, 0, 0, 0)) - time.time()) * 1000)); ok('and from March 2027 only approved ones do', get(None, f'f/{K}/p') == 403 and write(ta, f'f/{K}/p/{PH}', page) == 403); ctl(shift=0)
    for p in list(ctl()['docs']): rm(boss, p)
    ok('the owner can clear a family', not ctl()['docs'])
rules()
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=os.getenv('CHROME'), args=['--autoplay-policy=no-user-gesture-required']); errs = []
    def phone(name, at='index.html', iphone=False):
        c = b.new_context(viewport={'width': 375, 'height': 700}, has_touch=True, is_mobile=True, device_scale_factor=2, service_workers='block', accept_downloads=True)
        c.add_init_script("window.CLOUD_PROJECT='test-family';window.CLOUD_KEY='k';window.CLOUD_URL=%r;window.CLOUD_AUTH=%r;navigator.share=async x=>{window.shared=x.text};%s" % (C + '/v1', C + '/auth', 'navigator.standalone=false' if iphone else ''))
        p = c.new_page(); p.set_default_timeout(15000); p.on('pageerror', lambda e: errs.append(name + ': ' + str(e))); p.on('dialog', lambda d: d.accept()); p.goto(at if at.startswith('http') else U + at); return p
    d = lambda p, a, i=0: p.locator(f'[data-door={a}]').nth(i).click(); do = lambda p, a, i=0: p.locator(f'[data-do={a}]').nth(i).click()
    def shot(p, k):
        if SHOTS: p.wait_for_timeout(350); p.screenshot(path=f'{SHOTS}/j_{k}.png', full_page=True)
    until = lambda p, js: p.wait_for_function(js, timeout=15000)
    def pin(p, c): p.wait_for_selector('.d-keys'); [p.click(f'[data-key="{x}"]') for x in c]
    here = "!document.getElementById('door')"
    # ---- a stranger's first minute
    am = phone('amina'); am.wait_for_selector('[data-door=number]'); shot(am, 'start'); d(am, 'make'); am.wait_for_selector('[name=who]'); am.fill('[name=parent]', 'Amina'); am.fill('[name=mine]', '4444'); am.fill('[name=kid]', 'Sami'); am.fill('[name=pin]', '5555'); am.fill('[name=who]', 'Your cousin <b>in Seattle'); shot(am, 'ask'); am.click('#door .d-go')
    until(am, "document.querySelector('#door h1').textContent==='Request sent'"); shot(am, 'sent')
    docs = ctl()['docs']; ok('asking leaves one request and nothing else', [k.split('/')[0] for k in docs] == ['ask'], docs); ok('the children’s names are not in the request', 'Sami' not in json.dumps(docs))
    am.reload(); am.wait_for_selector('[data-door=check]'); ok('closing and opening the app keeps the place', True); am.goto(U + 'memorize.html'); am.wait_for_selector('[data-door=check]'); ok('there is no way round the wait', True)
    # ---- Baba, with a family from before approvals
    ba = phone('baba'); ba.evaluate("""async()=>{Account.keep({...Account.fresh('Baba',[Account.child('Kid','read',{pin:'2222'}),Account.child('Girl','quran',{pin:'3333'})],'1111','TESTFAMB'),dirty:false});Account.say('parent')}"""); ba.reload(); ba.wait_for_selector('[data-door=teach]')
    until(ba, "Account.stand()==='none'"); ba.wait_for_timeout(700); ok('his family goes on working before anyone is approved', ba.locator('[data-door=teach]').count() == 1 and any(x.get('note') == 'Already using the app' for x in ctl()['docs'].values()))
    ok('an ordinary parent sees no owner’s button on the main page', ba.locator('[data-door=owner]').count() == 0); d(ba, 'extra'); d(ba, 'owner'); ba.wait_for_selector('[name=password]'); shot(ba, 'password')
    ba.fill('[name=password]', 'wrong'); ba.click('.d-go'); until(ba, "document.querySelector('.d-note')?.textContent.includes('isn’t right')"); ok('a wrong password opens nothing', ba.evaluate("Admin.view") == 'password')
    ba.fill('[name=password]', WORD); ba.click('.d-go'); until(ba, "Admin.view==='waiting'"); shot(ba, 'waiting'); t = ba.inner_text('#door')
    ok('he sees who is asking. His own family came in by itself', 'Amina' in t and 'Your cousin <b>in Seattle' in t and '1 child' in t and 'Already using' not in t, t); ok('the password is not kept', WORD not in ba.evaluate("JSON.stringify(localStorage)"))
    do(ba, 'yes'); until(ba, "document.querySelector('.d-note')?.textContent.includes('Amina is in')"); am.click('[data-door=check]') if am.locator('[data-door=check]').count() else None
    am.wait_for_selector('text=Your family is ready'); shot(am, 'in'); ok('her phone opens by itself once she is approved', 'ask' not in [k.split('/')[0] for k in ctl()['docs']]); d(am, 'parent'); am.wait_for_selector('[data-door=teach]'); shot(am, 'parent'); ok('her page is hers', 'Salām, Amina' in am.inner_text('#door'))
    # ---- her child's phone
    sa = phone('sami', iphone=True); sa.wait_for_selector('[data-door=number]'); d(sa, 'number'); until(sa, "/\\d{3} \\d{3}/.test(document.querySelector('.d-number').textContent)"); shot(sa, 'number'); num = sa.inner_text('.d-number')
    d(am, 'phone'); shot(am, 'addphone'); am.fill('[name=number]', '000001'); am.click('#door .d-go'); until(am, "document.querySelector('.d-note')?.textContent.includes('No phone is showing')"); ok('a wrong number lets nobody in', True)
    am.fill('[name=number]', num); am.click('#door .d-go'); am.wait_for_selector('text=Phone added'); shot(am, 'added'); sa.wait_for_selector('[data-door=joinfound]'); shot(sa, 'found'); ok('the new phone says whose family it is before it joins', 'Join Amina’s family?' in sa.inner_text('#door')); d(sa, 'joinfound'); pin(sa, '5555'); until(sa, here); ok('then his own code opens his page', sa.evaluate("state.profileName") == 'Sami'); ok('the number and the code are gone from the cloud', not [k for k in ctl()['docs'] if k.startswith('join')])
    sa.evaluate("()=>{for(const id of ['c1_alif','c1_baa']){const m=getMastery(id);m.score=1;m.cleanFinalHits=2;m.lastSeenAt=Date.now()}state.habitDays=[todayIso()];saveState();Sync.now()}"); until(sa, "Sync.label().startsWith('In sync')")
    icon = phone('icon', sa.url); pin(icon, '5555'); until(icon, here + "&&getMastery('c1_baa').score===1"); ok('his Home Screen icon joins with the address it was made from', '#f=' in sa.url)
    am.reload(); until(am, "document.querySelector('#door')?.innerText.includes('Knows 2 of 30 letters')"); ok('his mother sees what he did', True)
    ok('what the cloud holds about the child is encrypted', 'Sami' not in json.dumps(ctl()['docs']) and '5555' not in json.dumps([x for k, x in ctl()['docs'].items() if '/m/' not in k and not k.startswith('fam')]))
    # ---- helping a family
    ba.click('[data-do=reload]'); ba.wait_for_function("Admin.view==='families'"); shot(ba, 'families'); ba.locator('[data-do=open]', has_text='Amina').click(); until(ba, "document.querySelector('#door').innerText.includes('Sami, Reading')"); shot(ba, 'family'); ok('he sees her children and phones', ba.inner_text('#door').count('Child’s') == 2, ba.inner_text('#door'))
    do(ba, 'code'); ba.fill('[name=pin]', '5555'); ba.click('.d-go'); until(ba, "document.querySelector('.d-note')?.textContent.includes('A child')"); ok('a reset cannot take a child’s code', True); ba.fill('[name=pin]', '4545'); ba.click('.d-go'); until(ba, "document.querySelector('.d-note')?.textContent.includes('New code saved')")
    am.reload(); until(am, "Account.get().pin==='4545'"); ok('a forgotten code is reset from his page', True)
    lost = phone('lost'); d(lost, 'number'); until(lost, "/\\d{3} \\d{3}/.test(document.querySelector('.d-number')?.textContent)"); do(ba, 'phone'); ba.fill('[name=number]', lost.inner_text('.d-number')); ba.click('.d-go'); until(ba, "document.querySelector('.d-note')?.textContent.includes('That phone is in')"); d(lost, 'joinfound'); pin(lost, '4545'); lost.wait_for_selector('[data-door=teach]'); ok('a parent who lost the phone gets back in through him', 'Salām, Amina' in lost.inner_text('#door'))
    until(lost, "document.querySelector('#door')?.innerText.includes('Knows 2 of 30 letters')"); ok('with everything that was learned', True)
    with ba.expect_download() as dl: do(ba, 'save')
    copy = json.load(open(dl.value.path())); ok('a copy holds the whole family', copy['parent'] == 'Amina' and any(x['kind'] == 'alif' and x['body']['e']['solo']['c1_baa'] for x in copy['pages']) and re.match(r'^[\w .-]+$', dl.value.suggested_filename), dl.value.suggested_filename)
    do(ba, 'pause'); until(ba, "document.querySelector('.d-note')?.textContent==='Paused.'"); am.reload(); am.wait_for_selector('text=Paused for now'); shot(am, 'paused'); am.goto(U + 'memorize.html'); am.wait_for_selector('text=Paused for now'); ok('a paused family’s phones close, both halves', True)
    do(ba, 'pause'); until(ba, "document.querySelector('.d-note')?.textContent.includes('back in')"); d(am, 'recheck'); am.wait_for_selector('[data-door=teach]'); ok('and open again', True)
    with ba.expect_download() as dl: do(ba, 'remove')
    path = dl.value.path(); until(ba, "document.querySelector('.d-note')?.textContent.includes('Removed')"); docs = ctl()['docs']; ok('removing takes everything of hers from the cloud and nothing of his', len([k for k in docs if k.count('/') == 1 and k.startswith('fam/')]) == 1 and not [k for k, x in docs.items() if x.get('parent') == 'Amina'], list(docs))
    am.reload(); am.wait_for_selector('text=This family was closed'); ok('her phone says so', True)
    ba.set_input_files('[data-file]', path); until(ba, "document.querySelector('.d-note')?.textContent.includes('is back')"); d(am, 'recheck'); am.wait_for_selector('[data-door=teach]'); until(am, "document.querySelector('#door')?.innerText.includes('Knows 2 of 30 letters')"); ok('the copy brings them back', True)
    # ---- declined, health, his own code
    no = phone('no'); d(no, 'make'); no.wait_for_selector('[name=who]'); [no.fill(f'[name={k}]', x) for k, x in (('parent', 'Xyz'), ('mine', '9999'), ('kid', 'Q'), ('pin', '8888'), ('who', 'hi'))]; no.click('#door .d-go'); no.wait_for_selector('[data-door=check]')
    ba.goto(U + 'index.html'); until(ba, "document.querySelector('[data-door=owner]')?.textContent==='1 family is waiting for you'"); shot(ba, 'baba'); ok('his own page tells him someone is waiting', True); d(ba, 'owner'); ba.wait_for_function("Admin.view==='waiting'"); do(ba, 'no'); until(ba, "document.querySelector('.d-note')?.textContent==='Declined.'"); d(no, 'check'); no.wait_for_selector('text=Not this time'); shot(no, 'declined'); ok('a declined phone is told kindly', True)
    sa.evaluate("()=>setTimeout(()=>{throw new Error('test fault')},0)"); sa.wait_for_timeout(200); sa.reload(); until(sa, "JSON.parse(localStorage.getItem('alif.stand')).mark.includes('test fault')"); do(ba, 'reload'); ba.wait_for_function("Admin.view==='families'"); do(ba, 'tab', 2); shot(ba, 'health'); ok('a fault on a child’s phone reaches him', 'test fault' in ba.inner_text('#door') and 'Worth a look' in ba.inner_text('#door'))
    ba.evaluate("sessionStorage.clear()"); ba.reload(); pin(ba, '2222'); ok('later his own 4-digit code opens it, and a child’s does not', ba.evaluate("Admin.view") == 'pad'); pin(ba, '1111'); ba.wait_for_function("Admin.view==='families'")
    kp = b.contexts; ba.goto(U + 'index.html'); ba.wait_for_selector('[data-door=teach]'); ba.wait_for_timeout(2500)
    ok('every shelf in use belongs to a family', all(k.split('/p/')[0] in ctl()['docs'] for k in ctl()['docs'] if '/p/' in k), list(ctl()['docs']))
    # ---- trouble
    ctl(down=503); am.reload(); am.wait_for_selector('[data-door=teach]'); ok('with no cloud the app still opens', True); ctl(down=0)
    uid = sa.evaluate("JSON.parse(localStorage.getItem('alif.phone')).uid"); ctl(forget=uid); sa.reload(); until(sa, "JSON.parse(localStorage.getItem('alif.phone')).uid!=='%s'" % uid); sa.wait_for_timeout(1500); before = ctl()['docs']; sa.evaluate("()=>{const m=getMastery('c1_taa');m.score=1;m.cleanFinalHits=2;m.lastSeenAt=Date.now();saveState();Sync.now()}"); sa.wait_for_timeout(1500); ok('a phone whose account Google deleted signs in again by itself and goes on saving', ctl()['docs'] != before and sa.evaluate("Sync.label()").startswith('In sync'))
    log = ctl()['log']; sa.evaluate("Sync.now()"); sa.wait_for_timeout(900); log = ctl()['log']; ok('looking for news costs little', len(log) <= 3, log)
    errs = [e for e in errs if 'test fault' not in e]; ok('no page errors', not errs, errs); b.close()
srv.terminate(); print(n, 'passed')
