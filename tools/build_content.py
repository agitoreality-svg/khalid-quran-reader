#!/usr/bin/env python3
"""Builds the new lesson content for Alif to Ayah (panel fixes 1-5, 7, 8, 10, 11, 20).

Writes two things:
  1. PENDING_CONTENT inside index.html: new lesson items that stay hidden until their voice clip exists.
  2. audio-job/job.json: every clip the Google voice has to make or redo, with its exact script.

Run:  python3 tools/build_content.py        (safe to re-run; it replaces its own block)
"""
import json, os, re, sys
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
INDEX = os.path.join(ROOT, 'index.html')
src = open(INDEX, encoding='utf-8').read()
lines = src.split('\n')
ci = [i for i, l in enumerate(lines) if l.lstrip().startswith('const CHAPTERS = ')][0]
CH = json.loads(lines[ci].strip().split('=', 1)[1].strip().rstrip(';'))
ki = [i for i, l in enumerate(lines) if l.lstrip().startswith('const EMBEDDED_CLIPS = ')][0]
CLIPS = json.loads(lines[ki].strip().split('=', 1)[1].strip().rstrip(';'))
si = [i for i, l in enumerate(lines) if l.lstrip().startswith('const TTS_STYLES = ')][0]
STYLES = json.loads(lines[si].strip().split('=', 1)[1].strip().rstrip(';'))

FA, KA, DA, FAN, KAN, DAN, SUK, SH = 'َ', 'ِ', 'ُ', 'ً', 'ٍ', 'ٌ', 'ۡ', 'ّ'
COL = {'i': 'ink', 'h': 'heavy_blue', 'q': 'qalqalah_teal', 'l': 'leen_gold', 'm': 'madd_red', 'g': 'ghunnah_green', 's': 'silent_gray'}
NOJOIN = set('اأإآٱدذرزوؤةءى')
MARKS = re.compile('[ً-ٰٟۖ-ۭـ]')
is_letter = lambda c: 'ء' <= c <= 'ي' or c in 'ٱ'

def base_letters(t):
    return [c for c in t if is_letter(c)]

def segs(spec):
    """'قَ/h ا/m لَ/i' -> segs with joining dashes added the way the app writes them."""
    parts = []
    for tok in spec.split(' '):
        tok = tok.replace('_', ' ')          # '_' = a real space inside a phrase
        txt, c = tok.rsplit('/', 1)
        waqf = None
        if '>' in txt: txt, waqf = txt.split('>')
        parts.append([txt, COL[c], waqf])
    out = []
    for n, (txt, c, waqf) in enumerate(parts):
        t = txt
        prev = parts[n - 1][0] if n else None
        nxt = parts[n + 1][0] if n + 1 < len(parts) else None
        bl = base_letters(txt)
        if prev is not None and not prev.endswith(' ') and base_letters(prev) and base_letters(prev)[-1] not in NOJOIN and bl:
            t = 'ـ' + t
        if nxt is not None and not txt.endswith(' ') and bl and bl[-1] not in NOJOIN and base_letters(nxt) and not nxt.startswith(' '):
            t = t + 'ـ'
        s = {'t': t, 'c': c}
        if waqf: s['waqf'] = waqf
        out.append(s)
    return out

def check(ar, sg):
    joined = ''.join(s['t'] for s in sg).replace('ـ', '')
    assert joined == ar, ('segments do not rebuild the word', ar, joined)

# ---------------------------------------------------------------- letters
C1 = {t['ar']: t for isl in CH[0]['islands'] for t in isl['tiles']}
LET = [  # char, key, Latin sound, heavy?, cue
    ('ء', 'hz', "'", 0, 'throat'), ('ب', 'b', 'b', 0, 'lips'), ('ت', 't', 't', 0, ''), ('ث', 'th', 'th', 0, 'tongue'),
    ('ج', 'j', 'j', 0, ''), ('ح', 'hh', 'h', 0, 'throat'), ('خ', 'kh', 'kh', 1, 'heavy'), ('د', 'd', 'd', 0, ''),
    ('ذ', 'dh', 'dh', 0, 'tongue'), ('ر', 'r', 'r', 1, ''), ('ز', 'z', 'z', 0, ''), ('س', 's', 's', 0, ''),
    ('ش', 'sh', 'sh', 0, ''), ('ص', 'ss', 's', 1, 'heavy'), ('ض', 'dd', 'd', 1, 'heavy'), ('ط', 'tt', 't', 1, 'heavy'),
    ('ظ', 'zz', 'dh', 1, 'heavy'), ('ع', 'ay', "'", 0, 'throat'), ('غ', 'gh', 'gh', 1, 'heavy'), ('ف', 'f', 'f', 0, 'lips'),
    ('ق', 'q', 'q', 1, 'heavy'), ('ك', 'k', 'k', 0, ''), ('ل', 'l', 'l', 0, ''), ('م', 'm', 'm', 0, 'lips'),
    ('ن', 'n', 'n', 0, ''), ('ه', 'h', 'h', 0, 'throat'), ('و', 'w', 'w', 0, 'lips'), ('ي', 'y', 'y', 0, ''),
]
NAME = {c: C1[c]['tts'] for c, *_ in LET}                       # letter-name scripts exactly as lesson 1 uses them
NAME_EN = {c: C1[c]['tr'].split(' (')[0] for c, *_ in LET}
FAMILY = ['بتثني', 'جحخ', 'دذ', 'رز', 'سشص', 'صض', 'طظ', 'عغ', 'فق', 'كل', 'هح', 'وف', 'من', 'ءع']
def rival(c):
    for fam in FAMILY:
        if c in fam:
            return [x for x in fam if x != c][0]
    return 'ب'
KEY = {c: k for c, k, *_ in LET}
cap = lambda s: s[:1].upper() + s[1:]
PENDING, JOB, CHAIN = [], [], {}
C1_ID = {t['ar']: t['id'] for isl in CH[0]['islands'] for t in isl['tiles']}   # letter -> its lesson-1 clip id

def add_group(ch, isl_id, title, tiles):
    PENDING.append({'ch': ch, 'island': {'id': isl_id, 'title': title}, 'tiles': tiles})

def chunk(items, n):
    out = [items[i:i + n] for i in range(0, len(items), n)]
    if len(out) > 1 and len(out[-1]) < 3:      # a lesson needs at least three items
        out[-2].extend(out.pop())
    return out

# ---------------------------------------------------------------- Fix 1: short-vowel grid (chapter 4)
have4 = set()
strip = lambda t: MARKS.sub('', t).replace('أ', 'ء').replace('إ', 'ء')
for isl in CH[3]['islands']:
    for t in isl['tiles']:
        for mk in (FA, KA, DA):
            if mk in t['ar']: have4.add((strip(t['ar'])[:1], mk))
# items the app adds at load from sliced audio (chapter 4 islands c4_6 and c4_7)
for c, mk in [('ذ', FA), ('ظ', FA), ('ع', FA), ('ف', FA), ('ي', FA), ('ح', DA), ('خ', DA), ('ص', DA), ('ل', KA), ('ك', DA), ('ف', DA), ('ق', DA)]:
    have4.add((c, mk))
VOW = [(FA, 'a', 'فَتْحَة'), (KA, 'i', 'كَسْرَة'), (DA, 'u', 'ضَمَّة')]
new4 = []
for c, k, lat, heavy, cue in LET:
    for mk, v, vname in VOW:
        if (c, mk) in have4: continue
        ar = c + mk
        new4.append({'id': 'c4n_%s_%s' % (k, v), 'ar': ar, 'tr': cap(lat + v) + (' (heavy)' if heavy and c != 'ر' else ''),
                     'c': 'heavy_blue' if heavy and not (c == 'ر' and mk == KA) else 'ink', 'd': [], 'cue': cue, 'sc': 'beat1', 'beats': 1,
                     'tts': '%s %s %s' % (NAME[c], vname, ar), 'darj': ar, '_letter': c, '_mark': mk})
for n, grp in enumerate(chunk(new4, 6)):
    add_group(4, 'c4_n%d' % (n + 1), 'More Vowels: ' + ' '.join(dict.fromkeys(t['_letter'] for t in grp)), grp)

# ---------------------------------------------------------------- Fix 2: tanween grid (chapter 5)
have5 = set()
for isl in CH[4]['islands']:
    for t in isl['tiles']:
        for mk in (FAN, KAN, DAN):
            if mk in t['ar'] and 'ة' not in t['ar']: have5.add((strip(t['ar'])[:1], mk))
TAN = [(FAN, 'an', 'فَتْحَتَيْنِ', FA), (KAN, 'in', 'كَسْرَتَيْنِ', KA), (DAN, 'un', 'ضَمَّتَيْنِ', DA)]
new5 = []
for c, k, lat, heavy, cue in LET:
    for mk, v, vname, short in TAN:
        if (c, mk) in have5: continue
        alif = (mk == FAN and c != 'ء')
        ar = c + mk + ('ا' if alif else '')
        sg = [{'t': c + mk, 'c': 'ghunnah_green'}] + ([{'t': 'ا', 'c': 'silent_gray'}] if alif else [])
        said = ('أ' if c == 'ء' and mk != KAN else 'إ' if c == 'ء' else c) + short + 'نْ'
        new5.append({'id': 'c5n_%s_%s' % (k, v), 'ar': ar, 'tr': cap(lat + v), 'sc': 'beat1', 'beats': 1, 'segs': sg,
                     'tts': '%s %s %s' % (NAME[c], vname, said), 'darj': said, 'd': [], '_letter': c, '_mark': mk})
for n, grp in enumerate(chunk(new5, 6)):
    add_group(5, 'c5_n%d' % (n + 1), 'Tanween: ' + ' '.join(dict.fromkeys(t['_letter'] for t in grp)), grp)

# ---------------------------------------------------------------- Fix 3: every letter joined (chapter 2)
def morph(idn, letters):
    sg = []
    for n, c in enumerate(letters):
        pre = n > 0 and letters[n - 1] not in NOJOIN
        post = n < len(letters) - 1 and c not in NOJOIN
        sg.append({'t': ('ـ' if pre else '') + c + ('ـ' if post else ''), 'i': c, 'tts': NAME[c] if c != 'ا' else C1['ا']['tts'], 'c': 'ink'})
    CHAIN[idn] = [C1_ID[c] for c in letters]      # voiced by the existing letter-name clips, back to back
    if len(set(letters)) == 1:                     # quiz rounds for a start-middle-end card say the name once, to keep lessons short
        CHAIN[idn + '__darj'] = [C1_ID[letters[0]]]
    return {'id': idn, 'ar': ''.join(letters), 'tr': ' — '.join(NAME_EN[c] if c != 'ا' else 'Alif' for c in letters), 'sc': 'morph', 'segs': sg,
            'tts': ' <short pause> '.join(s['tts'] for s in sg), 'd': []}
TRIPLES = [('Start, Middle, End: ب ت ث ن ي', 'بتثني'), ('Start, Middle, End: ج ح خ', 'جحخ'), ('Start, Middle, End: س ش ص ض', 'سشصض'),
           ('Start, Middle, End: ط ظ ع غ', 'طظعغ'), ('Start, Middle, End: ف ق ك', 'فقك'), ('Start, Middle, End: ل م ه', 'لمه')]
n2 = 0
for title, fam in TRIPLES:
    n2 += 1
    add_group(2, 'c2_n%d' % n2, title, [morph('c2n_%s3' % KEY[c], [c, c, c]) for c in fam])
add_group(2, 'c2_n%d' % (n2 + 1), 'Letters That Only Join Behind: د ذ ر ز و', [morph('c2n_b%s' % KEY[c], ['ب', c]) for c in 'دذرزو'])

# ---------------------------------------------------------------- Fix 4: sukoon on every letter (chapter 10)
have10 = {strip(t['ar'])[1:2] for isl in CH[9]['islands'] for t in isl['tiles']}
QAL = set('قطبجد')
new10 = []
for c, k, lat, heavy, cue in LET:
    if c in have10 or c == 'ء': continue
    ar = 'أَ' + c + SUK
    col = 'leen_gold' if c in 'وي' else 'heavy_blue' if heavy else 'ink'
    t = {'id': 'c10n_a%s' % k, 'ar': ar, 'tr': 'A' + lat + (' (Leen glide)' if c in 'وي' else ''), 'sc': 'magnet', 'beats': 1,
         'segs': [{'t': 'أَ', 'c': 'ink'}, {'t': c + SUK, 'c': col}],
         'tts': 'هَمْزَةْ فَتْحَة %s سُكُونْ أَ%sْ' % (NAME[c], c), 'darj': 'أَ%sْ' % c, 'd': [], '_letter': c}
    new10.append(t)
for n, grp in enumerate(chunk(new10, 5)):
    add_group(10, 'c10_n%d' % (n + 1), 'Clean Stops: ' + ' '.join(t['_letter'] for t in grp), grp)

# ---------------------------------------------------------------- Fix 4 + 5: deeper rule chapters (words)
def W(idn, ar, tr, spec, tts, sc, beats=1, ref='', cue=None, darj=None, split=None):
    sg = segs(spec); check(ar, sg)
    t = {'id': idn, 'ar': ar, 'tr': tr, 'sc': sc, 'beats': beats, 'segs': sg, 'tts': tts, 'darj': darj or tts, 'd': []}
    if cue: t['cue'] = cue
    if split: t['split'] = split
    if ref: t['ref'] = ref
    return t

def drill7(c, k, lat):
    out = []
    for mark, nm, said, v in (('ٰ', 'أَلِفْ صَغِيرَة', c + FA + 'ا', 'aa'), ('ٖ', 'يَاءْ صَغِيرَة', c + KA + 'ي', 'ii'), ('ٗ', 'وَاوْ صَغِيرَة', c + DA + 'و', 'uu')):
        ar = c + mark
        out.append({'id': 'c7n_%s%s' % (k, v), 'ar': ar, 'tr': cap(lat + v) + ' (2 beats)', 'sc': 'madd', 'beats': 2, 'segs': [{'t': ar, 'c': 'madd_red'}],
                    'tts': '%s %s %s' % (NAME[c], nm, said), 'darj': said, 'd': []})
    return out
add_group(7, 'c7_n1', 'Standing Vowels on Taa', drill7('ت', 't', 't'))
add_group(7, 'c7_n2', 'More Standing-Vowel Words', [
    W('c7n_dhalika', 'ذَٰلِكَ', 'Dhaa-li-ka', 'ذَٰ/m لِ/i كَ/i', 'ذَالِكَ', 'madd', 2, '2:2'),
    W('c7n_kitabun', 'كِتَٰبٌ', 'Ki-taa-bun', 'كِ/i تَٰ/m بٌ/g', 'كِتَابٌ', 'madd', 2, '11:1'),
    W('c7n_lahu', 'لَهُۥ', 'La-huu', 'لَ/i هُۥ/m', 'لَهُو', 'madd', 2, '2:255'),
    W('c7n_sirata', 'صِرَٰطَ', 'Si-raa-ta', 'صِ/h رَٰ/m طَ/h', 'صِرَاطَ', 'madd', 2, '1:7'),
    W('c7n_alimu', 'عَٰلِمُ', 'Aa-li-mu', 'عَٰ/m لِ/i مُ/i', 'عَالِمُ', 'madd', 2, '59:22'),
    W('c7n_thalatha', 'ثَلَٰثَ', 'Tha-laa-tha', 'ثَ/i لَٰ/m ثَ/i', 'ثَلَاثَ', 'madd', 2, '24:58'),
])
add_group(8, 'c8_n1', 'More Madd Words', [
    W('c8n_kana', 'كَانَ', 'Kaa-na', 'كَا/m نَ/i', 'كَانَ', 'madd', 2, '110:3'),
    W('c8n_fihi', 'فِيهِ', 'Fii-hi', 'فِي/m هِ/i', 'فِيهِ', 'madd', 2, '2:2'),
    W('c8n_nurun', 'نُورٌ', 'Nuu-run', 'نُو/m رٌ/g', 'نُورٌ', 'madd', 2, '24:35'),
    W('c8n_yakunu', 'يَكُونُ', 'Ya-kuu-nu', 'يَ/i كُو/m نُ/i', 'يَكُونُ', 'madd', 2, '101:4'),
    W('c8n_hakimun', 'حَكِيمٌ', 'Ha-kii-mun', 'حَ/i كِي/m مٌ/g', 'حَكِيمٌ', 'madd', 2, '2:209'),
    W('c8n_rasulun', 'رَسُولٌ', 'Ra-suu-lun', 'رَ/h سُو/m لٌ/g', 'رَسُولٌ', 'madd', 2, '98:2'),
])
add_group(8, 'c8_n2', 'More Leen Glides', [
    W('c8n_aynin', 'عَيۡنٍ', 'Ay-nin', 'عَ/i يۡ/l نٍ/g', 'عَيْنٍ', 'leen', 2, '88:5'),
    W('c8n_laylati', 'لَيۡلَةِ', 'Lay-la-ti', 'لَ/i يۡ/l لَ/i ةِ/i', 'لَيْلَةِ', 'leen', 2, '97:1'),
    W('c8n_khayrun', 'خَيۡرٌ', 'Khay-run', 'خَ/h يۡ/l رٌ/g', 'خَيْرٌ', 'leen', 2, '97:3'),
    W('c8n_qawmin', 'قَوۡمٍ', 'Qaw-min', 'قَ/h وۡ/l مٍ/g', 'قَوْمٍ', 'leen', 2, '49:11'),
])
add_group(9, 'c9_n1', 'Longer Madd Words', [
    W('c9n_yuqinun', 'يُوقِنُونَ', 'Yuu-qi-nuu-na', 'يُو/m قِ/h نُو/m نَ/i', 'يُوقِنُونَ', 'madd', 2, '2:4'),
    W('c9n_sadiqin', 'صَٰدِقِينَ', 'Saa-di-qii-na', 'صَٰ/m دِ/i قِي/m نَ/i', 'صَادِقِينَ', 'madd', 2, '2:23'),
    W('c9n_abidun', 'عَٰبِدُونَ', 'Aa-bi-duu-na', 'عَٰ/m بِ/i دُو/m نَ/i', 'عَابِدُونَ', 'madd', 2, '109:3'),
    W('c9n_kafirun', 'كَٰفِرُونَ', 'Kaa-fi-ruu-na', 'كَٰ/m فِ/i رُو/m نَ/i', 'كَافِرُونَ', 'madd', 2, '9:55'),
    W('c9n_taami', 'طَعَامِ', 'Ta-aa-mi', 'طَ/h عَا/m مِ/i', 'طَعَامِ', 'madd', 2, '107:3'),
])
add_group(9, 'c9_n2', 'Madd With Tanween and Hamzah', [
    W('c9n_adhabun', 'عَذَابٌ', 'A-dhaa-bun', 'عَ/i ذَا/m بٌ/g', 'عَذَابٌ', 'madd', 2, '2:7'),
    W('c9n_salamun', 'سَلَٰمٌ', 'Sa-laa-mun', 'سَ/i لَٰ/m مٌ/g', 'سَلَامٌ', 'madd', 2, '97:5'),
    W('c9n_kiramin', 'كِرَامٍ', 'Ki-raa-min', 'كِ/i رَا/m مٍ/g', 'كِرَامٍ', 'madd', 2, '80:16'),
    W('c9n_shaaa', 'شَآءَ', 'Shaaaa-a (4 beats)', 'شَآ/m ءَ/i', 'شَآآءَ', 'madd', 4, '76:30'),
    W('c9n_maaan', 'مَآءً', 'Maaaa-an (4 beats)', 'مَآ/m ءً/g', 'مَآآءً', 'madd', 4, '78:14'),
])
add_group(11, 'c11_n1', 'More Sukoon Words', [
    W('c11n_yajal', 'يَجۡعَلۡ', 'Yaj-al', 'يَ/i جۡ/q عَ/i لۡ/i', 'يَجْعَلْ', 'builder', 1, '105:2'),
    W('c11n_yadkhulun', 'يَدۡخُلُونَ', 'Yad-khu-luu-na', 'يَ/i دۡ/q خُ/h لُو/m نَ/i', 'يَدْخُلُونَ', 'builder', 2, '110:2'),
    W('c11n_talamun', 'تَعۡلَمُونَ', 'Ta-la-muu-na', 'تَعۡ/i لَ/i مُو/m نَ/i', 'تَعْلَمُونَ', 'builder', 2, '102:3'),
    W('c11n_yamalun', 'يَعۡمَلُونَ', 'Ya-ma-luu-na', 'يَعۡ/i مَ/i لُو/m نَ/i', 'يَعْمَلُونَ', 'builder', 2, '2:96'),
    W('c11n_rizqan', 'رِزۡقًا', 'Riz-qan', 'رِزۡ/i قً/g ا/s', 'رِزْقًا', 'builder', 1, '2:22'),
])
add_group(11, 'c11_n2', 'Sukoon in Surah Al-Qadr and a Silent Circle', [
    W('c11n_arsala', 'أَرۡسَلَ', 'Ar-sa-la', 'أَرۡ/h سَ/i لَ/i', 'أَرْسَلَ', 'builder', 1, '105:3'),
    W('c11n_alqadri', 'ٱلۡقَدۡرِ', 'Al-qad-ri', 'ٱلۡ/i قَ/h دۡ/q رِ/i', 'الْقَدْرِ', 'builder', 1, '97:1'),
    W('c11n_matlai', 'مَطۡلَعِ', 'Mat-la-i', 'مَ/i طۡ/q لَ/i عِ/i', 'مَطْلَعِ', 'builder', 1, '97:5'),
    W('c11n_alfajri', 'ٱلۡفَجۡرِ', 'Al-faj-ri', 'ٱلۡ/i فَ/i جۡ/q رِ/i', 'الْفَجْرِ', 'builder', 1, '97:5'),
    W('c11n_qalu', 'قَالُوا۟', 'Qaa-luu (silent circle)', 'قَا/m لُو/m ا۟/s', 'قَالُوا', 'builder', 2, '2:11'),
])
def twin(c, k, lat, col='i'):
    ar = 'أَ' + c + FA + SH
    return W('c12n_a%s' % k, ar, 'A%s-%sa' % (lat, lat), 'أَ/i %s/%s' % (c + FA + SH, col), ar, 'shaddah', 1, split=['أَ', c + SUK, c + FA])
add_group(12, 'c12_n1', 'More Twin Letters', [twin('د', 'd', 'd'), twin('ل', 'l', 'l'), twin('س', 's', 's'), twin('ك', 'k', 'k'), twin('ج', 'j', 'j')])
add_group(12, 'c12_n2', 'Heavy Twins and First Words', [
    twin('ص', 'ss', 's', 'h'), twin('ط', 'tt', 't', 'h'), twin('ق', 'q', 'q', 'h'),
    W('c12n_kulla', 'كُلَّ', 'Kul-la', 'كُ/i لَّ/i', 'كُلَّ', 'shaddah', 1, '2:20', split=['كُ', 'لۡ', 'لَ']),
    W('c12n_innahu', 'إِنَّهُۥ', 'In-na-huu (2-beat Ghunnah)', 'إِ/i نَّ/g هُۥ/m', 'إِنَّهُو', 'shaddah', 2, '110:3', cue='ghunnah'),
])
add_group(13, 'c13_n1', 'Shaddah in Short Surahs', [
    W('c13n_hatta', 'حَتَّىٰ', 'Hat-taa', 'حَ/i تَّىٰ/m', 'حَتَّى', 'shaddah', 2, '97:5'),
    W('c13n_sabbihi', 'سَبِّحِ', 'Sab-bi-hi', 'سَ/i بِّ/i حِ/i', 'سَبِّحِ', 'shaddah', 1, '87:1'),
    W('c13n_kadhdhaba', 'كَذَّبَ', 'Kadh-dha-ba', 'كَ/i ذَّ/i بَ/i', 'كَذَّبَ', 'shaddah', 1, '96:13'),
    W('c13n_saddaqa', 'صَدَّقَ', 'Sad-da-qa', 'صَ/h دَّ/i قَ/h', 'صَدَّقَ', 'shaddah', 1, '75:31'),
    W('c13n_allama', 'عَلَّمَ', 'Al-la-ma', 'عَ/i لَّ/i مَ/i', 'عَلَّمَ', 'shaddah', 1, '96:4'),
])
add_group(13, 'c13_n2', 'Shaddah With Ghunnah and Madd', [
    W('c13n_nazzala', 'نَزَّلَ', 'Naz-za-la', 'نَ/i زَّ/i لَ/i', 'نَزَّلَ', 'shaddah', 1, '2:176'),
    W('c13n_muhammadun', 'مُحَمَّدٌ', 'Mu-ham-ma-dun (2-beat Ghunnah)', 'مُ/i حَ/i مَّ/g دٌ/g', 'مُحَمَّدٌ', 'shaddah', 2, '48:29', cue='ghunnah'),
    W('c13n_yuhibbu', 'يُحِبُّ', 'Yu-hib-bu', 'يُ/i حِ/i بُّ/i', 'يُحِبُّ', 'shaddah', 1, '2:195'),
    W('c13n_quwwatin', 'قُوَّةٍ', 'Quw-wa-tin', 'قُ/h وَّ/i ةٍ/g', 'قُوَّةٍ', 'shaddah', 1, '86:10'),
    W('c13n_sijjilin', 'سِجِّيلٍ', 'Sij-jii-lin', 'سِ/i جِّي/m لٍ/g', 'سِجِّيلٍ', 'shaddah', 2, '105:4'),
])
add_group(15, 'c15_n1', 'True Double Shaddah', [
    W('c15n_yadhdhakkaru', 'يَذَّكَّرُ', 'Yadh-dhak-ka-ru', 'يَ/i ذَّ/i كَّ/i رُ/h', 'يَذَّكَّرُ', 'shaddah', 1, '80:4'),
    W('c15n_yazzakka', 'يَزَّكَّىٰ', 'Yaz-zak-kaa', 'يَ/i زَّ/i كَّىٰ/m', 'يَزَّكَّى', 'shaddah', 2, '80:3'),
    W('c15n_sayadhdhakkaru', 'سَيَذَّكَّرُ', 'Sa-yadh-dhak-ka-ru', 'سَ/i يَ/i ذَّ/i كَّ/i رُ/h', 'سَيَذَّكَّرُ', 'shaddah', 1, '87:10'),
    W('c15n_dhurriyyatan', 'ذُرِّيَّةً', 'Dhur-riy-ya-tan', 'ذُ/i رِّ/i يَّ/i ةً/g', 'ذُرِّيَّةً', 'shaddah', 1, '3:38'),
    W('c15n_attawwabu', 'ٱلتَّوَّابُ', 'At-taw-waa-bu', 'ٱ/i ل/s تَّ/i وَّا/m بُ/i', 'التَّوَّابُ', 'shaddah', 2, '2:37'),
])
add_group(15, 'c15_n2', 'Sun Letter Plus a Second Shaddah', [
    W('c15n_adhdhillatu', 'ٱلذِّلَّةُ', 'Adh-dhil-la-tu', 'ٱ/i ل/s ذِّ/i لَّ/i ةُ/i', 'الذِّلَّةُ', 'shaddah', 1, '2:61'),
    W('c15n_ashsharru', 'ٱلشَّرُّ', 'Ash-shar-ru', 'ٱ/i ل/s شَّ/i رُّ/h', 'الشَّرُّ', 'shaddah', 1, '70:20'),
    W('c15n_addurru', 'ٱلضُّرُّ', 'Ad-dur-ru', 'ٱ/i ل/s ضُّ/h رُّ/h', 'الضُّرُّ', 'shaddah', 1, '10:12'),
    W('c15n_assiddiqun', 'ٱلصِّدِّيقُونَ', 'As-sid-dii-quu-na', 'ٱ/i ل/s صِّ/h دِّي/m قُو/m نَ/i', 'الصِّدِّيقُونَ', 'shaddah', 2, '57:19'),
    W('c15n_yassaddaun', 'يَصَّدَّعُونَ', 'Yas-sad-da-uu-na', 'يَ/i صَّ/h دَّ/i عُو/m نَ/i', 'يَصَّدَّعُونَ', 'shaddah', 2, '30:43'),
    W('c15n_almuttahhirin', 'ٱلۡمُطَّهِّرِينَ', 'Al-mut-tah-hi-rii-na', 'ٱلۡ/i مُ/i طَّ/h هِّ/i رِي/m نَ/i', 'الْمُطَّهِّرِينَ', 'shaddah', 2, '9:108'),
])
add_group(16, 'c16_n1', 'More 6-Beat Madd Lazim', [
    W('c16n_sakhkha', 'ٱلصَّآخَّةُ', 'As-saaaaakh-kha-tu', 'ٱ/i ل/s صَّآ/m خَّ/h ةُ/i', 'الصَّآآآخَّةُ', 'madd', 6, '80:33'),
    W('c16n_hajjaka', 'حَآجَّكَ', 'Haaaaaj-ja-ka', 'حَآ/m جَّ/i كَ/i', 'حَآآآجَّكَ', 'madd', 6, '3:61'),
    W('c16n_sawaffa', 'صَوَآفَّ', 'Sa-waaaaaf-fa', 'صَ/h وَآ/m فَّ/i', 'صَوَآآآفَّ', 'madd', 6, '22:36'),
    W('c16n_kaffatan', 'كَآفَّةً', 'Kaaaaaf-fa-tan', 'كَآ/m فَّ/i ةً/g', 'كَآآآفَّةً', 'madd', 6, '2:208'),
    W('c16n_dawabbi', 'ٱلدَّوَآبِّ', 'Ad-da-waaaaab-bi', 'ٱ/i ل/s دَّ/i وَآ/m بِّ/i', 'الدَّوَآآآبِّ', 'madd', 6, '8:22'),
    W('c16n_yuhaddun', 'يُحَآدُّونَ', 'Yu-haaaaad-duu-na', 'يُ/i حَآ/m دُّو/m نَ/i', 'يُحَآآآدُّونَ', 'madd', 6, '58:5'),
])
add_group(16, 'c16_n2', 'Madd Lazim Practice', [
    W('c16n_dallan', 'ضَآلًّا', 'Daaaaal-lan', 'ضَآ/m لًّ/g ا/s', 'ضَآآآلًّا', 'madd', 6, '93:7'),
    W('c16n_jannun', 'جَآنٌّ', 'Jaaaaan-nun', 'جَآ/m نٌّ/g', 'جَآآآنٌّ', 'madd', 6, '55:39', cue='ghunnah'),
    W('c16n_hadda', 'حَآدَّ', 'Haaaaad-da', 'حَآ/m دَّ/i', 'حَآآآدَّ', 'madd', 6, '58:22'),
    W('c16n_aaddin', 'ٱلۡعَآدِّينَ', 'Al-aaaaad-dii-na', 'ٱلۡ/i عَآ/m دِّي/m نَ/i', 'الْعَآآآدِّينَ', 'madd', 6, '23:113'),
    W('c16n_shaqqu', 'شَآقُّوا۟', 'Shaaaaaq-quu', 'شَآ/m قُّو/h ا۟/s', 'شَآآآقُّوا', 'madd', 6, '8:13'),
    W('c16n_tahaddun', 'تَحَٰٓضُّونَ', 'Ta-haaaaad-duu-na', 'تَ/i حَٰٓ/m ضُّو/h نَ/i', 'تَحَآآآضُّونَ', 'madd', 6, '89:18'),
])
add_group(17, 'c17_n1', 'Iqlab, Ikhfa and Izhar', [
    W('c17n_minbayni', 'مِنۢ بَيۡنِ', 'Mim-bay-ni (Iqlab)', 'مِ/i نۢ_/g بَ/i يۡ/l نِ>ـنۡ/i', 'مِمْ بَيْنِ', 'waqf', 2, '86:7', cue='ghunnah', darj='مِمْ بَيْنْ'),
    W('c17n_samiun', 'سَمِيعُۢ بَصِيرٌ', 'Sa-mii-um ba-sii-run (Iqlab)', 'سَ/i مِي/m عُۢ_/g بَ/i صِي/m رٌ>ـرۡ/g', 'سَمِيعُمْ بَصِيرٌ', 'waqf', 2, '22:61', cue='ghunnah', darj='سَمِيعُمْ بَصِيرْ'),
    W('c17n_minqabli', 'مِن قَبۡلِ', 'Min qab-li (Ikhfa)', 'مِ/i ن_/g قَ/h بۡ/q لِ>ـلۡ/i', 'مِنْ قَبْلِ', 'waqf', 2, '2:25', cue='ghunnah', darj='مِنْ قَبْلْ'),
    W('c17n_antum', 'أَنتُمۡ', 'An-tum (Ikhfa)', 'أَ/i ن/g تُ/i مۡ/i', 'أَنْتُمْ', 'waqf', 2, '109:3', cue='ghunnah'),
    W('c17n_inda', 'عِندَ', 'In-da (Ikhfa)', 'عِ/i ن/g دَ>ـدۡ/i', 'عِنْدَ', 'waqf', 2, '98:8', cue='ghunnah', darj='عِنْدْ'),
    W('c17n_minkhawfin', 'مِنۡ خَوۡفٍ', 'Min khaw-fin (clear Noon)', 'مِنۡ_/i خَ/h وۡ/l فٍ>ـفۡ/g', 'مِنْ خَوْفٍ', 'waqf', 1, '106:4', darj='مِنْ خَوْفْ'),
])
add_group(17, 'c17_n2', 'Idgham and Stopping', [
    W('c17n_manyamal', 'مَن يَعۡمَلۡ', 'May-ya-mal (Idgham)', 'مَ/i ن_يَعۡ/g مَ/i لۡ/i', 'مَنْ يَعْمَلْ', 'waqf', 2, '99:7', cue='ghunnah'),
    W('c17n_minnarin', 'مِن نَّارٍ', 'Min-naa-rin (Idgham)', 'مِ/i ن_نَّا/g رٍ>رۡ/g', 'مِنْ نَارٍ', 'waqf', 2, '55:15', cue='ghunnah', darj='مِنْ نَارْ'),
    W('c17n_minrabbihim', 'مِن رَّبِّهِمۡ', 'Mir-rab-bi-him (Idgham, no Ghunnah)', 'مِ/i ن_/s رَّ/h بِّ/i هِ/i مۡ/i', 'مِرْ رَبِّهِمْ', 'waqf', 1, '2:5'),
    W('c17n_alqariatu', 'ٱلۡقَارِعَةُ', 'Al-qaa-ri-a-tu -> Stop: Al-qaa-ri-ah', 'ٱلۡ/i قَا/m رِ/i عَ/i ةُ>ـهۡ/i', 'الْقَارِعَةُ <short pause> الْقَارِعَهْ', 'waqf', 2, '101:1', darj='الْقَارِعَهْ'),
])

# ---------------------------------------------------------------- wrong-answer links for every new item
for g in PENDING:
    ids = [t['id'] for t in g['tiles']]
    for t in g['tiles']:
        t['d'] = [i for i in ids if i != t['id']][:3]
        t.pop('_letter', None); t.pop('_mark', None)

# ---------------------------------------------------------------- the voice job
style_of = {c['id']: c['style'] for c in CH}
for g in PENDING:
    for t in g['tiles']:
        if t['id'] in CHAIN: continue             # no new clip needed
        JOB.append({'key': t['id'], 'task': 'new', 'chapter': g['ch'], 'style': style_of[g['ch']], 'script': t['tts'], 'shows': t['ar'], 'beats': t.get('beats')})
        if t.get('darj') and t['darj'] != t['tts']:
            JOB.append({'key': t['id'] + '__darj', 'task': 'new', 'chapter': g['ch'], 'style': style_of[g['ch']], 'script': t['darj'], 'shows': t['ar'], 'beats': t.get('beats')})
REDO = {
    'c1_faa': ('letter', 'فَاءْ', 'Fix 7: this clip came out without the final hamza; the other letter names ending in -aa have it. Make all eleven match.'),
    'c1_dhaa_h': ('letter', 'ظَاءْ', 'Fix 7: same as above.'),
    'c1_haa_s': ('letter', 'هَاءْ', 'Fix 7: same as above.'),
    'c20_ns3': ('quran', 'إِلَاهِ النَّاسْ', 'Fix 10: the old script had no long vowel in the first word (An-Nas 3).'),
    'c20_ik4': ('quran', 'وَلَمْ يَكُلْ لَهُو كُفُوًا أَحَدْ', 'Fix 10: the old script had no merge into the Laam and no long ending on lahuu (Al-Ikhlas 4).'),
    'c3_saad': ('muqattaat', CLIPS['c3_saad']['ttsUsed'], 'Fix 11: the three single six-beat letters ran 2.6, 3.1 and 3.9 seconds. Make them the same length.'),
    'c3_qaaf': ('muqattaat', CLIPS['c3_qaaf']['ttsUsed'], 'Fix 11: same as above.'),
    'c3_noon': ('muqattaat', CLIPS['c3_noon']['ttsUsed'], 'Fix 11: same as above.'),
}
for k, (style, script, why) in REDO.items():
    JOB.append({'key': k, 'task': 'redo', 'style': style, 'script': script, 'why': why, 'beats': 6 if k.startswith('c3_') else None})
GUIDES = {
    'guide_home': "Assalamu alaykum! Tap the big green button to start today's lesson.",
    'guide_teach': 'Listen to the sound. Then tap the card that matches.',
    'guide_trace': 'Now trace the letter with your finger. Follow the arrows.',
    'guide_readrow': 'Tap each card from right to left, and say it out loud.',
    'guide_quiz': 'Listen first. Then tap the card you heard.',
    'guide_sort': 'Listen, then put the card in the right home.',
    'guide_sight': 'Read the card out loud first. Then tap the speaker to check.',
    'guide_decode': 'Slide from right to left, and read each part with your own voice.',
    'guide_build': 'Build the word. Tap the pieces from right to left.',
}
for k, script in GUIDES.items():
    JOB.append({'key': k, 'task': 'new', 'style': 'guide', 'script': script, 'why': 'Fix 20: spoken guidance, played once the first time each activity appears.'})
redo_keys = set(REDO)
for k, v in CLIPS.items():
    if k in redo_keys: continue
    JOB.append({'key': k, 'task': 'reexport', 'script': v.get('ttsUsed', ''), 'why': 'Fix 8: saved at phone-call quality (8-13 kbps, 16 kHz). Re-encode from the original audio if you still have it, otherwise regenerate from this script.'})

job = {
    'about': 'Voice job for Alif to Ayah. Every clip is Google (Gemini) TTS, voice Charon, as before. See audio-job/README.md.',
    'voice': 'Charon', 'models': ['gemini-2.5-flash-preview-tts', 'gemini-2.5-pro-preview-tts'],
    'output': {'format': 'mp3', 'sample_rate_hz': 24000, 'channels': 1, 'bitrate_kbps': 48, 'loudness_lufs': -18, 'loudness_note': 'average level in dB, measured after trimming', 'peak_ceiling_db': -1.5},
    'styles': dict(STYLES, guide='Warm, friendly teacher speaking clear, simple English to a six-year-old boy. Calm and encouraging, unhurried, studio clarity, zero echo.'),
    'prompt_format': '<style>\\nPronounce strictly: <script>',
    'counts': {t: sum(1 for j in JOB if j['task'] == t) for t in ('new', 'redo', 'reexport')},
    'clips': JOB,
}
os.makedirs(os.path.join(ROOT, 'audio-job'), exist_ok=True)
json.dump(job, open(os.path.join(ROOT, 'audio-job', 'job.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)

# ---------------------------------------------------------------- write PENDING_CONTENT into index.html
BEGIN, END = '    // >>> PENDING_CONTENT (generated by tools/build_content.py) >>>', '    // <<< PENDING_CONTENT <<<'
block = BEGIN + '\n' + '''    // New lesson items from the panel review (fixes 1-5). Each one stays hidden until a voice clip with the same id
    // exists in EMBEDDED_CLIPS. Add the clip and the item appears by itself; nothing else needs editing.
    // AUDIO_CHAIN_MAP: cards that only name letters are voiced by the lesson-1 letter clips played back to back.
    const AUDIO_CHAIN_MAP = ''' + json.dumps(CHAIN, ensure_ascii=False, separators=(',', ':')) + ''';
    const PENDING_CONTENT = ''' + json.dumps(PENDING, ensure_ascii=False, separators=(',', ':')) + ''';
    (function mergePendingContent() {
      const hasClip = id => Boolean(EMBEDDED_CLIPS[id] || AUDIO_SLICE_MAP[id] || (AUDIO_CHAIN_MAP[id] && AUDIO_CHAIN_MAP[id].every(p => EMBEDDED_CLIPS[p])));
      PENDING_CONTENT.forEach(group => {
        const ch = CHAPTERS.find(c => c.id === group.ch);
        if (!ch || ch.islands.some(i => i.id === group.island.id)) return;
        const ready = group.tiles.filter(t => hasClip(t.id));
        if (ready.length < 3) return; // a lesson needs at least three items to quiz on
        ch.islands.push({ id: group.island.id, badge: ready.slice(0, 6).map(t => t.ar).join(' '), title: group.island.title, tiles: ready });
      });
      // Wrong-answer links must point at items that are really in the chapter; top up to three where possible.
      CHAPTERS.forEach(ch => {
        ch.islands.forEach(isl => isl.tiles.forEach(t => {
          const inCh = new Set(ch.islands.flatMap(i => i.tiles).map(x => x.id));
          t.d = (t.d || []).filter(d => d !== t.id && inCh.has(d));
          const pool = [...isl.tiles, ...ch.islands.flatMap(i => i.tiles)].map(x => x.id);
          for (const id of pool) { if (t.d.length >= 3) break; if (id !== t.id && !t.d.includes(id)) t.d.push(id); }
        }));
      });
    })();
''' + END + '\n'
if BEGIN in src:
    src = src[:src.index(BEGIN)] + block.rstrip('\n') + src[src.index(END) + len(END):]
else:
    anchor = '    const TILES_BY_ID = {};\n'
    assert src.count(anchor) == 1
    src = src.replace(anchor, block + '\n' + anchor)

# Fix 6: lesson-1 letter order as the green book has it (... noon, waaw, haa, hamzah, yaa)
lines = src.split('\n')
ch = json.loads(lines[ci].strip().split('=', 1)[1].strip().rstrip(';'))
last = ch[0]['islands'][-1]
order = ['c1_kaaf', 'c1_laam', 'c1_meem', 'c1_noon', 'c1_waaw', 'c1_haa_s', 'c1_hamza', 'c1_yaa']
assert sorted(t['id'] for t in last['tiles']) == sorted(order)
last['tiles'] = [next(t for t in last['tiles'] if t['id'] == i) for i in order]
last['badge'] = ' '.join(t['ar'] for t in last['tiles'])
# Fix 10: corrected voice scripts for the two verses (used by the re-record button and the voice job)
for isl in ch[19]['islands']:
    for t in isl['tiles']:
        if t['id'] in ('c20_ns3', 'c20_ik4'): t['tts'] = t['darj'] = REDO[t['id']][1]
lines[ci] = lines[ci][:lines[ci].index('[')] + json.dumps(ch, ensure_ascii=False, separators=(',', ':')) + ';'
open(INDEX, 'w', encoding='utf-8').write('\n'.join(lines))

n_items = sum(len(g['tiles']) for g in PENDING)
print('pending lesson items: %d in %d new lessons' % (n_items, len(PENDING)))
by = {}
for g in PENDING: by[g['ch']] = by.get(g['ch'], 0) + len(g['tiles'])
print('  by chapter:', ', '.join('%d:+%d' % kv for kv in sorted(by.items())))
print('voice job:', job['counts'], '| cards voiced by chaining letter clips:', sum(1 for k in CHAIN if not k.endswith('__darj')))
