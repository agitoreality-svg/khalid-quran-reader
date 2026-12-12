#!/usr/bin/env python3
"""Checks of reading aloud: the ear's arithmetic, the data it needs, and the app with a microphone.

    python3 tests/check_ear.py            # about two minutes

The real model (HisnLabs tajweed-v2, 23 MB) is fetched by the app on the device. Here a small stand-in with the same
inputs and outputs is used (tests/ear/standin.onnx): it was trained on the app's own voice clips, so "the child" in
these checks is the teacher's voice played into a pretend microphone, at normal pitch or raised to a child's.
What these checks prove is the machinery: listening, timing, verdicts, the screens. How well the real model hears a
real child is measured on the device, in the parent console.
"""
import asyncio, json, os, re, subprocess, sys, time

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
    every = [(ch, t) for ch in D['chapters'] for isl in (ch.get('allIslands') or ch['islands']) for t in isl['tiles']]
    without = [t['id'] for ch, t in every if not t.get('e')]
    ok('cards: every card of the letters, the book and the Quran stage says what the ear should hear', len(book) >= 1279 and len(every) >= 1409 and not without, without[:8])
    is_verse = lambda t: bool(t.get('surah') and t.get('ayah'))      # noqa: E731
    text_of = lambda ch, t: t['tts'] if ch.get('key') == 'letters' and t.get('tts') else (t.get('darj') or t['ar']) if 'oldId' in ch else t['ar']      # noqa: E731
    plain_cards = [(ch, t) for ch, t in every if not is_verse(t)]
    bad = [t['id'] for ch, t in plain_cards if any(c not in ES.SYMBOLS for c in t['e']) or len(t['eo']) != len(t['e']) or max(t['eo']) >= len(ES.letters_of(text_of(ch, t)))]
    ok('cards: each reading uses only the model\'s symbols and every symbol points at a letter of the card', not bad, bad[:6])
    stale = [t['id'] for ch, t in plain_cards if ES.ear(text_of(ch, t))[0] != t['e'] or (t.get('k') == 'v' and ES.ear_units(t['ar'])[1] != t.get('eu'))]
    ok('cards: the readings in the app are the ones tools/ear_script.py writes today', not stale, stale[:6])
    # lines and verses: word by word
    units = lambda t: [u if isinstance(u, list) else u['a'] for u in t['eu']]      # noqa: E731
    covers = lambda t: sum(1 if isinstance(u, list) else u['n'] for u in t['eu'])      # noqa: E731
    shown = lambda t: len(t['words']) if t.get('words') else len(t['ar'].split())      # noqa: E731
    lines = [t for ch, t in every if t.get('eu')]
    book_lines = [t for ch, t in plain_cards if t.get('k') == 'v']
    ok('lines: every line of the book and every Quran verse is written word by word (%d cards)' % len(lines), len(lines) == 84 and len(book_lines) == 52 and all(t.get('eu') for ch, t in every if is_verse(t) or t.get('k') == 'v'), len(lines))
    off = [t['id'] for t in lines if covers(t) != shown(t) or ''.join(w[0] for w in units(t)) != t['e'] or any(c not in ES.SYMBOLS for w in units(t) for x in w for c in x) or any(not w or len(set(w)) != len(w) for w in units(t))]
    ok('lines: the words written for the ear are the words shown on the card, in order, and joined they are the line', not off, off[:6])
    qe = json.load(open(os.path.join(ROOT, 'content', 'quran_ear.json'), encoding='utf-8'))['verses']
    verses = [t for ch, t in every if is_verse(t)]
    ok('verses: the 32 Quran verses carry the readings kept in content/quran_ear.json (written with the model makers\' own tool)',
       len(verses) == 32 and sorted(qe) == sorted(t['id'] for t in verses) and all(qe[t['id']]['e'] == t['e'] and qe[t['id']]['eu'] == t['eu'] for t in verses), len(verses))
    f1 = next(t for t in verses if t['id'] == 'c19_f1')
    ok('verses: a word may be read on, or begun afresh after a pause, or stopped on',
       f1['eu'][1][0] == 'للَااهِ' and 'ءَللَااهِ' in f1['eu'][1] and f1['e'].startswith('بِسمِللَااهِ') and any(isinstance(u, dict) and u['n'] == 2 for t in verses for u in t['eu']), f1['eu'][1])
    got = ES.ear_units('فِي الْقُرْآنِ الْكَرِيمِ')[1]
    ok('lines: a word of a line may be begun afresh, stopped on, or have its long vowel cut short before a joining alif',
       got == [['فِۦۦ', 'فِ'], ['لقُرءَاانِ', 'ءَلقُرءَاانِ', 'لقُرءَاان', 'ءَلقُرءَاان'], ['لكَرِۦۦمِ', 'ءَلكَرِۦۦمِ', 'لكَرِۦۦم', 'ءَلكَرِۦۦم']]
       and ES.ear_units('رَأَيْتُ كِتَابًا')[1][1] == ['كِتَاابَن', 'كِتَاابَاا'] and ES.ear_units('فَاطِمَةُ مُجْتَهِدَةٌ')[1][1] == ['مُجتَهِدَتُن', 'مُجتَهِدَه'], got)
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


def deck_text(D, tid, vowel):
    """the card's letter with another vowel: what a child who misread the mark would have said"""
    t = next(t for ch in D['chapters'] for isl in (ch.get('allIslands') or ch['islands']) for t in isl['tiles'] if t['id'] == tid)
    return A.units(t['ar'])[0][0].replace('أ', 'ء') + vowel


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
            ok('gate: the parent console sets the ear\'s marks beside the parent\'s', bool(r) and any(k in r for k in ('Sounds', 'Words', 'Two words', 'Letters')) and 'wrongly said' in r, r)
        # ---- the child reads: "read to me" at the end of a lesson
        async def phase():
            return await pg.evaluate("session && session.say ? session.say.phase : (session ? 'step:' + session.stepType + (session.sightRevealed ? ':revealed' : '') : 'none')")

        async def wait_phase(want, ms=9000):
            for _ in range(ms // 50):
                ph = await phase()
                if ph in want:
                    return ph
                await pg.wait_for_timeout(50)
            return await phase()

        async def read(key, rate=1.2):
            await pg.wait_for_timeout(280)
            return await pg.evaluate("([k, r]) => __sayKey(quizAudioKey(k), r)", [key, rate])
        opened_before = await pg.evaluate("__mic.opened")
        r = await pg.evaluate("""async () => { %s
          state.earTally = {}; state.unlocked[2] = true; state.passed[1] = true; state.activeChapterId = 2; state.metMarks = { fatha: true }; modal = null; screen = 'map'; render();
          launchIsland(2, 'i14a_1', 'lesson'); await wait(300);
          const started = { step: session.stepType, mic: Ear.mic.isOpen() };
          session.unlockedCount = session.tiles.length;
          session.tiles.forEach(t => { const m = getMastery(t.id); m.score = 1; m.cleanFinalHits = 2; m.stage = 3; syncMasteryHits(m); });
          await until(() => session.tiles.every(t => earKnows(t) || earReadyMap.no[t.id]), 8000);
          pickNextAdaptiveStep(); await wait(250);
          return { started, step: session.stepType, deck: session.sightDeck.map(t => t.id), all: session.tiles.map(t => t.id), knows: session.tiles.map(earKnows), then: session.sightThen,
                   orb: !!document.querySelector('[data-action="say-orb"]'), hear: !!document.querySelector('[data-action="sight-reveal"]') }; }""" % WAIT)
        deck = r.get('deck') or []
        ok('read: a lesson starts as always, without the microphone; when it is mastered the child is asked to read its cards aloud',
           r['started'] == {'step': 'teach', 'mic': False} and r['step'] == 'sight' and r['then'] == 'lesson' and r['orb'] and r['hear'] and len(deck) >= 3, r)
        ok('read: only cards the ear has earned are asked for', deck == [t for t, k in zip(r['all'], r['knows']) if k], r)
        seen = [await wait_phase(['listening'])]
        t_end = await read(deck[0]); t0 = time.time(); seen.append(await wait_phase(['right'])); quick = round((time.time() - t0) * 1000 - t_end)
        ok('read: the card appears, the microphone circle listens with no tap, and a right reading is marked right', seen == ['listening', 'right'], seen)
        ok('read: the mark comes within 1.2 s of his last sound', quick <= 1200, quick)
        await pg.wait_for_timeout(950)
        at2 = await pg.evaluate("session.activeTile.id"); await wait_phase(['listening'])
        await read(deck[1].replace('p14a', 'p17a'), 1.0); ph = await wait_phase(['wrong']); await pg.wait_for_timeout(200)
        shown = await pg.evaluate("({ heard: document.querySelector('[data-say-heard]') ? document.querySelector('[data-say-heard] .arabic-display').textContent : null, cap: document.querySelector('[data-say-cap]').innerText })")
        ok('read: it moves to the next card by itself; a reading with the wrong vowel is shown beside the card as it was heard', at2 == deck[1] and ph == 'wrong' and shown['heard'] == deck_text(D, deck[1], A.KASRA), (at2, ph, shown))
        ph2 = await wait_phase(['again'], 6000)
        await read(deck[1]); ph3 = await wait_phase(['right'])
        ok('read: after a slip the card is said for him and he reads it once more', ph2 == 'again' and ph3 == 'right', (ph2, ph3))
        await pg.wait_for_timeout(950); await wait_phase(['listening'])
        await pg.evaluate("Ear.mic.cancel(); sayResult({ verdict: 'unclear', why: 'silence' })"); ph = await wait_phase(['again']); await pg.wait_for_timeout(250)
        await pg.evaluate("Ear.mic.cancel(); sayResult({ verdict: 'unclear', why: 'silence' })"); await pg.wait_for_timeout(300)
        fb = await pg.evaluate("({ revealed: session.sightRevealed, self: !!document.querySelector('[data-action=\"sight-pass\"]'), orb: !!document.querySelector('[data-action=\"say-orb\"]') })")
        ok('read: not sure twice hands over to the old way: the sound is played and he checks himself', ph == 'again' and fb == {'revealed': True, 'self': True, 'orb': False}, (ph, fb))
        await pg.wait_for_timeout(900); await pg.evaluate("markSightSelfCheck(true)")
        for k in deck[3:]:
            await wait_phase(['listening']); await read(k); await wait_phase(['right', 'wrong', 'again']); await pg.wait_for_timeout(950)
        await pg.wait_for_timeout(500)
        end = await pg.evaluate("({ step: session && session.stepType, mic: Ear.mic.isOpen(), done: Boolean(state.islandLessonDone.i14a_1), tally: state.earTally.c, mastered: session.tiles.every(t => isTileMastered(t.id)) })")
        ok('read: at the end the lesson finishes as always, the microphone is let go, and nothing about mastery was changed',
           end['step'] == 'mastered' and not end['mic'] and end['done'] and end['mastered'] and end['tally']['right'] >= 3 and end['tally']['wrong'] == 1 and end['tally']['unclear'] == 2, end)
        ok('speed: the microphone was opened once for the whole turn', await pg.evaluate("__mic.opened") == opened_before + 1)
        await pg.evaluate("exitSession()")
        r = await pg.evaluate("(() => { screen = 'verifier'; render(); return document.querySelector('[data-ear-tally]').innerText; })()")
        ok('read: the parent console counts how his readings were marked', 'Sounds:' in r and 'corrected' in r, r)
        # the read-it-yourself button on the home screen listens too, and the 🔊 button still works
        r = await pg.evaluate("""async () => { %s screen = 'map'; render(); launchIsland(2, 'i14a_1', 'sight'); await until(() => session && session.say && session.say.phase === 'listening', 6000);
          const a = { step: session.stepType, phase: session.say && session.say.phase, then: session.sightThen || null };
          document.querySelector('[data-action="sight-reveal"]').click(); await wait(200);
          const b2 = { revealed: session.sightRevealed, say: session.say && session.say.phase, self: !!document.querySelector('[data-action="sight-pass"]') }; exitSession(); return { a, b: b2, mic: Ear.mic.isOpen() }; }""" % WAIT)
        ok('read: the read-it-yourself step listens too, and tapping 🔊 at any time goes back to hearing and checking himself',
           r['a'] == {'step': 'sight', 'phase': 'listening', 'then': None} and r['b'] == {'revealed': True, 'say': 'off', 'self': True} and not r['mic'], r)

        # before the day's celebration he reads what he has learned so far today, once
        r = await pg.evaluate("""async () => { %s screen = 'map'; render(); const isl = getChapter(2).islands[0];
          startAdaptiveSession(2, isl.id, isl.tiles, false, 'daily'); await wait(300); if (modal) { modal = null; render(); }
          session.unlockedCount = 2; session.tiles.slice(0, 2).forEach(t => { const m = getMastery(t.id); m.score = 0.8; }); session.tiles.slice(2).forEach(t => { const m = getMastery(t.id); m.score = 0.2; m.cleanFinalHits = 0; m.stage = 0; syncMasteryHits(m); });
          session.dailyBeads = session.dailyBeadGoal; pickNextAdaptiveStep(); await wait(200);
          const a = { step: session.stepType, deck: session.sightDeck.map(t => t.id), want: session.tiles.slice(0, 2).filter(earKnows).map(t => t.id) };
          await until(() => session.say && session.say.phase === 'listening', 6000);
          for (let i = 0; i < a.deck.length; i++) { Ear.mic.cancel(); sayResult({ verdict: 'right', why: 'match' }); await wait(1300); }
          const b2 = { step: session.stepType, mic: Ear.mic.isOpen() }; exitSession(); return { a, b: b2 }; }""" % WAIT)
        ok('read: before the day\'s celebration he reads the cards learned so far, then the celebration comes as always',
           r['a']['step'] == 'sight' and r['a']['deck'] == r['a']['want'] and len(r['a']['deck']) >= 1 and r['b'] == {'step': 'pause', 'mic': False}, r)
        # the teacher's own word, once it has been recorded, is said once at the start; listening begins only after it
        r = await pg.evaluate("""async () => { %s screen = 'map'; render(); const before = clipSourceExists('say_read');
          SAY_CLIPS.read = quizAudioKey('p14a_03'); launchIsland(2, 'i14a_1', 'sight'); await wait(520);
          const during = session.say && session.say.phase;
          await until(() => session.say && session.say.phase === 'listening', 6000); const words1 = session.sayWords;
          Ear.mic.cancel(); sayResult({ verdict: 'right', why: 'match' }); await wait(900);
          await until(() => session.say && session.say.phase === 'listening', 6000);
          const out = { before, during, words1, words2: session.sayWords, card: session.sightIdx }; exitSession(); SAY_CLIPS.read = 'say_read'; return out; }""" % WAIT)
        ok('read: the teacher\'s "read" (when recorded) is said once at the start of a turn, and listening waits for it to end',
           r == {'before': False, 'during': 'opening', 'words1': 1, 'words2': 1, 'card': 1}, r)

        # ---- words, and where the slip was
        r = await pg.evaluate("""() => { const out = {}; Object.values(TILES_BY_ID).forEach(t => { if (t.eo && t.k) out[t.id] = [arUnits(t.ar).filter(u => u.l).length, Math.max.apply(null, t.eo)]; }); return out; }""")
        by_id = {t['id']: t for ch in D['chapters'] for isl in (ch.get('allIslands') or ch['islands']) for t in isl['tiles']}
        off = [k for k, (n, mx) in r.items() if mx >= n or n != len(ES.letters_of(by_id[k]['ar']))]
        ok('words: the app counts a card\'s letters exactly as the build does, so a slip can be shown on its letter', len(r) > 1000 and not off, (len(r), off[:5]))
        r = await pg.evaluate("""async () => { %s
          const ch = getChapter(2), isl = ch.islands.find(i => i.tiles.every(t => t.k === 'w'));
          window.__wordLesson = async () => { modal = null; screen = 'map'; render(); launchIsland(2, isl.id, 'lesson'); await wait(250); if (modal) { modal = null; render(); }
            session.unlockedCount = session.tiles.length;
            session.tiles.forEach(t => { const m = getMastery(t.id); m.score = 1; m.cleanFinalHits = 2; m.stage = 3; m.confusedWith = {}; m.spokenConfusions = {}; syncMasteryHits(m); });
            await until(() => session.tiles.every(t => earKnows(t) || earReadyMap.no[t.id]), 12000);
            pickNextAdaptiveStep(); await until(() => session.say && session.say.phase === 'listening', 6000); return session.sightDeck.map(t => t.id); };
          window.__slip = (said, at) => { Ear.mic.cancel(); const t = session.activeTile, c = Array.from(t.e); if (!said) { c[at] = c[at] === 'ِ' ? 'ُ' : 'ِ'; said = c.join(''); }
            sayResult({ verdict: 'wrong', why: 'slip', slip: { type: 'vowel', at }, said }); };
          window.__wrongTwice = async said => { const id = session.activeTile.id; await until(() => session.say && session.say.phase === 'listening', 6000); __slip(said, 3);
            await until(() => session.say && session.say.phase === 'again', 9000); await wait(500); __slip(said, 3);
            await until(() => !session || session.stepType !== 'sight' || session.activeTile.id !== id, 9000); };
          window.__rightAll = async () => { while (session && session.stepType === 'sight') { const id = session.activeTile.id; await until(() => session.say && session.say.phase === 'listening', 6000);
            Ear.mic.cancel(); sayResult({ verdict: 'right', why: 'match' }); await until(() => !session || session.stepType !== 'sight' || session.activeTile.id !== id, 4000); } };
          state.earTally = {}; state.earSlips = {};
          const deck = await __wordLesson();
          return { deck, kinds: session.sightDeck.map(t => t.k), end: [sayEndMs({ k: 'c' }), sayEndMs({ k: 'w' }), sayEndMs({ k: 'p' })] }; }""" % WAIT)
        wdeck = r['deck']
        ok('words: a lesson of words is read aloud too, and a word is given a longer pause than a single sound before the turn ends',
           len(wdeck) >= 3 and set(r['kinds']) == {'w'} and r['end'] == [400, 650, 800], r)
        await read(wdeck[0], 1.15); ph = await wait_phase(['right', 'wrong', 'again'])
        ok('words: a word read rightly is marked right', ph == 'right', ph)
        await pg.wait_for_timeout(1000); await wait_phase(['listening'])
        r = await pg.evaluate("""async () => { %s const t = session.activeTile; __slip(null, 3); await wait(200);
          const q = x => { const e = document.querySelector(x); return e ? e.textContent : null; };
          return { units: arUnits(t.ar).filter(u => u.l).map(u => u.t), card: q('.sight-card .say-at'), chip: q('.say-chip.is-right .say-at'), heard: q('[data-say-heard] .say-at-x'), whole: q('[data-say-heard] .arabic-display'), ar: t.ar }; }""" % WAIT)
        ok('words: after a slip the letter it was on is marked on the card, beside what was heard',
           r['card'] == r['units'][1] and r['chip'] == r['units'][1] and r['heard'] and r['heard'][0] == r['units'][1][0] and r['whole'] != r['ar'], r)
        # practice: a card read wrongly twice changes nothing about mastery
        r = await pg.evaluate("""async () => { %s await until(() => session.say && session.say.phase === 'again', 9000); await wait(500); const id = session.activeTile.id; __slip(null, 3);
          await until(() => session.stepType !== 'sight' || session.activeTile.id !== id, 9000); const m = getMastery(id);
          const a = { mastered: isTileMastered(id), done: Boolean(session.sayDone[id]), slips: state.earSlips.vowel, own: m.spokenConfusions.vowel, rivals: Object.keys(m.confusedWith).length };
          await __rightAll(); await wait(300);
          return { a, step: session.stepType, passes: getMastery(session.tiles.find(t => session.sayDone[t.id] && t.id !== id).id).spokenPasses, hear: Object.keys(state.earHear).length }; }""" % WAIT)
        ok('practice: a card read wrongly twice is corrected and left as it was; the lesson ends as always and the slips are counted for the parent',
           r['a'] == {'mastered': True, 'done': True, 'slips': 2, 'own': 2, 'rivals': 0} and r['step'] == 'mastered' and r['passes'] >= 1 and r['hear'] == 0, r)
        # counting: a parent has let his reading count
        r = await pg.evaluate("""async () => { %s exitSession(); state.earProof = []; screen = 'verifier'; render();
          const line = () => document.querySelector('[data-ear-ready]'), btn = () => document.querySelector('[data-action="ear-counts"]');
          const a = { ready: line().dataset.earReady, text: line().innerText, btn: btn().innerText, mode: document.querySelector('[data-ear-counts]').dataset.earCounts };
          state.earProof = Array.from({ length: 24 }, (_, i) => ({ id: 'x' + i, k: 'c', ear: i < 3 ? 'wrong' : 'right', baba: 1 })); render();
          const b2 = { ready: line().dataset.earReady, text: line().innerText };
          state.earProof = Array.from({ length: 26 }, (_, i) => ({ id: 'x' + i, k: 'c', ear: i === 0 ? 'wrong' : i < 3 ? 'unclear' : 'right', baba: i < 24 ? 1 : 0 })); render();
          const c = { ready: line().dataset.earReady, text: line().innerText, btn: btn().innerText };
          btn().click(); await wait(50);
          return { a, b: b2, c, on: state.earCounts, mode: document.querySelector('[data-ear-counts]').dataset.earCounts, btn: btn().innerText }; }""" % WAIT)
        ok('counting: it starts as practice, and the parent console advises counting only after 20 gate readings with at most 1 in 20 wrongly marked "wrong"',
           r['a']['ready'] == '0' and '0 of the 20' in r['a']['text'] and r['a']['mode'] == 'off' and r['a']['btn'] == 'Let it count anyway'
           and r['b']['ready'] == '0' and 'too many' in r['b']['text'] and r['c']['ready'] == '1' and r['c']['btn'] == 'Let his reading count', r)
        ok('counting: the parent turns it on with one tap', r['on'] is True and r['mode'] == 'on' and r['btn'] == 'Back to practice only', r)
        r = await pg.evaluate("""async () => { %s const deck = await __wordLesson(); const id = deck[0], rival = session.sightDeck[1];
          await __wrongTwice(rival.e); const m = getMastery(id);
          const a = { score: m.score, clean: m.cleanFinalHits, mastered: isTileMastered(id), rival: m.confusedWith[rival.id] || 0, done: Boolean(session.sayDone[id]) };
          await __rightAll(); await wait(300);
          const b2 = { step: session.stepType, ended: session.stepType === 'mastered' };
          m.score = 1; m.cleanFinalHits = 2; syncMasteryHits(m); pickNextAdaptiveStep(); await until(() => session.say && session.say.phase === 'listening', 6000);
          const c = { step: session.stepType, deck: session.sightDeck.map(t => t.id) };
          await __wrongTwice(rival.e); await wait(300);
          const d = { step: session.stepType, mastered: isTileMastered(id), hear: Object.keys(state.earHear), mic: Ear.mic.isOpen() };
          exitSession(); screen = 'verifier'; render(); const e = document.querySelector('[data-ear-hear]');
          const out = { id, a, b: b2, c, d, hear: e ? e.innerText : null, ar: TILES_BY_ID[id].ar };
          earClearHear(); earSetCounts(false); state.earProof = []; saveState(); return out; }""" % WAIT)
        ok('counting: a card read wrongly twice goes back for more practice, and the tapping rounds learn which look-alike he said',
           abs(r['a']['score'] - 0.85) < 1e-6 and r['a']['clean'] == 0 and not r['a']['mastered'] and r['a']['rival'] == 2 and not r['a']['done'] and not r['b']['ended'], (r['a'], r['b']))
        ok('counting: after that practice he reads just that card once more', r['c'] == {'step': 'sight', 'deck': [r['id']]}, r['c'])
        ok('counting: a second miss does not trap him: the lesson ends and the card is listed for the parent to hear',
           r['d'] == {'step': 'mastered', 'mastered': True, 'hear': [r['id']], 'mic': False} and r['hear'] and r['ar'] in r['hear'], (r['d'], r['hear']))
        # a word sounded out and then said whole counts as right
        r = await pg.evaluate("""async () => { %s const deck = await __wordLesson(); const t = session.activeTile, real = Ear.hear, seen = [];
          Ear.hear = async (a, card) => { seen.push(card.e); return card.e === t.e + t.e ? { verdict: 'right', why: 'match' } : { verdict: 'unclear', why: 'low' }; };
          await wait(280); await __sayKey(quizAudioKey(t.id), 1.0); await until(() => session.say && session.say.phase !== 'listening' && session.say.phase !== 'thinking', 8000);
          const out = { phase: session.say && session.say.phase, why: session.say && session.say.res && session.say.res.why, seen: seen.length, twice: seen[1] === t.e + t.e };
          Ear.hear = real; exitSession(); return out; }""" % WAIT)
        ok('words: a word sounded out and then said whole, in one breath, is a right reading', r == {'phase': 'right', 'why': 'spelled', 'seen': 2, 'twice': True}, r)
        r = await pg.evaluate("""async () => { %s const deck = await __wordLesson(); const t = session.activeTile, real = Ear.hear, seen = [];
          Ear.hear = (a, card, cfg) => { seen.push([a.length, card.e === t.e ? 1 : card.e === t.e + t.e ? 2 : 0]); return real(a, card, cfg); };
          await wait(280); __sayNoise(700); await until(() => session.say && session.say.phase !== 'listening' && session.say.phase !== 'thinking', 9000);
          const out = { phase: session.say && session.say.phase, seen }; Ear.hear = real; exitSession(); return out; }""" % WAIT)
        ok('words: the second look at a reading is given the whole recording, not an empty one',
           r['phase'] == 'again' and len(r['seen']) == 2 and r['seen'][0][1] == 1 and r['seen'][1][1] == 2 and r['seen'][0][0] > 5000 and r['seen'][1][0] == r['seen'][0][0], r)
        # ---- lines and verses, word by word
        r = await pg.evaluate("""async () => { %s exitSession();
          const all = Object.values(TILES_BY_ID).filter(t => t.eu), book = all.filter(t => t.k === 'v' && !t.ayah);
          await earVerifyTiles(book);
          const got = book.filter(earKnows).map(t => t.id), v = TILES_BY_ID.c19_f1, w = TILES_BY_ID.c11_hamd;
          return { n: all.length, fits: all.filter(sayLineFits).length, kinds: [earKind(v), earKind(w), earKind(TILES_BY_ID.c18_bis)], end: sayEndMs(v), max: sayMaxMs(v), got,
                   card: !!earCard(v).u && earCard(v).sukoon, sig: earSig(v) !== v.e && earSig(w) === w.e }; }""" % WAIT)
        ok('lines: every line and verse is laid out word by word on its card, and is given time: a pause of 1.5 s ends the turn',
           r['n'] == 84 and r['fits'] == 84 and r['kinds'] == ['v', 'w', 'p'] and r['end'] == 1500 and 10000 < r['max'] <= 28000 and r['card'] and r['sig'], {k: v for k, v in r.items() if k != 'got'})
        ok('lines: the stand-in ear earns at least one line of the book from the teacher\'s own clip, word by word', len(r['got']) >= 1, r['got'])
        if r['got']:
            lid = r['got'][0]
            r = await pg.evaluate("""async (lid) => { %s
              const t = TILES_BY_ID[lid], ch = getChapter(t.chapterId), isl = ch.islands.find(i => i.tiles.some(x => x.id === lid));
              for (let c = 1; c <= ch.id; c++) { state.unlocked[c] = true; if (c < ch.id) state.passed[c] = true; }
              state.activeChapterId = ch.id; state.metMarks = { fatha: true, kasra: true, damma: true, madd: true, tanween: true, sukoon: true, shaddah: true };
              window.__lineLesson = async () => { modal = null; screen = 'map'; render(); launchIsland(ch.id, isl.id, 'lesson'); await wait(250); if (modal) { modal = null; render(); }
                session.unlockedCount = session.tiles.length; session.tiles.forEach(x => { const m = getMastery(x.id); m.score = 1; m.cleanFinalHits = 2; m.stage = 3; syncMasteryHits(m); });
                await until(() => session.tiles.every(x => earKnows(x) || earReadyMap.no[x.id]), 20000); pickNextAdaptiveStep();
                while (session.stepType === 'sight' && session.activeTile.id !== lid) { const id = session.activeTile.id; await until(() => session.say && session.say.phase === 'listening', 6000);
                  Ear.mic.cancel(); sayResult({ verdict: 'right' }); await until(() => session.stepType !== 'sight' || session.activeTile.id !== id, 4000); }
                await until(() => session.say && session.say.phase === 'listening', 8000); };
              window.__words = f => { Ear.mic.cancel(); const n = sayUnits(session.activeTile).length, w = []; for (let j = 0; j < n; j++) w.push({ v: f(j, n), slip: { type: 'vowel', at: 1 } });
                sayResult({ verdict: w.every(x => x.v === 'right') ? 'right' : w.some(x => x.v === 'wrong') ? 'wrong' : 'unclear', why: 'part', slip: { type: 'vowel' }, words: w }); };
              window.__marks = () => Array.from(document.querySelectorAll('.sight-card [data-say-word]')).map(e => e.dataset.sayWord || '-');
              await __lineLesson(); const n = sayLineWords(t);
              const a = { step: session.stepType, at: session.activeTile.id, words: __marks().length, n, plain: __marks().every(x => x === '-') };
              __words((j, k) => j < Math.ceil(k / 2) ? 'right' : 'unheard'); await wait(200);
              const b2 = { phase: session.say.phase, marks: __marks(), tries: session.say.tries };
              await wait(600); __words((j, k) => j === k - 1 ? 'wrong' : j >= Math.ceil(k / 2) ? 'right' : 'unheard'); await wait(250);
              const c = { phase: session.say.phase, marks: __marks(), cap: document.querySelector('[data-say-cap]').innerText, chips: !!document.querySelector('[data-say-heard]') };
              await until(() => session.say && session.say.phase === 'again', 20000);
              return { a, b: b2, c, tries: session.say.tries, half: Math.ceil(n / 2) }; }""" % WAIT, lid)
            half, n = r['half'], r['a']['n']
            ok('lines: at the end of its lesson a line is read aloud, each word standing on its own on the card', r['a']['step'] == 'sight' and r['a']['at'] == lid and r['a']['words'] == n and n >= 3 and r['a']['plain'], r['a'])
            ok('lines: a line left half read turns the words he read green and asks once more', r['b']['phase'] == 'again' and r['b']['marks'] == ['right'] * half + ['-'] * (n - half) and r['b']['tries'] == 1, r['b'])
            ok('lines: on the next reading what was green stays green, and a slip rings its word in gold while the line is said for him',
               r['c']['phase'] == 'wrong' and r['c']['marks'] == ['right'] * (n - 1) + ['wrong'] and not r['c']['chips'] and 'Listen' in r['c']['cap'], r['c'])
            await pg.wait_for_timeout(600)
            await pg.evaluate("k => __sayKey(quizAudioKey(k), 1.0)", lid)
            ph = await wait_phase(['right', 'wrong', 'off'], 20000); await pg.wait_for_timeout(150)
            marks = await pg.evaluate("__marks()")
            ok('lines: because he was getting further he has a third try, and the whole line read rightly (the teacher\'s clip into the microphone) turns every word green',
               r['tries'] == 2 and ph == 'right' and marks == ['right'] * n, (r['tries'], ph, marks))
            await pg.wait_for_timeout(1200)
            r = await pg.evaluate("""async () => { %s const a = { step: session.stepType, mic: Ear.mic.isOpen() };
              await __lineLesson(); __words(() => 'unheard'); await until(() => session.say && session.say.phase === 'again', 4000); await wait(500); __words(() => 'unheard'); await wait(300);
              const b2 = { revealed: session.sightRevealed, self: !!document.querySelector('[data-action="sight-pass"]') }; exitSession(); return { a, b: b2 }; }""" % WAIT)
            ok('lines: the lesson then ends as always; and a line he does not get further with falls back, after two tries, to hearing it and checking himself',
               r['a'] == {'step': 'mastered', 'mic': False} and r['b'] == {'revealed': True, 'self': True}, r)
            r = await pg.evaluate("""(lid) => { const t = TILES_BY_ID[lid], was = earKnows(t), keep = t.eu; t.eu = keep.map(u => (Array.isArray(u) ? u.slice(0, 1) : u)); const now = earKnows(t); t.eu = keep; return { was, now, again: earKnows(t) }; }""", lid)
            ok('lines: if the reading written for a line changes, the ear must earn that line again', r == {'was': True, 'now': False, 'again': True}, r)

        r = await pg.evaluate("""(() => { screen = 'verifier'; render(); const e = document.querySelector('[data-ear-second]');
          return { state: e.dataset.earSecond, key: !!document.querySelector('[data-ear-second-key]'), btn: !!document.querySelector('[data-action="ear-second"]'), privacy: document.querySelector('[data-ear-privacy]').dataset.earPrivacy, on: state.earSecond }; })()""")
        ok('second opinion: it is off, and with no Google key on the device it cannot be turned on', r == {'state': 'off', 'key': True, 'btn': False, 'privacy': 'device', 'on': False}, r)

        ok('errors: no script error through all of this', not errs, errs[:3])
        other = [u for u in reqs if not u.startswith(base) and not u.startswith(('data:', 'blob:'))]
        ok('privacy: the page spoke to no other site while listening', not other, other[:3])
        await ctx.close()

        # ---- a second opinion from Google (the parent's choice). Google is played by the test: nothing leaves this machine.
        calls = []; plan = {'mode': 'agree'}

        async def google(route):
            req = route.request; body = json.loads(req.post_data or '{}'); parts = body['contents'][0]['parts']
            prompt = next(x['text'] for x in parts if 'text' in x); audio = next(x['inlineData'] for x in parts if 'inlineData' in x)
            opts = re.findall(r'^(\d+)\. (.+)$', prompt, re.M)
            calls.append({'url': req.url, 'key': req.headers.get('x-goog-api-key'), 'opts': [t for _, t in opts], 'mime': audio['mimeType'], 'wav': audio['data'][:6], 'bytes': len(audio['data']),
                          'think': 'thinkingConfig' in body['generationConfig'], 'prompt': prompt})
            mode = plan['mode']
            if mode == 'error' or (mode == 'nothink' and 'thinkingConfig' in body['generationConfig']):
                return await route.fulfill(status=500 if mode == 'error' else 400, content_type='application/json', body='{"error":{"message":"no"}}')
            want = plan.get('want'); idx = next((int(n) for n, t in opts if t == want), 0)
            choice = idx if mode in ('agree', 'nothink') else (0 if mode == 'none' else next(int(n) for n, t in opts if t != want))
            await route.fulfill(status=200, content_type='application/json', body=json.dumps({'candidates': [{'content': {'parts': [{'text': json.dumps({'choice': choice})}]}}]}))
        reqs2 = []
        ctx, pg, errs = await new_page(b, base, record=reqs2)
        await ctx.route('https://generativelanguage.googleapis.com/**', google)
        await turn_on(pg)
        r = await pg.evaluate("""async () => { %s setTtsKey('TEST-KEY'); screen = 'verifier'; render();
          const a = { btn: !!document.querySelector('[data-action="ear-second"]'), state: document.querySelector('[data-ear-second]').dataset.earSecond };
          document.querySelector('[data-action="ear-second"]').click(); await wait(60);
          const b2 = { on: state.earSecond, state: document.querySelector('[data-ear-second]').dataset.earSecond, privacy: document.querySelector('[data-ear-privacy]').innerText };
          state.unlocked[2] = true; state.passed[1] = true; state.activeChapterId = 2; state.metMarks = { fatha: true };
          window.__lesson = async () => { modal = null; screen = 'map'; render(); launchIsland(2, 'i14a_1', 'sight'); await wait(200);
            await until(() => session.tiles.every(t => earKnows(t) || earReadyMap.no[t.id]), 9000); await until(() => session.say && session.say.phase === 'listening', 6000);
            return { id: session.activeTile.id, want: EarCore.spell(session.activeTile.e) }; };
          window.__settle = () => until(() => session.say && !['listening', 'thinking', 'opening'].includes(session.say.phase), 9000);
          return { a, b: b2 }; }""" % WAIT)
        ok('second opinion: with a key on the device the parent can allow it, and the card then says plainly that a reading may be sent to Google',
           r['a'] == {'btn': True, 'state': 'off'} and r['b']['on'] is True and r['b']['state'] == 'on' and 'sent to Google' in r['b']['privacy'], r)

        async def one(mode, device, noise=False):
            """One reading: what the ear on the device says, what Google says. Returns the phase the card ends in and what was sent."""
            plan['mode'] = mode; n0 = len(calls)
            card = await pg.evaluate("__lesson()"); plan['want'] = card['want']
            await pg.evaluate("d => { window.__realHear = window.__realHear || Ear.hear; Ear.hear = d ? (async () => d) : window.__realHear; }", device)
            await pg.wait_for_timeout(280); await pg.evaluate("([k, n]) => n ? __sayNoise(700) : __sayKey(quizAudioKey(k), 1.2)", [card['id'], noise]); await pg.evaluate("__settle()")
            out = await pg.evaluate("({ phase: session.say && session.say.phase, res: session.say && session.say.res, off: Boolean(session.ear2Off) })")
            out['calls'] = calls[n0:]; out['want'] = card['want']
            return out
        unsure = {'verdict': 'unclear', 'why': 'low'}
        r = await one('agree', unsure); c0 = r['calls'][0] if r['calls'] else {}
        ok('second opinion: when the device is not sure, Google is asked, and its "that is the card" makes the reading right',
           r['phase'] == 'right' and r['res'].get('by') == 'google' and len(r['calls']) == 1, (r['phase'], r['res'], len(r['calls'])))
        ok('second opinion: what is sent is that one short recording, the parent\'s key, and a few look-alike readings with nothing to say which is on the screen',
           c0.get('key') == 'TEST-KEY' and 'gemini-3.8-flash:generateContent' in c0.get('url', '') and c0.get('mime') == 'audio/wav' and c0.get('wav', '').startswith('UklGR') and 2000 < c0.get('bytes', 0) < 400000
           and 3 <= len(c0.get('opts', [])) <= 6 and c0['opts'].count(r['want']) == 1 and len(set(c0['opts'])) == len(c0['opts']) and 'screen' not in c0['prompt'] and 'correct' not in c0['prompt'].lower(), {k: v for k, v in c0.items() if k != 'prompt'})
        r = await one('agree', None, noise=True)
        ok('second opinion: after the device has listened and is not sure, Google still gets the whole recording (0.7 s is about 30 thousand characters)',
           len(r['calls']) == 1 and r['calls'][0]['bytes'] > 20000 and r['phase'] == 'right' and r['res'].get('by') == 'google', (r['phase'], [c['bytes'] for c in r['calls']]))
        r = await one('other', unsure)
        ok('second opinion: if Google hears another reading the child is not marked wrong: he is only asked once more', r['phase'] == 'again' and r['res']['verdict'] == 'unclear' and len(r['calls']) == 1, (r['phase'], r['res']))
        r = await one('none', unsure)
        ok('second opinion: "nothing clear" from Google also only asks once more', r['phase'] == 'again' and len(r['calls']) == 1, (r['phase'], len(r['calls'])))
        r = await one('agree', None)
        ok('second opinion: a reading the device is sure of is never sent', r['phase'] == 'right' and not r['calls'] and not r['res'].get('by'), (r['phase'], len(r['calls'])))
        r = await one('agree', {'verdict': 'wrong', 'why': 'slip', 'slip': {'type': 'vowel', 'at': 1}, 'said': 'بِ'})
        ok('second opinion: a clear slip heard on the device is not sent either', r['phase'] == 'wrong' and not r['calls'], (r['phase'], len(r['calls'])))
        r = await one('nothink', unsure)
        ok('second opinion: a model that refuses the "think briefly" setting is asked again without it', r['phase'] == 'right' and [c['think'] for c in r['calls']] == [True, False], (r['phase'], [c['think'] for c in r['calls']]))
        r1 = await one('error', unsure); n1 = len(calls)
        r2 = await pg.evaluate("""async () => { %s await until(() => session.say && session.say.phase === 'again', 4000); await wait(600); await __sayKey(quizAudioKey(session.activeTile.id), 1.2);
          await until(() => session.sightRevealed || (session.say && session.say.phase === 'right'), 9000);
          return { revealed: session.sightRevealed, off: Boolean(session.ear2Off), self: !!document.querySelector('[data-action="sight-pass"]'), stats: state.earSecondStats }; }""" % WAIT)
        ok('second opinion: with no answer from Google twice it stops asking for that lesson, and the card falls back to hearing and checking himself',
           r1['phase'] == 'again' and r2['revealed'] and r2['off'] and r2['self'] and len(calls) == n1 + 1 and r2['stats'].get('fail', 0) >= 2 and r2['stats'].get('right', 0) >= 2, (r1['phase'], r2, len(calls) - n1))
        plan['mode'] = 'agree'; plan['want'] = await pg.evaluate("EarCore.spell(getChapter(2).islands[0].tiles[0].e)")
        r = await pg.evaluate("""async () => { %s exitSession(); Ear.hear = window.__realHear;
          const t = getChapter(2).islands[0].tiles[0]; const was = earReadyMap.ok[t.id]; delete earReadyMap.ok[t.id]; earReadyMap.no[t.id] = t.e + '|unclear:x';
          modal = null; screen = 'map'; render(); launchIsland(2, 'i14a_1', 'sight'); await wait(200);
          const a = { may: earMayRead(t), knows: earKnows(t), first: session.activeTile.id === t.id };
          let heard = 0; const real = Ear.hear; Ear.hear = async (...x) => { heard++; return real(...x); };
          await until(() => session.say && session.say.phase === 'listening', 6000); await wait(280); await __sayKey(quizAudioKey(t.id), 1.2); await __settle();
          const b2 = { phase: session.say && session.say.phase, by: session.say && session.say.res && session.say.res.by, heard };
          Ear.hear = real; exitSession(); earSetSecond(false); const c = { may: (launchIsland(2, 'i14a_1', 'sight'), earMayRead(t)) }; exitSession();
          earReadyMap.ok[t.id] = was; delete earReadyMap.no[t.id];
          screen = 'verifier'; render(); const st = document.querySelector('[data-ear-second-stats]');
          return { a, b: b2, c, privacy: document.querySelector('[data-ear-privacy]').dataset.earPrivacy, state: document.querySelector('[data-ear-second]').dataset.earSecond }; }""" % WAIT)
        plan['mode'] = 'agree'
        ok('second opinion: a card the device has not earned is read aloud only while the second opinion is allowed, and then Google alone may confirm it',
           r['a'] == {'may': True, 'knows': False, 'first': True} and r['b'] == {'phase': 'right', 'by': 'google', 'heard': 0} and r['c'] == {'may': False}, r)
        ok('second opinion: turned off again, the card goes back to saying his voice is not sent anywhere', r['privacy'] == 'device' and r['state'] == 'off', r)
        r = await pg.evaluate("""(() => { earSetSecond(true); launchIsland(2, 'i14a_1', 'sight'); const line = Object.values(TILES_BY_ID).find(t => t.k === 'v' && !earKnows(t)), sound = getChapter(2).islands[0].tiles.find(t => !earKnows(t)) || null;
          const was = sound ? null : earReadyMap.ok.p14a_01; if (!sound) delete earReadyMap.ok.p14a_01;
          const out = { line: earMayRead(line), sound: earMayRead(sound || TILES_BY_ID.p14a_01) }; if (!sound) earReadyMap.ok.p14a_01 = was; exitSession(); earSetSecond(false); return out; })()""")
        ok('second opinion: a whole line or verse is never sent to Google: a line the device has not earned is simply not read aloud', r == {'line': False, 'sound': True}, r)
        n_off = len(calls)
        r = await one('agree', unsure)
        ok('second opinion: once it is off nothing is sent, whatever the device hears', r['phase'] == 'again' and len(calls) == n_off, (r['phase'], len(calls) - n_off))
        await pg.evaluate("Ear.hear = window.__realHear; exitSession()")
        elsewhere = [u for u in reqs2 if not u.startswith(base) and not u.startswith(('data:', 'blob:')) and 'generativelanguage.googleapis.com' not in u]
        errs2 = [e for e in errs if 'Failed to load resource' not in e]      # the test's own "Google is down" answers
        ok('second opinion: even when allowed, the page speaks to Google only, and with no script error', not elsewhere and not errs2, (elsewhere[:3], errs2[:3]))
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
        r = await pg.evaluate("""async () => { %s state.earOn = true; saveState();
          const store = await caches.open('alif-ear-model-v1'), keys = await store.keys(), url = keys[0].url;
          await store.put(url, new Response(new Uint8Array(300000).fill(7), { headers: { 'content-type': 'application/octet-stream' } })); return { kept: keys.length, url: url.split('/').slice(-1)[0] }; }""" % WAIT)
        await pg.reload(); await pg.wait_for_timeout(500)
        r2 = await pg.evaluate("""async () => { %s await until(() => window.Ear && (Ear.status === 'ready' || Ear.status === 'error'), 25000); return { status: Ear.status, cached: Ear.model && Ear.model.cached, bytes: Ear.model && Ear.model.bytes }; }""" % WAIT)
        ok('warm: a kept copy of the model that no longer opens is thrown away and fetched again by itself', r['kept'] == 1 and r2['status'] == 'ready' and r2['cached'] is False and r2['bytes'] > 1000000, (r, r2))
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
