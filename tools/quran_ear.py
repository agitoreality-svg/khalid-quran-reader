#!/usr/bin/env python3
"""What the listening ear should hear for each Quran verse in the app, word by word.

The ear's model (HisnLabs tajweed-v2) was trained on Quran recitation written in a phonetic script. The same people
publish the tool that writes any verse in that script: the Python package `quran-transcript` (MIT). This file uses it
once, and keeps the result in content/quran_ear.json, so that building the app does not need the package.

    pip install quran-transcript
    python3 tools/quran_ear.py            # rewrites content/quran_ear.json
    python3 tools/quran_ear.py --check    # only says whether the file is up to date

For each verse card (a card with a surah and an ayah number) it writes:
  e   the verse read on without stopping, in the ear's script
  eu  the verse as units, each a list of the ways that unit may rightly be read. A unit is one word; where two or
      three words run into each other (a noon merged into the next word) they are one unit, written {"n": 2, "a": [...]}.
      The ways: read on from the word before (the first), begun afresh after a pause, stopped on, or both.
"""
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'tools')); sys.path.insert(0, os.path.join(ROOT, 'tests'))
OUT = os.path.join(ROOT, 'content', 'quran_ear.json')
SURAHS = {'الفاتحة': 1, 'الأنعام': 6, 'الصافات': 37, 'العصر': 103, 'الكوثر': 108, 'الإخلاص': 112, 'الفلق': 113, 'الناس': 114}
MARKS = re.compile('[ً-ْٰۖ-ۭـ]')
HAMZA, VOWELS = 'ء', 'َُِ'


def surah_number(name):
    bare = MARKS.sub('', name).replace('سورة', '').strip()
    return {MARKS.sub('', k): v for k, v in SURAHS.items()}.get(bare)


def ayah_number(text):
    return int(''.join(str('٠١٢٣٤٥٦٧٨٩'.index(c)) for c in text))


def distance(a, b):
    prev = list(range(len(b) + 1))
    for i, x in enumerate(a, 1):
        cur = [i]
        for j, y in enumerate(b, 1):
            cur.append(min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (x != y)))
        prev = cur
    return prev[-1]


def group(tokens, alone):
    """Which words each sound group covers: the split of the words into len(tokens) runs that reads most like the groups."""
    T, W = len(tokens), len(alone)
    if T == W:
        return [1] * T
    best = {(0, 0): (0, [])}
    for t in range(1, T + 1):
        for w in range(t, W - (T - t) + 1):
            for k in range(1, 4):
                p = best.get((t - 1, w - k))
                if p is None:
                    continue
                cost = p[0] + distance(tokens[t - 1], ''.join(alone[w - k:w]))
                if (t, w) not in best or cost < best[(t, w)][0]:
                    best[(t, w)] = (cost, p[1] + [k])
    return best[(T, W)][1]


def verse_units(sura, aya, phonetize, uthmani):
    words = uthmani.split(' ')
    tokens = phonetize(uthmani, sura).split(' ')
    alone = []
    for w in words:
        try:
            alone.append(phonetize(w, sura).replace(' ', ''))
        except Exception:                               # a word the tool cannot read on its own
            alone.append('')
    units, at = [], 0
    for tok, n in zip(tokens, group(tokens, alone)):
        mine = alone[at:at + n]
        ways = [tok]
        if n == 1 and mine[0]:
            s = mine[0]
            fresh = len(s) > 1 and s[0] == HAMZA and s[1] in VOWELS and not tok.startswith(HAMZA)      # the joining alif, sounded at a fresh start
            ways += [s[:2] + tok if fresh else tok, s, s[2:] if fresh else s]
        elif all(mine):
            ways.append(''.join(mine))
        ways = [x for k, x in enumerate(ways) if x and x not in ways[:k]]
        units.append(ways if n == 1 else {'n': n, 'a': ways})
        at += n
    return ''.join(tokens), units, len(words)


def build():
    import fixtures as F
    import ear_script as ES
    from quran_transcript import Aya, quran_phonetizer, default_moshaf
    from importlib.metadata import version

    def phonetize(text, sura):
        return quran_phonetizer(text, default_moshaf, remove_spaces=False, sura_idx=sura).phonemes
    D = F.load_app_data()
    out = {'about': 'Quran verses in the listening ear\'s phonetic script, word by word. Written by tools/quran_ear.py with quran-transcript %s. Do not edit by hand.'
                    % version('quran-transcript'), 'verses': {}}
    for ch in D['chapters']:
        for isl in (ch.get('allIslands') or ch['islands']):
            for t in isl['tiles']:
                if not (t.get('surah') and t.get('ayah')):
                    continue
                sura, aya = surah_number(t['surah']), ayah_number(t['ayah'])
                if not sura:
                    sys.exit('no surah number for %s (%s)' % (t['id'], t['surah']))
                e, units, n_words = verse_units(sura, aya, phonetize, Aya(sura, aya).get().uthmani)
                shown = len(t.get('words') or t['ar'].replace('ۚ', ' ').split())
                if n_words != shown or sum(1 if isinstance(u, list) else u['n'] for u in units) != shown:
                    sys.exit('%s: %d words in the Quran text, %d on the card' % (t['id'], n_words, shown))
                bad = sorted(set(c for u in units for w in (u if isinstance(u, list) else u['a']) for c in w if c not in ES.SYMBOLS))
                if bad:
                    sys.exit('%s: symbols the ear does not know: %s' % (t['id'], ' '.join(bad)))
                out['verses'][t['id']] = {'ref': '%d:%d' % (sura, aya), 'e': e, 'eu': units}
    return out


def dump(data):
    lines = ['{', ' "about": %s,' % json.dumps(data['about'], ensure_ascii=False), ' "verses": {']
    lines.append(',\n'.join('  %s: %s' % (json.dumps(k), json.dumps(v, ensure_ascii=False)) for k, v in data['verses'].items()))
    lines += [' }', '}', '']
    return '\n'.join(lines)


if __name__ == '__main__':
    text = dump(build())
    if '--check' in sys.argv:
        same = os.path.exists(OUT) and open(OUT, encoding='utf-8').read() == text
        print('content/quran_ear.json is up to date' if same else 'content/quran_ear.json is OUT OF DATE: run tools/quran_ear.py')
        sys.exit(0 if same else 1)
    with open(OUT, 'w', encoding='utf-8') as f:
        f.write(text)
    print('written: content/quran_ear.json (%d verses)' % len(json.loads(text)['verses']))
