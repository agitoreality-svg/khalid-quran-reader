#!/usr/bin/env python3
"""Alif to Ayah — full lesson play-through.

Plays a lesson the way a child would (taps the right card, gets about one in five wrong on purpose),
and fails if the lesson throws an error or gets stuck.

Run:   python3 tests/playthrough.py            the daily lesson of a new child (about five minutes)
       SHOTS_DIR=shots python3 tests/playthrough.py   to also save a screenshot of each step type
       START_JS="launchIsland(CH_BY_KEY.q6.id,'c6_1','lesson')" python3 tests/playthrough.py      another lesson
       VOICED=1 START_JS="launchIsland(CH_BY_KEY.fatha.id,'i15a_1','lesson')" python3 tests/playthrough.py
           a book lesson that is still waiting for its voice clips, played on a throw-away copy with placeholder sounds
"""
import sys, os, asyncio, json, random, time
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = os.environ.get('SHOTS_DIR')
if SHOTS: os.makedirs(SHOTS, exist_ok=True)
from playwright.async_api import async_playwright
random.seed(7)
SNAP = """()=>{ if(typeof session==='undefined'||!session) return {screen, modal: modal?modal.type:null};
 return {screen, modal: modal?modal.type:null, step: session.stepType, phase: session.quizPhase, target: session.activeTile?session.activeTile.id:null, ar: session.activeTile?session.activeTile.ar:null,
  teach: session.teachState, tracePhase: session.tracePhase, readIdx: session.readIdx, sortPhase: session.sortPhase, beads: session.dailyBeads, inter: session.interactions, seq: session.roundSeq,
  sightRev: session.sightRevealed, say: session.say ? session.say.phase + session.say.tries + (window.Ear && Ear.mic.isListening() ? 'L' : '') : null, decN: session.decodeRevealCount, decAudio: session.decodeAudioPlayed, built: (session.buildChosen||[]).length, unlocked: session.unlockedCount,
  btns: [...document.querySelectorAll('button')].filter(b=>!b.disabled&&b.offsetParent).map(b=>(b.dataset.action||b.dataset.twinId||b.dataset.tileId||b.dataset.sortHome||b.dataset.dotZone||b.dataset.decodeIdx||b.getAttribute('aria-label')||b.className).toString().slice(0,28)).slice(0,24)}; }"""
async def main(path, W, H, budget):
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=os.getenv('CHROME'), args=['--autoplay-policy=no-user-gesture-required'])
        ctx = await b.new_context(viewport={'width':W,'height':H}, device_scale_factor=2, has_touch=True, is_mobile=True)
        pg = await ctx.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append('PAGEERR '+str(e)[:240]))
        pg.on('console', lambda m: errs.append('CONSOLE '+m.text[:240]) if m.type == 'error' else None)
        ear = os.environ.get('EAR')  # EAR=1: reading aloud is on (stand-in model, pretend microphone) and the bot reads the cards aloud
        if ear:
            sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
            import fixtures
            await ctx.add_init_script(path=os.path.join(ROOT, 'tests', 'ear', 'fake_mic.js'))
            await ctx.add_init_script("window.__EAR_MODELS = ['tests/ear/standin.onnx'];")
            srv, url = fixtures.serve(os.path.dirname(path))
            await pg.goto(url.rsplit('/', 1)[0] + '/' + os.path.basename(path)); await pg.wait_for_timeout(1000)
            await pg.evaluate("""async () => { screen = 'verifier'; render(); document.querySelector('[data-action="ear-toggle"]').click();
              const t = performance.now(); while (!(window.Ear && Ear.status === 'ready') && performance.now() - t < 30000) await new Promise(r => setTimeout(r, 100)); screen = 'map'; render(); }""")
            if not await pg.evaluate("Boolean(window.Ear && Ear.status === 'ready')"): print('RESULT: PROBLEM (the ear did not start)'); return 1
        else:
            await pg.goto('file://'+path); await pg.wait_for_timeout(1000)
        start = os.environ.get('START_JS')  # e.g. START_JS="launchIsland(6,'c6_1','lesson')" to play another lesson
        if start: await pg.evaluate(start)
        else: await pg.locator('[data-action="daily-quest"]').first.tap()
        await pg.wait_for_timeout(800)
        for _ in range(40):  # a spoken guidance line may play before the lesson opens
            if await pg.evaluate("typeof session !== 'undefined' && session !== null"): break
            await pg.wait_for_timeout(300)
        seen = {}; log = []; t0 = time.time(); last_sig = None; last_change = time.time(); taps = 0; wrongs = 0
        while time.time() - t0 < budget:
            s = await pg.evaluate(SNAP)
            sig = json.dumps({k: s.get(k) for k in ('step','phase','target','teach','tracePhase','readIdx','sortPhase','beads','inter','sightRev','say','decN','decAudio','built','modal','screen')})
            if sig != last_sig: last_sig = sig; last_change = time.time(); log.append((round(time.time()-t0,1), s.get('step'), s.get('phase') or s.get('teach'), s.get('ar')))
            step = s.get('step')
            key = (step or s.get('screen')) + ('/' + str(s.get('modal')) if s.get('modal') else '')
            if key not in seen:
                seen[key] = dict(s); await (pg.screenshot(path=os.path.join(SHOTS, 'w%d_%s.png' % (W, key.replace('/','_')))) if SHOTS else asyncio.sleep(0))
            if time.time() - last_change > 25:
                log.append(('STUCK', sig, s.get('btns'))); await (pg.screenshot(path=os.path.join(SHOTS, 'w%d_stuck.png' % W)) if SHOTS else asyncio.sleep(0)); break
            if s.get('modal') == 'meet':  # the one-time intro of a new mark: hear it out, then start
                if await pg.evaluate("Boolean(modal && modal.ready)"): await pg.locator('[data-action="meet-go"]').tap(); taps += 1
                await pg.wait_for_timeout(400); continue
            if s.get('modal'):
                await pg.evaluate("closeModal()"); await pg.wait_for_timeout(300); continue
            if s.get('screen') != 'lesson' and step is None: break
            try:
                if step in ('quiz','placement'):
                    if s['phase'] == 'open':
                        await pg.wait_for_timeout(650)
                        ids = await pg.evaluate("[...document.querySelectorAll('[data-tile-id]')].map(e=>e.dataset.tileId)")
                        pick = s['target']
                        if random.random() < 0.2 and len(ids) > 1: pick = random.choice([i for i in ids if i != s['target']]); wrongs += 1
                        await pg.locator('[data-tile-id="%s"]' % pick).first.tap(); taps += 1
                    elif s['phase'] == 'repair_echo':
                        await pg.wait_for_timeout(500); await pg.locator('[data-tile-id="%s"]' % s['target']).first.tap(); taps += 1
                elif step == 'teach':
                    tw = pg.locator('[data-twin-id="%s"]' % s['target'])
                    nx = pg.locator('[data-action="next-teach"]:not([disabled])')
                    if await nx.count(): await nx.first.tap(); taps += 1
                    elif await tw.count(): await tw.first.tap(); taps += 1
                    else:
                        cta = pg.locator('.pulse-cta:not([disabled])')
                        if await cta.count(): await cta.first.tap(); taps += 1
                elif step == 'trace':
                    if s.get('tracePhase') == 'dot':
                        z = pg.locator('[data-dot-zone]')
                        n = await z.count()
                        if n: await z.nth(random.randrange(n)).tap(); taps += 1
                    elif s.get('tracePhase') == 'trace':
                        sk = pg.locator('[aria-label="Skip Stroke"]')
                        if await sk.count(): await sk.first.tap(); taps += 1
                elif step == 'readrow':
                    due = pg.locator('.readrow-tile.is-due')
                    if await due.count(): await due.first.tap(); taps += 1
                elif step == 'sort':
                    h = pg.locator('[data-sort-home]'); n = await h.count()
                    if n:
                        tgt = pg.locator('[data-sort-home="%s"]' % s['target'])
                        await (tgt.first if await tgt.count() else h.nth(random.randrange(n))).tap(); taps += 1
                elif step == 'build':
                    await pg.evaluate("(()=>{ if (!session.buildVeiled && !session.buildBusy && !session.buildDone) pickBuildPiece(session.buildChosen.length); })()"); taps += 1
                elif step == 'decode':
                    if await pg.locator('[data-action="decode-pass"]').count(): await pg.locator('[data-action="decode-pass"]').tap(); taps += 1
                    else:
                        cta = pg.locator('.pulse-cta:not([disabled])')
                        if await cta.count(): await cta.first.tap(); taps += 1
                elif step == 'sight' and s.get('say') and not s.get('sightRev'):
                    if s['say'].endswith('L'):  # the ear is listening: read the card aloud (now and then, another card)
                        other = await pg.evaluate("session.sightDeck.map(t => t.id).filter(id => id !== session.activeTile.id)")
                        key = random.choice(other) if other and random.random() < 0.2 else s['target']
                        if key != s['target']: wrongs += 1
                        await pg.wait_for_timeout(300); await pg.evaluate("k => __sayKey(quizAudioKey(k), 1.15)", key); taps += 1
                        for _ in range(240):  # until the ear has answered
                            if not await pg.evaluate("Boolean(session && session.say && (Ear.mic.isListening() || session.say.phase === 'thinking'))"): break
                            await pg.wait_for_timeout(50)
                        log.append((round(time.time()-t0,1), 'read', await pg.evaluate("session && session.say ? session.say.phase : 'next'"), s.get('ar')))
                elif step == 'sight':
                    if await pg.locator('[data-action="sight-pass"]').count(): await pg.locator('[data-action="sight-pass"]').tap(); taps += 1
                    elif await pg.locator('[data-action="sight-reveal"]').count(): await pg.locator('[data-action="sight-reveal"]').tap(); taps += 1
                elif step == 'pause':
                    log.append(('PAUSE', round(time.time()-t0,1), s.get('beads'), s.get('inter'))); await pg.evaluate("resumeAfterPause()"); await pg.wait_for_timeout(400)
                elif step == 'mastered':
                    log.append(('END', step, round(time.time()-t0,1), s.get('beads'), s.get('inter'))); await pg.wait_for_timeout(900); await (pg.screenshot(path=os.path.join(SHOTS, 'w%d_end.png' % W)) if SHOTS else asyncio.sleep(0)); break
                else:
                    cta = pg.locator('.pulse-cta:not([disabled])')
                    if await cta.count(): await cta.first.tap(); taps += 1
            except Exception as e:
                log.append(('ACT-ERR', step, str(e)[:120]))
            await pg.wait_for_timeout(350)
        final = await pg.evaluate("()=>({m: Object.fromEntries(Object.entries(state.tileMastery).map(([k,v])=>[k,[v.score,v.cleanFinalHits,v.mistakes]])), tel: state.telemetry, habit: state.habitDays, quests: state.dailyQuestsDone, overflowX: document.documentElement.scrollWidth - window.innerWidth})")
        print('W', W, 'elapsed', round(time.time()-t0,1), 'taps', taps, 'deliberate wrongs', wrongs, 'errors', errs[:6])
        print('step types seen:', list(seen))
        print('timeline:'); [print('  ', l) for l in (log[:14] + ['...'] + log[-16:] if len(log) > 34 else log)]
        from collections import Counter
        print('step counts', Counter(l[1] for l in log if isinstance(l[0], float)))
        await b.close()
        finished = any(isinstance(l, tuple) and l and l[0] == 'END' for l in log)
        stuck = any(isinstance(l, tuple) and l and l[0] == 'STUCK' for l in log)
        retries = sum(1 for l in log if isinstance(l, tuple) and l and l[0] == 'ACT-ERR')
        if retries: print('note: %d taps had to be retried by the bot (not an app error)' % retries)
        print('RESULT:', 'lesson finished cleanly' if (finished and not stuck and not errs) else 'PROBLEM (see timeline above)')
        return 0 if (finished and not stuck and not errs) else 1
if __name__ == '__main__':
    a = sys.argv[1:]
    path = os.path.abspath(a[0]) if a else os.path.join(ROOT, 'index.html')
    if os.environ.get('VOICED'):
        sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
        import fixtures
        path = fixtures.voiced_copy()
    sys.exit(asyncio.run(main(path, int(a[1]) if len(a) > 1 else 390, int(a[2]) if len(a) > 2 else 844, int(a[3]) if len(a) > 3 else 420)))
