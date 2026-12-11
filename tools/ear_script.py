#!/usr/bin/env python3
"""What the listening ear should hear for a card.

The ear on the device (HisnLabs tajweed-v2) writes what it hears in a phonetic script of 42 symbols: the letters,
the three short vowels, three long-vowel symbols written once per count, and a few marks of recitation. This file
turns a card's text into that script, read the way the book reads it and the voice clips say it:

  - every vowel is sounded, also on the last letter (دَرَسَ is "darasa", not "daras")
  - tanween is a vowel and a noon (بًا is "ban")
  - a long vowel is two counts (بَا -> ب َ ا ا)
  - a doubled letter is written twice (عَلَّمَ -> ع َ ل ل َ م َ)
  - a silent letter writes nothing (the alif after tanween, the laam before a sun letter)

ear(text) returns (symbols, owners): owners[i] is the index of the letter of the text that symbol i belongs to,
counted over the letters of the whole text, so the app can point at the letter that was misread.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import arabic as A  # noqa: E402

LONG_A, LONG_I, LONG_U = 'ا', chr(0x06e6), chr(0x06e5)      # alif, small yaa, small waw: the long vowels, one per count
SYMBOLS = list('ءبتثجحخدذرزسشصضطظعغفقكلمنهوي') + [LONG_A, LONG_I, LONG_U, A.FATHA, A.DAMMA, A.KASRA,
                                                   chr(0x06ea), chr(0x0640), chr(0x0672), chr(0x0687), chr(0x06ba), chr(0x06fe), chr(0x06dc), chr(0x0619)]
COUNTS = 2                                                   # a natural long vowel
SUN = 'تثدذرزسشصضطظلن'
TANWEEN_VOWEL = {A.FATHATAN: A.FATHA, A.KASRATAN: A.KASRA, A.DAMMATAN: A.DAMMA}
# words whose long vowel is not written in ordinary spelling
UNWRITTEN_LONG = {'ذَلِكَ': 0, 'هَذَا': 0, 'هَذِهِ': 0, 'لَكِنْ': 0, 'لَكِنَّ': 0, 'هَؤُلَاءِ': 0, 'أُولَئِكَ': 2}
ALLAH = {'الله', 'لله'}


def ear(text):
    """The phonetic script of a card and, for each symbol, the letter it belongs to."""
    out, own, base = [], [], 0
    words = [w for w in A.strip_punct(text.replace('✽', ' ').replace('/', ' ')).split() if w]
    for wi, word in enumerate(words):
        us = A.units(A.normalise(word))
        bare = A.strip_marks(word)
        extra_long = UNWRITTEN_LONG.get(A.normalise(word))

        def put(sym, i):
            out.append(sym)
            own.append(base + i)

        skip = set()
        # the definite article and other words that open with a silent alif
        if us and us[0][0] == 'ا' and not us[0][1]:
            if len(us) > 1 and us[1][0] == 'ل' and not us[1][1].replace(A.SUKUN, ''):
                if wi == 0:
                    put('ء', 0)
                    put(A.FATHA, 0)
                skip.add(0)
                if len(us) > 2 and A.SHADDA in us[2][1] and us[2][0] in SUN and us[2][0] != 'ل':
                    skip.add(1)                      # the laam is not said before a sun letter
                elif len(us) > 2 and us[2][0] == 'ل' and A.SHADDA in us[2][1]:
                    skip.add(1)                      # الله, اللَّيْل: one doubled laam
            else:
                if wi == 0:
                    third = us[2][1] if len(us) > 2 else ''
                    put('ء', 0)
                    put(A.DAMMA if A.DAMMA in third else A.KASRA, 0)
                skip.add(0)
        for i, (l, m) in enumerate(us):
            if i in skip:
                continue
            prev = us[i - 1][1] if i else ''
            nxt = us[i + 1] if i + 1 < len(us) else None
            if l == 'آ':
                put('ء', i); put(A.FATHA, i)
                for _ in range(COUNTS):
                    put(LONG_A, i)
                continue
            if not m and l in 'اى':
                if A.FATHATAN in prev:
                    continue                          # the alif that carries tanween is silent
                if i and us[i - 1][0] == 'و' and not us[i - 1][1] and i == len(us) - 1:
                    continue                          # the alif after the waw of the plural
                for _ in range(COUNTS):
                    put(LONG_A, i)
                continue
            if not m and l == 'و' and i and A.DAMMA in prev:
                for _ in range(COUNTS):
                    put(LONG_U, i)
                continue
            if not m and l == 'ي' and i and A.KASRA in prev:
                for _ in range(COUNTS):
                    put(LONG_I, i)
                continue
            c = 'ء' if l in A.HAMZAS else ('ت' if m else 'ه') if l == 'ة' else 'ي' if l == 'ى' else l
            put(c, i)
            if A.SHADDA in m:
                put(c, i)
            for v in (A.FATHA, A.KASRA, A.DAMMA):
                if v in m:
                    put(v, i)
            for t, v in TANWEEN_VOWEL.items():
                if t in m:
                    put(v, i); put('ن', i)
            if A.DAGGER in m or (extra_long == i and A.FATHA in m):
                for _ in range(COUNTS):
                    put(LONG_A, i)
            if bare in ALLAH and l == 'ل' and nxt and nxt[0] == 'ه' and A.FATHA not in m:
                put(A.FATHA, i)                       # اللهِ written without its fatha and dagger alif
                for _ in range(COUNTS):
                    put(LONG_A, i)
        base += len(us)
    return ''.join(out), own


def letters_of(text):
    """The letters of a card in the order ear() counts them: [(word index, letter index in the word, letter)]."""
    res = []
    for wi, word in enumerate(w for w in A.strip_punct(text.replace('✽', ' ').replace('/', ' ')).split() if w):
        for li, (l, _) in enumerate(A.units(A.normalise(word))):
            res.append((wi, li, l))
    return res


if __name__ == '__main__':
    for t in sys.argv[1:] or ['بَ', 'بًا', 'بَا', 'بِي', 'بُو', 'عَلَّمَ', 'آ', 'أَبْوَا', 'الدِّهَانُ', 'قُلْ', 'فَاطِمَةُ', 'هُدُوئِهِ', 'إِلَى', 'أَكْلٌ',
                              'الْكِتَابُ وِعَاءٌ', 'فِي الْقُرْآنِ الْكَرِيمِ', 'أَسْمَاءُ اللهِ تَعَالَى', 'يَا أَبَتِ افْعَلْ مَا تُؤْمَرُ', 'ذَلِكَ']:
        s, o = ear(t)
        print(t, '->', ' '.join(s), o)
