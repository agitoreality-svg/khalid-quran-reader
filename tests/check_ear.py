#!/usr/bin/env python3
"""Checks of reading aloud: the ear's arithmetic, the data it needs, and the app with a microphone.

    python3 tests/check_ear.py            # about two minutes

The real model (HisnLabs tajweed-v2, 23 MB) is fetched by the app on the device. Here a small stand-in with the same
inputs and outputs is used (tests/ear/standin.onnx): it was trained on the app's own voice clips, so "the child" in
these checks is the teacher's voice played into a pretend microphone, at normal pitch or raised to a child's.
What these checks prove is the machinery: listening, timing, verdicts, the screens. How well the real model hears a
real child is measured on the device, in the parent console.
"""
import asyncio, json, os, subprocess, sys, time

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE); sys.path.insert(0, os.path.join(ROOT, 'tools'))
import fixtures as F  # noqa: E402
import ear_script as ES  # noqa: E402
import arabic as A  # noqa: E402

RESULTS = []


def ok(name, cond, detail=None):
    RESULTS.append(bool(cond))
    print(('ok   ' if cond else 'FAIL ') + name + ('' if cond or detail is None else '\n       ' + json.dumps(detail, ensure_ascii=False)[:700]))
    return bool(cond)


def part_a():
    print('\n— the ear\'s arithmetic (node tests/ear/core_test.js) —')
    r = subprocess.run(['node', os.path.join(HERE, 'ear', 'core_test.js')], capture_output=True, text=True)
    lines = [l for l in r.stdout.splitlines() if l.startswith(('ok', 'FAIL'))]
    for l in lines:
        RESULTS.append(l.startswith('ok')); print(l)
    ok('arithmetic: the unit checks ran to the end', r.returncode == 0 and len(lines) >= 30, r.stderr[-300:])

    print('\n— what the ear is given —')
    D = F.load_app_data()
    for f in ('ear/ear.js', 'ear/ear-core.js', 'ear/ear-worker.js', 'ear/ort/ort.wasm.min.js', 'ear/ort/ort-wasm-simd-threaded.mjs', 'ear/ort/ort-wasm-simd-threaded.wasm', 'ear/NOTICE.md'):
        ok('files: %s is in the repo' % f, os.path.exists(os.path.join(ROOT, f)))
    cfg_syms = list('ءبتثجحخدذرزسشصضطظعغفقكلمنهوي') + ['ا', 'ۦ', 'ۥ', 'َ', 'ُ', 'ِ', '۪', 'ـ', 'ٲ', 'ڇ', 'ں', '۾', 'ۜ', 'ؙ']
    ok('alphabet: the 42 symbols, in the model\'s own order', ES.SYMBOLS == cfg_syms and len(ES.SYMBOLS) == 42)
    book = [(ch, t) for ch in D['chapters'] if 'oldId' not in ch for isl in (ch.get('allIslands') or ch['islands']) for t in isl['tiles']]
    without = [t['id'] for ch, t in book if not t.get('e')]
    ok('cards: every card of the letters and the book says what the ear should hear, but for the four mushaf verses', len(book) >= 1279 and without == ['p52a_01', 'p52a_02', 'p52a_03', 'p52a_04'], without[:8])
    bad = [t['id'] for ch, t in book if t.get('e') and (any(c not in ES.SYMBOLS for c in t['e']) or len(t['eo']) != len(t['e']) or max(t['eo']) >= len(ES.letters_of(t.get('tts') if ch['key'] == 'letters' else t['ar'])))]
    ok('cards: each reading uses only the model\'s symbols and every symbol points at a letter of the card', not bad, bad[:6])
    stale = [t['id'] for ch, t in book if t.get('e') and ES.ear(t['tts'] if ch['key'] == 'letters' and t.get('tts') else t['ar'])[0] != t['e']]
    ok('cards: the readings in the app are the ones tools/ear_script.py writes today', not stale, stale[:6])
    want = {'بَ': 'بَ', 'بًا': 'بَن', 'بَا': 'بَاا', 'بِي': 'بِۦۦ', 'بُو': 'بُۥۥ', 'عَلَّمَ': 'عَللَمَ', 'آ': 'ءَاا', 'قُلْ': 'قُل', 'أَكْلٌ': 'ءَكلُن', 'الدِّهَانُ': 'ءَددِهَاانُ',
            'فَاطِمَةُ': 'فَااطِمَتُ', 'إِلَى': 'ءِلَاا', 'بَوْ': 'بَو', 'أَلِفْ': 'ءَلِف', 'بَاءْ': 'بَااء'}
    got = {k: ES.ear(k)[0] for k in want}
    ok('script: short and long vowels, tanween, shaddah, sukoon, the article and a letter\'s name are written as they are read', got == want, {k: v for k, v in got.items() if v != want[k]})
    names = {t['ar']: t['e'] for ch, t in book if ch['key'] == 'letters'}
    ok('script: a letter is read by its name', names.get('ب') == 'بَااء' and names.get('ا') == 'ءَلِف' and names.get('ج') == 'جِۦۦم', {k: names.get(k) for k in 'باج'})
    src = D['src']
    ok('privacy: the ear\'s own files send nothing anywhere but to fetch the model', all(x not in open(os.path.join(ROOT, 'ear', f), encoding='utf-8').read() for f in ('ear.js', 'ear-core.js', 'ear-worker.js') for x in ('XMLHttpRequest', 'sendBeacon', 'WebSocket'))
       and open(os.path.join(ROOT, 'ear', 'ear.js'), encoding='utf-8').read().count('fetch(') == 0 and open(os.path.join(ROOT, 'ear', 'ear-worker.js'), encoding='utf-8').read().count('fetch(') == 1)
    ok('app: reading aloud is off until a parent turns it on', 'earOn: false' in src)
    return D


async def new_page(b, base, w=390, h=844, models=None, record=None):
    ctx = await b.new_context(viewport={'width': w, 'height': h}, has_touch=True, is_mobile=True)
    await ctx.add_init_script(path=os.path.join(HERE, 'ear', 'fake_mic.js'))
    await ctx.add_init_script("window.__EAR_MODELS = %s;" % json.dumps(models or ['tests/ear/standin.onnx']))
    pg = await ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append('PAGE ' + str(e)[:300]))
    pg.on('console', lambda m: errs.append('CONSOLE ' + m.text[:300]) if m.type == 'error' else None)
    if record is not None:
        pg.on('request', lambda r: record.append(r.url))
    await pg.goto(base + '/index.html'); await pg.wait_for_timeout(900)
    return ctx, pg, errs


WAIT = "const wait = ms => new Promise(r => setTimeout(r, ms)); const until = async (f, ms) => { const t = performance.now(); while (!f()) { if (performance.now() - t > (ms || 15000)) return false; await wait(40); } return true; };"


async def turn_on(pg, chapter=2):
    return await pg.evaluate("""async (ch) => { %s
      state.verifierChapterId = ch; screen = 'verifier'; render();
      const t0 = performance.now(); document.querySelector('[data-action="ear-toggle"]').click();
      await until(() => document.querySelector('[data-ear-status="ready"],[data-ear-status="error"]'), 30000);
      return { status: document.querySelector('[data-ear-status]') ? document.querySelector('[data-ear-status]').dataset.earStatus : null, ms: Math.round(performance.now() - t0), msg: earMsg, on: state.earOn }; }""" % WAIT, chapter)


async def try_card(pg, tid, say=None, rate=1.0, noise=0):
    """Tap a card in "Try it yourself", then speak into the pretend microphone. Returns the verdict and the timings."""
    await pg.evaluate("tid => document.querySelector('[data-ear-try=\"' + tid + '\"]').click()", tid)
    await pg.wait_for_function("earTry && (earTry.state === 'listening' || earTry.state === 'error')", timeout=8000)
    if await pg.evaluate("earTry.state") == 'error':
        return await pg.evaluate("({ s: earTry.state, msg: earTry.msg })")
    await pg.wait_for_timeout(350)
    dur = 0
    if say:
        dur = await pg.evaluate("([k, r]) => __sayKey(k, r)", [say, rate])
    elif noise:
        await pg.evaluate("ms => __sayNoise(ms)", noise)
    t0 = time.time()
    await pg.wait_for_function("earTry && (earTry.state === 'done' || earTry.state === 'error')", timeout=15000)
    r = await pg.evaluate("({ s: earTry.state, v: earTry.res && earTry.res.verdict, why: earTry.res && earTry.res.why, slip: earTry.res && earTry.res.slip, heard: earTry.res && earTry.res.heard, ms: earTry.ms, opened: __mic.opened })")
    r['after'] = round((time.time() - t0) * 1000 - dur)      # from the end of the word to the verdict on the screen
    return r


async def part_b(D):
    print('\n— the app with a microphone (stand-in model, pretend microphone) —')
    from playwright.async_api import async_playwright
    srv, url = F.serve(ROOT); base = url.rsplit('/', 1)[0]
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--autoplay-policy=no-user-gesture-required'])

        # ---- off: nothing is loaded, nothing is asked
        reqs = []
        ctx, pg, errs = await new_page(b, base, record=reqs)
        r = await pg.evaluate("({ ear: typeof window.Ear, on: state.earOn, mic: __mic.opened, card: !!document.getElementById('parent-ear') })")
        await pg.evaluate("startDailyQuest()"); await pg.wait_for_timeout(1500)
        r2 = await pg.evaluate("({ ear: typeof window.Ear, mic: __mic.opened, step: session && session.stepType })")
        ok('off: with reading aloud off the ear is not loaded, the microphone is never asked for, and a lesson starts as before',
           r == {'ear': 'undefined', 'on': False, 'mic': 0, 'card': False} and r2['ear'] == 'undefined' and r2['mic'] == 0 and r2['step'] == 'teach' and not any('/ear/' in u for u in reqs), (r, r2))
        await pg.evaluate("exitSession()")

        # ---- a parent turns it on
        r = await turn_on(pg)
        ok('on: the parent console turns the ear on and it is ready in a moment', r['status'] == 'ready' and r['on'] and r['ms'] < 15000, r)
        info = await pg.evaluate("({ tag: Ear.model.tag, warm: Ear.ms.warm, text: document.getElementById('parent-ear').innerText })")
        ok('on: the card says it is ready on this device and that his voice is not sent anywhere', 'Ready on this device' in info['text'] and 'not sent anywhere' in info['text'], info['text'][:200])

        # ---- the ear earns each card against the teacher's voice
        r = await pg.evaluate("""async () => { %s
          document.querySelector('[data-action="ear-check"]').click(); await wait(150); const busy = !!document.querySelector('[data-ear-busy]');
          const t0 = performance.now(); await until(() => !earBusy, 120000);
          const c = earCount(getChapter(2)), stored = JSON.parse(localStorage.getItem(EAR_READY_STORE));
          return { busy, ms: Math.round(performance.now() - t0), n: c.n, ok: c.ok, shown: document.querySelector('[data-ear-count]').dataset.earCount, stored: Object.keys(stored.ok).length, tag: stored.tag === Ear.model.tag,
                   knows: earKnows(TILES_BY_ID.p14a_02), samples: [...document.querySelectorAll('[data-ear-try]')].map(e => e.dataset.earTry) }; }""" % WAIT)
        ok('earn: checking a chapter hears every card\'s teacher clip, shows progress, and most cards are earned', r['busy'] and r['n'] == 90 and r['ok'] >= 75 and r['shown'] == '%d/%d' % (r['ok'], r['n']), r)
        ok('earn: what was earned is remembered on the device, tied to the model that earned it', r['stored'] == r['ok'] and r['tag'] and r['knows'], r)
        per_card = r['ms'] / max(1, r['n'])
        samples = r['samples']
        ok('earn: six earned cards are offered to try', len(samples) == 6 and 'p14a_02' in samples, samples)
        r = await pg.evaluate("(() => { const t = Object.assign({}, TILES_BY_ID.p14a_02, { e: 'ب\\u0650' }); return [earKnows(t), earKnows({ id: 'zz', e: 'ب\\u064e' }), earKnows({ id: 'p14a_02' })]; })()")
        ok('earn: a card whose reading changed, an unknown card or a card with no reading is not trusted', r == [False, False, False], r)

        # ---- try it yourself: the whole path from the microphone to the verdict
        own = await try_card(pg, 'p14a_02', 'p14a_02')
        ok('hear: the card read right is right', own.get('v') == 'right' and own.get('heard') == 'بَ', own)
        kid = await try_card(pg, 'p14a_02', 'p14a_02', 1.27)
        ok('hear: the same in a higher, child-like voice is right', kid.get('v') == 'right', kid)
        kas = await try_card(pg, 'p14a_02', 'p17a_02')
        ok('hear: read with kasra instead, it is wrong and the vowel is named', kas.get('v') == 'wrong' and kas['slip']['type'] == 'vowel' and kas['slip']['to'] == A.KASRA, kas)
        let = await try_card(pg, 'p14a_02', 'p14a_03')
        ok('hear: another letter is wrong and the letter is named', let.get('v') == 'wrong' and let['slip']['type'] == 'letter' and let['slip']['to'] == 'ت', let)
        txt = await pg.evaluate("document.querySelector('[data-ear-try-state]').innerText")
        ok('hear: the parent is shown what was heard, in ordinary letters, and what kind of slip it was', 'تَ' in txt and 'a different letter' in txt, txt)
        ok('speed: the microphone was opened once and stayed warm for every try', let['opened'] == 1, let)
        slow = max(x['after'] for x in (own, kid, kas, let))
        ok('speed: the verdict is on the screen within 1.2 seconds of the last sound (the pause that ends a turn is 0.42 s)', slow <= 1200, [x['after'] for x in (own, kid, kas, let)])
        ok('speed: judging a clip takes under 150 ms here', max(x['ms'] for x in (own, kid, kas, let)) < 150 and per_card < 150, ([x['ms'] for x in (own, kid, kas, let)], round(per_card)))
        await pg.evaluate("earTry = null")
        sil = await pg.evaluate("""async () => { %s
          document.querySelector('[data-ear-try="p14a_02"]').click(); await until(() => earTry && earTry.state === 'listening');
          Ear.mic.cancel(); await until(() => earTry.state === 'done'); return { v: earTry.res.verdict, why: earTry.res.why }; }""" % WAIT)
        ok('hear: when nothing is said the answer is "not sure", never "wrong"', sil['v'] == 'unclear', sil)
        noi = await try_card(pg, 'p14a_02', noise=700)
        ok('hear: a noise that is not speech is not called wrong', noi.get('v') != 'wrong', noi)
        await pg.evaluate("document.getElementById('parent-ear').scrollIntoView()"); await pg.wait_for_timeout(200)
        os.makedirs('/tmp/ear', exist_ok=True); await pg.screenshot(path='/tmp/ear/parent_card.png')
        ok('fit: the parent\'s card fits the screen width', await pg.evaluate("document.documentElement.scrollWidth - innerWidth") <= 0)

        # ---- the gate: the ear's marks beside the parent's
        r = await pg.evaluate("""async () => { %s
          const ch = getChapter(2); state.unlocked[2] = true; state.activeChapterId = 2; ch.islands.forEach(i => i.tiles.forEach(t => { const m = getMastery(t.id); m.score = 1; m.cleanStreak = 3; m.mastered = true; }));
          await earVerifyTiles(ch.islands.flatMap(i => i.tiles));
          screen = 'map'; render(); openCheckpoint(2); await until(() => earGate, 5000);
          const out = { modal: modal && modal.type, gate: !!earGate, note: !!document.querySelector('[data-ear-gate]'), tiles: modal.tiles.map(t => t.id), knows: modal.tiles.map(earKnows) };
          return out; }""" % WAIT)
        gate_ok = r.get('modal') == 'checkpoint' and r.get('gate') and r.get('note')
        ok('gate: with the ear on, the gate opens the microphone and says the ear is listening too', gate_ok, r)
        if gate_ok:
            tiles = r['tiles']; knows = r['knows']
            plan = []   # (card, what is said, the parent's mark)
            for i, tid in enumerate(tiles[:6]):
                if not knows[i]:
                    continue
                wrong = i % 3 == 2
                plan.append((tid, tiles[(i + 1) % len(tiles)] if wrong else tid, 'flag' if wrong else 'pass'))
            for tid, said, mark in plan:
                d = await pg.evaluate("k => __sayKey(quizAudioKey(k), 1.2)", said)
                await pg.wait_for_timeout(d + 500)
                await pg.evaluate("([t, m]) => markCp(t, m)", [tid, mark]); await pg.wait_for_timeout(250)
            rows = await pg.evaluate("Object.values(earGate.rows)")
            agree = [x for x in rows if (x['ear'] == 'right') == (x['baba'] == 1) or x['ear'] == 'unclear']
            ok('gate: each card the parent marks gets the ear\'s own mark of the same reading', len(rows) == len(plan) and len(agree) >= len(rows) - 1, rows)
            r = await pg.evaluate("""async () => { modal.tiles.forEach(t => { if (modal.marks[t.id] === 'pending') modal.marks[t.id] = 'pass'; }); (modal.unseenTiles || []).forEach(u => { modal.unseenMarks[u.id] = 'pass'; });
              submitCheckpoint(); return { proof: state.earProof.length, mic: Ear.mic.isOpen(), gate: earGate }; }""")
            ok('gate: when the gate is handed in the marks are kept and the microphone is let go', r['proof'] == len(plan) and not r['mic'] and r['gate'] is None, r)
            r = await pg.evaluate("(() => { modal = null; screen = 'verifier'; render(); const t = document.querySelector('[data-ear-proof]'); return t ? t.innerText : null; })()")
            ok('gate: the parent console sets the ear\'s marks beside the parent\'s', bool(r) and 'Sounds' in r and 'wrongly said' in r, r)
        ok('errors: no script error through all of this', not errs, errs[:3])
        other = [u for u in reqs if not u.startswith(base) and not u.startswith(('data:', 'blob:'))]
        ok('privacy: the page spoke to no other site while listening', not other, other[:3])
        await ctx.close()

        # ---- it stays on, and warms itself before it is needed
        ctx, pg, errs = await new_page(b, base)
        await turn_on(pg); await pg.reload(); await pg.wait_for_timeout(500)
        r = await pg.evaluate("""async () => { %s await until(() => window.Ear && Ear.status === 'ready', 20000); return { on: state.earOn, status: window.Ear && Ear.status, mic: __mic.opened, cached: Ear.model && Ear.model.cached }; }""" % WAIT)
        ok('warm: once on, the ear loads itself in the background at the next start, from the copy kept on the device, without touching the microphone',
           r == {'on': True, 'status': 'ready', 'mic': 0, 'cached': True}, r)
        r = await pg.evaluate("""async () => { %s screen = 'verifier'; render(); document.querySelector('[data-action="ear-toggle"]').click(); await wait(100);
          return { on: state.earOn, card: document.getElementById('parent-ear').innerText.includes('Turn on'), mic: Ear.mic.isOpen() }; }""" % WAIT)
        ok('off again: turning it off lets the microphone go and the lessons are as before', r == {'on': False, 'card': True, 'mic': False}, r)
        await ctx.close()

        # ---- things that go wrong
        ctx, pg, errs = await new_page(b, base)
        await pg.evaluate("__mic.denied = true"); await turn_on(pg)
        await pg.evaluate("earVerifyTiles(earTilesOf(getChapter(2)).slice(0, 8)).then(() => render())"); await pg.wait_for_function("document.querySelectorAll('[data-ear-try]').length > 0", timeout=20000)
        tid = await pg.evaluate("document.querySelector('[data-ear-try]').dataset.earTry")
        r = await try_card(pg, tid)
        ok('trouble: a blocked microphone is explained in plain words and nothing breaks', r.get('s') == 'error' and 'blocked' in r.get('msg', '') and not errs, (r, errs[:2]))
        await ctx.close()
        ctx, pg, errs = await new_page(b, base, models=['tests/ear/no-such-model.onnx'])
        r = await turn_on(pg)
        r2 = await pg.evaluate("(() => { screen = 'map'; render(); startDailyQuest(); return { step: session && session.stepType, on: state.earOn }; })()")
        ok('trouble: if the model cannot be fetched the parent is told, can try again, and the lessons go on by tapping', r['status'] == 'error' and r['msg'] and r2['step'] == 'teach', (r, r2))
        await ctx.close()
        ctx, pg, errs = await new_page(b, base, w=320, h=568)
        await turn_on(pg); await pg.evaluate("earVerifyTiles(earTilesOf(getChapter(2)).slice(0, 8)).then(() => render())"); await pg.wait_for_timeout(1500)
        ok('fit: the parent\'s card fits a 320 px screen', await pg.evaluate("document.documentElement.scrollWidth - innerWidth") <= 0)
        await ctx.close()
        await b.close()
    srv.shutdown()


if __name__ == '__main__':
    data = part_a()
    asyncio.run(part_b(data))
    bad = RESULTS.count(False)
    print('\n%d passed, %d failed' % (RESULTS.count(True), bad))
    sys.exit(1 if bad else 0)
