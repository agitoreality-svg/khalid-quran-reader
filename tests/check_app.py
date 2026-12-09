#!/usr/bin/env python3
"""Alif to Ayah — automated checks.

Opens the real app in a phone-sized headless browser and checks:
  1. Lesson data: ids, wrong-answer links, clips, verse word breakdowns, font coverage, rule examples.
  2. Safety: parent gate, profile gate, graduation gate, where the Google voice key is stored.
  3. Learning rules: unseen words at the chapter gate, tracing credit, self-ticks, crescents, seals.
  4. Screens: every lesson step fits on small phones without scrolling.
  5. Backup and restore, offline install files, audio leveling.
It also prints a coverage report (letters x vowels, letters x tanween, items per chapter).

Run:   python3 tests/check_app.py            (exit code 1 if any check fails)
Needs: pip install playwright fonttools brotli && playwright install chromium
"""
import asyncio, base64, functools, http.server, io, json, os, re, socketserver, sys, threading

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MUTE_GUIDES = "state.guidesHeard = Object.fromEntries(['home','teach','trace','readrow','quiz','sort','sight','decode','build'].map(k=>['guide_'+k,true])); saveState()"
RESULTS = []


def ok(name, cond, extra=''):
    RESULTS.append((bool(cond), name))
    print(('PASS  ' if cond else 'FAIL  ') + name + ((' — ' + str(extra)) if (extra and not cond) else ''))


def serve(root):
    class Quiet(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a, **k):
            pass
    handler = functools.partial(Quiet, directory=root)
    srv = socketserver.TCPServer(('127.0.0.1', 0), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, 'http://127.0.0.1:%d/index.html' % srv.server_address[1]


async def gate_through(pg, action):
    """Open the grown-up check for `action` and answer it correctly."""
    await pg.evaluate("localStorage.removeItem('alif_adult_gate_locked_until')")
    await pg.evaluate("lockBabaMode()")
    await pg.evaluate("openAdultGate('%s')" % action)
    await pg.wait_for_timeout(150)
    ans = await pg.evaluate("modal.ans")
    await pg.locator('#adultGateInput').fill(str(ans))
    await pg.keyboard.press('Enter')
    await pg.wait_for_timeout(250)


async def main():
    from playwright.async_api import async_playwright
    srv, url = serve(ROOT)
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--autoplay-policy=no-user-gesture-required'])
        ctx = await b.new_context(viewport={'width': 390, 'height': 844}, has_touch=True, is_mobile=True)
        pg = await ctx.new_page()
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)[:200]))
        pg.on('console', lambda m: errs.append(m.text[:200]) if m.type == 'error' else None)
        await pg.goto(url)
        await pg.wait_for_timeout(900)

        # ------------------------------------------------------------------ 0. spoken guidance (runs first, on a clean profile)
        g = await pg.evaluate("""(async()=>{ const keep = EMBEDDED_CLIPS.guide_home; EMBEDDED_CLIPS.guide_home = EMBEDDED_CLIPS.c1_baa;
          state.guidesHeard = {}; startDailyQuest(); const waited = session === null;
          await new Promise(r=>setTimeout(r, 6000)); const started = session !== null; exitSession();
          startDailyQuest(); const second = session !== null; exitSession(); if (keep) EMBEDDED_CLIPS.guide_home = keep; else delete EMBEDDED_CLIPS.guide_home; return [waited, started, second]; })()""")
        ok('guidance: the first tap plays the spoken line, then the lesson starts', g[0] and g[1], g)
        ok('guidance: it plays once only', g[2])
        await pg.evaluate(MUTE_GUIDES)

        # ------------------------------------------------------------------ 1. lesson data
        d = await pg.evaluate("""()=>{
          const all = CHAPTERS.flatMap(c=>c.islands.flatMap(i=>i.tiles.map(t=>({c:c.id,t}))));
          const ids = all.map(x=>x.t.id), set = new Set(ids), chOf = Object.fromEntries(all.map(x=>[x.t.id,x.c]));
          return {
            n: all.length, dup: ids.length - set.size,
            badLinks: all.filter(x=>(x.t.d||[]).some(d=>!set.has(d) || chOf[d]!==x.c)).map(x=>x.t.id),
            noLinks: all.filter(x=>!(x.t.d||[]).length).map(x=>x.t.id),
            noClip: all.filter(x=>!getClipMeta(x.t.id)).map(x=>x.t.id),
            wordsBad: all.filter(x=>x.t.words && x.t.words.map(w=>w.t).join(' ')!==x.t.ar).map(x=>x.t.id),
            perChapter: CHAPTERS.map(c=>[c.id, c.islands.reduce((a,i)=>a+i.tiles.length,0)]),
            items: all.map(x=>({c:x.c, id:x.t.id, ar:x.t.ar})),
            unseen: UNSEEN_TRANSFER_BANK.map(u=>({id:u.id,minCh:u.minCh,maxCh:u.maxCh,ar:u.ar,src:u.srcTile,wi:u.wordIdx,
                     srcWord: (TILES_BY_ID[u.srcTile] && TILES_BY_ID[u.srcTile].words && TILES_BY_ID[u.srcTile].words[u.wordIdx]) ? TILES_BY_ID[u.srcTile].words[u.wordIdx].t : null})),
            grad: MUSHAF_GRADUATION_PASSAGES.map(g=>g.ar),
            seals: WAX_BADGES.map(s=>s.id),
            font: (document.querySelector('style').textContent.match(/url\\('data:font\\/woff2;base64,([A-Za-z0-9+\\/=]+)'\\)/)||[])[1] || ''
          }}""")
        ok('data: no duplicate item ids', d['dup'] == 0)
        ok('data: every wrong-answer link points to a real item in the same chapter', not d['badLinks'], d['badLinks'][:5])
        ok('data: every item has wrong-answer links', not d['noLinks'], d['noLinks'][:5])
        ok('data: every item has a clip', not d['noClip'], d['noClip'][:5])
        ok('data: verse word breakdowns match the verse text', not d['wordsBad'], d['wordsBad'][:5])
        SH = '\u0651'
        c15 = [x for x in d['items'] if x['c'] == 15]
        ok('content: double-shaddah lesson holds only words with two shaddahs', all(x['ar'].count(SH) == 2 for x in c15), [x['ar'] for x in c15 if x['ar'].count(SH) != 2])
        c16 = [x for x in d['items'] if x['c'] == 16]
        ok('content: madd-lazim lesson words all carry a madd and a shaddah', all(('\u0622' in x['ar'] or '\u0653' in x['ar']) and SH in x['ar'] for x in c16))
        # unseen words: really unseen, really present in their source verse
        drilled = {}
        for x in d['items']:
            drilled.setdefault(x['ar'], []).append(x['c'])
        bad_src = [u['id'] for u in d['unseen'] if u['srcWord'] != u['ar']]
        ok('unseen bank: every word matches the verse word its audio comes from', not bad_src, bad_src)
        not_cold = [u['id'] for u in d['unseen'] if any(c <= u['maxCh'] for c in drilled.get(u['ar'], []))]
        ok('unseen bank: no word is drilled in its own band or earlier', not not_cold, not_cold)
        bands = {}
        for u in d['unseen']:
            bands.setdefault((u['minCh'], u['maxCh']), []).append(u['id'])
        ok('unseen bank: every band has at least five words', all(len(v) >= 5 for v in bands.values()), {k: len(v) for k, v in bands.items()})
        # font coverage
        try:
            from fontTools.ttLib import TTFont
            cmap = TTFont(io.BytesIO(base64.b64decode(d['font']))).getBestCmap()
            used = set(''.join(x['ar'] for x in d['items']) + ''.join(u['ar'] for u in d['unseen']) + ''.join(d['grad']))
            missing = sorted('U+%04X' % ord(ch) for ch in used if ch != ' ' and ord(ch) not in cmap)
            ok('font: the embedded Quran font covers every character used', not missing, missing)
        except ImportError:
            print('SKIP  font coverage (pip install fonttools brotli)')

        # chapter 2: every letter in its joined shapes, voiced by chaining the letter-name clips
        c2 = [x for x in d['items'] if x['c'] == 2]
        _strip = re.compile('[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]')
        joined_letters = set(_strip.sub('', ''.join(x['ar'] for x in c2)))
        never = [l for l in 'ابتثجحخدذرزسشصضطظعغفقكلمنهوي' if l not in joined_letters]
        ok('chapter 2: every letter appears in a joined shape', not never and len(c2) >= 51, (never, len(c2)))
        ch = await pg.evaluate("""(async()=>{ const ctx=getCtx(); const m=getClipMeta('c2n_b3'); const e=await decodeKeyToEntry(ctx,'c2n_b3'); const one=await decodeKeyToEntry(ctx,'c1_baa');
          const d=e.buffer.getChannelData(0); let pk=0; for (let i=0;i<d.length;i++){const a=Math.abs(d[i]); if(a>pk)pk=a;}
          const two=await decodeKeyToEntry(ctx,'c2n_bd'); const dl=await decodeKeyToEntry(ctx,'c1_daal');
          return {parts: m&&m.chainOf, dur: e.durMs, one: one.durMs, peak: pk, pair: two.durMs, pairWant: one.durMs+dl.durMs+240} })()""")
        ok('chapter 2: a start-middle-end card says the letter name three times', ch['parts'] == ['c1_baa'] * 3 and abs(ch['dur'] - (3 * ch['one'] + 480)) <= 30, ch)
        qk = await pg.evaluate("(async()=>{ const k=quizAudioKey('c2n_b3'); const e=await decodeKeyToEntry(getCtx(), k); const one=await decodeKeyToEntry(getCtx(),'c1_baa'); return [k, e.durMs, one.durMs] })()")
        ok('chapter 2: quiz rounds for a start-middle-end card say the name once', qk[0] == 'c2n_b3__darj' and abs(qk[1] - qk[2]) <= 30, qk)
        ok('chapter 2: a two-letter card chains both letter names without clipping', abs(ch['pair'] - ch['pairWant']) <= 30 and ch['peak'] <= 0.9, ch)

        # letter shapes chart
        await pg.locator('button[aria-label="Letter shapes chart"]').first.tap(); await pg.wait_for_timeout(300)
        sc = await pg.evaluate("""(()=>{ const rows=[...document.querySelectorAll('.shape-row')]; const txt=r=>[...r.children].map(c=>c.textContent.trim());
          const by=Object.fromEntries(rows.map(r=>[r.dataset.shapeId, txt(r)]));
          return {screen, n: rows.length, baa: by.c1_baa, daal: by.c1_daal, hamza: by.c1_hamza, gold: rows.filter(r=>r.classList.contains('is-nojoin')).length,
                  lang: [...document.querySelectorAll('.shape-row .arabic-display')].every(e=>e.lang==='ar'), overflow: document.documentElement.scrollWidth - innerWidth} })()""")
        ok('shapes chart: opens from the home screen with all 29 letters', sc['screen'] == 'shapes' and sc['n'] == 29, sc)
        ok('shapes chart: shows alone, start, middle and end shapes', sc['baa'] == ['ب', 'بـ', 'ـبـ', 'ـب'] and sc['daal'] == ['د', 'د', 'ـد', 'ـد'], sc)
        ok('shapes chart: marks the six letters that never join forward', sc['gold'] == 6 and sc['overflow'] <= 0 and sc['lang'], sc)
        await pg.locator('.shape-row[data-shape-id="c1_jeem"]').tap(); await pg.wait_for_timeout(150)
        ok('shapes chart: tapping a row plays that letter', await pg.evaluate("shapesSpeakingId") == 'c1_jeem')
        await pg.evaluate("backToKhalid()"); await pg.wait_for_timeout(150)

        # ------------------------------------------------------------------ 2. safety
        vp = await pg.evaluate("document.querySelector('meta[name=viewport]').content")
        ok('access: pinch-zoom is allowed', 'user-scalable' not in vp and 'maximum-scale' not in vp)
        ok('access: Arabic text is tagged as Arabic', await pg.evaluate("[...document.querySelectorAll('.arabic-display')].every(e=>e.lang==='ar')"))
        await pg.locator('button[aria-label="Profile"]').tap()
        await pg.wait_for_timeout(250)
        ok('gate: child sees no add-profile form', await pg.locator('input.field[placeholder*="name"]').count() == 0)
        r = await pg.evaluate("(()=>{modal.newName='X'; const n=Object.keys(profileStore.profiles).length; createChildProfile(); return [n, Object.keys(profileStore.profiles).length]})()")
        ok('gate: a profile cannot be created without the grown-up check', r[0] == r[1])
        await pg.evaluate("closeModal(); localStorage.removeItem('alif_adult_gate_locked_until'); openAdultGate('verifier')")
        await pg.wait_for_timeout(200)
        ok('gate: answer is typed, with no buttons to guess from', await pg.locator('#adultGateInput').count() == 1 and await pg.evaluate("document.querySelectorAll('.sheet button').length") == 2)
        await pg.locator('#adultGateInput').fill('1'); await pg.keyboard.press('Enter'); await pg.wait_for_timeout(150)
        await pg.locator('#adultGateInput').fill('2'); await pg.keyboard.press('Enter'); await pg.wait_for_timeout(200)
        locked = await pg.evaluate("adultGateSecondsLeft()")
        ok('gate: two misses lock it for about 30 seconds', 27 <= locked <= 30, locked)
        await pg.reload(); await pg.wait_for_timeout(700)
        await pg.evaluate("openAdultGate('verifier')"); await pg.wait_for_timeout(150)
        ok('gate: the lock survives a page reload', await pg.locator('#adultGateInput').count() == 0)
        await pg.evaluate("closeModal()")
        await gate_through(pg, 'verifier')
        ok('gate: the right answer opens the parent console', await pg.evaluate("screen") == 'verifier')
        # Baba mode: one gate, then free movement and a way back from every screen
        await pg.evaluate("backToKhalid()"); await pg.wait_for_timeout(150)
        ok('baba mode: a console button stays on the child screens', await pg.locator('.baba-dock').count() == 1)
        await pg.evaluate("startDailyQuest()"); await pg.wait_for_timeout(400)
        ok('baba mode: the console button is there inside a lesson too', await pg.locator('.baba-dock').count() == 1 and await pg.evaluate("screen") == 'session')
        await pg.locator('.baba-dock button').first.tap(); await pg.wait_for_timeout(250)
        ok('baba mode: it returns to the console with no second gate', await pg.evaluate("screen") == 'verifier' and await pg.evaluate("modal") is None)
        before = await pg.evaluate("JSON.stringify(profileStore.profiles[profileStore.activeId].tileMastery) + profileStore.activeId")
        await pg.evaluate("enterTestMode()"); await pg.wait_for_timeout(250)
        t = await pg.evaluate("""(()=>{ selectChapter(12); const stones=[...document.querySelectorAll('.stepping-stone')]; return {isTest: !!state.isTest, ch: state.activeChapterId, open: stones.length>0 && stones.every(b=>!b.disabled),
              listed: (openProfileSwitcher(true), document.querySelector('.sheet').innerText.includes('Test')), inBackup: buildBackupText().includes('baba_test')} })()""")
        await pg.evaluate("closeModal()")
        ok('test mode: every chapter and lesson is open', t['isTest'] and t['ch'] == 12 and t['open'], t)
        ok('test mode: the practice profile is never listed or backed up', not t['listed'] and not t['inBackup'], t)
        await pg.evaluate("launchIsland(12,'c12_1','lesson')"); await pg.wait_for_timeout(500)
        first = await pg.evaluate("session.activeTile && session.activeTile.id")
        for _ in range(3):
            await pg.locator('.baba-dock button', has_text='Skip').tap(); await pg.wait_for_timeout(400)
        moved = await pg.evaluate("session && (session.stepType + ':' + (session.activeTile && session.activeTile.id))")
        ok('test mode: Skip walks through a lesson', moved is not None and moved != 'teach:' + str(first), moved)
        await pg.evaluate("leaveTestMode()"); await pg.wait_for_timeout(250)
        after = await pg.evaluate("JSON.stringify(profileStore.profiles[profileStore.activeId].tileMastery) + profileStore.activeId")
        ok("test mode: leaving it returns to the console with the child's progress untouched", after == before and await pg.evaluate("screen") == 'verifier' and await pg.evaluate("!profileStore.profiles.baba_test"))
        await pg.evaluate("lockBabaMode()"); await pg.wait_for_timeout(200)
        await pg.evaluate("openAdultGate('verifier')"); await pg.wait_for_timeout(200)
        ok('baba mode: Lock ends it and the gate is asked again', await pg.locator('.baba-dock').count() == 0 and await pg.evaluate("modal && modal.type") == 'adult')
        await pg.evaluate("closeModal()")
        g = await pg.evaluate("document.body.innerHTML.includes(\"openAdultGate('graduation')\") || getChapter(state.activeChapterId).id !== 20")
        await pg.evaluate("state.activeChapterId=20; state.unlocked[20]=true; render()"); await pg.wait_for_timeout(150)
        ok('gate: the graduation exam opens through the grown-up check', await pg.evaluate("document.body.innerHTML.includes(\"openAdultGate(\\\\'graduation\\\\')\") || document.body.innerHTML.includes(\"openAdultGate('graduation')\")"))
        await pg.evaluate("state.activeChapterId=1; render()")
        # voice key lives apart from profiles
        await pg.evaluate("updateRerecordKey('TEST-KEY-1234567890', false)")
        k = await pg.evaluate("({inStore: JSON.stringify(profileStore).includes('TEST-KEY'), inLs: localStorage.getItem('noor_illuminator_profiles_v7').includes('TEST-KEY'), sep: localStorage.getItem('alif_google_tts_key'), backup: buildBackupText().includes('TEST-KEY')})")
        ok('key: the Google voice key is stored apart from child profiles', (not k['inStore']) and (not k['inLs']) and k['sep'] == 'TEST-KEY-1234567890')
        ok('key: the key is never inside a backup', not k['backup'])
        await pg.evaluate("updateRerecordKey('', false)")

        # ------------------------------------------------------------------ 3. learning rules
        r = await pg.evaluate("""(()=>{const iso=o=>{const d=new Date(); d.setDate(d.getDate()-o); return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')};
          const keep=state.habitDays, out=[]; for (const set of [[10,11,12,13,14,15,16],[0,1,3,6,7,9],[0,1,2,3,4,5,6,7,8]]) { state.habitDays=set.map(iso); out.push(getLitCrescentsCount()); } state.habitDays=keep; return out})()""")
        ok('crescents: count only the last seven days', r == [0, 4, 7], r)
        await pg.evaluate("startDailyQuest()"); await pg.wait_for_timeout(500)
        r = await pg.evaluate("""(()=>{const t=session.tiles[0], m=getMastery(t.id); m.tracedDone=false; const t0=state.telemetry.tracesCompleted||0;
          launchTraceCanvas(t,'stay_teach'); const b0=session.dailyBeads; skipTraceStroke(); const a=[m.tracedDone,(state.telemetry.tracesCompleted||0)-t0,session.dailyBeads-b0];
          launchTraceCanvas(t,'stay_teach'); const b1=session.dailyBeads; completeTraceStroke(); return [a,[m.tracedDone,(state.telemetry.tracesCompleted||0)-t0,session.dailyBeads-b1]]})()""")
        ok('tracing: a skipped trace earns nothing', r[0] == [False, 0, 0], r[0])
        ok('tracing: a completed trace earns its credit', r[1] == [True, 1, 1], r[1])
        await pg.evaluate("exitSession()")

        async def run_gate(ch, unseen_js, flag_main=0):
            await pg.evaluate("delete state.passed[%d]; openCheckpoint(%d)" % (ch, ch)); await pg.wait_for_timeout(150)
            await pg.evaluate("modal.tiles.forEach((t,i)=>markCp(t.id, i<%d?'flag':'pass'))" % flag_main)
            if unseen_js:
                await pg.evaluate("modal.unseenTiles.forEach((u,i)=>markUnseenCp(u.id, %s))" % unseen_js)
            disabled = await pg.evaluate("document.querySelector('.sheet .btn-primary[onclick=\"submitCheckpoint()\"]').disabled")
            shown = await pg.evaluate("modal.unseenTiles.map(u=>u.id)")
            await pg.evaluate("submitCheckpoint()"); await pg.wait_for_timeout(120)
            out = await pg.evaluate("({stage: modal.stage, passed: !!state.passed[%d]})" % ch)
            await pg.evaluate("closeModal()")
            return disabled, out, shown
        dis, o, s1 = await run_gate(6, None)
        ok('chapter gate: cannot be completed while unseen words are unmarked', dis and o['stage'] == 'eval' and not o['passed'])
        dis, o, s2 = await run_gate(6, "i===0?'flag':'pass'")
        ok('chapter gate: one missed unseen word blocks the pass', o['stage'] == 'booster' and not o['passed'])
        ok('chapter gate: a repeat gate brings in new unseen words', len(set(s1) & set(s2)) <= 1 and len(s2) == 3, [s1, s2])
        dis, o, _ = await run_gate(6, "'pass'")
        ok('chapter gate: all read correctly passes', o['stage'] == 'ceremony' and o['passed'])
        dis, o, _ = await run_gate(6, "'pass'", 3)
        ok('chapter gate: three flagged cards still fail', o['stage'] == 'booster')
        # self-ticks are queued for the parent
        r = await pg.evaluate("""(()=>{const ts=getChapter(6).islands.flatMap(i=>i.tiles); ts.forEach(t=>{getMastery(t.id).selfTicked=false}); const pick=ts.slice(-2); pick.forEach(t=>{getMastery(t.id).selfTicked=true});
          delete state.passed[6]; openCheckpoint(6); const inGate=pick.every(t=>modal.tiles.some(x=>x.id===t.id)); const tag=document.querySelector('.sheet').innerText.includes('self-checked');
          modal.tiles.forEach(t=>markCp(t.id,'pass')); modal.unseenTiles.forEach(u=>markUnseenCp(u.id,'pass')); submitCheckpoint(); const cleared=pick.every(t=>!getMastery(t.id).selfTicked); closeModal(); return [inGate, tag, cleared]})()""")
        ok('self-ticks: self-checked items are put in front of the parent at the gate', r[0] and r[1], r)
        ok('self-ticks: cleared once the parent has heard them', r[2])
        r = await pg.evaluate("""(()=>{const keep={p:{...state.passed}, g:state.graduatedMushaf, b:{...state.earnedBadges}}; [14,16,17,18,20].forEach(c=>state.passed[c]=true); state.graduatedMushaf=true; state.earnedBadges={}; let n=0; while(checkAndAwardBadges(false) && n<40) n++;
          const got=Object.keys(state.earnedBadges); state.passed=keep.p; state.graduatedMushaf=keep.g; state.earnedBadges=keep.b; saveState(); return got})()""")
        need = {'sun_moon_reader', 'long_wave_holder', 'tajweed_dome', 'word_bridge', 'five_surahs', 'mushaf_graduate'}
        ok('seals: chapters 14 to 20 and graduation each award a seal', need <= set(r), sorted(need - set(r)))

        # ------------------------------------------------------------------ 4. screens fit
        M = """()=>{const vh=innerHeight; const bs=[...document.querySelectorAll('.lesson-stage button, .session-progress *')].filter(b=>b.offsetParent).map(b=>b.getBoundingClientRect());
               return {below: bs.filter(r=>r.bottom>vh+1).length, docH: document.documentElement.scrollHeight, vh}}"""
        for (w, h) in ((320, 568), (375, 667), (390, 844)):
            c2 = await b.new_context(viewport={'width': w, 'height': h}, has_touch=True, is_mobile=True)
            p2 = await c2.new_page(); await p2.goto(url); await p2.wait_for_timeout(700)
            await p2.evaluate(MUTE_GUIDES)
            bad = []
            await p2.evaluate("startDailyQuest()"); await p2.wait_for_timeout(2300)
            steps = [('teach', None), ('trace', "launchTraceCanvas(session.activeTile,'stay_teach')"), ('quiz', "launchQuizRound(session.tiles[0],'quiz',false,null)"),
                     ('readrow', "launchReadRow()"), ('sight', "launchSightDeck(session.tiles)"), ('sort', "launchDotHomeSorter(session.tiles.slice(0,2))")]
            for name, js in steps:
                if js:
                    await p2.evaluate(js); await p2.wait_for_timeout(2300 if name == 'quiz' else 500)
                m = await p2.evaluate(M)
                if m['below'] or m['docH'] > m['vh'] + 1:
                    bad.append((name, m))
            await p2.evaluate("exitSession(); launchIsland(6,'c6_1','lesson')"); await p2.wait_for_timeout(2300)
            for name, js in (('word teach', None), ('decode', "launchSilentDecoder(session.tiles[0])"), ('build', "launchBuilderRound(session.tiles[0])")):
                if js:
                    await p2.evaluate(js); await p2.wait_for_timeout(500)
                m = await p2.evaluate(M)
                if m['below'] or m['docH'] > m['vh'] + 1:
                    bad.append((name, m))
            ok('fit: every lesson step fits a %dx%d screen without scrolling' % (w, h), not bad, bad)
            await c2.close()

        # ------------------------------------------------------------------ 5. backup, install, audio
        await gate_through(pg, 'verifier')
        txt = await pg.evaluate("document.querySelector('#parent-summary').innerText")
        ok('parent console: opens with a summary of where the child stands', 'Chapters passed' in txt and 'Next:' in txt)
        ok('parent console: the long audio list is folded away', await pg.evaluate("!document.querySelector('details.audio-tools').open"))
        ok('parent console: no leftover pilot label', 'Worldwide Pilot' not in await pg.evaluate("document.body.innerText"))
        r = await pg.evaluate("""(()=>{getMastery('c1_alif').score=0.77; state.dailyQuestsDone=41; saveState(); const text=buildBackupText();
          getMastery('c1_alif').score=0.11; state.dailyQuestsDone=0; saveState();
          offerRestore('not json'); const bad1=backupMsg; offerRestore(JSON.stringify({app:'other',profileStore:{}})); const bad2=backupMsg; const noModal=modal===null;
          offerRestore(text); const asked=modal&&modal.type==='restore_confirm'; confirmRestore();
          return {bad1,bad2,noModal,asked, score:getMastery('c1_alif').score, quests:state.dailyQuestsDone, safety: !!localStorage.getItem('alif_pre_restore_copy')}})()""")
        ok('backup: junk or foreign files are refused', 'not a backup' in r['bad1'] and 'not a backup' in r['bad2'] and r['noModal'])
        ok('backup: restore asks before replacing, then brings progress back', r['asked'] and abs(r['score'] - 0.77) < 1e-9 and r['quests'] == 41)
        ok('backup: the replaced progress is kept as a safety copy', r['safety'])
        await pg.evaluate("backToKhalid()")
        man = await pg.evaluate("fetch('manifest.webmanifest').then(r=>r.json()).catch(()=>null)")
        icons_ok = man and all([(await pg.evaluate("fetch('%s').then(r=>r.ok).catch(()=>false)" % i['src'])) for i in man['icons']])
        ok('install: manifest and icons are served', bool(man) and man.get('display') == 'standalone' and icons_ok)
        await pg.wait_for_timeout(1500)
        sw = await pg.evaluate("navigator.serviceWorker.getRegistration().then(r=>!!r).catch(()=>false)")
        ok('offline: the service worker registers', sw)
        if sw:
            await pg.evaluate("navigator.serviceWorker.ready"); await pg.reload(); await pg.wait_for_timeout(1200)
            await ctx.set_offline(True)
            try:
                await pg.reload(); await pg.wait_for_timeout(900)
                ok('offline: the app opens with no network', await pg.evaluate("typeof CHAPTERS !== 'undefined' && !!document.querySelector('.app-shell')"))
            except Exception as e:
                ok('offline: the app opens with no network', False, str(e)[:120])
            await ctx.set_offline(False)
        lv = await pg.evaluate("""(async()=>{const ctx=getCtx(); const out={}; for (const k of ['c1_seen','c1_sheen','c1_qaaf','c1_khaa','c1_alif','c19_f1','c4_dha']) { const e=await decodeKeyToEntry(ctx,k); const d=e.buffer.getChannelData(0); let s=0,n=0,pk=0; for (let i=0;i<d.length;i++){const a=Math.abs(d[i]); if(a>pk)pk=a; if(a>0.02){s+=a*a;n++;}} out[k]={g:e.gain, eff:Math.sqrt(s/n)*e.gain, peak:pk*e.gain}; } return out})()""")
        effs = [v['eff'] for v in lv.values()]
        import math
        spread = 20 * math.log10(max(effs) / min(effs))
        ok('audio: clips are leveled to within 3 dB of each other at playback', spread <= 3.0, '%.1f dB' % spread)
        ok('audio: leveling never pushes a clip into clipping', all(v['peak'] <= 0.9 for v in lv.values()))
        ok('no page errors during the whole run', not errs, errs[:3])
        await b.close()
    srv.shutdown()

    # ------------------------------------------------------------------ coverage report (information, not pass/fail)
    letters = 'ءبتثجحخدذرزسشصضطظعغفقكلمنهوي'
    strip = re.compile('[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]')
    base = lambda t: strip.sub('', t).replace('أ', 'ء').replace('إ', 'ء').replace('ٱ', 'ا')
    print('\nCOVERAGE')
    print('  items per chapter: ' + ', '.join('%d:%d' % (c, n) for c, n in d['perChapter']) + '  (total %d)' % d['n'])
    for cid, marks, label in ((4, '\u064e\u0650\u064f', 'letter x short vowel'), (5, '\u064b\u064d\u064c', 'letter x tanween')):
        have = set()
        for x in d['items']:
            if x['c'] == cid:
                for mk in marks:
                    if mk in x['ar']:
                        have.add((base(x['ar'])[:1], mk))
        missing_letters = [l for l in letters if not any((l, mk) in have for mk in marks)]
        print('  chapter %d %s pairs: %d of 84; letters with none: %s' % (cid, label, len([h for h in have if h[0] in letters]), ' '.join(missing_letters) or '-'))
    joined = set(base(''.join(x['ar'] for x in d['items'] if x['c'] == 2)))
    print('  chapter 2 letters never shown joined: ' + (' '.join(l for l in letters if l not in joined and l != 'ء') or '-'))

    failed = [n for good, n in RESULTS if not good]
    print('\n%d passed, %d failed' % (len(RESULTS) - len(failed), len(failed)))
    sys.exit(1 if failed else 0)


if __name__ == '__main__':
    asyncio.run(main())
