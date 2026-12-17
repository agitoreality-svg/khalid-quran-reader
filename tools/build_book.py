#!/usr/bin/env python3
"""Builds every lesson of Alif to Ayah from the book and writes them into index.html.

  python3 tools/build_book.py            rebuild the lessons and the voice job
  python3 tools/build_book.py --check    only check the master list and report; write nothing

What it reads
  content/baghdadi_book.txt   the Qaida Baghdadiyya, page by page, row by row (the master list)
  content/quran_stage.json    the Quran stage that follows the book (verses, tajweed, short surahs)
  content/legacy_sounds.json  sound clips recorded before the move to this book that fit a grid cell

What it writes
  index.html                  the block between  >>> LESSON DATA  and  <<< LESSON DATA
  audio-job/job.json          every clip the voice has to make, with its script
  content/lesson_index.md     a plain list of every chapter, lesson and card, for proofreading

Nothing else in index.html is touched. Card ids come from the page and position in the master list
(p15a_03 = page 15, first block on the page, third item), so fixing a word never moves an id.
"""
import argparse, collections, json, os, re, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import arabic as A

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BOOK = os.path.join(ROOT, 'content', 'baghdadi_book.txt')
QURAN = os.path.join(ROOT, 'content', 'quran_stage.json')
QURAN_EAR = os.path.join(ROOT, 'content', 'quran_ear.json')
LEGACY = os.path.join(ROOT, 'content', 'legacy_sounds.json')
QTEXT = os.path.join(ROOT, 'content', 'quran_verses.json')
INDEX = os.path.join(ROOT, 'index.html')
JOB = os.path.join(ROOT, 'audio-job', 'job.json')
LESSON_INDEX = os.path.join(ROOT, 'content', 'lesson_index.md')
BEGIN, END = '    // >>> LESSON DATA (written by tools/build_book.py; do not edit by hand) >>>', '    // <<< LESSON DATA <<<'
PAUSE = ' <short pause> '

# ---------------------------------------------------------------------------------------------------------------
# The path. Book chapters first, in the book's order; then the Quran stage.
# key, world, Arabic title, English title, voice style, two lines for the parent at the chapter gate
# ---------------------------------------------------------------------------------------------------------------
BOOK_CHAPTERS = [
    ('letters', 1, 'حُرُوفُ الْهِجَاءِ', 'The Letters', 'letter',
     ['Names each letter at once in mixed order, without reciting the alphabet to find it.',
      'Tells look-alikes apart by their dots: ب ت ث, ج ح خ, and light س from heavy ص.']),
    ('fatha', 2, 'الْفَتْحَةُ', 'Fatha', 'bk_sound',
     ['One short open sound for each letter: "ba", never "baa".',
      'Says the three sounds of a word, then reads the word in one go.']),
    ('kasra', 2, 'الْكَسْرَةُ', 'Kasra', 'bk_sound',
     ['A clean short "i" with a smile: "bi", not "be" and not "bee".',
      'Keeps fatha and kasra apart inside one word (شَرِبَ).']),
    ('damma', 2, 'الضَّمَّةُ', 'Damma', 'bk_sound',
     ['Rounded lips for a short "u": "bu", never "boo".',
      'Reads all three short vowels in one word without stretching any of them (كُتِبَ).']),
    ('vowels_review', 2, 'تَدْرِيبَاتٌ عَامَّةٌ عَلَى الْحَرَكَاتِ', 'First Sentences', 'bk_word',
     ['Reads two words in a row without stopping between them.',
      'Every letter keeps its own short vowel; nothing is stretched.']),
    ('madd_alif', 3, 'الْمَدُّ بِالْأَلِفِ', 'Long Vowel with Alif', 'bk_sound',
     ['Holds the long "aa" for two beats and keeps the other vowels short (بَاتَ).',
      'Hears the difference between بَ and بَا.']),
    ('madd_yaa', 3, 'الْمَدُّ بِالْيَاءِ', 'Long Vowel with Yaa', 'bk_sound',
     ['Holds the long "ii" for two beats (قِيلَ).',
      'Reads words with two long vowels without rushing either (آمِنِينَ).']),
    ('madd_waw', 3, 'الْمَدُّ بِالْوَاوِ', 'Long Vowel with Waw', 'bk_sound',
     ['Holds the long "uu" for two beats with rounded lips (يَقُومُ).',
      'Reads a full sentence of long and short vowels at a steady pace.']),
    ('tan_fath', 4, 'التَّنْوِينُ بِالْفَتْحِ', 'Tanween with Fatha', 'bk_sound',
     ['Ends with a clear "an" and does not sound the helper alif (بًا is "ban").',
      'Keeps the vowel before the "n" short.']),
    ('tan_kasr', 4, 'التَّنْوِينُ بِالْكَسْرِ', 'Tanween with Kasra', 'bk_sound',
     ['Ends with a clear "in" (بٍ is "bin").',
      'Does not drop the "n" at the end of a word.']),
    ('tan_damm', 4, 'التَّنْوِينُ بِالضَّمِّ', 'Tanween with Damma', 'bk_sound',
     ['Ends with a clear "un" (بٌ is "bun").',
      'Reads short sentences with all three kinds of tanween.']),
    ('sukoon', 5, 'السُّكُونُ', 'Sukoon', 'bk_word',
     ['Closes the letter with sukoon on the letter before it, with no extra vowel (أَنْ, not "ana").',
      'Never starts a sound on a letter with sukoon.']),
    ('madd_leen', 5, 'حُرُوفُ الْمَدِّ وَاللِّينِ', 'Long and Soft Letters', 'bk_word',
     ['Tells a long vowel from a soft glide: دُونَ is "duuna", دَوْنَ is "dawna".',
      'The soft glide (أَوْ, أَيْ) is one beat and is never stretched.']),
    ('sukoon_review', 5, 'تَدْرِيبَاتٌ عَامَّةٌ عَلَى السُّكُونِ', 'Reading Passages', 'bk_line',
     ['Reads each line calmly from right to left, finger under the words.',
      'Sounds the laam of الْ in الْقُرْآنُ and closes every sukoon cleanly.']),
    ('shad_fath', 6, 'التَّشْدِيدُ مَعَ الْفَتْحِ', 'Shaddah with Fatha', 'bk_word',
     ['Leans on the doubled letter, then releases it: أَثَّرَ is "ath-tha-ra".',
      'Never starts a sound on the doubled letter; the letter before it goes with it.']),
    ('shad_kasr', 6, 'التَّشْدِيدُ مَعَ الْكَسْرِ', 'Shaddah with Kasra', 'bk_word',
     ['Holds the doubled letter with a kasra (يُعَلِّمُ).',
      'In words like الشِّتَاءُ the laam is silent and the next letter is doubled.']),
    ('shad_damm', 6, 'التَّشْدِيدُ مَعَ الضَّمِّ', 'Shaddah with Damma', 'bk_word',
     ['Holds the doubled letter with a damma (يَمُدُّ).',
      'Keeps the long vowel after a doubled letter (يَرُدُّونَ).']),
    ('shad_final', 6, 'التَّشْدِيدُ مَعَ التَّنْوِينِ وَالتَّدْرِيبُ النِّهَائِيُّ', 'Shaddah with Tanween and the Final Reading', 'bk_line',
     ['Doubles the letter and still ends on a clear tanween (حَقٌّ is "haq-qun").',
      'Reads the closing passage of the book aloud, line by line.']),
]
# The Quran stage: old chapter id in content/quran_stage.json, in the order it is taught.
QURAN_ORDER = [6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 3, 17, 18, 19, 20]
# What each Quran-stage chapter switches on (by old id): slow replay, the stop-and-join guides, the mushaf view.
QURAN_FLAGS = {
    6: dict(pairs=1, decode=1, unseen=1), 7: dict(pairs=1, decode=1, unseen=1), 8: dict(pairs=1, decode=1, unseen=1, slow=1),
    9: dict(pairs=1, decode=1, unseen=1, slow=1), 10: dict(pairs=1, decode=1, unseen=1, slow=1), 11: dict(pairs=1, decode=1, unseen=1, slow=1),
    12: dict(pairs=1, decode=1, unseen=1, slow=1), 13: dict(pairs=1, decode=1, unseen=1, slow=1),
    14: dict(pairs=1, decode=1, unseen=1, slow=1, guide='wasl'), 15: dict(pairs=1, decode=1, unseen=1, slow=1, guide='hamzah'),
    16: dict(pairs=1, decode=1, unseen=1, slow=1, guide='hamzah'), 3: dict(),
    17: dict(pairs=1, decode=1, unseen=1, guide='waqf'), 18: dict(pairs=1, decode=1, unseen=1, guide='hamzah', versegrid=1),
    19: dict(guide='hamzah', versegrid=1, mushaf=1, allgate=1, fatihah=1), 20: dict(guide='hamzah', versegrid=1, mushaf=1, allgate=1, grad=1),
}
WORLDS = {1: 'letters', 2: 'vowels', 3: 'madd', 4: 'tanween', 5: 'sukoon', 6: 'shaddah', 7: 'quran'}

CUE = {}
for _l in 'بمفو':
    CUE[_l] = 'lips'
for _l in 'ثذ':
    CUE[_l] = 'tongue'
for _l in 'حع':
    CUE[_l] = 'throat'
for _l in A.HEAVY:
    CUE[_l] = 'heavy'


def die(msg):
    print('ERROR: ' + msg)
    sys.exit(1)


# ---------------------------------------------------------------------------------------------------------------
# 1. Read the master list
# ---------------------------------------------------------------------------------------------------------------
def read_book():
    blocks, cur = [], None
    for n, raw in enumerate(open(BOOK, encoding='utf-8'), 1):
        line = raw.rstrip('\n').strip()
        if not line or line.startswith('#'):
            continue
        if line.startswith('@'):
            parts = [x.strip() for x in line[1:].split('|')]
            if len(parts) != 6:
                die('line %d: a block header needs 6 fields' % n)
            cur = dict(kind=parts[0], ch=parts[1], page=int(parts[2]), sessions=int(parts[3]), ar=parts[4], en=parts[5], rows=[], line=n)
            blocks.append(cur)
            continue
        if cur is None:
            die('line %d: text before the first block header' % n)
        cur['rows'].append(line)
    per_page = collections.Counter()
    for b in blocks:
        b['tag'] = 'p%d%s' % (b['page'], 'abcdefgh'[per_page[b['page']]])
        per_page[b['page']] += 1
    return blocks


def split_even(items, most):
    """Cut a printed row into lessons of at most `most` cards, as evenly as possible (10 -> 5+5, 7 -> 4+3)."""
    if len(items) <= most:
        return [items]
    n = -(-len(items) // most)
    size, extra = divmod(len(items), n)
    out, i = [], 0
    for k in range(n):
        step = size + (1 if k < extra else 0)
        out.append(items[i:i + step])
        i += step
    return out


# ---------------------------------------------------------------------------------------------------------------
# 2. Checks on the master list (the stand-in for a human proofreader)
# ---------------------------------------------------------------------------------------------------------------
ALLOWED_BARE = {  # a letter with no mark is fine only in these spots
    'madd': 'long-vowel letter', 'tanween_alif': 'alif after fathatan', 'al': 'the alif and laam of al-', 'word_alif': 'joining alif at the start',
}


def check_word(word, where, problems, allow_no_final_vowel=False):
    try:
        us = A.units(word)
    except ValueError as e:
        problems.append('%s: %s' % (where, e))
        return
    for i, (l, m) in enumerate(us):
        vowels = [x for x in m if x in A.SHORT + A.TANWEEN]
        if len(vowels) > 1:
            problems.append('%s: %s has two vowels on %s' % (where, word, l))
        if A.SUKUN in m and (vowels or A.SHADDA in m):
            problems.append('%s: %s has sukoon with another mark on %s' % (where, word, l))
        if A.SHADDA in m and not vowels:
            problems.append('%s: %s has a shaddah with no vowel on %s' % (where, word, l))
        if any(x in A.TANWEEN for x in m) and i < len(us) - 1 and not (A.FATHATAN in m and i == len(us) - 2 and us[i + 1][0] in 'اى' and not us[i + 1][1]):
            problems.append('%s: %s has tanween inside the word' % (where, word))
        if m or l == 'آ':
            continue
        prev = us[i - 1] if i else None
        nxt = us[i + 1] if i + 1 < len(us) else None
        pv = A._vowel(prev[1]) if prev else ''
        if prev and ((pv == A.FATHA and l in 'اى') or (pv == A.KASRA and l == 'ي') or (pv == A.DAMMA and l == 'و')):
            continue                                       # long vowel
        if prev and pv == A.FATHATAN and l in 'اى':
            continue                                       # alif after fathatan
        if l == 'ا' and (i == 0 or (prev and prev[0] in 'وفبلك' and i <= 2)):
            continue                                       # joining alif: ال / وَال / بِال / افْعَلْ
        if l == 'ل' and prev and prev[0] == 'ا' and not prev[1] and nxt and A.SHADDA in nxt[1]:
            continue                                       # silent laam before a sun letter
        if l == 'ل' and prev and prev[0] in 'ال' and not prev[1] and word.startswith('الل'):
            continue                                       # the Name
        if l == 'ل' and prev and prev[0] == 'ل' and nxt and A.SHADDA in nxt[1]:
            continue                                       # لِلسِّرِّ
        problems.append('%s: %s has a bare %s (letter %d)' % (where, word, l, i + 1))


def shape(word):
    """The vowel pattern of a word, one token per letter: a i u (short), A I U (long), 0 (sukoon), an in un (tanween),
    a plus sign before a doubled letter, L and l for the bare alif and laam of al-.  دَرَسَ -> a-a-a ,  يُعَلِّمُ -> u-a-+i-u"""
    us, out, i = A.units(word), [], 0
    while i < len(us):
        l, m = us[i]
        nxt = us[i + 1] if i + 1 < len(us) else None
        v = A._vowel(m)
        plus = '+' if A.SHADDA in m else ''
        bare_next = nxt is not None and not nxt[1]
        if l == 'آ':
            out.append('A')
        elif v == A.FATHA and bare_next and nxt[0] in 'اى':
            out.append(plus + 'A'); i += 1
        elif v == A.KASRA and bare_next and nxt[0] == 'ي':
            out.append(plus + 'I'); i += 1
        elif v == A.DAMMA and bare_next and nxt[0] == 'و':
            out.append(plus + 'U'); i += 1
        elif v and v in A.SHORT:
            out.append(plus + {A.FATHA: 'a', A.KASRA: 'i', A.DAMMA: 'u'}[v])
        elif v and v in A.TANWEEN:
            out.append(plus + {A.FATHATAN: 'an', A.KASRATAN: 'in', A.DAMMATAN: 'un'}[v])
            if v == A.FATHATAN and bare_next and nxt[0] in 'اى':
                i += 1
        elif A.SUKUN in m:
            out.append('0')
        else:
            out.append('L' if l == 'ا' else ('l' if l == 'ل' else '?'))
        i += 1
    return '-'.join(out)


# What each drill of the book practises, as the vowel pattern every word in it must have (see shape()).
# The book builds each drill on one word pattern, so a slip of a single mark in the master list shows up here.
DRILL_SHAPES = {
    'p15a': r'a-a-a', 'p15b': r'a-a-a', 'p16a': r'a-a-a',
    'p17b': r'a-i-a', 'p18a': r'a-i-a', 'p18b': r'a-i-a',
    'p20b': r'u-i-a', 'p21a': r'a-u-a', 'p21b': r'a-i-u',
    'p25a': r'A-a', 'p25b': r'A-a-a|u-A-i-u',
    'p26b': r'[aiu]-[aiu]-I|[aiu]-A-I', 'p27a': r'I-a|[au]-I-u', 'p27b': r'A-i-I-a|a-A-I-u',
    'p28b': r'a-U-u', 'p29a': r'A-i-U-a',
    'p31a': r'A-i-an', 'p31b': r'a-I-an', 'p33a': r'A-i-in', 'p33b': r'a-I-in', 'p34b': r'A-i-un', 'p35a': r'u-U-un',
    'p39a': r'[aiu]-0', 'p39b': r'[aiu]-0-un',
    'p46a': r'a-\+a-a', 'p46b': r'a-\+A-un',
    'p48a': r'u-a-\+i-u', 'p48b': r'L-l-\+i-A-u',
    'p49b': r'a-[aiu]-\+u', 'p50a': r'[au]-[aiu]-\+U-a', 'p50b': r'[aiu]-\+(an|in|un)',
}
ALPHABET = 'ء ب ت ث ج ح خ د ذ ر ز س ش ص ض ط ظ ع غ ف ق ك ل م ن و ه ي'.split()


def expected_grids():
    """The grids of the book follow the alphabet, so each can be written out from its rule and compared with the master list."""
    F, K, D, S, SH = A.FATHA, A.KASRA, A.DAMMA, A.SUKUN, A.SHADDA
    rest = ALPHABET[1:]
    with_laa = lambda cells: cells[:-2] + ['لَا'] + cells[-2:]           # the book puts لا between ه and ء
    tail = lambda mark, seat: [seat + mark] + [l + mark for l in rest[:-1]] + ['ء' + mark, 'ي' + mark]   # ... ه ء ي
    g = {
        'p14a': with_laa(tail(F, 'أ')), 'p17a': tail(K, 'إ'), 'p20a': tail(D, 'أ'),
        'p24a': ['آ'] + [l + F + 'ا' for l in rest], 'p26a': ['إ' + K + 'ي'] + [l + K + 'ي' for l in rest], 'p28a': ['أ' + D + 'و'] + [l + D + 'و' for l in rest],
        'p30a': ['ء' + A.FATHATAN + 'ا'] + [l + A.FATHATAN + 'ا' for l in rest], 'p32a': tail(A.KASRATAN, 'إ'), 'p34a': tail(A.DAMMATAN, 'أ'),
        'p38a': ['أ' + F + 'ئ' + S + 'و' + F + 'ا'] + ['أ' + F + l + S + 'و' + F + 'ا' for l in rest],
        'p45a': ['أ' + F + 'ل' + F + SH + 'ا'] + [l + F + 'ل' + F + SH + 'ا' for l in rest],
        'p47a': ['إ' + K + 'ن' + K + SH + 'ي'] + [l + K + 'ن' + K + SH + 'ي' for l in rest],
        'p49a': ['أ' + D + 'ن' + D + SH + 'و'] + [l + D + 'ن' + D + SH + 'و' for l in rest],
    }
    row41 = lambda l, h: [(h[0] if h else l + F + 'ا') + 'نَكُمْ', (h[1] if h else l + F) + 'يْنَكُمْ', (h[2] if h else l + K) + 'ينَكُمْ', (h[3] if h else l + F) + 'وْنَكُمْ', (h[4] if h else l + D) + 'ونَكُمْ']
    g['p41a'] = row41('', ['آ', 'أَ', 'إِ', 'أَ', 'أُ']) + [w for l in 'بتثجحخدذ' for w in row41(l, None)]
    g['p42a'] = [w for l in 'دذرزسشصضط' for w in (l + 'َانَ', l + 'َوْنَ', l + 'ُونَ', l + 'َيْنَ', l + 'ِينَ', l + 'َانٌ')]
    return {k: [A.normalise(c) for c in v] for k, v in g.items()}


def check_blocks(blocks):
    problems, notes = [], []
    grids = expected_grids()
    for b in blocks:
        where = 'p%d %s' % (b['page'], b['en'])
        items = [A.normalise(w) for row in b['rows'] for w in row.split()] if b['kind'] in ('cells', 'words') else []
        if b['tag'] in grids and items != grids[b['tag']]:
            diff = [(n + 1, got, want) for n, (got, want) in enumerate(zip(items, grids[b['tag']])) if got != want][:4]
            problems.append('%s: the grid does not follow its rule: %s%s' % (where, ' '.join('#%d %s (rule gives %s)' % d for d in diff), '' if len(items) == len(grids[b['tag']]) else ' [%d cells, rule gives %d]' % (len(items), len(grids[b['tag']]))))
        if b['tag'] in DRILL_SHAPES:
            off = [w for w in items if not re.fullmatch(DRILL_SHAPES[b['tag']], shape(w))]
            if off:
                problems.append('%s: %d word(s) do not have the pattern of this drill (%s): %s' % (where, len(off), DRILL_SHAPES[b['tag']], ' '.join('%s[%s]' % (w, shape(w)) for w in off[:6])))
        if b['tag'] == 'p50b':
            for r, (row, want) in enumerate(zip(b['rows'], ['an', 'an', 'in', 'in', 'un', 'un']), 1):
                off = [w for w in row.split() if not shape(A.normalise(w)).endswith(want)]
                if off:
                    problems.append('%s row %d: expected tanween "%s": %s' % (where, r, want, ' '.join(off)))
    for b in blocks:
        where = 'p%d %s' % (b['page'], b['en'])
        if b['kind'] in ('cells', 'words'):
            for r, row in enumerate(b['rows'], 1):
                for w in row.split():
                    check_word(w, '%s row %d' % (where, r), problems)
        elif b['kind'] == 'pairs':
            for r, row in enumerate(b['rows'], 1):
                for ph in row.split('✽'):
                    for w in ph.split():
                        check_word(w, '%s row %d' % (where, r), problems)
        elif b['kind'] == 'lines':
            for r, row in enumerate(b['rows'], 1):
                for w in A.strip_punct(row.replace('/', ' ')).split():
                    check_word(w, '%s line %d' % (where, r), problems)
    # pattern checks: a drill must practise what its page teaches
    S, T = A.SHORT, A.TANWEEN

    def marks_of(b):
        return set(''.join(m for row in b['rows'] for w in row.replace('✽', ' ').split() for _, m in A.units(w)))
    for b in blocks:
        if b['kind'] not in ('cells', 'words', 'pairs'):
            continue
        ms, where, p = marks_of(b), 'p%d %s' % (b['page'], b['en']), b['page']
        allowed = None
        if p <= 16:
            allowed = {A.FATHA}
        elif p <= 18:
            allowed = {A.FATHA, A.KASRA}
        elif p <= 29:
            allowed = set(S)
        elif p <= 37:
            allowed = set(S + T)
        elif p <= 44:
            allowed = set(S + T + A.SUKUN)
        if allowed is not None and not ms <= allowed:
            problems.append('%s: uses marks not taught yet: %s' % (where, ' '.join('U+%04X' % ord(x) for x in sorted(ms - allowed))))
        words = [w for row in b['rows'] for w in row.replace('✽', ' ').split()]
        want = None
        if b['kind'] == 'words':
            if p in (31,):
                want = (lambda w: A.FATHATAN in w, 'fathatan')
            elif p in (33,):
                want = (lambda w: A.KASRATAN in w, 'kasratan')
            elif p in (34, 35):
                want = (lambda w: A.DAMMATAN in w, 'dammatan')
            elif p == 39:
                want = (lambda w: A.SUKUN in w, 'sukoon')
            elif p in (46, 48, 49) or (p == 50):
                want = (lambda w: A.SHADDA in w, 'shaddah')
            elif p == 25:
                want = (lambda w: 'ا' in w or 'آ' in w, 'a long alif')
            elif p in (26, 27):
                want = (lambda w: 'ي' in w, 'a long yaa')
            elif p in (28, 29):
                want = (lambda w: 'و' in w, 'a long waw')
        if want:
            bad = [w for w in words if not want[0](w)]
            if bad:
                problems.append('%s: %d word(s) without %s: %s' % (where, len(bad), want[1], ' '.join(bad[:6])))
        dup = [w for w, c in collections.Counter(A.normalise(w) for w in words).items() if c > 1]
        if dup:
            notes.append('%s: printed twice in this block: %s' % (where, ' '.join(dup)))
    return problems, notes


# ---------------------------------------------------------------------------------------------------------------
# 3. Cards
# ---------------------------------------------------------------------------------------------------------------
def piece_colour(piece, unit):
    kind, l0, v = A.chunk_kind(piece)
    text = A.chunk_text(piece)
    if any(x in text for x in A.TANWEEN):
        return 'ghunnah_green'
    if kind == 'long' or (kind in ('other', 'double') and _has_long(piece)):
        return 'madd_red'
    if kind == 'leen':
        return 'leen_gold'
    if kind == 'double' and any(A.SHADDA in m and l in 'نم' for l, m in piece):
        return 'ghunnah_green'
    if unit == 5 and any(m == A.SUKUN and l in A.QALQALAH for l, m in piece):
        return 'qalqalah_teal'
    if any(l in A.HEAVY for l, m in piece if m):
        return 'heavy_blue'
    return 'ink'


def _has_long(piece):
    for i in range(1, len(piece)):
        l, m = piece[i]
        pv = A._vowel(piece[i - 1][1])
        if not m and ((pv == A.FATHA and l in 'اى') or (pv == A.KASRA and l == 'ي') or (pv == A.DAMMA and l == 'و')):
            return True
    return piece[0][0] == 'آ'


def segs_for(word, unit):
    pieces = A.chunks(word)
    texts = A.with_joins(pieces)
    return [{'t': t, 'c': piece_colour(p, unit)} for t, p in zip(texts, pieces)], pieces


def spoken_pieces(pieces):
    return [A.phonetic_word(A.chunk_text(p)) for p in pieces]


class Build:
    def __init__(self, blocks, quran, legacy, verses):
        self.blocks, self.quran, self.legacy, self.verses = blocks, quran, legacy, verses
        self.sound_key = {}        # (letter, kind) -> clip key that says just that sound
        self.chains, self.alias, self.carry = {}, {}, {}
        self.jobs = []             # clips to record
        self.tiles_by_text = collections.defaultdict(list)
        self.report = collections.Counter()
        self.charts = []

    # -- recording helpers ---------------------------------------------------------------------------------
    def job(self, key, script, style, tile, recipe='single', parts=0, show=None):
        self.jobs.append(dict(key=key, script=script, style=style, page=tile.get('_page'), card=tile['id'], shows=show or tile['ar'], recipe=recipe, **({'parts': parts} if parts else {})))

    def legacy_for(self, text):
        hit = self.legacy.get(text)
        if not hit and text[:1] == 'ء':            # the bare hamza cell sounds like the alif-hamza cell
            for seat in 'أإ':
                hit = hit or self.legacy.get(seat + text[1:])
        return hit

    # -- grid cells ----------------------------------------------------------------------------------------
    def cell(self, tid, text, b, unit):
        text = A.normalise(text)
        pieces = A.chunks(text)
        t = {'id': tid, 'ar': text, 'tr': A.translit(text), 'k': 'c', '_page': b['page']}
        k0, l0, v0 = A.chunk_kind(pieces[0])
        sl = A.sound_letter(l0)
        heavy = l0 in A.HEAVY
        if len(pieces) == 1 and k0 == 'short':
            t.update(sc='beat1', beats=1, c='heavy_blue' if heavy else 'ink', cue=CUE.get(l0, ''), tts=text, darj=text)
            self.sound_key.setdefault((sl, v0), tid)
            self.job(tid, text, 'bk_sound', t)
            old = self.legacy_for(text)
            if old:
                self.alias[tid] = old['key']
                self.carry[tid] = old['tile']
        elif len(pieces) == 1 and k0 == 'long':
            segs, _ = self._cell_segs(pieces[0], 'madd_red')
            t.update(sc='madd', beats=2, segs=segs, darj=text)
            self.sound_key.setdefault((sl, v0 + 'long'), tid + '__darj')
            self._echo(t, tid, sl, v0, text, b)
        elif len(pieces) == 1 and k0 == 'tanween':
            said = A.phonetic_word(text)
            base = [{'t': pieces[0][0][0] + pieces[0][0][1], 'c': 'ghunnah_green'}]
            if len(pieces[0]) > 1:
                base.append({'t': pieces[0][1][0], 'c': 'silent_gray'})
            t.update(sc='beat1', beats=1, segs=base, darj=said)
            self.sound_key.setdefault((sl, v0), tid + '__darj')
            short = {A.FATHATAN: A.FATHA, A.KASRATAN: A.KASRA, A.DAMMATAN: A.DAMMA}[v0]
            self._echo(t, tid, sl, short, said, b, shown=text)
            old = self.legacy_for(text)
            if old:
                self.alias[tid + '__darj'] = old['key']
                self.carry[tid] = old['tile']
        elif len(pieces) == 1 and k0 == 'leen':
            segs, _ = self._cell_segs(pieces[0], 'leen_gold')
            t.update(sc='leen', beats=1, segs=segs, tts=text, darj=text)
            self.job(tid, text, 'bk_sound', t)
        elif k0 == 'double' and len(pieces) == 1:
            # أَلَّا : the letter before the doubled one, the doubled letter, and what follows it
            p = pieces[0]
            first, dbl, rest = p[0], p[1], p[2:]
            split = [first[0] + first[1], dbl[0] + A.SUKUN, dbl[0] + dbl[1].replace(A.SHADDA, '') + ''.join(l + m for l, m in rest)]
            joins = A.with_joins([[first], [dbl] + rest])
            green = dbl[0] in 'نم'
            t.update(sc='shaddah', beats=2 if rest else 1, split=split, tts=text, darj=text,
                     segs=[{'t': joins[0], 'c': 'heavy_blue' if first[0] in A.HEAVY else 'ink'}, {'t': joins[1], 'c': 'ghunnah_green' if green else ('madd_red' if rest else 'ink')}])
            if green:
                t['cue'] = 'ghunnah'
            self.job(tid, text, 'bk_sound', t)
        else:
            # two pieces, the first closed by sukoon: أَبْوَا
            segs, _ = segs_for(text, unit)
            t.update(sc='magnet', beats=2 if any(s['c'] == 'madd_red' for s in segs) else 1, segs=segs, tts=text, darj=text)
            if any(m == A.SUKUN and l in A.QALQALAH for l, m in pieces[0]):
                t['cue'] = 'qalqalah'
                segs[0]['c'] = 'qalqalah_teal'
            self.job(tid, text, 'bk_sound', t)
        return t

    def _cell_segs(self, piece, colour):
        head, tail = [piece[0]], piece[1:]
        if not tail:
            return [{'t': A.chunk_text(piece), 'c': colour}], None
        joins = A.with_joins([head, tail])
        return [{'t': joins[0], 'c': 'heavy_blue' if piece[0][0] in A.HEAVY else 'ink'}, {'t': joins[1], 'c': colour}], None

    def _echo(self, t, tid, sl, short_vowel, said, b, shown=None):
        """A long or tanween cell is taught the book's way: the short sound first, then the new one (بَ ... بَنْ).
        The new sound alone is recorded under <id>__darj; the slow form is the two clips back to back."""
        short_key = self.sound_key.get((sl, short_vowel))
        if not short_key:
            die('no short sound for %s before %s (page %d)' % (sl, t['ar'], b['page']))
        t['tts'] = (('إ' if short_vowel == A.KASRA else 'أ') if sl == 'ء' else sl) + short_vowel + PAUSE + said
        t['tw'] = 1
        self.chains[tid] = [short_key, tid + '__darj']
        self.job(tid + '__darj', said, 'bk_sound', t, show=shown)

    # -- single words --------------------------------------------------------------------------------------
    def word(self, tid, text, b, unit):
        text = A.normalise(text)
        segs, pieces = segs_for(text, unit)
        said_word = A.phonetic_word(text)
        said_pieces = spoken_pieces(pieces)
        t = {'id': tid, 'ar': text, 'tr': A.translit(text), 'k': 'w', '_page': b['page'], 'segs': segs, 'darj': said_word}
        if unit == 3:
            t.update(sc='madd', beats=2)
        elif unit == 6 and A.SHADDA in text:
            t.update(sc='shaddah', beats=1)
            if any(A.SHADDA in m and l in 'نم' for l, m in A.units(text)):
                t['cue'] = 'ghunnah'
        else:
            t.update(sc='builder', beats=1)
        if len(pieces) == 1:
            # one piece cannot be spelled out: the word is its own slow form
            p0 = pieces[0]
            if len(p0) in (2, 3) and A.SHADDA in p0[1][1] and A._vowel(p0[0][1]):
                dv = A.phonetic_word(p0[1][0] + p0[1][1].replace(A.SHADDA, '') + ''.join(l + m for l, m in p0[2:]))
                t['split'] = [p0[0][0] + p0[0][1], p0[1][0] + A.SUKUN, dv]
            t['tts'] = said_word
            self.job(tid, said_word, 'bk_word', t)
            self.report['word: one piece'] += 1
            return t
        t['tts'] = PAUSE.join(said_pieces + [said_word])
        t['tw'] = 1
        keys = [self._piece_key(p) for p in pieces]
        if all(keys):
            self.chains[tid] = keys + [tid + '__darj']
            self.job(tid + '__darj', said_word, 'bk_word', t)
            self.report['word: built from grid sounds'] += 1
        else:
            self.job(tid, t['tts'], 'bk_spell', t, recipe='tail', parts=len(pieces))
            self.report['word: spelled out in one recording'] += 1
        return t

    def _piece_key(self, piece):
        kind, l0, v = A.chunk_kind(piece)
        sl = A.sound_letter(l0)
        if kind == 'short':
            return self.sound_key.get((sl, v))
        if kind == 'long':
            return self.sound_key.get((sl, v + 'long'))
        if kind == 'tanween':
            return self.sound_key.get((sl, v))
        return None

    # -- two-word sentences --------------------------------------------------------------------------------
    def phrase(self, tid, text, b, unit):
        words = [A.normalise(w) for w in text.split()]
        ar = ' '.join(words)
        segs = [{'t': (' ' if i else '') + w, 'c': 'ink'} for i, w in enumerate(words)]
        t = {'id': tid, 'ar': ar, 'tr': ' '.join(A.translit(w) for w in words), 'k': 'p', '_page': b['page'], 'sc': 'builder', 'beats': 1, 'segs': segs,
             'tts': PAUSE.join(words + [ar]), 'darj': ar, 'tw': 1}
        self.job(tid, t['tts'], 'bk_spell', t, recipe='tail', parts=len(words))
        return t

    # -- sentences -----------------------------------------------------------------------------------------
    def line(self, tid, text, b, unit):
        shown = re.sub(r'[.:]', '', text).strip()
        shown = re.sub(r'\s+', ' ', shown)
        tokens = shown.split()
        words = []
        for tok in tokens:
            core = A.strip_punct(tok)
            tail = tok[len(core):] if tok.startswith(core) else ''
            words.append({'t': A.normalise(core) + tail, 'c': 'ink'})
        ar = ' '.join(w['t'] for w in words)
        said = re.sub(r'\s+', ' ', text).strip()
        t = {'id': tid, 'ar': ar, 'tr': ' '.join(A.translit(A.strip_punct(w['t'])) for w in words), 'k': 'v', '_page': b['page'], 'sc': 'verse', 'words': words,
             'surah': b['ar_short'], 'tts': said, 'darj': said}
        self.job(tid, said, 'bk_line', t)
        return t

    def verse(self, tid, ref, b):
        v = self.verses[ref]
        t = {'id': tid, 'ar': v['ar'], 'tr': v['tr'], 'k': 'v', '_page': b['page'], 'sc': 'verse', 'words': v['words'], 'surah': v['surah'], 'ayah': v['ayah'],
             'tts': v['tts'], 'darj': v['tts']}
        self.job(tid, v['tts'], 'quran', t)
        return t


# ---------------------------------------------------------------------------------------------------------------
# 4. Chapters
# ---------------------------------------------------------------------------------------------------------------
def unit_of(key):
    return {k: w for k, w, *_ in BOOK_CHAPTERS}[key]


def build_book_chapters(B, old_letters):
    chapters = collections.OrderedDict((k, dict(key=k, world=w, arTitle=ar, enTitle=en, style=st, rubric=rb, islands=[], pages=[], sessions=0, charts=[]))
                                       for k, w, ar, en, st, rb in BOOK_CHAPTERS)
    session_no = 0
    for b in B.blocks:
        ch = chapters[b['ch']]
        unit = ch['world']
        b['ar_short'] = b['ar']
        if b['kind'] == 'review':
            ch['charts'].append(b)
            continue
        if b['page'] not in ch['pages']:
            ch['pages'].append(b['page'])
        first_session = session_no + 1
        ch['sessions'] += b['sessions']
        islands = []
        if b['kind'] == 'letters':
            islands = letters_islands(B, b, old_letters)
        else:
            n = 0
            groups = []
            if b['kind'] in ('cells', 'words'):
                for r, row in enumerate(b['rows'], 1):
                    for part in split_even(row.split(), 6):
                        groups.append((r, part))
            elif b['kind'] == 'pairs':
                phrases = [p.strip() for row in b['rows'] for p in row.split('✽')]
                groups = [(0, g) for g in split_even(phrases, 4)]
            elif b['kind'] == 'lines':
                cards = [c.strip() for row in b['rows'] for c in row.split(' / ')]
                groups = [(0, g) for g in split_even(cards, 3)]
            elif b['kind'] == 'quran':
                groups = [(0, b['rows'])]
            for gi, (r, items) in enumerate(groups, 1):
                tiles = []
                for it in items:
                    n += 1
                    tid = '%s_%02d' % (b['tag'], n)
                    if b['kind'] == 'cells':
                        tiles.append(B.cell(tid, it, b, unit))
                    elif b['kind'] == 'words':
                        tiles.append(B.word(tid, it, b, unit))
                    elif b['kind'] == 'pairs':
                        tiles.append(B.phrase(tid, it, b, unit))
                    elif b['kind'] == 'lines':
                        tiles.append(B.line(tid, it, b, unit))
                    elif b['kind'] == 'quran':
                        tiles.append(B.verse(tid, it, b))
                islands.append({'id': 'i%s_%d' % (b['tag'][1:], gi), 'tiles': tiles, '_row': r})
        # titles, badges, book page, and which of the book's sessions each lesson belongs to
        for k, isl in enumerate(islands):
            # Long passages retain IDs from the opening page, even across page breaks.
            def page_for(tile):
                key = tile['id'].split('_')[0]
                if key == 'p35b' and tile['id'] != 'p35b_01': return 36
                if key == 'p43a' and k >= 4: return 44
                if key == 'p51a' and k >= 3: return 52
                return b['page']
            for tile in isl['tiles']:
                tile['pg'] = page_for(tile)
            isl['pg'] = isl['tiles'][0]['pg']
            ch['pages'].extend(t['pg'] for t in isl['tiles'] if t['pg'] not in ch['pages'])
            isl['ses'] = first_session + (k * b['sessions']) // max(1, len(islands)) if b['sessions'] else max(1, session_no)
            isl.setdefault('title', '%s · p. %d%s' % (b['en'], isl['pg'], ('' if len(islands) == 1 else ' · part %d of %d' % (k + 1, len(islands)))))
            first = isl['tiles'][0]
            if b['kind'] == 'cells':
                badge = ' '.join(x['ar'] for x in isl['tiles'])
            elif b['kind'] in ('words', 'letters'):
                badge = ' '.join(x['ar'] for x in isl['tiles'][:(4 if b['kind'] == 'letters' else 3)])
            elif b['kind'] == 'pairs':
                badge = first['ar']
            elif b['kind'] == 'quran':
                badge = b['ar']
            else:
                badge = ' '.join(A.strip_punct(w['t']) for w in first['words'][:3])
            isl.setdefault('badge', badge)
            isl.pop('_row', None)
        session_no += b['sessions']
        ch['islands'].extend(islands)
    return list(chapters.values()), session_no


def letters_islands(B, b, old):
    """Chapter 1 keeps the lessons and ids it already has (a child's progress stays), in the book's order,
    and names both letters in the joined لا. Sound drills use their own clips."""
    printed = [x for row in b['rows'] for x in row.split()]
    islands = json.loads(json.dumps(old['islands']))
    have = [t['ar'] for i in islands for t in i['tiles']]
    want = ['ا' if x == 'أ' else x for x in printed if x != 'لا']
    if have != want:
        die('chapter 1 letters are not in the book order:\n  app:  %s\n  book: %s' % (' '.join(have), ' '.join(want)))
    last = islands[-1]['tiles']
    at = [t['ar'] for t in last].index('ه') + 1
    laa = {'id': 'c1_laa', 'ar': 'لا', 'tr': 'Lām Alif', 'tts': 'لَامْ أَلِفْ', 'c': 'ink', 'd': ['c1_laam', 'c1_alif', 'c1_kaaf'], 'cue': '', 'sc': 'letter', 'opt': 1, '_page': b['page']}
    last.insert(at, laa)
    B.jobs.append(dict(key='c1_laa', script='لَامْ <short pause> أَلِفْ', style='bk_names', page=b['page'], card='c1_laa', shows='لا', recipe='single'))
    for isl in islands:
        for t in isl['tiles']:
            t['_page'] = b['page']
    return islands


def add_distractors(ch):
    """Three wrong answers for each card, all from its own chapter: lesson mates first, then near neighbours.
    Two cards that sound the same are never offered against each other."""
    flat = [t for i in ch['islands'] for t in i['tiles']]
    pos = {t['id']: n for n, t in enumerate(flat)}
    def key(t):
        return re.sub('[' + A.HAMZAS + ']', 'ء', (t.get('darj') or t['ar']))
    for isl in ch['islands']:
        for t in isl['tiles']:
            if t.get('d') and all(d in pos for d in t['d']):
                continue
            mates = [x for x in isl['tiles'] if x['id'] != t['id']]
            near = sorted((x for x in flat if x['id'] != t['id'] and x not in mates), key=lambda x: abs(pos[x['id']] - pos[t['id']]))
            same = [x for x in mates + near if x.get('k') == t.get('k')]
            picks = []
            for x in same + [x for x in mates + near if x not in same]:
                if key(x) == key(t) or x['ar'] == t['ar']:
                    continue
                picks.append(x['id'])
                if len(picks) == 3:
                    break
            t['d'] = picks


def _safe_units(text):
    try:
        return A.units(A.strip_punct(text).replace(' ', ''))
    except ValueError:
        return []


def quran_chapters(quran):
    by_id = {c['id']: c for c in quran}
    out = []
    for old in QURAN_ORDER:
        c = json.loads(json.dumps(by_id[old]))
        c['key'] = 'q%d' % old
        c['oldId'] = old
        c['world'] = 7
        c['f'] = dict(QURAN_FLAGS[old])
        out.append(c)
    return out


def build_charts(B, chapters):
    """The book's revision pages become tap-to-hear charts. Each chart is rows of six card ids, in the printed order."""
    cell_by_text = {}
    for ch in chapters:
        if 'oldId' in ch:
            continue
        for isl in ch['islands']:
            for t in isl['tiles']:
                if t.get('sc') in ('beat1', 'madd') and ' ' not in t['ar'] and len(A.chunks(t['ar'])) == 1:
                    cell_by_text.setdefault(t['ar'], t['id'])

    def grid(page):
        blk = [x for x in B.blocks if x['page'] == page and x['kind'] == 'cells'][0]
        return [A.normalise(c) for row in blk['rows'] for c in row.split()]

    def first_letter(c):
        return A.units(c)[0][0]
    charts = []
    # the alphabet page itself, to be said as a chant (the book: the pupil first learns the letters by heart, in order)
    lb = [x for x in B.blocks if x['kind'] == 'letters'][0]
    letter_ids = [t['id'] for isl in chapters[0]['islands'] for t in isl['tiles']]
    rows = [letter_ids[i:i + 6] for i in range(0, len(letter_ids), 6)]
    charts.append({'id': 'chart%d' % lb['page'], 'ch': chapters[0]['key'], 'pg': lb['page'], 'ar': lb['ar'], 'en': lb['en'] + ' (the alphabet page)', 'rows': rows,
                   'opt': [t['id'] for isl in chapters[0]['islands'] for t in isl['tiles'] if t.get('opt')]})
    for ch in chapters:
        for b in ch.get('charts', []):
            if b['rows'] and b['rows'][0].startswith('='):
                # one row per two letters: each letter with its three vowels (or its three tanween)
                pages = {'all-vowels': (14, 17, 20), 'all-tanween': (30, 32, 34)}[b['rows'][0][1:].strip()]
                lead, second, third = grid(pages[0]), grid(pages[1]), grid(pages[2])
                if len(second) != len(third):
                    die('review page %d: the two grids it is built from differ in length' % b['page'])
                flat = []
                for x2, x3 in zip(second, third):
                    l = first_letter(x2)
                    same = [c for c in lead if first_letter(c) == l and A.chunk_kind(A.chunks(c)[0])[0] in ('short', 'tanween')]
                    alike = [c for c in lead if A.sound_letter(first_letter(c)) == A.sound_letter(l) and A.chunk_kind(A.chunks(c)[0])[0] in ('short', 'tanween')]
                    x1 = (same or alike or [None])[0]
                    if not x1:
                        die('review page %d: no first-grid cell for %s' % (b['page'], l))
                    flat.extend([x1, x2, x3])
                rows = [flat[i:i + 6] for i in range(0, len(flat), 6)]
            else:
                # printed as a run of pairs that breaks wherever the line ends; shown six to a row so no pair is split
                flat = [A.normalise(c) for row in b['rows'] for c in row.split()]
                rows = [flat[i:i + 6] for i in range(0, len(flat), 6)]
            id_rows = []
            for row in rows:
                ids = [cell_by_text.get(c) for c in row]
                missing = [c for c, i in zip(row, ids) if not i]
                if missing:
                    die('review page %d: no grid cell for %s' % (b['page'], ' '.join(missing)))
                id_rows.append(ids)
            # Two written hamzas share the same sound on p. 37. Keep the audio link.
            charts.append({'display': {'0-0': 'أً'} if b['page'] == 37 else {}, 'id': 'chart%d' % b['page'], 'ch': ch['key'], 'pg': b['page'], 'ar': b['ar'], 'en': b['en'], 'rows': id_rows})
    return charts


def finish(chapters):
    """Number the chapters, add wrong-answer links, and drop the working fields."""
    for n, ch in enumerate(chapters, 1):
        ch['id'] = n
        ch['arNum'] = A.arabic_number(n)
        add_distractors(ch)
        ch.pop('charts', None)
        if ch.get('pages'):
            ch['pg'] = [min(ch['pages']), max(ch['pages'])]
        ch.pop('pages', None)
        for isl in ch['islands']:
            for t in isl['tiles']:
                t.pop('_page', None)
    return chapters


# ---------------------------------------------------------------------------------------------------------------
# 4b. Meeting a mark
# ---------------------------------------------------------------------------------------------------------------
# The lessons are sound first: a card never spells "baa, fatha, ba". So the first time a chapter brings a new mark,
# the app stops once, shows the mark by itself and says its name. After that the lessons go on as before.
# A mark is drawn on a pale "ghost" letter: the pair is [what is written, the part of it to grey out]. What is left
# in colour is the mark itself: ['بَ', 'ب'] shows a pale baa with a gold fatha. The long vowels are drawn after a dal,
# because a dal does not join the next letter: the grey part and the written form then line up exactly.
# One entry per mark. 'clip' is its name, recorded by the voice job. 'old' is a clip from before the book that says
# letter, name of the mark and sound in one breath ("baa, fatha, ba"); the app uses it until the name clip is in.
MARKS = {
    'fatha':   dict(g=['بَ', 'ب'], ar='فَتْحَة', en='Fatha', clip='nm_fatha', old='c4_ba'),
    'kasra':   dict(g=['بِ', 'ب'], ar='كَسْرَة', en='Kasra', clip='nm_kasra', old='c4_bi'),
    'damma':   dict(g=['بُ', 'ب'], ar='ضَمَّة', en='Damma', clip='nm_damma', old='c4_bu'),
    'madd':    dict(g=['دَا', 'دَ'], ar='مَدّ', en='Madd', clip='nm_madd'),
    'tanween': dict(g=['ب' + A.FATHATAN, 'ب'], ar='تَنْوِين', en='Tanween', clip='nm_tanween', say='تَنْوِينْ'),
    'sukoon':  dict(g=['ب' + A.SUKUN, 'ب'], ar='سُكُون', en='Sukoon', clip='nm_sukoon', say='سُكُونْ'),
    'shaddah': dict(g=['ب' + A.SHADDA, 'ب'], ar='شَدَّة', en='Shaddah', clip='nm_shaddah'),
}
# One entry per chapter that brings something new.
# g: the mark as this chapter writes it, when that differs from the entry above. eq: the boxes shown, right to left, the
# last one is the result. keys: what each box says when it lights up: a card as (chapter, text, '' for the card's own clip
# or '__darj' for the bare sound) or a clip key. spell: between the boxes the name of the mark is said, as a teacher
# spells it out once ("baa, fatha, ba"). line: one sentence for the parent.
MEET = {
    'fatha':     dict(mark='fatha', spell=1, eq=['ب', 'بَ'], keys=['c1_baa', ('fatha', 'بَ', '')],
                      line='A small line above the letter. One short, open sound: “ba”.'),
    'kasra':     dict(mark='kasra', spell=1, eq=['ب', 'بِ'], keys=['c1_baa', ('kasra', 'بِ', '')],
                      line='A small line below the letter. One short sound, with a smile: “bi”.'),
    'damma':     dict(mark='damma', spell=1, eq=['ب', 'بُ'], keys=['c1_baa', ('damma', 'بُ', '')],
                      line='A small curl above the letter. One short sound, with round lips: “bu”.'),
    'madd_alif': dict(mark='madd', sub='with alif', eq=['بَ', 'بَا'], keys=[('fatha', 'بَ', ''), ('madd_alif', 'بَا', '__darj')],
                      line='An alif after a fatha makes the sound long. Hold it for two beats: “ba”, then “baa”.'),
    'madd_yaa':  dict(mark='madd', g=['دِي', 'دِ'], sub='with yaa', eq=['بِ', 'بِي'], keys=[('kasra', 'بِ', ''), ('madd_yaa', 'بِي', '__darj')],
                      line='A yaa after a kasra makes the sound long. Hold it for two beats: “bi”, then “bee”.'),
    'madd_waw':  dict(mark='madd', g=['دُو', 'دُ'], sub='with waw', eq=['بُ', 'بُو'], keys=[('damma', 'بُ', ''), ('madd_waw', 'بُو', '__darj')],
                      line='A waw after a damma makes the sound long. Hold it for two beats: “bu”, then “boo”.'),
    'tan_fath':  dict(mark='tanween', sub='two fathas', eq=['بَ', 'بًا'], keys=[('fatha', 'بَ', ''), ('tan_fath', 'بًا', '__darj')],
                      line='Two fathas. Say the fatha, then close with a quick “n”: “ba”, then “ban”.'),
    'tan_kasr':  dict(mark='tanween', g=['ب' + A.KASRATAN, 'ب'], sub='two kasras', eq=['بِ', 'بٍ'], keys=[('kasra', 'بِ', ''), ('tan_kasr', 'بٍ', '__darj')],
                      line='Two kasras. Say the kasra, then close with a quick “n”: “bi”, then “bin”.'),
    'tan_damm':  dict(mark='tanween', g=['ب' + A.DAMMATAN, 'ب'], sub='two dammas', eq=['بُ', 'بٌ'], keys=[('damma', 'بُ', ''), ('tan_damm', 'بٌ', '__darj')],
                      line='Two dammas. Say the damma, then close with a quick “n”: “bu”, then “bun”.'),
    'sukoon':    dict(mark='sukoon', eq=['قُلْ'], keys=[('sukoon', 'قُلْ', '')],
                      line='A small circle. The letter under it has no vowel, so the sound stops on it: “qul”.'),
    'shad_fath': dict(mark='shaddah', eq=['عَلَّمَ'], keys=[('shad_fath', 'عَلَّمَ', '__darj')],
                      line='A small “w” shape. The letter under it is said twice: the voice lands on it, then moves on: “al-la-ma”.'),
}


def add_meets(chapters):
    """Give each chapter that brings a new mark its intro. Returns the marks for the app and the name clips to record.
    Call it after finish(): it needs the chapter numbers."""
    by_key = {ch['key']: ch for ch in chapters if ch.get('key')}

    def card(ch_key, text):
        text = A.normalise(text)
        for isl in by_key[ch_key]['islands']:
            for t in isl['tiles']:
                if t['ar'] == text:
                    return t['id']
        die('meet: chapter "%s" has no card %s' % (ch_key, text))
    known, first = [], {}
    for ch in chapters:
        m = MEET.get(ch.get('key'))
        if not m:
            continue
        if m['mark'] not in known:
            known.append(m['mark'])
            first[m['mark']] = ch
        if len(m['keys']) != len(m['eq']):
            die('meet: chapter "%s" needs one key for each box' % ch['key'])
        meet = dict(mark=m['mark'], g=m.get('g', MARKS[m['mark']]['g']), eq=list(m['eq']), keys=[k if isinstance(k, str) else card(k[0], k[1]) + k[2] for k in m['keys']],
                    line=m['line'], known=list(known))
        for k in ('sub', 'spell'):
            if m.get(k):
                meet[k] = m[k]
        ch['meet'] = meet
    missing = [k for k in MEET if k not in by_key or 'meet' not in by_key[k]]
    if missing:
        die('meet: no such chapter: %s' % ', '.join(missing))
    jobs = [dict(key=v['clip'], script=v.get('say', v['ar']), style='bk_name', page=first[k]['pg'][0], card=None, shows=v['ar'], recipe='single',
                 chapter=first[k]['id'], task='book', why='The name of this mark, said once when the child first meets it.')
            for k, v in MARKS.items() if k in first]
    marks = {k: {x: v[x] for x in ('g', 'ar', 'en', 'clip', 'old') if x in v} for k, v in MARKS.items() if k in first}
    return marks, jobs


# The teacher's own few words while the child reads aloud. The app plays one only once it has been recorded.
SAY = {
    'say_read': dict(ar='اِقْرَأْ', en='Read', why='Said once when it becomes the child\'s turn to read the cards aloud.'),
    'say_again': dict(ar='مَرَّةً أُخْرَى', en='Once more', why='Said when a reading was not heard clearly and the child should read the card again.'),
}


def say_jobs(chapters):
    first = next(ch for ch in chapters if ch.get('pg'))
    return [dict(key=k, script=v['ar'], style='bk_say', page=first['pg'][0], card=None, shows=v['ar'], recipe='single', chapter=first['id'], task='book', why=v['why'])
            for k, v in SAY.items()]


# ---------------------------------------------------------------------------------------------------------------
# 4c. Reading aloud: what the ear should hear for each card
# ---------------------------------------------------------------------------------------------------------------
def add_ear(chapters):
    """Write on every card what the listening ear should hear when it is read right. 'e' is the reading in the ear's
    phonetic script. 'eo' says which letter of the card each symbol belongs to (letters, sounds and words: a slip is
    shown on its letter). 'eu' is a line or verse word by word, each word with the ways it may rightly be read (a
    slip is shown on its word). A card without 'e' is never judged by ear. Returns how many cards got one.

    Letters, the book and the single words of the Quran stage are written by tools/ear_script.py, read the way the
    book reads them. Quran verses come from content/quran_ear.json, written once by tools/quran_ear.py in the script
    the ear's model was trained on."""
    import ear_script
    verses = json.load(open(QURAN_EAR, encoding='utf-8'))['verses'] if os.path.exists(QURAN_EAR) else {}
    n = 0
    for ch in chapters:
        for isl in ch['islands']:
            for t in isl['tiles']:
                if t.get('surah') and t.get('ayah'):
                    v = verses.get(t['id'])
                    if v:
                        t['e'], t['eu'] = v['e'], v['eu']
                        n += 1
                    continue
                # a letter is read by its name (the card's 'tts'); a Quran-stage word as it is said on its own; the rest as written
                text = t['tts'] if ch.get('key') == 'letters' and t.get('tts') else (t.get('darj') or t['ar']) if 'oldId' in ch else t['ar']
                try:
                    e, own = ear_script.ear(text)
                except ValueError:
                    continue
                if not e:
                    continue
                t['e'], t['eo'] = e, own
                if t.get('k') == 'v':
                    t['eu'] = ear_script.ear_units(text)[1]
                n += 1
    return n


# ---------------------------------------------------------------------------------------------------------------
# 5. Write
# ---------------------------------------------------------------------------------------------------------------
STYLES = {
    'bk_names': 'An Arabic alphabet teacher. Name the two letters separately in order, once each, with a brief pause between them. '
                'Say the full names Lām and Alif. Keep the final meem in Lām audible.',
    'bk_sound': 'A warm, patient Arabic teacher recording the sounds of a first reading book (a Qaida) for a six-year-old boy. '
                'Say only the one sound in the text, once, clearly, in classical Arabic with the correct point of articulation. '
                'A short vowel is one short beat and is never stretched. A long vowel is held for two beats. A final noon with sukoon must be heard. '
                'Do not say the name of the letter, do not add any other word, do not repeat it. Studio clarity, no echo.',
    'bk_word': 'A warm, patient Arabic teacher recording the words of a first reading book (a Qaida) for a six-year-old boy. '
               'Say only the word in the text, once, slowly and clearly, in classical Arabic. Sound every vowel mark exactly as written, '
               'including the vowel on the last letter: do not drop it and do not stop on a sukoon unless a sukoon is written. '
               'Short vowels are one beat, long vowels two beats, a doubled letter is held and released, a final noon with sukoon must be heard. '
               'No other word, no repetition. Studio clarity, no echo.',
    'bk_spell': 'A warm, patient Arabic teacher recording a first reading book (a Qaida) for a six-year-old boy. '
                'The text is a word cut into the pieces a child reads one at a time, and then the whole word. '
                'Say each piece on its own, then stay completely silent for half a second before the next piece. After the last piece and one more silence, '
                'say the last item smoothly as one word. Sound every vowel mark exactly as written, including final vowels. Never name the letters. '
                'Studio clarity, no echo.',
    'bk_name': 'A warm, patient Arabic teacher telling a six-year-old boy the name of a reading mark (fatha, kasra, sukoon and so on) for the first time. '
               'Say only the one word in the text, once, slowly and clearly, in classical Arabic, stopping on its last letter the way a teacher names a thing. '
               'No other word, no repetition. Studio clarity, no echo.',
    'bk_say': 'A warm, patient Arabic teacher speaking to a six-year-old boy whose turn it is to read aloud. '
              'Say only the words in the text, once, gently and invitingly, in classical Arabic, with every vowel mark sounded. '
              'No other word, no repetition. Studio clarity, no echo.',
    'bk_line': 'A warm, patient Arabic teacher reading a line from a first reading book (a Qaida) to a six-year-old boy who follows each word with his finger. '
               'Read the line once, slowly and evenly, in fully vowelled classical Arabic, with a very small gap between words. '
               'Sound every vowel inside the line; at the very end of the line stop naturally. Nothing before or after the line. Studio clarity, no echo.',
}


def js(obj):
    return json.dumps(obj, ensure_ascii=False, separators=(',', ':'))


def write_index(chapters, B, charts, sessions, marks):
    src = open(INDEX, encoding='utf-8').read()
    if BEGIN not in src or END not in src:
        die('index.html has no LESSON DATA block. It should sit where CHAPTERS is defined.')
    a, b = src.index(BEGIN), src.index(END) + len(END)
    block = '\n'.join([
        BEGIN,
        '    // Source: content/baghdadi_book.txt (the Qaida Baghdadiyya, pp. 13-53) followed by content/quran_stage.json.',
        '    const CHAPTERS = ' + js(chapters) + ';',
        '    // Sound clips recorded before the move to this book that say exactly what a grid cell says. A new recording under the cell\'s own id wins.',
        '    const CLIP_ALIAS = ' + js(B.alias) + ';',
        '    // Slow forms built from other clips: a word is spelled out with the grid sounds the child already knows, then said whole.',
        '    const AUDIO_CHAIN_MAP = ' + js(B.chains) + ';',
        '    // A grid cell that replaces an older card keeps that card\'s progress.',
        '    const MASTERY_CARRY = ' + js(B.carry) + ';',
        '    // The book\'s revision pages, as rows of card ids, and its timetable.',
        '    const BOOK_CHARTS = ' + js(charts) + ';',
        '    const BOOK_SESSIONS = ' + str(sessions) + ';',
        '    // The reading marks by name. A chapter that brings a new one carries "meet": what its one-time intro shows and plays.',
        '    const MARKS = ' + js(marks) + ';',
        END])
    src = src[:a] + block + src[b:]
    # voice styles for the parent console's re-record button
    lines = src.split('\n')
    si = [n for n, l in enumerate(lines) if l.lstrip().startswith('const TTS_STYLES = ')][0]
    styles = json.loads(lines[si].strip()[len('const TTS_STYLES = '):].rstrip(';'))
    styles.update(STYLES)
    lines[si] = '    const TTS_STYLES = ' + js(styles) + ';'
    open(INDEX, 'w', encoding='utf-8').write('\n'.join(lines))
    return styles


def write_job(B, chapters, styles, extra_jobs):
    ch_of = {t['id']: ch['id'] for ch in chapters for isl in ch['islands'] for t in isl['tiles']}
    clips = []
    for j in B.jobs:
        e = dict(j)
        e['chapter'] = ch_of.get(e['card'])
        e['task'] = 'book'
        clips.append(e)
    for e in extra_jobs:
        e = dict(e)
        e.setdefault('chapter', ch_of.get(e.get('card')))
        clips.append(e)
    old = {}
    if os.path.exists(JOB):
        try:
            old = json.load(open(JOB, encoding='utf-8'))
        except Exception:
            old = {}
    job = {
        'about': 'Every clip the Google voice has to make for Alif to Ayah. Written by tools/build_book.py. Run it with tools/voice_job.py (see audio-job/README.md).',
        'voice': 'Charon',
        'models': ['gemini-3.8-flash-tts', 'gemini-3.1-flash-tts-preview', 'gemini-2.5-pro-preview-tts', 'gemini-2.5-flash-preview-tts'],
        'models_note': 'tools/voice_job.py uses the first of these that answers. Newer Gemini speech models read the script exactly as written and take the style as a note; "<short pause>" is one of their own pause marks.',
        'output': {'format': 'mp3', 'sample_rate_hz': 24000, 'channels': 1, 'bitrate_kbps': 32, 'level_db': -18, 'peak_ceiling_db': -1.5},
        'styles': {k: styles[k] for k in sorted(set(c['style'] for c in clips)) if k in styles},
        'recipes': {'single': 'one recording, stored under "key"',
                    'tail': 'one recording of the pieces and then the whole word, stored under "key"; the whole word is then cut from its end and stored as "key__darj" (tools/voice_job.py does this)'},
        'counts': dict(collections.Counter(c['task'] for c in clips)),
        'clips': clips,
    }
    os.makedirs(os.path.dirname(JOB), exist_ok=True)
    with open(JOB, 'w', encoding='utf-8') as f:
        f.write('{\n')
        keys = [k for k in job if k != 'clips']
        for k in keys:
            f.write(' %s: %s,\n' % (json.dumps(k), json.dumps(job[k], ensure_ascii=False)))
        f.write(' "clips": [\n')
        f.write(',\n'.join('  ' + json.dumps(c, ensure_ascii=False) for c in clips))
        f.write('\n ]\n}\n')
    return job


def write_lesson_index(chapters, sessions):
    out = ['# Lesson index', '',
           'Written by `tools/build_book.py` from `content/baghdadi_book.txt` and `content/quran_stage.json`. Do not edit by hand.', '',
           'Chapters 1 to %d follow the Qaida Baghdadiyya page by page (%d sessions in the book\'s own timetable). The rest is the Quran stage.' % (len(BOOK_CHAPTERS), sessions), '']
    for ch in chapters:
        n = sum(len(i['tiles']) for i in ch['islands'])
        pg = ch.get('pg')
        out.append('## %d. %s (%s)' % (ch['id'], ch['enTitle'], ch['arTitle']))
        out.append('')
        out.append('%d lessons, %d cards%s' % (len(ch['islands']), n, (', book pages %d to %d' % tuple(pg) if pg and pg[0] != pg[1] else (', book page %d' % pg[0] if pg else ''))))
        out.append('')
        for k, isl in enumerate(ch['islands'], 1):
            out.append('%d. `%s` %s' % (k, isl['id'], isl.get('title', '')))
            out.append('   ' + ' ، '.join(t['ar'] for t in isl['tiles']))
        out.append('')
    open(LESSON_INDEX, 'w', encoding='utf-8').write('\n'.join(out) + '\n')


def main():
    ap = argparse.ArgumentParser(description='Build the lessons of Alif to Ayah from the book.')
    ap.add_argument('--check', action='store_true', help='check the master list and print a report; write nothing')
    a = ap.parse_args()
    blocks = read_book()
    problems, notes = check_blocks(blocks)
    quran = json.load(open(QURAN, encoding='utf-8'))
    legacy = json.load(open(LEGACY, encoding='utf-8'))
    verses = json.load(open(QTEXT, encoding='utf-8'))
    B = Build(blocks, quran['chapters'], legacy, verses)
    book, sessions = build_book_chapters(B, quran['letters'])
    for ch in book:
        ch['f'] = dict(shapes=1, pairs=1, decode=1, book=1)
    book[0]['f'] = dict(shapes=1, trace=1, book=1)
    chapters = book + quran_chapters(quran['chapters'])
    charts = build_charts(B, chapters)
    chapters = finish(chapters)
    marks, name_jobs = add_meets(chapters)
    heard = add_ear(chapters)
    # report
    cards = sum(len(i['tiles']) for c in chapters[:len(BOOK_CHAPTERS)] for i in c['islands'])
    print('book: %d chapters, %d lessons, %d cards, %d sessions' % (len(book), sum(len(c['islands']) for c in book), cards, sessions))
    print('quran stage: %d chapters, %d cards' % (len(chapters) - len(book), sum(len(i['tiles']) for c in chapters[len(book):] for i in c['islands'])))
    for k, v in sorted(B.report.items()):
        print('  %-40s %d' % (k, v))
    print('clips to record: %d (%s)' % (len(B.jobs), ', '.join('%s %d' % kv for kv in sorted(collections.Counter(j['style'] for j in B.jobs).items()))))
    print('mark intros: %d chapters, %d names to record' % (sum(1 for c in chapters if c.get('meet')), len(name_jobs)))
    print('reading aloud: %d cards carry what the ear should hear' % heard)
    print('grid cells voiced today by older clips: %d' % len(B.alias))
    for n in notes:
        print('note: ' + n)
    for p in problems:
        print('PROBLEM: ' + p)
    if sessions != 70:
        print('PROBLEM: the book has 70 sessions; the master list adds up to %d' % sessions)
        problems.append('sessions')
    if problems:
        print('%d problem(s). Nothing written.' % len(problems))
        return 1
    if a.check:
        return 0
    styles = write_index(chapters, B, charts, sessions, marks)
    write_job(B, chapters, styles, name_jobs + say_jobs(chapters) + quran.get('voice_fixes', []))
    write_lesson_index(chapters, sessions)
    print('written: index.html (LESSON DATA), audio-job/job.json, content/lesson_index.md')
    return 0


if __name__ == '__main__':
    sys.exit(main())
