#!/usr/bin/env python3
"""Decode every card's own clip (the one the app plays for it) to 16 kHz mono, for tools/ear_eval.
Writes clips.f32 (all sound, one after another) and cards.json (each card, what the ear should hear, where its sound is).
Needs ffmpeg on the PATH (or FFMPEG=/path/to/ffmpeg).   python3 tools/ear_eval/clips.py OUT_DIR"""
import base64, concurrent.futures as cf, json, os, subprocess, sys
import numpy as np
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.join(ROOT, 'tests'))
import fixtures as F
OUT = sys.argv[1] if len(sys.argv) > 1 else '/tmp/ear_eval'
FFMPEG = os.environ.get('FFMPEG', 'ffmpeg')
os.makedirs(OUT, exist_ok=True)
D = F.load_app_data()
clips, slices, alias = D['clips'], D['slices'], D['alias']


def decode(key):
    if key in clips:
        raw = base64.b64decode(clips[key]['mp3Base64'])
        out = subprocess.run([FFMPEG, '-v', 'error', '-i', 'pipe:0', '-ac', '1', '-ar', '16000', '-f', 'f32le', 'pipe:1'], input=raw, capture_output=True).stdout
        return np.frombuffer(out, np.float32).copy()
    if key in slices:
        s = slices[key]; a = decode(s['src'])
        return None if a is None else a[int(s['startMs'] * 16):int(s['endMs'] * 16)]
    if key in alias:
        return decode(alias[key])
    return None


def key_of(tid):      # the app's quizAudioKey: the bare reading when there is one
    for k in (tid + '__darj', tid):
        if k in clips or k in slices or k in alias:
            return k
    return None


def kind(ch, t):
    if t.get('k'): return t['k']
    if t.get('sc') == 'letter': return 'l'
    if t.get('eu'): return 'v'
    if ' ' in t['ar'].strip(): return 'p'
    return 'w' if len(t.get('e', '')) > 3 else 'c'


REFS = {k: v['ref'] for k, v in json.load(open(os.path.join(ROOT, 'content', 'quran_ear.json'), encoding='utf-8'))['verses'].items()}
tiles = [(ch, isl, t) for ch in D['chapters'] for isl in ch['islands'] for t in isl['tiles'] if t.get('e')]
with cf.ThreadPoolExecutor(4) as ex:
    sounds = list(ex.map(lambda x: (lambda k: (k, decode(k) if k else None))(key_of(x[2]['id'])), tiles))
cards, at = [], 0
with open(os.path.join(OUT, 'clips.f32'), 'wb') as f:
    for (ch, isl, t), (key, a) in zip(tiles, sounds):
        if a is None or len(a) < 1600: continue
        ar = t['ar']; has = lambda *cp: any(chr(c) in ar for c in cp)      # noqa: E731
        cards.append(dict(id=t['id'], key=key, ar=ar, k=kind(ch, t), stage='quran' if 'oldId' in ch else 'book', ch=ch['id'], isl=isl['id'], verse=bool(t.get('surah') and t.get('ayah')), ref=REFS.get(t['id']),
                          card=dict(e=t['e'], u=t.get('eu'), tanween=has(0x64B, 0x64C, 0x64D), sukoon=has(0x652, 0x6E1), shaddah=has(0x651)), at=at, n=len(a)))
        f.write(a.astype('<f4').tobytes()); at += len(a)
json.dump(cards, open(os.path.join(OUT, 'cards.json'), 'w', encoding='utf-8'), ensure_ascii=False)
import collections
print(len(tiles), 'cards with a reading;', len(cards), 'with a clip;', round(at / 16000 / 60, 1), 'minutes of sound;', dict(collections.Counter((c['stage'], c['k']) for c in cards)))
