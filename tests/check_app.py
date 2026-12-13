#!/usr/bin/env python3
"""Alif to Ayah — automated checks.

Part A reads the files directly and checks the lesson data against the book:
  the app holds exactly what the master list builds, every card is voiced or in the voice job, the font covers all text.
Part B opens the real app in a phone-sized headless browser and checks:
  the path (book first, a lesson shows only when voiced), safety gates, learning rules, screen fit, backup, offline, audio.
Part C opens a throw-away copy in which every clip of the voice job exists (placeholder sounds) and checks the
  lessons that are still waiting for their clips: every chapter of the book, every kind of card, every lesson step.

Run:   python3 tests/check_app.py            (exit code 1 if any check fails)
Needs: pip install playwright fonttools brotli && playwright install chromium
"""
import asyncio, base64, collections, io, json, math, os, re, sys, tempfile, unicodedata

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(ROOT, 'tools'))
import fixtures as F
import arabic as A
import build_book as G

MUTE_GUIDES = "state.guidesHeard = Object.fromEntries(['home','teach','trace','readrow','quiz','sort','sight','decode','build'].map(k=>['guide_'+k,true])); saveState()"
RESULTS = []


def ok(name, cond, extra=''):
    RESULTS.append((bool(cond), name))
    print(('PASS  ' if cond else 'FAIL  ') + name + ((' — ' + str(extra)[:400]) if (extra and not cond) else ''))


def all_tiles(chapters):
    return [(ch, isl, t) for ch in chapters for isl in ch['islands'] for t in isl['tiles']]


# ====================================================================================================== Part A
def part_a():
    D = F.load_app_data()
    chapters, clips = D['chapters'], D['clips']
    book = [c for c in chapters if 'oldId' not in c]
    quran = [c for c in chapters if 'oldId' in c]
    tiles = all_tiles(chapters)
    ids = [t['id'] for _, _, t in tiles]
    ch_of = {t['id']: ch['id'] for ch, _, t in tiles}
    ok('data: 18 book chapters, then 16 Quran-stage chapters, numbered 1 to 34', len(book) == 18 and len(quran) == 16 and [c['id'] for c in chapters] == list(range(1, 35)) and all('oldId' not in c for c in chapters[:18]))
    ok('data: no duplicate card ids', len(ids) == len(set(ids)), [i for i, n in collections.Counter(ids).items() if n > 1][:5])
    isl_ids = [isl['id'] for ch in chapters for isl in ch['islands']]
    ok('data: no duplicate lesson ids', len(isl_ids) == len(set(isl_ids)))
    bad = [t['id'] for _, _, t in tiles if any(d not in ch_of or ch_of[d] != ch_of[t['id']] for d in t.get('d', []))]
    ok('data: every wrong-answer link points to a card in the same chapter', not bad, bad[:5])
    size = collections.Counter(ch_of.values())
    few = [t['id'] for _, _, t in tiles if len(t.get('d', [])) < min(3, size[ch_of[t['id']]] - 1)]
    ok('data: every card has three wrong-answer links (or every other card of a three-card chapter)', not few, few[:5])
    by_id = {t['id']: t for _, _, t in tiles}
    same = [t['id'] for _, _, t in tiles if any(by_id[d]['ar'] == t['ar'] for d in t.get('d', []))]
    ok('data: no card is quizzed against a card with the same text', not same, same[:5])
    wb = [t['id'] for _, _, t in tiles if t.get('words') and ' '.join(w['t'] for w in t['words']) != t['ar']]
    ok('data: verse and line word breakdowns match their text', not wb, wb[:5])
    sb = [t['id'] for _, _, t in tiles if t.get('segs') and t.get('k') in ('c', 'w') and A.strip_marks(''.join(s['t'] for s in t['segs'])) != A.strip_marks(t['ar'])]
    ok('data: the pieces of every book word add up to the word', not sb, sb[:5])

    # the app holds exactly what the book file builds
    blocks = G.read_book()
    problems, _ = G.check_blocks(blocks)
    ok('book: the master list passes its own checks (marks, patterns, 70 sessions)', not problems, problems[:3])
    # the rule checks must notice one slipped mark: in a grid (it no longer follows the alphabet rule) and in a drill
    # (the word no longer has the vowel pattern the drill practises)
    def slip(tag, old, new):
        import copy
        bad = copy.deepcopy(blocks)
        for b in bad:
            if b['tag'] == tag:
                b['rows'][0] = b['rows'][0].replace(old, new, 1)
        return ' '.join(G.check_blocks(bad)[0])
    caught = ['does not follow its rule' in slip('p14a', 'ب' + A.FATHA, 'ب' + A.KASRA),
              'pattern of this drill' in slip('p48a', A.KASRA, A.FATHA),
              'pattern of this drill' in slip('p28b', A.DAMMA + 'و', A.FATHA + 'و')]
    ok('book: one slipped mark in a grid or in a drill is caught by the rule checks', all(caught), caught)
    quran_src = json.load(open(G.QURAN, encoding='utf-8'))
    B = G.Build(blocks, quran_src['chapters'], json.load(open(G.LEGACY, encoding='utf-8')), json.load(open(G.QTEXT, encoding='utf-8')))
    built, sessions = G.build_book_chapters(B, quran_src['letters'])
    for ch in built:
        ch['f'] = dict(shapes=1, pairs=1, decode=1, book=1)
    built[0]['f'] = dict(shapes=1, trace=1, book=1)
    full = built + G.quran_chapters(quran_src['chapters'])
    G.build_charts(B, full)
    full = G.finish(full)
    built_marks, name_jobs = G.add_meets(full)
    G.add_ear(full)
    ok('book: index.html holds exactly the lessons that content/baghdadi_book.txt builds', json.dumps(full, ensure_ascii=False, sort_keys=True) == json.dumps(chapters, ensure_ascii=False, sort_keys=True),
       'run python3 tools/build_book.py')
    # an independent read of the master list: page by page, the cards are the printed items, in order
    mismatch = []
    for b in blocks:
        got = [t for _, _, t in tiles if t['id'].startswith(b['tag'] + '_')]
        if b['kind'] in ('cells', 'words'):
            want = [A.normalise(w) for row in b['rows'] for w in row.split()]
        elif b['kind'] == 'pairs':
            want = [' '.join(A.normalise(w) for w in p.split()) for row in b['rows'] for p in row.split('✽')]
        elif b['kind'] == 'lines':
            want = [re.sub(r'\s+', ' ', re.sub(r'[.:]', '', c)).strip() for row in b['rows'] for c in row.split(' / ')]
            want = [' '.join((A.normalise(A.strip_punct(w)) + w[len(A.strip_punct(w)):]) for w in c.split()) for c in want]
        else:
            continue
        if [t['ar'] for t in got] != want:
            mismatch.append('p%d %s' % (b['page'], b['en']))
    ok('book: every printed grid, drill and passage is in the app, item for item', not mismatch, mismatch[:4])
    n_book = sum(1 for ch, _, t in tiles if 'oldId' not in ch)
    ok('book: 1,279 cards over 286 lessons and 70 sessions', n_book == 1279 and sum(len(c['islands']) for c in book) == 286 and sessions == 70, (n_book, sum(len(c['islands']) for c in book), sessions))
    letters = [t['ar'] for t in tiles_of(chapters[0])]
    ok('book: chapter 1 is the alphabet in the book order, with its لا', letters == 'ا ب ت ث ج ح خ د ذ ر ز س ش ص ض ط ظ ع غ ف ق ك ل م ن و ه لا ء ي'.split(), letters)

    # audio: every card is voiced now or is in the voice job
    job = json.load(open(F.JOB, encoding='utf-8'))
    job_keys = {e['key'] for e in job['clips']}
    legacy_slices = set(re.findall(r"^\s+(\w+):\s*\{ src: '", D['src'], re.M))

    def has_source(key, depth=0, future=False):
        if depth > 4:
            return False
        if key in clips or (future and key in job_keys):
            return True
        if key in D['slices']:
            return D['slices'][key]['src'] in clips
        if key in D['alias']:
            return has_source(D['alias'][key], depth + 1, future)
        if key in legacy_slices:
            return True
        if key in D['chains']:
            return all(has_source(p, depth + 1, future) for p in D['chains'][key])
        return False
    never = [t['id'] for _, _, t in tiles if not has_source(t['id'], future=True)]
    ok('audio: every card is voiced today or has its clips in the voice job', not never, never[:6])
    dangling = [k for k, parts in D['chains'].items() if not all(has_source(p, future=True) for p in parts)]
    ok('audio: every slow form built from other clips has all of its parts', not dangling, dangling[:5])
    # meeting a mark: the one-time intro of each chapter that brings a new mark
    marks = D['marks']
    meets = collections.OrderedDict((c['key'], c['meet']) for c in chapters if c.get('meet'))
    ok('marks: the eleven chapters that bring a new mark each have an intro, in the order of the book',
       list(meets) == ['fatha', 'kasra', 'damma', 'madd_alif', 'madd_yaa', 'madd_waw', 'tan_fath', 'tan_kasr', 'tan_damm', 'sukoon', 'shad_fath']
       and meets['shad_fath']['known'] == ['fatha', 'kasra', 'damma', 'madd', 'tanween', 'sukoon', 'shaddah'] and all(m['known'][-1] == m['mark'] for m in meets.values())
       and marks == built_marks, list(meets))
    silent = [k for k, m in meets.items() if len(m['keys']) != len(m['eq']) or not all(has_source(x, future=True) for x in m['keys'])]
    ok('marks: every box of every intro has its sound, in the app or in the voice job', not silent, silent)
    names = {e['key']: e for e in job['clips'] if e.get('style') == 'bk_name'}
    ok('marks: the voice job holds the name of each of the seven marks, once, with a style of its own',
       len(marks) == 7 and set(names) == {m['clip'] for m in marks.values()} and 'bk_name' in job['styles'] and all(e['script'].strip() and e['task'] == 'book' for e in names.values()), sorted(names))
    olds = {k: m.get('old') for k, m in marks.items() if m.get('old')}
    ok('marks: until its name is recorded, fatha, kasra and damma are named by the older "baa, fatha, ba" clips',
       sorted(olds) == ['damma', 'fatha', 'kasra'] and all(v in clips and marks[k]['ar'] in clips[v].get('ttsUsed', '') for k, v in olds.items()) and all(meets[k].get('spell') for k in olds), olds)
    drawn = [k for k, m in list(marks.items()) + list(meets.items()) if not (len(m['g']) == 2 and m['g'][0].startswith(m['g'][1]) and m['g'][0] != m['g'][1])]
    ok('marks: each mark is drawn as a written form with its letter greyed out', not drawn, drawn)
    dup_keys = [k for k, n in collections.Counter(e['key'] for e in job['clips']).items() if n > 1]
    ok('audio: the voice job lists each clip once', not dup_keys, dup_keys[:5])
    tails = [e for e in job['clips'] if e.get('recipe') == 'tail']
    bad_tail = [e['key'] for e in tails if len(e['script'].split('<short pause>')) != e['parts'] + 1]
    ok('audio: every spelled-out script is its pieces followed by the whole word', not bad_tail, bad_tail[:5])
    alias_bad = [k for k, v in D['alias'].items() if not has_source(v)]
    ok('audio: every borrowed older clip exists', not alias_bad, alias_bad[:5])
    quran_unvoiced = [t['id'] for ch, _, t in tiles if 'oldId' in ch and not has_source(t['id'])]
    ok('audio: every Quran-stage card has its clip', not quran_unvoiced, quran_unvoiced[:5])

    # the Quran: every verse card is the mushaf text
    ref = json.load(open(os.path.join(ROOT, 'content', 'mushaf_reference.json'), encoding='utf-8'))['verses']
    surah_no = {'الفاتحة': 1, 'الأنعام': 6, 'الصافات': 37, 'العصر': 103, 'الكوثر': 108, 'الإخلاص': 112, 'الفلق': 113, 'الناس': 114}
    digits = {c: str(i) for i, c in enumerate('٠١٢٣٤٥٦٧٨٩')}

    def mushaf(t):
        # same letters and marks. Folded: stop signs, the dataset's open tanween shape and its space before a silent alif.
        t = re.sub('[' + '\u06d6-\u06dc\u06dd\u06de\u06e9' + ']', '', t).replace('\u0640', '')
        t = re.sub('(\u08f0) (ا|ى)(?= |$)', r'\1\2', t)
        t = t.replace('\u08f0', '\u064b').replace('\u08f1', '\u064c').replace('\u08f2', '\u064d')
        t = t.replace('ى', 'ي').replace('\u06df', '\u0652')   # the dataset dots the final yaa and marks a silent letter with a plain sukoon
        return re.sub(r'\s+', ' ', unicodedata.normalize('NFD', t)).strip()
    verse_cards, verse_bad = 0, []
    for _, _, t in tiles:
        if t.get('ayah') and t.get('surah'):
            name = A.strip_marks(t['surah']).replace('سورة', '').strip()
            where = '%d:%s' % (surah_no.get(name, 0), ''.join(digits[c] for c in t['ayah']))
            verse_cards += 1
            if where not in ref or mushaf(t['ar']) != mushaf(ref[where]):
                verse_bad.append((t['id'], where))
    ok('quran: all %d verse cards match the Madinah mushaf text, after documented normalization' % verse_cards, verse_cards == 32 and not verse_bad, verse_bad[:5])
    c7 = {t['id']: t['ar'] for _, _, t in tiles if t['id'] in ('c7_baa', 'c7_bii', 'c7_buu')}
    ok('quran: the standing vowels are written as the Madinah mushaf writes them', c7 == {'c7_baa': 'بَ\u0670', 'c7_bii': 'بِ\u06e6', 'c7_buu': 'بُ\u06e5'}, c7)
    fixes = [e for e in job['clips'] if e.get('task') == 'fix']
    fix_cards = {t['id']: t['fix'] for _, _, t in tiles if t.get('fix')}
    ok('quran: every correction that waits for a recording has that recording in the voice job', len(fixes) == 25 and all(any(e['key'] == k and e['script'] == f['tts'] for e in fixes) for k, f in fix_cards.items()) and len(fix_cards) == 13, (len(fixes), len(fix_cards)))

    # charts
    chart_bad = [c['id'] for c in D['charts'] if any(i not in by_id for row in c['rows'] for i in row)]
    ok('charts: the alphabet page and the three revision pages point at real cards, six to a row', [c['id'] for c in D['charts']] == ['chart13', 'chart19', 'chart23', 'chart37'] and not chart_bad
       and all(len(r) <= 6 for c in D['charts'] for r in c['rows']) and [sum(len(r) for r in c['rows']) for c in D['charts']] == [30, 58, 87, 87], chart_bad)

    # font
    try:
        from fontTools.ttLib import TTFont
        font = (re.search(r"url\('data:font/woff2;base64,([A-Za-z0-9+/=]+)'\)", D['src']) or [None, ''])[1]
        cmap = TTFont(io.BytesIO(base64.b64decode(font))).getBestCmap()
        used = set(''.join(t['ar'] for _, _, t in tiles) + ''.join(s['t'] for _, _, t in tiles for s in t.get('segs', [])) + ''.join(x for _, _, t in tiles for x in t.get('split', []))
                   + ''.join(c['arTitle'] for c in chapters) + ''.join(isl.get('badge', '') for c in chapters for isl in c['islands']))
        missing = sorted('U+%04X' % ord(ch) for ch in used if ch not in ' 🌙☀️·' and ord(ch) not in cmap and ord(ch) > 0x7f)
        ok('font: the embedded font covers every Arabic character of every card, voiced or not', not missing, missing)
    except ImportError:
        print('SKIP  font coverage (pip install fonttools brotli)')
    return D, chapters, job


def tiles_of(ch):
    return [t for isl in ch['islands'] for t in isl['tiles']]


# ====================================================================================================== browser helpers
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


FIT = """()=>{const vh=innerHeight; const bs=[...document.querySelectorAll('.lesson-stage button, .session-progress *')].filter(b=>b.offsetParent).map(b=>b.getBoundingClientRect());
         return {below: bs.filter(r=>r.bottom>vh+1).length, wide: document.documentElement.scrollWidth - innerWidth, docH: document.documentElement.scrollHeight, vh}}"""


# ====================================================================================================== Part B
async def part_b(p, D):
    srv, url = F.serve(ROOT)
    b = await p.chromium.launch(executable_path=os.getenv('CHROME'), args=['--autoplay-policy=no-user-gesture-required'])
    ctx = await b.new_context(viewport={'width': 390, 'height': 844}, has_touch=True, is_mobile=True)
    pg = await ctx.new_page()
    errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)[:200]))
    pg.on('console', lambda m: errs.append(m.text[:200]) if m.type == 'error' else None)
    await pg.goto(url)
    await pg.wait_for_timeout(900)

    # ---------------------------------------------------------------- 0. spoken guidance (runs first, on a clean profile)
    g = await pg.evaluate("""(async()=>{ const keep = EMBEDDED_CLIPS.guide_home; EMBEDDED_CLIPS.guide_home = EMBEDDED_CLIPS.c1_baa;
      state.guidesHeard = {}; startDailyQuest(); const waited = session === null;
      await new Promise(r=>setTimeout(r, 6000)); const started = session !== null; exitSession();
      startDailyQuest(); const second = session !== null; exitSession(); if (keep) EMBEDDED_CLIPS.guide_home = keep; else delete EMBEDDED_CLIPS.guide_home; return [waited, started, second]; })()""")
    ok('guidance: the first tap plays the spoken line, then the lesson starts', g[0] and g[1], g)
    ok('guidance: it plays once only', g[2])
    await pg.evaluate(MUTE_GUIDES)

    # ---------------------------------------------------------------- 1. the path as it stands today
    d = await pg.evaluate("""()=>{
      const all = CHAPTERS.flatMap(c=>c.islands.flatMap(i=>i.tiles.map(t=>({c:c.id,t}))));
      const set = new Set(all.map(x=>x.t.id)), chOf = Object.fromEntries(all.map(x=>[x.t.id,x.c]));
      return {
        n: all.length, chapters: CHAPTERS.map(c=>({id:c.id,key:c.key,old:c.oldId||0,shown:c.islands.length,total:c.totalIslands,waiting:c.waiting,cards:c.islands.reduce((a,i)=>a+i.tiles.length,0)})),
        badLinks: all.filter(x=>(x.t.d||[]).some(d=>!set.has(d) || chOf[d]!==x.c)).map(x=>x.t.id),
        noLinks: all.filter(x=>!(x.t.d||[]).length).map(x=>x.t.id),
        noClip: all.filter(x=>!getClipMeta(x.t.id)).map(x=>x.t.id),
        items: all.map(x=>({c:x.c, id:x.t.id, ar:x.t.ar})),
        unseen: UNSEEN_TRANSFER_BANK.map(u=>({id:u.id,minCh:u.minCh,maxCh:u.maxCh,ar:u.ar,src:u.srcTile,wi:u.wordIdx,
                 srcWord: (TILES_BY_ID[u.srcTile] && TILES_BY_ID[u.srcTile].words && TILES_BY_ID[u.srcTile].words[u.wordIdx]) ? TILES_BY_ID[u.srcTile].words[u.wordIdx].t : null})),
        oldToNew: OLD_CH_TO_NEW, last: LAST_CH_ID, fatihah: CH_FATIHAH.id, surahs: CH_SURAHS.id,
        grad: MUSHAF_GRADUATION_PASSAGES.map(g=>g.ar), seals: WAX_BADGES.map(s=>s.id), v: state.schemaVersion }}""")
    chs = {c['key']: c for c in d['chapters']}
    Q = lambda old: d['oldToNew'][str(old)]
    ok('path: 34 chapters, the book first and the Quran stage after it', len(d['chapters']) == 34 and d['last'] == 34 and chs['letters']['id'] == 1 and chs['shad_final']['id'] == 18 and Q(6) == 19 and Q(20) == 34 and d['fatihah'] == 33)
    ok('path: chapter 1 and the whole Quran stage are fully shown', chs['letters']['waiting'] == 0 and chs['letters']['cards'] >= 29 and all(c['waiting'] == 0 and c['shown'] > 0 for c in d['chapters'] if c['old']))
    ok('path: shown items all have a clip', not d['noClip'], d['noClip'][:5])
    ok('path: wrong-answer links point at shown items of the same chapter', not d['badLinks'] and not d['noLinks'], (d['badLinks'][:3], d['noLinks'][:3]))
    waiting_chapters = [c for c in d['chapters'] if c['waiting']]
    if waiting_chapters:
        w = waiting_chapters[0]
        r = await pg.evaluate("""(()=>{ const c = getChapter(%d); const keepP = {...state.passed}, keepU = {...state.unlocked}, keepM = JSON.stringify(state.tileMastery);
          c.islands.flatMap(i=>i.tiles).forEach(t=>{ const m=getMastery(t.id); m.score=1; m.cleanFinalHits=2; syncMasteryHits(m); });
          state.unlocked[c.id]=true; state.activeChapterId=c.id; delete state.unlocked[c.id+1]; syncChapterProgression(); render();
          const out = { complete: chapterComplete(c), nextUnlocked: !!state.unlocked[c.id+1], rec: getNextRecommendedTarget(c.id).kind, card: !!document.querySelector('.waiting-card'), gate: !!document.querySelector('.golden-gate-card'),
                        gateBtn: document.getElementById('root').innerHTML.includes("openAdultGate('checkpoint')") };
          openCheckpoint(c.id); out.gateOpened = !!(modal && modal.type === 'checkpoint'); closeModal();
          startDailyQuest(); out.modal = modal && modal.type; out.session = session !== null;
          out.reviewBtn = !!document.querySelector('[data-action="waiting-review"]');
          if (out.reviewBtn) { startReviewOfMastered(); out.review = session ? session.stepType : null; exitSession(); } else closeModal();
          state.passed = keepP; state.unlocked = keepU; state.tileMastery = JSON.parse(keepM); state.activeChapterId = 1; saveState(); render(); return out; })()""" % w['id'])
        ok('waiting: a chapter with lessons still to be voiced is not complete and does not open the next one', not r['complete'] and not r['nextUnlocked'] and r['rec'] == 'waiting', r)
        ok('waiting: its home screen shows the "more lessons are coming" card and no gate', r['card'] and not r['gate'] and not r['gateBtn'] and not r['gateOpened'], r)
        if w['shown']:
            ok('waiting: the daily button explains, and offers a review of mastered cards', r['modal'] == 'waiting' and not r['session'] and r['reviewBtn'] and r['review'] == 'sight', r)
    else:
        print('NOTE  every chapter is fully voiced, so the "waiting" checks are covered by Part C only')

    fx = await pg.evaluate("""({
      mud: TILES_BY_ID.c15_mud.ar, mudVoiced: !!(EMBEDDED_CLIPS.c15_mud && EMBEDDED_CLIPS.c15_mud.ttsUsed === 'الْمُدَّثِّرُ'),
      baaTts: TILES_BY_ID.c7_baa.tts, baaVoiced: !!(EMBEDDED_CLIPS.c7_baa && EMBEDDED_CLIPS.c7_baa.ttsUsed === 'بَا'),
      left: Object.values(TILES_BY_ID).filter(t=>t.fix).length, ik4: TILES_BY_ID.c20_ik4.ar.slice(-2)
    })""")
    mud_ok = (A.strip_marks(fx['mud']) == 'ٱلمدثر') if fx['mudVoiced'] else (A.strip_marks(fx['mud']) == 'مدثر')
    baa_ok = (fx['baaTts'] == 'بَا') if fx['baaVoiced'] else (fx['baaTts'] != 'بَا')
    ok('corrections: card text agrees with whichever recording (old or new) is in place', mud_ok and baa_ok and fx['left'] == 0, fx)
    SH = '\u0651'
    c15 = [x for x in d['items'] if x['c'] == Q(15)]
    ok('content: double-shaddah lesson holds only words with two shaddahs', c15 and all(x['ar'].count(SH) == 2 for x in c15), [x['ar'] for x in c15 if x['ar'].count(SH) != 2])
    c16 = [x for x in d['items'] if x['c'] == Q(16)]
    ok('content: madd-lazim lesson words all carry a madd and a shaddah', c16 and all(('آ' in x['ar'] or 'ٓ' in x['ar']) and SH in x['ar'] for x in c16))
    # unseen words: really unseen, really present in their source verse
    full_items = [{'c': ch['id'], 'ar': t['ar']} for ch, _, t in all_tiles(D['chapters'])]
    plain = lambda t: t.replace('\u06e1', '\u0652')      # the mushaf sukoon and the book's sukoon are the same mark to a reader
    drilled = {}
    for x in full_items:
        drilled.setdefault(plain(x['ar']), []).append(x['c'])
    bad_src = [u['id'] for u in d['unseen'] if u['srcWord'] != u['ar']]
    ok('unseen bank: every word matches the verse word its audio comes from', not bad_src, bad_src)
    not_cold = [u['id'] for u in d['unseen'] if any(c <= Q(u['maxCh']) for c in drilled.get(plain(u['ar']), []))]
    ok('unseen bank: no word is drilled in its own band or earlier', not not_cold, not_cold)
    bands = {}
    for u in d['unseen']:
        bands.setdefault((u['minCh'], u['maxCh']), []).append(u['id'])
    ok('unseen bank: every band has at least five words', all(len(v) >= 5 for v in bands.values()), {k: len(v) for k, v in bands.items()})
    r = await pg.evaluate("[%d,%d,%d,%d].map(c => getUnseenTransferWordsForChapter(c).length)" % (Q(6), Q(12), chs['fatha']['id'], Q(3)))
    ok('unseen bank: uses new book exercises and preserves Quran bands', r == [3, 3, 2, 0], r)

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
    # the alphabet page as a chant
    ch = await pg.evaluate("""(async()=>{ const wait = ms => new Promise(r=>setTimeout(r, ms)); const btn = document.querySelector('[data-action="open-chart"]'); const hadBtn = !!btn;
      openBookChart('chart13'); const cells = [...document.querySelectorAll('.chart-cell')]; const out = { hadBtn, screen, n: cells.length, hasLaa: !!TILES_BY_ID.c1_laa, first: cells[0] && cells[0].textContent.trim(), last: cells[cells.length-1] && cells[cells.length-1].textContent.trim(),
        wide: document.documentElement.scrollWidth - innerWidth, later: chartReady(BOOK_CHARTS.find(c=>c.id==='chart23')) };
      tapChartCell('c1_jeem'); out.tap = chartSpeakingId; playWholeChart(); await wait(250); out.run = [chartRunning, chartSpeakingId];
      await wait(2600); out.moved = chartSpeakingId; playWholeChart(); out.stopped = !chartRunning; backToKhalid(); return out; })()""")
    want_n = 30 if ch['hasLaa'] else 29
    ok('charts: the alphabet page opens from the home screen as printed', ch['hadBtn'] and ch['screen'] == 'chart' and ch['n'] == want_n and ch['first'] == 'ا' and ch['last'] == 'ي' and ch['wide'] <= 0, ch)
    ok('charts: a tap plays one letter; play-all reads the page in order and can be stopped', ch['tap'] == 'c1_jeem' and ch['run'] == [True, 'c1_alif'] and ch['moved'] not in (None, 'c1_alif') and ch['stopped'], ch)

    # ---------------------------------------------------------------- 1b. meeting a mark
    mm = await pg.evaluate("""(async()=>{ const wait = ms => new Promise(r=>setTimeout(r, ms)); const keep = JSON.stringify(state);
      const put = key => { const ch = CH_BY_KEY[key]; state.passed = {}; state.unlocked = {}; CHAPTERS.forEach(c => { if (c.id < ch.id) state.passed[c.id] = true; if (c.id <= ch.id) state.unlocked[c.id] = true; });
        state.activeChapterId = ch.id; state.metMarks = {}; modal = null; session = null; screen = 'map'; render(); return ch; };
      const start = (ch, mode, booster) => startAdaptiveSession(ch.id, booster ? ch.id + '_booster' : ch.islands[0].id, ch.islands[0].tiles, Boolean(booster), mode);
      const out = {}; let ch = put('fatha');
      start(ch, 'daily');
      out.first = { modal: modal && modal.type, session: session !== null, ready: modal && modal.ready, steps: meetSteps(ch, modal.recap).map(s => s.key), recap: modal.recap,
        locked: document.querySelector('[data-action="meet-go"]').disabled, wide: document.documentElement.scrollWidth - innerWidth,
        name: document.querySelector('.meet-name .arabic-display').textContent, hero: [...document.querySelectorAll('.meet-hero .arabic-display')].map(e => e.textContent), boxes: [...document.querySelectorAll('.meet-box')].map(e => e.textContent.trim()) };
      meetGo(); out.early = modal && modal.type;                       // the start button does nothing until the name has been heard
      for (let n = 0; n < 60 && !(modal && modal.ready); n++) await wait(200);
      out.heard = { ready: modal && modal.ready, played: modal && modal.played, open: !document.querySelector('[data-action="meet-go"]').disabled };
      document.querySelector('[data-action="meet-go"]').click();
      out.after = { modal: modal && modal.type, ch: session && session.chId, step: session && session.stepType, met: Object.keys(state.metMarks) };
      exitSession(); start(ch, 'daily'); out.second = { modal: modal && modal.type, session: session !== null }; exitSession();
      // already in kasra and never told about fatha: fatha is named first
      ch = put('kasra'); start(ch, 'daily');
      out.kasra = { recap: modal && modal.recap, steps: modal ? meetSteps(ch, modal.recap).map(s => [s.key, s.chip || '']) : null };
      closeMeet(); out.closed = { modal, session: session !== null, met: Object.keys(state.metMarks) };
      // not for a lesson opened in 'lesson' mode, not for a booster, not in a chapter already passed, not outside the book's mark chapters
      start(ch, 'lesson'); out.lesson = modal === null && session !== null; exitSession();
      start(ch, 'daily', true); out.booster = modal === null && session !== null; exitSession();
      state.passed[ch.id] = true; start(ch, 'daily'); out.passed = modal === null && session !== null; exitSession(); delete state.passed[ch.id];
      out.none = [meetDue(1, false, 'daily'), meetDue(LAST_CH_ID, false, 'daily')];
      // a child who reached the practice chapter after damma before the intros existed gets the damma one, with fatha and kasra named first
      ch = put('vowels_review'); start(ch, 'daily');
      out.late = { of: modal && getChapter(modal.chId).key, recap: modal && modal.recap, session: session !== null };
      for (let n = 0; n < 80 && !(modal && modal.ready); n++) await wait(200);
      meetGo(); out.lateAfter = { modal: modal && modal.type, ch: session && session.chId, met: Object.keys(state.metMarks) }; exitSession();
      // the home screen: a button for the mark of this chapter (or the latest one before it), which opens the intro to look at again
      const label = key => { put(key); const b = document.querySelector('[data-action="meet-mark"]'); return b ? b.getAttribute('aria-label') : null; };
      out.labels = [label('letters'), label('kasra'), label('vowels_review'), label('madd_yaa'), label('q6')];
      put('damma'); document.querySelector('[data-action="meet-mark"]').click();
      out.view = { modal: modal && modal.type, then: modal && modal.then, recap: modal && modal.recap, chips: [...document.querySelectorAll('[data-meet-chip]')].map(e => e.dataset.meetChip) };
      for (let n = 0; n < 60 && !(modal && modal.ready); n++) await wait(200);
      document.querySelector('[data-meet-chip="fatha"]').click(); out.chip = [modal.on && modal.on.chip, document.querySelector('[data-meet-chip="fatha"]').classList.contains('is-on')];
      await wait(150); document.querySelector('[data-meet-box="1"]').click(); out.box = modal.on && modal.on.box;
      document.querySelector('[data-action="meet-go"]').click(); out.viewClosed = { modal, screen, met: Object.keys(state.metMarks) };
      Object.keys(state).forEach(k => delete state[k]); Object.assign(state, JSON.parse(keep)); modal = null; session = null; screen = 'map'; saveState(); render();
      return out; })()""")
    name_in = 'nm_fatha' in D['clips']
    want_first = ['nm_fatha', 'c1_baa', 'nm_fatha', 'p14a_02'] if name_in else ['c4_ba']
    f = mm['first']
    ok('marks: the first lesson of the fatha chapter stops once to show the mark and say its name',
       f['modal'] == 'meet' and not f['session'] and f['steps'] == want_first and f['recap'] == [] and f['name'] == 'فَتْحَة' and f['hero'] == ['بَ', 'ب'] and f['boxes'] == ['ب', 'بَ'] and f['wide'] <= 0, f)
    ok('marks: the lesson cannot be started before the name has been heard, and starts right after',
       f['locked'] and mm['early'] == 'meet' and mm['heard']['ready'] and mm['heard']['open'] and mm['heard']['played'] == want_first
       and mm['after'] == {'modal': None, 'ch': chs['fatha']['id'], 'step': 'teach', 'met': ['fatha']}, (f['locked'], mm['early'], mm['heard'], mm['after']))
    ok('marks: the intro is shown once', mm['second'] == {'modal': None, 'session': True}, mm['second'])
    ok('marks: a child already past fatha who was never told its name hears it first, then the new mark',
       mm['kasra']['recap'] == ['fatha'] and mm['kasra']['steps'] and mm['kasra']['steps'][0][1] == 'fatha' and mm['kasra']['steps'][0][0] in ('nm_fatha', 'c4_ba')
       and mm['closed'] == {'modal': None, 'session': False, 'met': []}, (mm['kasra'], mm['closed']))
    ok('marks: no intro for a lesson opened by hand in lesson mode, a booster, a passed chapter, the letters or the Quran stage',
       mm['lesson'] and mm['booster'] and mm['passed'] and mm['none'] == [None, None], (mm['lesson'], mm['booster'], mm['passed'], mm['none']))
    ok('marks: a child who got past the marks before the intros existed is told their names before the next lesson',
       mm['late'] == {'of': 'damma', 'recap': ['fatha', 'kasra'], 'session': False}
       and mm['lateAfter'] == {'modal': None, 'ch': chs['vowels_review']['id'], 'met': ['fatha', 'kasra', 'damma']}, (mm['late'], mm['lateAfter']))
    ok('marks: the home screen has a button for the mark of the chapter, or the latest one before it',
       mm['labels'] == [None, 'Meet the mark: Kasra', 'Meet the mark: Damma', 'Meet the mark: Madd', None], mm['labels'])
    ok('marks: opened from the home screen it can be looked at and tapped, and changes nothing',
       mm['view']['modal'] == 'meet' and mm['view']['then'] is None and mm['view']['recap'] == [] and mm['view']['chips'] == ['fatha', 'kasra', 'damma']
       and mm['chip'] == ['fatha', True] and mm['box'] == 1 and mm['viewClosed'] == {'modal': None, 'screen': 'map', 'met': []}, (mm['view'], mm['chip'], mm['box'], mm['viewClosed']))

    # ---------------------------------------------------------------- 2. safety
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
    t = await pg.evaluate("""(()=>{ selectChapter(%d); const stones=[...document.querySelectorAll('.stepping-stone')]; return {isTest: !!state.isTest, ch: state.activeChapterId, open: stones.length>0 && stones.every(b=>!b.disabled),
          allUnlocked: CHAPTERS.every(c=>state.unlocked[c.id]),
          listed: (openProfileSwitcher(true), document.querySelector('.sheet').innerText.includes('Test')), inBackup: buildBackupText().includes('baba_test')} })()""" % Q(12))
    await pg.evaluate("closeModal()")
    ok('test mode: every chapter and lesson is open', t['isTest'] and t['ch'] == Q(12) and t['open'] and t['allUnlocked'], t)
    ok('test mode: the practice profile is never listed or backed up', not t['listed'] and not t['inBackup'], t)
    await pg.evaluate("launchIsland(%d,'c12_1','lesson')" % Q(12)); await pg.wait_for_timeout(500)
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
    await pg.evaluate("state.activeChapterId=CH_SURAHS.id; state.unlocked[CH_SURAHS.id]=true; render()"); await pg.wait_for_timeout(150)
    ok('gate: the graduation exam opens through the grown-up check', await pg.evaluate("document.getElementById('root').innerHTML.includes(\"openAdultGate('graduation')\") && !document.getElementById('root').innerHTML.includes('onclick=\"openGraduationExam()\"')"))
    await pg.evaluate("delete state.unlocked[CH_SURAHS.id]; state.activeChapterId=1; render()")
    # voice key lives apart from profiles
    await pg.evaluate("updateRerecordKey('TEST-KEY-1234567890', false)")
    k = await pg.evaluate("({inStore: JSON.stringify(profileStore).includes('TEST-KEY'), inLs: localStorage.getItem('noor_illuminator_profiles_v7').includes('TEST-KEY'), sep: localStorage.getItem('alif_google_tts_key'), backup: buildBackupText().includes('TEST-KEY')})")
    ok('key: the Google voice key is stored apart from child profiles', (not k['inStore']) and (not k['inLs']) and k['sep'] == 'TEST-KEY-1234567890')
    ok('key: the key is never inside a backup', not k['backup'])
    await pg.evaluate("updateRerecordKey('', false)")

    # ---------------------------------------------------------------- 3. learning rules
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
        out = await pg.evaluate("({stage: modal.stage, passed: !!state.passed[%d], next: !!state.unlocked[%d]})" % (ch, ch + 1))
        await pg.evaluate("closeModal()")
        return disabled, out, shown
    g6 = Q(6)
    dis, o, s1 = await run_gate(g6, None)
    ok('chapter gate: cannot be completed while unseen words are unmarked', dis and o['stage'] == 'eval' and not o['passed'])
    dis, o, s2 = await run_gate(g6, "i===0?'flag':'pass'")
    ok('chapter gate: one missed unseen word blocks the pass', o['stage'] == 'booster' and not o['passed'])
    ok('chapter gate: a repeat gate brings in new unseen words', set(s1).isdisjoint(s2) and len(s2) > 0, [s1, s2])
    dis, o, _ = await run_gate(g6, "'pass'")
    ok('chapter gate: all read correctly passes and opens the next chapter', o['stage'] == 'ceremony' and o['passed'] and o['next'])
    dis, o, _ = await run_gate(g6, "'pass'", 3)
    ok('chapter gate: three flagged cards still fail', o['stage'] == 'booster')
    dis, o, _ = await run_gate(1, "'pass'")
    ok('chapter gate: the letters gate passes and opens the first vowel chapter of the book', o['stage'] == 'ceremony' and o['passed'] and o['next'])
    log = await pg.evaluate("(state.gateLog || []).map(g => [g.ch, g.n, g.read, g.ok, g.at.length])")
    ok('reading record: every finished gate is written down with its date and mark', [x[3] for x in log] == [False, True, False, True] and log[1][1] == log[1][2] and log[0][2] == log[0][1] - 1 and log[3][0] == 1 and all(x[4] == 10 for x in log), log)
    await pg.evaluate("delete state.passed[1]; delete state.unlocked[2]; delete state.passed[%d]; delete state.boosters[%d]; delete state.unlocked[%d]; saveState()" % (g6, g6, g6 + 1))
    # self-ticks are queued for the parent
    r = await pg.evaluate("""(()=>{const C=%d; const ts=getChapter(C).islands.flatMap(i=>i.tiles); ts.forEach(t=>{getMastery(t.id).selfTicked=false}); const pick=ts.slice(-2); pick.forEach(t=>{getMastery(t.id).selfTicked=true});
      delete state.passed[C]; openCheckpoint(C); const inGate=pick.every(t=>modal.tiles.some(x=>x.id===t.id)); const tag=document.querySelector('.sheet').innerText.includes('self-checked');
      modal.tiles.forEach(t=>markCp(t.id,'pass')); modal.unseenTiles.forEach(u=>markUnseenCp(u.id,'pass')); submitCheckpoint(); const cleared=pick.every(t=>!getMastery(t.id).selfTicked); closeModal();
      delete state.passed[C]; delete state.unlocked[C+1]; saveState(); return [inGate, tag, cleared]})()""" % g6)
    ok('self-ticks: self-checked items are put in front of the parent at the gate', r[0] and r[1], r)
    ok('self-ticks: cleared once the parent has heard them', r[2])
    r = await pg.evaluate("""(()=>{const keep={p:{...state.passed}, g:state.graduatedMushaf, b:{...state.earnedBadges}}; CHAPTERS.forEach(c=>state.passed[c.id]=true); state.graduatedMushaf=true; state.earnedBadges={}; let n=0; while(checkAndAwardBadges(false) && n<60) n++;
      const got=Object.keys(state.earnedBadges); state.passed=keep.p; state.graduatedMushaf=keep.g; state.earnedBadges=keep.b; modal=null; saveState(); return got})()""")
    need = {'letter_scribe', 'shape_shifter', 'vowel_singer', 'madd_reader', 'tanween_reader', 'sukoon_reader', 'shaddah_reader', 'qaida_complete',
            'first_word', 'wave_rider', 'bounce_magnet', 'twin_splitter', 'fatihah_illuminator', 'sun_moon_reader', 'long_wave_holder', 'tajweed_dome', 'word_bridge', 'five_surahs', 'mushaf_graduate'}
    ok('seals: every unit of the book, every Quran-stage milestone and graduation award a seal', need <= set(r), sorted(need - set(r)))

    # ---------------------------------------------------------------- 4. screens fit
    meet_bad = []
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
            m = await p2.evaluate(FIT)
            if m['below'] or m['docH'] > m['vh'] + 1:
                bad.append((name, m))
        await p2.evaluate("exitSession(); CHAPTERS.forEach(c=>state.unlocked[c.id]=true); launchIsland(%d,'c6_1','lesson')" % g6); await p2.wait_for_timeout(2300)
        for name, js in (('word teach', None), ('decode', "launchSilentDecoder(session.tiles[0])"), ('build', "launchBuilderRound(session.tiles[0])")):
            if js:
                await p2.evaluate(js); await p2.wait_for_timeout(500)
            m = await p2.evaluate(FIT)
            if m['below'] or m['docH'] > m['vh'] + 1:
                bad.append((name, m))
        ok('fit: every lesson step fits a %dx%d screen without scrolling' % (w, h), not bad, bad)
        for key in ('fatha', 'tan_kasr', 'shad_fath'):     # the shortest intro, one with a mark below the line, and the longest
            await p2.evaluate("exitSession(); showMeet(CH_BY_KEY.%s.id, null)" % key); await p2.wait_for_timeout(350)
            m = await p2.evaluate("""(()=>{ const r = q => { const e = document.querySelector(q).getBoundingClientRect(); return [Math.round(e.top), Math.round(e.bottom)]; };
              return { wide: document.documentElement.scrollWidth - innerWidth, vh: innerHeight, sheet: r('.meet-sheet'), go: r('[data-action="meet-go"]'), hero: r('.meet-hero') }; })()""")
            if m['wide'] > 0 or m['sheet'][0] < 0 or m['sheet'][1] > m['vh'] or m['go'][0] < m['sheet'][0] or m['go'][1] > m['sheet'][1] or m['hero'][0] < m['sheet'][0]:
                meet_bad.append((w, h, key, m))
            await p2.evaluate("closeMeet()")
        await c2.close()
    ok('fit: the mark intro fits the three screen sizes and always keeps its start button in view', not meet_bad, meet_bad[:2])

    # ---------------------------------------------------------------- 5. progress from before the book
    r = await pg.evaluate("""(()=>{
      const mk = (passed, unlocked, active) => { const s = makeEmptyChildState('Old','🌿','Baba'); s.schemaVersion = 7; s.passed = passed; s.unlocked = unlocked; s.activeChapterId = active; s.verifierChapterId = active;
        s.tileMastery = { c1_baa: {score:1,cleanFinalHits:2,hits:4}, c4_ba: {score:0.8,cleanFinalHits:1,hits:3}, c6_kataba: {score:1,cleanFinalHits:2,hits:4} }; s.boosters = {7:['c7_baa']}; return migrateChildState(JSON.parse(JSON.stringify(s))); };
      const a = mk({}, {1:true}, 1), b = mk({1:true,2:true,4:true,5:true,6:true,7:true}, {1:true,2:true,3:true,4:true,5:true,6:true,7:true,8:true}, 8), c = mk({1:true}, {1:true,2:true}, 2);
      const fatha = CH_BY_KEY.fatha.id, cell = Object.keys(MASTERY_CARRY).find(k => MASTERY_CARRY[k] === 'c4_ba');
      return { a: [a.schemaVersion, a.activeChapterId, Object.keys(a.unlocked).join()], aKept: a.tileMastery.c1_baa.score,
               b: { v: b.schemaVersion, passed: Object.keys(b.passed).map(Number).sort((x,y)=>x-y), active: b.activeChapterId, unl8: !!b.unlocked[OLD_CH_TO_NEW[8]], unl3: !!b.unlocked[OLD_CH_TO_NEW[3]], book: !!b.unlocked[fatha], boosters: Object.keys(b.boosters).map(Number),
                    carried: cell && b.tileMastery[cell] && b.tileMastery[cell].score, word: b.tileMastery.c6_kataba.score },
               c: [c.activeChapterId, !!c.unlocked[fatha]], fatha, q: [OLD_CH_TO_NEW[6], OLD_CH_TO_NEW[7], OLD_CH_TO_NEW[8]] }; })()""")
    ok("migration: a child on chapter 1 stays on chapter 1 with every letter's progress", r['a'] == [8, 1, '1'] and r['aKept'] == 1, r['a'])
    ok('migration: Quran-stage progress moves to the new chapter numbers', r['b']['v'] == 8 and r['b']['passed'] == [1, r['q'][0], r['q'][1]] and r['b']['active'] == r['q'][2] and r['b']['unl8'] and r['b']['unl3'] and r['b']['boosters'] == [r['q'][1]] and r['b']['word'] == 1, r['b'])
    ok('migration: the first vowel chapter of the book is open after the letters, and old sound cards keep their progress', r['b']['book'] and r['c'] == [r['fatha'], True] and r['b']['carried'] == 0.8, (r['b'], r['c']))
    r = await pg.evaluate("""(async()=>{ const raw = localStorage.getItem('noor_illuminator_profiles_v7'); const old = JSON.parse(raw); Object.values(old.profiles).forEach(p=>{p.schemaVersion=7;});
      localStorage.removeItem('alif_pre_book_copy'); localStorage.setItem('noor_illuminator_profiles_v7', JSON.stringify(old)); return true; })()""")
    await pg.reload(); await pg.wait_for_timeout(800)
    r = await pg.evaluate("({copy: !!localStorage.getItem('alif_pre_book_copy'), v: state.schemaVersion, name: state.profileName})")
    ok('migration: the progress as it was before the book is kept once as a safety copy', r['copy'] and r['v'] == 8, r)
    await pg.evaluate(MUTE_GUIDES)

    # ---------------------------------------------------------------- 6. backup, install, audio
    await gate_through(pg, 'verifier')
    txt = await pg.evaluate("document.querySelector('#parent-summary').innerText")
    ok('parent console: opens with a summary of where the child stands', 'Chapters passed' in txt and 'Next:' in txt)
    rec = await pg.evaluate("document.querySelector('#parent-record').innerText")
    ok('parent console: shows the book session reached and the reading record', 'Book session' in txt and '/ 70' in txt and 'Book lessons done' in txt and '/ 10' in rec, (txt[:200], rec[:200]))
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
    r = await pg.evaluate("""(()=>{ const old = JSON.parse(buildBackupText()); const p = Object.values(old.profileStore.profiles)[0]; p.schemaVersion = 7; p.passed = {1:true,6:true}; p.unlocked = {1:true,6:true,7:true}; p.activeChapterId = 7;
      offerRestore(JSON.stringify(old)); confirmRestore(); const out = [state.schemaVersion, state.activeChapterId, Object.keys(state.passed).map(Number).sort((a,b)=>a-b)];
      state.passed = {}; state.unlocked = {1:true}; state.activeChapterId = 1; saveState(); return out; })()""")
    ok('backup: a backup made before the book restores onto the new path', r == [8, Q(7), [1, Q(6)]], r)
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
    spread = 20 * math.log10(max(effs) / min(effs))
    ok('audio: clips are leveled to within 3 dB of each other at playback', spread <= 3.0, '%.1f dB' % spread)
    ok('audio: leveling never pushes a clip into clipping', all(v['peak'] <= 0.9 for v in lv.values()))
    # a grid cell voiced by an older clip (not yet replaced by its own recording) plays that older clip
    al = await pg.evaluate("""(async()=>{ const id = Object.keys(CLIP_ALIAS).find(k => !EMBEDDED_CLIPS[k]); if (!id) return null; const a = await decodeKeyToEntry(getCtx(), id), b = await decodeKeyToEntry(getCtx(), CLIP_ALIAS[id]); return [id, a && a.durMs, b && b.durMs]; })()""")
    ok('audio: a grid cell voiced by an older clip plays that clip', al is None or (al[1] and al[1] == al[2]), al)
    ok('no page errors during the whole run', not errs, errs[:3])
    await b.close()
    srv.shutdown()
    return d


# ====================================================================================================== Part C
async def part_c(p, D):
    tmp = tempfile.mkdtemp(prefix='alif-voiced-')
    F.voiced_copy(tmp)
    srv, url = F.serve(tmp)
    b = await p.chromium.launch(executable_path=os.getenv('CHROME'), args=['--autoplay-policy=no-user-gesture-required'])
    ctx = await b.new_context(viewport={'width': 390, 'height': 844}, has_touch=True, is_mobile=True)
    pg = await ctx.new_page()
    errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)[:200]))
    pg.on('console', lambda m: errs.append(m.text[:200]) if m.type == 'error' else None)
    await pg.goto(url)
    await pg.wait_for_timeout(1200)
    await pg.evaluate(MUTE_GUIDES)
    d = await pg.evaluate("""()=>({ chapters: CHAPTERS.map(c=>({id:c.id,key:c.key,shown:c.islands.length,total:c.totalIslands,waiting:c.waiting,complete:chapterComplete(c),cards:c.islands.reduce((a,i)=>a+i.tiles.length,0)})),
        noClip: Object.values(TILES_BY_ID).filter(t=>!getClipMeta(t.id)).map(t=>t.id), n: Object.keys(TILES_BY_ID).length, laa: !!TILES_BY_ID.c1_laa,
        charts: BOOK_CHARTS.map(c=>c.rows.flat().every(id=>TILES_BY_ID[id] && getClipMeta(id))) })""")
    ok('all voiced: every chapter is complete and every lesson is shown', all(c['complete'] and c['waiting'] == 0 for c in d['chapters']), [c for c in d['chapters'] if not c['complete']][:3])
    ok('all voiced: all 1,409 cards have a playable clip, the book\'s لا included', d['n'] == 1409 and not d['noClip'] and d['laa'], (d['n'], d['noClip'][:4]))
    ok('all voiced: every cell of the four charts can be played', len(d['charts']) == 4 and all(d['charts']), d['charts'])
    chs = {c['key']: c for c in d['chapters']}
    fx = await pg.evaluate("({mud: TILES_BY_ID.c15_mud.ar, muz: TILES_BY_ID.c15_muz.ar, badge: getIslandById('c15_1').badge, baa: [TILES_BY_ID.c7_baa.tts, TILES_BY_ID.c7_baa.darj], ab: [TILES_BY_ID.c10_ab.tts, TILES_BY_ID.c10_ab.darj], segs: TILES_BY_ID.c15_mud.segs.length})")
    ok('corrections: once the new recordings are in, the two words gain their al- and the sound cards stop spelling by letter names',
       A.strip_marks(fx['mud']) == 'ٱلمدثر' and A.strip_marks(fx['muz']) == 'ٱلمزمل' and 'ٱل' in fx['badge'] and fx['baa'][0] == fx['baa'][1] and fx['ab'][0] == fx['ab'][1] and fx['segs'] == 4, fx)
    mk = await pg.evaluate("({ fatha: meetSteps(CH_BY_KEY.fatha, []).map(s=>s.key), madd: meetSteps(CH_BY_KEY.madd_alif, []).map(s=>s.key), sukoon: meetSteps(CH_BY_KEY.sukoon, ['fatha', 'tanween']).map(s=>s.key), names: Object.keys(MARKS).map(markNameKey) })")
    ok('all voiced: an intro says the name of the mark by itself, then the example; fatha is spelled out once as "baa, fatha, ba"',
       mk['fatha'] == ['nm_fatha', 'c1_baa', 'nm_fatha', 'p14a_02'] and mk['madd'] == ['nm_madd', 'p14a_02', 'p24a_02__darj'] and mk['sukoon'] == ['nm_fatha', 'nm_tanween', 'nm_sukoon', 'p39a_15']
       and mk['names'] == ['nm_fatha', 'nm_kasra', 'nm_damma', 'nm_madd', 'nm_tanween', 'nm_sukoon', 'nm_shaddah'], mk)
    # the path opens chapter by chapter
    r = await pg.evaluate("""(()=>{ const out = []; state.passed = {}; state.unlocked = {1:true}; state.tileMastery = {};
      for (const c of CHAPTERS) { c.islands.flatMap(i=>i.tiles).forEach(t=>{ const m=getMastery(t.id); m.score=1; m.cleanFinalHits=2; syncMasteryHits(m); }); syncChapterProgression(); out.push(!!state.unlocked[Math.min(LAST_CH_ID, c.id+1)]); }
      const rec = getNextRecommendedTarget(LAST_CH_ID).kind; state.passed = {}; state.unlocked = {1:true}; state.tileMastery = {}; saveState(); return [out.every(Boolean), rec]; })()""")
    ok('all voiced: mastering each chapter opens the next, to the end of the Quran stage', r == [True, 'mushaf_done'], r)

    # audio of each kind of card
    au = await pg.evaluate("""(async()=>{ const ctx = getCtx(), dur = async k => { const e = await decodeKeyToEntry(ctx, k); return e ? e.durMs : null; };
      const chainWant = async parts => { const ds = await Promise.all(parts.map(dur)); return ds.reduce((a, b) => a + b, 0) + Math.max(0, parts.length - 2) * CHAIN_GAP_MS + CHAIN_WORD_GAP_MS; };
      const one = await dur('c1_baa'), out = { one };
      const word = TILES_BY_ID.p15a_01, wm = getClipMeta(word.id);
      out.word = { parts: wm.chainOf, d: await dur(word.id), want: await chainWant(wm.chainOf), darj: await dur(word.id + '__darj'), quiz: quizAudioKey(word.id) };
      const madd = TILES_BY_ID.p24a_02, mm = getClipMeta(madd.id); out.madd = { parts: mm.chainOf, d: await dur(madd.id), want: await chainWant(mm.chainOf), quiz: quizAudioKey(madd.id) };
      const tan = TILES_BY_ID.p30a_02; out.tan = { parts: getClipMeta(tan.id).chainOf, quiz: quizAudioKey(tan.id) };
      const spelled = TILES_BY_ID.p39b_01, sm = getClipMeta(spelled.id + '__darj'); out.spelled = { own: !!EMBEDDED_CLIPS[spelled.id], slice: sm && sm.sliceOf, d: await dur(spelled.id + '__darj') };
      const line = TILES_BY_ID.p29b_01; out.line = { clip: !!getClipMeta(line.id), darj: !!getClipMeta(line.id + '__darj'), verse: isVerseTile(line) };
      const deep = TILES_BY_ID.p27b_11, dm = getClipMeta(deep.id); out.deep = { parts: dm.chainOf.length, d: await dur(deep.id), want: await chainWant(dm.chainOf) };
      return out; })()""")
    ok('audio: a word is spelled out with the grid sounds, then said whole after a longer pause', au['word']['parts'] == ['p14a_08', 'p14a_01', 'p14a_02', 'p15a_01__darj'] and abs(au['word']['d'] - au['word']['want']) <= 40 and au['word']['quiz'] == 'p15a_01__darj', au['word'])
    ok('audio: a long-vowel cell says the short sound first, then the long one; quizzes use the long one alone', au['madd']['parts'] == ['p14a_02', 'p24a_02__darj'] and abs(au['madd']['d'] - au['madd']['want']) <= 40 and au['madd']['quiz'] == 'p24a_02__darj', au['madd'])
    ok('audio: a tanween cell is taught as the book does (بَ then بَنْ)', au['tan']['parts'] == ['p14a_02', 'p30a_02__darj'] and au['tan']['quiz'] == 'p30a_02__darj', au['tan'])
    ok('audio: a word with sukoon is one spelled-out recording, and its whole word is cut from the end', au['spelled']['own'] and au['spelled']['slice'] == 'p39b_01' and au['spelled']['d'] > 0, au['spelled'])
    ok('audio: a line has one clear reading', au['line']['clip'] and not au['line']['darj'] and au['line']['verse'], au['line'])
    ok('audio: a four-piece word chains five clips, long-vowel pieces included', au['deep']['parts'] == 5 and abs(au['deep']['d'] - au['deep']['want']) <= 40, au['deep'])

    # quiz boards: like against like, no sound-alikes
    q = await pg.evaluate("""(()=>{ CHAPTERS.forEach(c=>state.unlocked[c.id]=true); const bad = [], sizes = {};
      const cases = [['fatha','p14a_29'],['fatha','p14a_01'],['fatha','p15a_03'],['kasra','p17a_28'],['vowels_review','p22a_05'],['madd_waw','p29b_02'],['madd_waw','p29a_03'],['tan_kasr','p32a_01'],['tan_damm','p35b_04'],['madd_leen','p42a_10'],['shad_final','p52a_02'],['shad_final','p51a_03'],['shad_final','p53a_04'],['shad_final','p50b_20']];
      for (const [key, tid] of cases) { const c = CH_BY_KEY[key], t = TILES_BY_ID[tid], isl = c.islands.find(i=>i.tiles.includes(t));
        for (let n = 0; n < 6; n++) { startAdaptiveSession(c.id, isl.id, isl.tiles, false, 'lesson'); session.unlockedCount = isl.tiles.length; const ch = makeShuffledChoices(t, null), tw = makeTwinChoices(t);
          sizes[tid] = ch.length;
          if (!ch.some(x=>x.id===t.id) || ch.length < 3) bad.push([tid,'size',ch.map(x=>x.ar)]);
          if (ch.some(x=>x.id!==t.id && (x.ar===t.ar || soundKey(x)===soundKey(t)))) bad.push([tid,'sound-alike',ch.map(x=>x.ar)]);
          if (ch.some(x=>x.k && t.k && x.k!==t.k)) bad.push([tid,'kind',ch.map(x=>x.k)]);
          if (!isVerseTile(t) && (tw.length !== 3 || tw.some(x=>x.id!==t.id && (x.ar===t.ar || soundKey(x)===soundKey(t))))) bad.push([tid,'twin',tw.map(x=>x.ar)]);
          exitSession(); } }
      return { bad: bad.slice(0,4), sizes }; })()""")
    ok('quiz: boards hold the same kind of card, three or four of them, and never two that sound the same', not q['bad'], q['bad'])

    # every chapter of the book: home screen, book page and the first lesson of each kind open without error
    walk = await pg.evaluate("""(async()=>{ const out = { bad: [], kinds: {} }, wait = ms => new Promise(r=>setTimeout(r, ms));
      for (const c of CHAPTERS) { state.activeChapterId = c.id; screen = 'map'; render();
        const stones = document.querySelectorAll('.stepping-stone').length; if (stones !== c.islands.length) out.bad.push([c.id,'stones',stones]);
        if (document.querySelector('.waiting-card')) out.bad.push([c.id,'waiting card']);
        if (document.documentElement.scrollWidth > innerWidth + 1) out.bad.push([c.id,'home too wide', document.documentElement.scrollWidth]);
        openChapterBook(c.id); if (screen !== 'book' || document.querySelectorAll('.book-cell').length !== c.islands.reduce((a,i)=>a+i.tiles.length,0)) out.bad.push([c.id,'book page']);
        if (document.documentElement.scrollWidth > innerWidth + 1) out.bad.push([c.id,'book page too wide', document.documentElement.scrollWidth]);
        backToKhalid(); }
      return out; })()""")
    ok('book: every chapter draws its home path and its book page, none wider than the screen', not walk['bad'], walk['bad'][:5])
    # This layout sweep opens later lessons directly. Use the existing adult test profile.
    await pg.evaluate("state.isTest=true")
    lessons = [('fatha', 'i14a_1', 'grid cells'), ('fatha', 'i15a_1', 'words'), ('vowels_review', 'i22a_1', 'two-word sentences'), ('madd_alif', 'i24a_1', 'long-vowel cells'), ('madd_waw', 'i29b_1', 'lines'),
               ('tan_fath', 'i30a_1', 'tanween cells'), ('sukoon', 'i38a_1', 'sukoon cells'), ('sukoon', 'i39b_1', 'sukoon words'), ('madd_leen', 'i41a_1', 'long and soft words'),
               ('sukoon_review', 'i43a_1', 'passage lines'), ('shad_fath', 'i45a_1', 'shaddah cells'), ('shad_kasr', 'i48b_1', 'sun-letter words'), ('shad_final', 'i50b_1', 'shaddah with tanween'), ('shad_final', 'i52a_1', 'closing verses')]
    bad = []
    for (w, h) in ((320, 568), (390, 844)):
        await pg.set_viewport_size({'width': w, 'height': h})
        for key, isl, label in lessons:
            await pg.evaluate("exitSession && session && exitSession()")
            await pg.evaluate("launchIsland(CH_BY_KEY.%s.id,'%s','lesson')" % (key, isl)); await pg.wait_for_timeout(350)
            st = await pg.evaluate("session && session.stepType")
            if st != 'teach':
                bad.append((label, 'did not open', st)); continue
            steps = [('teach', None), ('quiz', "launchQuizRound(session.tiles[0],'quiz',false,null)"), ('readrow', "launchReadRow()"), ('sight', "launchSightDeck(session.tiles)")]
            has_build = await pg.evaluate("(()=>{const t=session.tiles[0]; return (t.segs && t.segs.length>=2 && t.segs.length<=4 && !isVerseTile(t)) || (isVerseTile(t) && t.words && t.words.length>=2)})()")
            if has_build:
                steps.append(('build', "launchBuilderRound(session.tiles[0])"))
            if await pg.evaluate("(()=>{const t=session.tiles[0]; return !isVerseTile(t) && t.segs && t.segs.length>=2})()"):
                steps.append(('decode', "launchSilentDecoder(session.tiles[0])"))
            for name, js in steps:
                if js:
                    await pg.evaluate(js); await pg.wait_for_timeout(1300 if name == 'quiz' else 300)
                    if name == 'quiz':
                        await pg.evaluate("unveilQuizBoardInPlace && session && unveilQuizBoardInPlace(session.roundSeq)"); await pg.wait_for_timeout(250)
                m = await pg.evaluate(FIT)
                if m['below'] or m['docH'] > m['vh'] + 1 or m['wide'] > 1:
                    bad.append(('%dx%d' % (w, h), label, name, m))
    await pg.evaluate("session && exitSession()")
    await pg.set_viewport_size({'width': 390, 'height': 844})
    ok('book: a lesson of every kind opens, and each step fits small and tall phones', not bad, bad[:4])

    # teach card of a spelled-out word: plays once (the slow form already ends with the word), pieces light up in turn
    r = await pg.evaluate("""(async()=>{ launchIsland(CH_BY_KEY.fatha.id,'i15a_1','lesson'); const t = session.activeTile; let plays = []; const real = playClip;
      window.__keys = []; const wait = ms => new Promise(r=>setTimeout(r, ms)); await wait(200);
      const meta = getClipMeta(t.id); await wait(meta.durMs + 900);
      const state1 = session.teachState, heard = session.heardCard; exitSession(); return { tw: t.tw, state1, heard, dur: meta.durMs }; })()""")
    ok('book: after the slow form of a word the card moves on to the check, with no second play', r['tw'] == 1 and r['heard'] and r['state1'] == 'twin_check', r)

    await pg.evaluate("state.isTest=false")
    # Book gates have a short protected application section.
    g = await pg.evaluate("""(()=>{ const out = {}; for (const key of ['fatha','madd_leen','shad_final','vowels_review','sukoon_review']) { const c = CH_BY_KEY[key]; openCheckpoint(c.id); out[key] = modal ? [modal.tiles.length, modal.unseenTiles.length, new Set(modal.tiles.map(t=>t.islandId)).size] : null; closeModal(); }
      return out; })()""")
    ok('gate: a long book chapter is tested on at most 14 cards spread over its lessons, with two fresh applications', all(v and 8 <= v[0] <= 14 and v[1] == 2 and v[2] >= 6 for v in g.values()), g)
    r = await pg.evaluate("""(()=>{ const c = CH_BY_KEY.fatha; openCheckpoint(c.id); modal.tiles.forEach(t=>markCp(t.id,'pass')); modal.unseenTiles.forEach(t=>markUnseenCp(t.id,'pass')); submitCheckpoint(); const o = [modal.stage, !!state.passed[c.id], !!state.unlocked[c.id+1]]; closeModal(); delete state.passed[c.id]; saveState(); return o; })()""")
    ok('gate: passing a book chapter opens the next book chapter', r == ['ceremony', True, True], r)
    pl = await pg.evaluate("PLACEMENT_ANCHORS.map(a=>[a.chId, !!TILES_BY_ID[a.tileId]])")
    ok('placement: the quick check has a voiced card for each stretch of the path', len(pl) == 10 and all(x[1] for x in pl) and [x[0] for x in pl] == sorted(x[0] for x in pl), pl)
    ok('no page errors in the fully voiced copy', not errs, errs[:3])
    await b.close()
    srv.shutdown()


def coverage(D, d):
    chapters = D['chapters']
    print('\nCOVERAGE')
    shown = {c['id']: c for c in d['chapters']}
    total = sum(len(tiles_of(c)) for c in chapters)
    live = sum(c['cards'] for c in d['chapters'])
    print('  cards in the app: %d written, %d voiced and shown today' % (total, live))
    print('  lessons shown / written, by chapter:')
    for c in chapters:
        s = shown[c['id']]
        print('    %2d  %-48s %3d / %-3d %s' % (c['id'], c['enTitle'][:48], s['shown'], s['total'], '' if not s['waiting'] else '(waiting for voice clips)'))


async def main():
    from playwright.async_api import async_playwright
    D, chapters, job = part_a()
    async with async_playwright() as p:
        d = await part_b(p, D)
        await part_c(p, D)
    coverage(D, d)
    failed = [n for good, n in RESULTS if not good]
    print('\n%d passed, %d failed' % (len(RESULTS) - len(failed), len(failed)))
    sys.exit(1 if failed else 0)


if __name__ == '__main__':
    asyncio.run(main())
