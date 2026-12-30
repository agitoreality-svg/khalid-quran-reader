#!/usr/bin/env python3
"""One tap each: a new family, admin's yes, a child's phone, a shared phone, and admin's page.
The cloud is tests/cloud.mjs, which runs the real firestore.rules."""
import base64, http.server, json, os, re, subprocess, threading, time, urllib.error, urllib.request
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
    req = lambda f: {'fam': f, 'code': 'TESTFAMA', 'name': 'Sami', 'at': 1, 'status': 'wait'}
    ok('anyone may see that the new rules are on, and nothing else', get(None, 'app/status') == 404 and get(None, 'fam/' + A) == 403 and get(None, 'ask') == 403 and get(None, 'f/' + H) == 403)
    ok('a phone can ask for itself only, and cannot let itself in', write(ta, 'ask/' + a, req(A)) == 200 and write(ta, 'ask/' + b, req(A)) == 403 and write(ta, 'ask/' + a, {**req(A), 'status': 'ok'}) == 403 and write(ta, 'fam/' + A, {'status': 'ok', 'at': 1}) == 403 and write(ta, f'fam/{A}/m/{a}', note) == 403)
    ok('nobody but the owner lists requests or families', [get(ta, 'ask'), get(ta, 'fam'), get(ta, 'f'), get(tb, 'ask/' + a)] == [403] * 4 and get(boss, 'ask') == 200)
    fake = http_(C + '/auth/accounts:signUp', {})[1]
    ctl(user={'uid': 'eve', 'email': 'eve@x.y', 'password': 'p'}); eve = http_(C + '/auth/accounts:signInWithPassword', {'email': 'eve@x.y', 'password': 'p'})[1]['idToken']
    ok('another password account is not the owner', get(eve, 'fam') == 403 and write(eve, 'fam/' + A, {'status': 'ok'}) == 403)
    ok('the owner lets a family in', write(boss, 'fam/' + A, {'status': 'ok', 'at': 1}) == 200 and write(boss, 'key/' + A, {'code': 'TESTFAMA', 'name': 'Sami', 'at': 1}) == 200)
    ok('its phone signs in, claims its shelf and writes', write(ta, f'fam/{A}/m/{a}', note) == 200 and write(ta, 'f/' + H, {'fam': A}) == 200 and write(ta, f'f/{H}/p/{PH}', page) == 200 and get(ta, f'f/{H}/p') == 200)
    ok('a phone without that family can neither read, write nor take the shelf', [get(tb, f'f/{H}/p'), get(tb, f'f/{H}/p/{PH}'), write(tb, f'f/{H}/p/{PH}', page), rm(tb, f'f/{H}/p/{PH}'), write(tb, 'f/' + H, {'fam': B}), get(None, f'f/{H}/p')] == [403] * 6)
    ok('a phone cannot give a shelf to a family it is not in', write(tb, 'f/' + K, {'fam': A}) == 403)
    ok('a family cannot change its own standing', write(ta, 'fam/' + A, {'status': 'ok'}, only=True) == 403 and rm(ta, 'fam/' + A) == 403)
    ok('a phone’s line holds only what is allowed', write(ta, f'fam/{A}/m/{a}', {**note, 'name': 'Sami'}) == 403 and write(ta, f'fam/{A}/m/{a}', {**note, 'err': 'x' * 301}) == 403)
    ok('only admin reads a family’s key', [get(ta, 'key/' + A), get(tb, 'key/' + A), get(None, 'key/' + A), get(ta, 'key'), write(ta, 'key/' + A, {'code': 'X'})] == [403] * 5 and get(boss, 'key/' + A) == 200)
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
    d = lambda p, a, i=0: p.locator(f'[data-door={a}]').nth(i).click(); text = lambda p: p.inner_text('#door'); url = lambda p: re.search(r'http\S+', p.evaluate("shared")).group(0)
    def shot(p, k):
        if SHOTS: p.wait_for_timeout(350); p.screenshot(path=f'{SHOTS}/j_{k}.png')
    until = lambda p, js: p.wait_for_function(js, timeout=15000)
    here = "!document.getElementById('door')"; says = lambda p, t: until(p, "document.querySelector('.d-note')?.textContent.includes(%s)" % json.dumps(t, ensure_ascii=False)); know = "document.querySelector('#door')?.innerText.includes('Knows 2 of 30 letters')"
    learn = "ids=>{for(const id of ids){const m=getMastery(id);m.score=1;m.cleanFinalHits=2;m.lastSeenAt=Date.now()}state.habitDays=[todayIso()];saveState();Sync.now()}"
    # ---- a new parent: one name, one tap
    am = phone('parent'); am.wait_for_selector('[name=kid]'); am.wait_for_timeout(600); shot(am, 'start'); ok('the first screen is one question and two buttons', am.locator('#door input').count() == 1 and am.locator('#door button').count() == 2, text(am))
    am.fill('[name=kid]', 'Sami'); am.click('text=Learn to read'); am.wait_for_selector('text=Asked'); shot(am, 'asked'); let = url(am); ok('the same tap opens a message with a link for admin', '?let=' in let and 'Can you let Sami into' in am.evaluate('shared') and not let.endswith('let='), am.evaluate('shared')); until(am, "true"); am.wait_for_timeout(600)
    docs = ctl()['docs']; ok('asking leaves one request and nothing else', [k.split('/')[0] for k in docs] == ['ask'], docs)
    am.goto(U + 'memorize.html'); am.wait_for_selector('text=Asked'); ok('there is no way round the wait', True); am.goto('about:blank'); am.goto(let); am.wait_for_selector('text=Asked'); ok('tapping her own message changes nothing', True)
    # ---- admin, on a phone that has never seen the app, with the link he is sent
    setup = base64.urlsafe_b64encode(json.dumps({'c': 'TESTFAMB', 'p': ['Baba', '1111'], 'k': [['Kid', 'read', '2222'], ['Girl', 'quran', '3333']]}).encode()).decode().rstrip('=')
    ad = phone('admin'); ad.goto('about:blank'); ad.goto(U + '?admin#new=' + setup); ad.wait_for_selector('[name=password]'); shot(ad, 'password'); ok('the admin link asks for the password and nothing else', ad.locator('#door button').count() == 1 and ad.locator('#door input:visible').count() == 1, text(ad))
    ad.fill('[name=password]', 'wrong'); ad.click('.d-go'); says(ad, 'isn’t right'); ad.fill('[name=password]', WORD); ad.click('.d-go'); ad.wait_for_selector('[data-door=letin]'); shot(ad, 'admin'); t = text(ad)
    ok('one page: who is asking on top, then his children', t.index('Sami') < t.index('Kid') < t.index('Girl') and 'Wants to join' in t, t); ok('no codes, no password and no Baba on the page or the address', WORD not in ad.evaluate("JSON.stringify(localStorage)") and 'Baba' not in t and '#new' not in ad.url and 'code' not in t.lower(), (ad.url, t))
    # ---- the message lets her in
    other = ad.context.new_page(); other.goto(let); other.wait_for_selector('[data-door=undo]'); shot(other, 'letin'); ok('tapping the link in her message lets her in, with no other tap', 'Sami is in.' in text(other), text(other)); other.close()
    am.wait_for_selector('[data-door=solo]', timeout=20000); shot(am, 'parent'); ok('her page opens by itself', 'Sami' in text(am) and not [k for k in ctl()['docs'] if k.startswith('ask')], text(am)); ok('and stays when she comes back', (am.reload(), am.wait_for_selector('[data-door=solo]'))[1] is not None)
    stranger = phone('stranger'); stranger.goto(let); stranger.wait_for_selector('[name=password]'); ok('that link gives nobody else anything', stranger.evaluate("!Account.get()")); stranger.context.close()
    # ---- the child's own phone
    am.wait_for_timeout(1200); d(am, 'tophone'); am.wait_for_timeout(400); link = url(am); ok('one tap sends him his link', '#k=' in link and am.evaluate("shared").startswith('Sami, tap this'))
    sa = phone('sami', iphone=True); sa.goto('about:blank'); sa.goto(link); until(sa, here); shot(sa, 'child'); ok('his link opens his lesson at once', sa.evaluate("state.profileName") == 'Sami'); ok('his phone has no way into the parent’s page, and not the family’s key', sa.evaluate("!Account.unlocked()&&!Account.get().code&&Account.get().kids.length===1")); sa.evaluate("openAdultGate('verifier')"); sa.wait_for_selector('text=This is on the parent’s phone'); d(sa, 'close')
    sa.evaluate(learn, ['c1_alif', 'c1_baa']); until(sa, "Sync.label().startsWith('Saved')||Sync.label().startsWith('In sync')"); sa.goto(U + 'index.html'); until(sa, here); ok('next time the icon opens his lesson', sa.evaluate("state.profileName") == 'Sami')
    sa.goto('about:blank'); sa.goto(link); until(sa, here); icon = phone('icon', sa.url); until(icon, here + "&&getMastery('c1_baa').score===1"); ok('an iPhone icon made from that page opens his page too', '#k=' in sa.url)
    am.reload(); until(am, know); shot(am, 'parent2'); ok('his parent sees what he did, and the send button is gone', am.locator('[data-door=tophone]').count() == 0)
    am.goto('about:blank'); am.goto(link); until(am, here); ok('a parent who taps the child’s link by mistake does not lose her page', am.evaluate("!Account.get().child&&Account.lent()"))
    # ---- one phone for both
    def hold(p, sel):
        x = p.locator(sel).first.bounding_box(); p.mouse.move(x['x'] + 20, x['y'] + 15); p.mouse.down(); p.wait_for_timeout(2300); p.mouse.up()
    hold(am, '[data-hold]'); am.wait_for_selector('[data-door=solo]'); d(am, 'solo'); until(am, here); shot(am, 'shared'); am.click('[data-hold]'); am.wait_for_selector('.hold-tip'); ok('a tap on the name only says what to do', am.evaluate(here) and am.evaluate("Account.lent()")); am.reload(); until(am, here); ok('the phone stays the child’s', am.evaluate("Account.lent()")); hold(am, '[data-hold]'); am.wait_for_selector('[data-door=solo]'); ok('holding it brings the parent’s page back', True)
    d(am, 'teach'); until(am, here); am.wait_for_selector('#reading:not([hidden])'); ok('Read together is one tap', 'Baba' not in am.inner_text('#reading'), am.inner_text('#reading')); am.evaluate("Reading.home()"); am.wait_for_selector('[data-door=solo]')
    # ---- a second child, both subjects, a new link
    d(am, 'add'); am.fill('[name=kid]', 'Noor'); am.click('text=Memorize Quran'); am.wait_for_selector('.d-card >> nth=1'); ok('another child is one name and one tap', 'Noor' in text(am)); am.wait_for_timeout(1500); d(am, 'tophone'); am.wait_for_timeout(500)
    no = phone('noor'); no.goto('about:blank'); no.goto(url(am)); no.wait_for_selector('.today'); shot(no, 'noor'); ok('her link opens Memorizing', no.evaluate("Memorize.me().name") == 'Noor')
    d(am, 'child'); shot(am, 'edit'); am.select_option('[name=does]', 'both'); am.click('[data-form=child] button'); am.wait_for_selector('[data-door=solo]'); am.wait_for_timeout(1500); sa.reload(); until(sa, "document.querySelector('[data-door=quran]')||Account.get().kids[0].does==='both'"); ok('what the parent changes reaches his phone', True)
    d(am, 'child'); d(am, 'relink'); says(am, 'Done'); sa.reload(); sa.wait_for_selector('text=This link was changed'); shot(sa, 'moved'); ok('after a new link the old one opens nothing', True); am.wait_for_timeout(1000); d(am, 'tophone'); am.wait_for_timeout(500); sa.goto('about:blank'); sa.goto(url(am)); sa.wait_for_selector('[data-door=read]'); d(sa, 'read'); until(sa, here + "&&getMastery('c1_baa').score===1"); ok('the new one opens his page with everything he learned', url(am) != link)
    ok('what the cloud holds about the children is encrypted', 'c1_baa' not in json.dumps(ctl()['docs']))
    # ---- admin helps a family
    ad.reload(); ad.wait_for_selector('[data-door=fam]'); shot(ad, 'families'); d(ad, 'fam'); until(ad, "document.querySelector('#door').innerText.includes('Memorizing')"); shot(ad, 'family'); d(ad, 'famlink'); lost = phone('lost'); lost.goto('about:blank'); lost.goto(url(ad)); lost.wait_for_selector('[data-door=solo]'); until(lost, know); ok('a parent who lost the phone is back with one tap', lost.evaluate("Account.unlocked()"))
    with ad.expect_download() as dl: d(ad, 'save')
    copy = json.load(open(dl.value.path())); ok('a copy holds the whole family', any(x['kind'] == 'alif' and x['body']['e']['solo'].get('c1_baa') for x in copy['pages']) and re.match(r'^[\w .-]+$', dl.value.suggested_filename), dl.value.suggested_filename)
    d(ad, 'pause'); says(ad, 'Paused'); am.reload(); am.wait_for_selector('text=Paused for now'); shot(am, 'paused'); am.goto(U + 'memorize.html'); am.wait_for_selector('text=Paused for now'); sa.reload(); sa.wait_for_selector('text=Paused for now'); ok('a paused family’s phones close, both halves', True); d(ad, 'pause'); says(ad, 'back in'); am.wait_for_timeout(300); am.locator('[data-door=recheck]').count() and d(am, 'recheck'); am.wait_for_selector('[data-door=solo]'); sa.locator('[data-door=recheck]').count() and d(sa, 'recheck'); until(sa, here + "||document.querySelector('[data-door=read]')"); ok('and open again', True)
    with ad.expect_download() as dl: d(ad, 'remove')
    path = dl.value.path(); says(ad, 'Removed'); docs = ctl()['docs']; ok('removing takes everything of theirs from the cloud', len([k for k in docs if k.startswith('fam/') and k.count('/') == 1]) == 1, list(docs)); am.reload(); am.wait_for_selector('text=This page was closed'); ok('their phones say so', True)
    d(ad, 'extra'); ad.set_input_files('[data-file]', path); says(ad, 'is back'); am.wait_for_timeout(500); am.locator('[data-door=recheck]').count() and d(am, 'recheck'); am.wait_for_selector('[data-door=solo]'); until(am, know); ok('the copy brings them back', True)
    # ---- no, undo, a new phone for admin, faults
    x = phone('x'); x.fill('[name=kid]', 'Zed'); x.wait_for_timeout(500); x.click('text=Memorize Quran'); x.wait_for_selector('text=Asked'); x.wait_for_timeout(700); ad.goto(url(x)); ad.wait_for_selector('[data-door=undo]'); d(ad, 'undo'); says(ad, 'Undone'); x.wait_for_selector('text=Not this time', timeout=20000) if x.locator('text=Asked').count() else x.wait_for_selector('text=This page was closed', timeout=20000) if x.reload() is None else None; shot(x, 'no'); ok('Undo takes it back', 'Zed' not in text(ad), text(ad))
    a2 = phone('admin new phone', '?admin'); a2.fill('[name=password]', WORD); a2.click('.d-go'); a2.wait_for_selector('[data-door=invite]'); ok('on a new phone the password alone finds his children and the families', 'Kid' in text(a2) and 'Girl' in text(a2) and 'Sami and Noor' in text(a2), text(a2))
    sa.evaluate("()=>setTimeout(()=>{throw new Error('test fault')},0)"); sa.wait_for_timeout(200); sa.reload(); until(sa, "JSON.parse(localStorage.getItem('alif.stand')).mark.includes('test fault')"); sa.wait_for_timeout(500); a2.reload(); until(a2, "document.querySelector('#door').innerText.includes('Something went wrong')"); d(a2, 'fam'); a2.wait_for_selector('code'); ok('a fault on a child’s phone reaches admin', 'test fault' in text(a2)); d(a2, 'parent'); d(a2, 'extra'); d(a2, 'adminout'); a2.wait_for_selector('[data-door=solo]'); ok('a phone can stop being admin’s', a2.locator('[data-door=invite]').count() == 0)
    # ---- phones from before links
    old = phone('old'); old.evaluate("""()=>{localStorage.clear();localStorage.setItem('alif.account.v1',JSON.stringify({v:1,code:'TESTFAMB',parent:'Baba',pin:'1111',t:1,made:[],kids:JSON.parse(%r)}));localStorage.setItem('alif.me',JSON.parse(%r)[0].id)}""" % ((json.dumps(ad.evaluate("Account.get().kids")),) * 2)); old.goto(U + 'index.html'); until(old, here); ok('a child’s phone from before becomes his alone, without a tap', old.evaluate("Account.get().child&&state.profileName==='Kid'"))
    fl = phone('old link'); fl.goto('about:blank'); fl.goto(U + 'index.html#f=TESTFAMB'); fl.wait_for_selector('text=Whose phone is this?'); shot(fl, 'whose'); fl.click('text=Girl'); fl.wait_for_selector('.today'); ok('the old family link still works, with one tap', fl.evaluate("Account.get().child&&!Account.get().code"))
    # ---- trouble
    ctl(down=503); am.reload(); am.wait_for_selector('[data-door=solo]'); ok('with no cloud the app still opens', True); ctl(down=0)
    uid = icon.evaluate("Vault.uid()"); ctl(forget=uid); icon.reload(); until(icon, "Vault.uid()!=='%s'" % uid); ok('a phone whose account Google deleted signs in again by itself', True); [c.close() for c in b.contexts if c != am.context]; am.wait_for_timeout(1500)
    log = ctl()['log']; am.evaluate("Sync.now()"); am.wait_for_timeout(900); log = ctl()['log']; ok('looking for news costs little', len(log) <= 3, log)
    errs = [e for e in errs if 'test fault' not in e]; ok('no page errors', not errs, errs); b.close()
srv.kill(); print(n, 'passed')
