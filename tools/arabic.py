"""Small Arabic text helpers shared by tools/build_book.py and tools/voice_job.py.

Nothing here knows about the app. It only reads fully vowelled Arabic the way the Qaida teaches it:
letters with their marks, cut into the reading chunks a teacher would say one at a time.
"""
import re

FATHA, DAMMA, KASRA = '\u064e', '\u064f', '\u0650'
FATHATAN, DAMMATAN, KASRATAN = '\u064b', '\u064c', '\u064d'
SHADDA, SUKUN, DAGGER, TATWEEL = '\u0651', '\u0652', '\u0670', '\u0640'
SHORT = FATHA + DAMMA + KASRA
TANWEEN = FATHATAN + DAMMATAN + KASRATAN
MARKS = SHORT + TANWEEN + SHADDA + SUKUN + DAGGER
ALL_MARKS_RE = re.compile('[\u064b-\u065f\u0670\u06d6-\u06ed\u08d3-\u08ff\u0640]')
PUNCT = '.،:؛!؟'
HAMZAS = 'ءأإؤئ'
NO_FORWARD_JOIN = 'اأإآدذرزوؤءةى'      # letters that never join to the letter after them
HEAVY = 'خصضطظغق'
QALQALAH = 'قطبجد'
MARK_ORDER = {FATHATAN: 0, DAMMATAN: 1, KASRATAN: 2, FATHA: 3, DAMMA: 4, KASRA: 5, SHADDA: 6, SUKUN: 7, DAGGER: 8}


def is_letter(ch):
    return '\u0621' <= ch <= '\u064a' and ch != TATWEEL


def strip_marks(text):
    return ALL_MARKS_RE.sub('', text)


def strip_punct(text):
    return re.sub('[' + re.escape(PUNCT) + ']', '', text).strip()


def units(word):
    """'دَرَسَ' -> [('د','َ'), ('ر','َ'), ('س','َ')]. Marks are put in one fixed order."""
    out = []
    for ch in word:
        if is_letter(ch):
            out.append([ch, ''])
        elif ch in MARKS:
            if not out:
                raise ValueError('mark before any letter in %r' % word)
            out[-1][1] += ch
        elif ch == TATWEEL:
            continue
        else:
            raise ValueError('unexpected character %r (U+%04X) in %r' % (ch, ord(ch), word))
    return [(l, ''.join(sorted(set(m), key=lambda x: MARK_ORDER[x]))) for l, m in out]


def normalise(word):
    """Same word with its marks in the fixed order."""
    return ''.join(l + m for l, m in units(word))


def _vowel(m):
    for v in SHORT + TANWEEN:
        if v in m:
            return v
    return ''


def chunks(word):
    """Cut a word into the pieces a teacher says one at a time.

    A new piece starts at every letter that carries a vowel. A letter with sukoon, a long-vowel letter,
    the alif after fathatan and a doubled letter all stay with the piece before them, because none of them
    can be said alone (the book: 'the letter before it is pronounced with it').
    Returns a list of pieces; each piece is a list of (letter, marks).
    """
    us = units(word)
    out = []
    for i, (l, m) in enumerate(us):
        v = _vowel(m)
        starts = False
        if l == 'آ':
            starts = True
        elif v and SHADDA not in m:
            starts = True
        if i == 0:
            starts = True
        if starts:
            out.append([(l, m)])
        else:
            out[-1].append((l, m))
    return out


def chunk_text(piece):
    return ''.join(l + m for l, m in piece)


def chunk_kind(piece):
    """What a piece is, for colour and for finding its sound in the grids.

    Returns (kind, letter, vowel):
      kind: 'short' (بَ) | 'long' (بَا بِي بُو) | 'tanween' (بًا بٍ بٌ) | 'leen' (بَوْ بَيْ) | 'closed' (بَلْ) |
            'double' (holds a shaddah) | 'other'
    """
    l0, m0 = piece[0]
    v = _vowel(m0)
    rest = piece[1:]
    if any(SHADDA in m for _, m in piece):
        return 'double', l0, v
    if l0 == 'آ' and not rest:
        return 'long', 'ء', FATHA
    if not v:
        return 'other', l0, ''
    if v in TANWEEN:
        if not rest or (v == FATHATAN and len(rest) == 1 and rest[0][0] in 'اى' and not rest[0][1]):
            return 'tanween', l0, v
        return 'other', l0, v
    if not rest:
        return 'short', l0, v
    if len(rest) == 1:
        l1, m1 = rest[0]
        if not m1 and ((v == FATHA and l1 in 'اى') or (v == KASRA and l1 == 'ي') or (v == DAMMA and l1 == 'و')):
            return 'long', l0, v
        if m1 == SUKUN and v == FATHA and l1 in 'وي':
            return 'leen', l0, v
        if m1 == SUKUN:
            return 'closed', l0, v
    return 'other', l0, v


def sound_letter(l):
    """The letter as it sounds: every hamza seat is a hamza, a voiced taa marbuta is a taa."""
    if l in HAMZAS or l == 'آ':
        return 'ء'
    if l == 'ة':
        return 'ت'
    return l


def phonetic_word(word):
    """One word spelled for the voice: tanween written out as a vowel and a noon, so it is never dropped."""
    us = units(word)
    out, skip = '', False
    for i, (l, m) in enumerate(us):
        if skip:
            skip = False
            continue
        tn = [x for x in TANWEEN if x in m]
        if tn:
            short = {FATHATAN: FATHA, KASRATAN: KASRA, DAMMATAN: DAMMA}[tn[0]]
            out += ('ت' if l == 'ة' else l) + m.replace(tn[0], short) + 'ن' + SUKUN
            if tn[0] == FATHATAN and i + 1 < len(us) and us[i + 1][0] in 'اى' and not us[i + 1][1]:
                skip = True
        else:
            out += l + m
    return out


def phonetic(text):
    """Every word of a short text spelled for the voice (see phonetic_word). Punctuation is dropped."""
    return ' '.join(phonetic_word(w) for w in strip_punct(text).split())


def with_joins(pieces):
    """Texts of the pieces with a tatweel on each side of a join, so every piece keeps its joined shape
    when it is shown as its own tile."""
    texts = []
    for i, piece in enumerate(pieces):
        t = chunk_text(piece)
        if i > 0:
            prev_last = pieces[i - 1][-1][0]
            if prev_last not in NO_FORWARD_JOIN and piece[0][0] != 'ء':
                t = TATWEEL + t
        if i < len(pieces) - 1:
            last = piece[-1][0]
            nxt = pieces[i + 1][0][0]
            if last not in NO_FORWARD_JOIN and nxt != 'ء':
                t = t + TATWEEL
        texts.append(t)
    return texts


_TR = {'ء': "'", 'أ': "'", 'إ': "'", 'ؤ': "'", 'ئ': "'", 'آ': "'aa", 'ا': 'a', 'ب': 'b', 'ت': 't', 'ة': 't', 'ث': 'th', 'ج': 'j', 'ح': 'h', 'خ': 'kh',
       'د': 'd', 'ذ': 'dh', 'ر': 'r', 'ز': 'z', 'س': 's', 'ش': 'sh', 'ص': 's', 'ض': 'd', 'ط': 't', 'ظ': 'dh', 'ع': "'", 'غ': 'gh', 'ف': 'f',
       'ق': 'q', 'ك': 'k', 'ل': 'l', 'م': 'm', 'ن': 'n', 'ه': 'h', 'و': 'w', 'ي': 'y', 'ى': 'a'}
_V = {FATHA: 'a', KASRA: 'i', DAMMA: 'u', FATHATAN: 'an', KASRATAN: 'in', DAMMATAN: 'un'}


def translit_piece(piece):
    s = ''
    prev_v = ''
    for i, (l, m) in enumerate(piece):
        v = _vowel(m)
        if not m and i > 0 and ((prev_v == FATHA and l in 'اى') or (prev_v == KASRA and l == 'ي') or (prev_v == DAMMA and l == 'و')):
            s += _V[prev_v]            # long vowel: double it
            prev_v = ''
            continue
        if not m and i > 0 and prev_v == FATHATAN and l in 'اى':
            continue                   # the silent alif after fathatan
        if not m and l == 'ا':
            s += 'a' if i == 0 else ''  # joining alif (al-)
            prev_v = ''
            continue
        if l == 'ا' and v:
            s += _V[v]                  # a written vowel on the alif (اَلْ)
            prev_v = v
            continue
        if not m and l == 'ل' and i + 1 < len(piece) and SHADDA in piece[i + 1][1]:
            continue                    # the silent laam before a sun letter
        c = _TR.get(l, '?')
        if l == 'آ':
            s += c
            prev_v = ''
            continue
        if SHADDA in m:
            c = c + c
        s += c + _V.get(v, '')
        prev_v = v
    return s


def translit(word):
    t = '-'.join(translit_piece(p) for p in chunks(word)).replace("''", "'")
    t = t.strip("'") if t.strip("'") else t
    return t[:1].upper() + t[1:]


def arabic_number(n):
    return ''.join('٠١٢٣٤٥٦٧٨٩'[int(d)] for d in str(n))
