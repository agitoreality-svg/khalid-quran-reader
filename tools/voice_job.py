#!/usr/bin/env python3
"""Makes the voice clips for Alif to Ayah and writes them into index.html.

  export GEMINI_API_KEY=...             (never put the key in a file in this repo)
  python3 tools/voice_job.py            make every clip that is still missing, in book order
  python3 tools/voice_job.py --status   what is voiced, what is missing, chapter by chapter (no key needed)

Other ways to run it
  --chapter 2 --chapter 3     only these chapters                --page 15            only this page of the book
  --only p15a_01__darj ...    only these clip keys               --limit 40           stop after this many clips
  --task fix                  only the corrections to older clips (default: book and fix)
  --force                     remake clips this tool already made
  --jobs 4                    how many clips to make at the same time (default 4)
  --tries 3                   attempts per clip before it is reported as failed
  --no-listen                 skip the listening check (not recommended)
  --model NAME                use this voice model instead of trying the ones in audio-job/job.json
  --dry-run                   list what would be made            --mock   test tones instead of the API (pipeline test only)

What it does for each clip in audio-job/job.json
  1. Asks Gemini TTS (voice Charon) to say the script.
  2. Trims silence, levels the clip, and saves it as a small mono MP3.
  3. Listens to it with Gemini and compares what was heard with the script. A single sound is checked by asking
     which of several look-alike sounds was said. A clip that fails is made again, up to --tries times.
  4. Writes the clip into EMBEDDED_CLIPS in index.html. Lessons appear in the app by themselves once all their clips exist.
  For a word recorded as "piece ... piece ... whole word" it also finds where the whole word starts and writes that into
  BOOK_SLICES, so the app can play the word alone. If the pauses cannot be found it records the whole word separately.

Safe to stop and run again: finished clips are skipped. A clip whose script changed since it was made is made again.
Everything it could not make is listed in audio-job/report.json. Needs Python 3.9+ and ffmpeg. No Python packages.
"""
import argparse, base64, collections, concurrent.futures, json, os, random, re, subprocess, sys, tempfile, threading, time, urllib.error, urllib.request

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import arabic as A

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
INDEX = os.path.join(ROOT, 'index.html')
JOBFILE = os.path.join(ROOT, 'audio-job', 'job.json')
REPORT = os.path.join(ROOT, 'audio-job', 'report.json')
BASE = 'https://generativelanguage.googleapis.com/v1beta/'
PAUSE = '<short pause>'
TAG = 'voice-job'
LISTEN_MODELS = ['gemini-flash-latest', 'gemini-2.5-flash']
print_lock = threading.Lock()


def say(*a):
    with print_lock:
        print(*a, flush=True)


# ------------------------------------------------------------------------------------------------ Google calls
def post(path, body, key, timeout=90):
    req = urllib.request.Request(BASE + path, data=json.dumps(body).encode(), headers={'Content-Type': 'application/json', 'x-goog-api-key': key})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.loads(r.read())


def call_with_backoff(fn, tries=5):
    """Runs fn(); waits and tries again when Google answers 'too many requests' or a passing server error."""
    delay = 2.0
    for n in range(tries):
        try:
            return fn()
        except urllib.error.HTTPError as e:
            body = e.read()[:300].decode('utf-8', 'replace')
            if e.code in (429, 500, 502, 503, 504) and n < tries - 1:
                time.sleep(delay + random.random())
                delay = min(delay * 2, 40)
                continue
            raise RuntimeError('HTTP %s %s' % (e.code, body))
        except (urllib.error.URLError, TimeoutError) as e:
            if n < tries - 1:
                time.sleep(delay)
                delay = min(delay * 2, 40)
                continue
            raise RuntimeError('network: %s' % e)


def tts_interactions(model, voice, style, script, key):
    """The current Gemini speech call. The text is read exactly as written; the style rides along as a note.
    Returns audio bytes (a WAV file, 24 kHz mono)."""
    body = {'model': model,
            'input': [{'type': 'user_input', 'content': [{'type': 'text', 'text': script, 'annotations': [{'type': 'speech_metadata', 'style': style}]}]}],
            'response_format': {'type': 'audio'},
            'generation_config': {'speech_config': [{'voice': voice}]}}
    data = call_with_backoff(lambda: post('interactions', body, key))
    found = None
    for step in data.get('steps', []):
        if step.get('type') == 'model_output':
            for c in step.get('content', []):
                if c.get('type') == 'audio' and c.get('data'):
                    found = c['data']
    if not found:
        raise RuntimeError('no audio in the answer')
    return base64.b64decode(found)


def tts_generate_content(model, voice, style, script, key):
    """The older Gemini speech call (the one the app's own re-record button uses). Returns raw 24 kHz PCM."""
    body = {'contents': [{'role': 'user', 'parts': [{'text': style + '\nPronounce strictly: ' + script}]}],
            'generationConfig': {'responseModalities': ['AUDIO'], 'speechConfig': {'voiceConfig': {'prebuiltVoiceConfig': {'voiceName': voice}}}}}
    data = call_with_backoff(lambda: post('models/%s:generateContent' % model, body, key))
    return base64.b64decode(data['candidates'][0]['content']['parts'][0]['inlineData']['data'])


def tts(job, entry, key, model):
    style = job['styles'].get(entry.get('style') or '', '') or next(iter(job['styles'].values()))
    calls = [tts_interactions, tts_generate_content] if not model.startswith('gemini-2.') else [tts_generate_content, tts_interactions]
    last = None
    for fn in calls:
        try:
            return fn(model, job['voice'], style, entry['script'], key)
        except Exception as e:      # try the other call shape before giving up on this model
            last = e
    raise RuntimeError(str(last))


def pick_model(job, key, forced):
    """Finds the first voice model in the job that answers. One tiny request per model."""
    names = [forced] if forced else job['models']
    probe = {'script': 'بَ', 'style': 'bk_sound'}
    errors = []
    for m in names:
        try:
            audio = tts(job, probe, key, m)
            if len(audio) > 2000:
                return m
            errors.append('%s: empty audio' % m)
        except Exception as e:
            errors.append('%s: %s' % (m, str(e)[:160]))
    raise SystemExit('No voice model answered.\n  ' + '\n  '.join(errors) + '\nCheck the key, or name a current Gemini speech model with --model.')


def pick_listener(key, forced):
    names = [forced] if forced else LISTEN_MODELS
    for m in names:
        try:
            post('models/%s:generateContent' % m, {'contents': [{'role': 'user', 'parts': [{'text': 'Answer with the single word OK.'}]}]}, key, timeout=40)
            return m
        except Exception:
            continue
    return None


# ------------------------------------------------------------------------------------------------ audio
def run(cmd, **k):
    return subprocess.run(cmd, stdin=subprocess.DEVNULL, timeout=180, **k)


def to_wav(audio, path):
    """Whatever Google sent (WAV file or bare PCM) -> 24 kHz mono WAV."""
    with tempfile.NamedTemporaryFile(suffix='.bin', delete=False) as f:
        f.write(audio)
        raw = f.name
    try:
        head = ['-i', raw] if audio[:4] == b'RIFF' else ['-f', 's16le', '-ar', '24000', '-ac', '1', '-i', raw]
        run(['ffmpeg', '-nostdin', '-v', 'error', '-y'] + head + ['-ar', '24000', '-ac', '1', path], check=True)
    finally:
        os.unlink(raw)


def encode(audio, out):
    """-> (mp3 bytes, duration ms). Silence trimmed (80 ms kept at the end), one fixed gain, small mono MP3."""
    with tempfile.TemporaryDirectory() as d:
        src, wav, mp3 = os.path.join(d, 'a.wav'), os.path.join(d, 'b.wav'), os.path.join(d, 'c.mp3')
        to_wav(audio, src)
        trim = 'silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.04,areverse,silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.08,areverse'
        run(['ffmpeg', '-nostdin', '-v', 'error', '-y', '-i', src, '-af', trim, wav], check=True)
        m = run(['ffmpeg', '-nostdin', '-hide_banner', '-i', wav, '-af', 'volumedetect', '-f', 'null', '-'], capture_output=True, text=True).stderr
        mean, peak = re.search(r'mean_volume: (-?[\d.]+)', m), re.search(r'max_volume: (-?[\d.]+)', m)
        gain = 0.0
        if mean and peak:
            gain = min(out.get('level_db', out.get('loudness_lufs', -18)) - float(mean.group(1)), out['peak_ceiling_db'] - float(peak.group(1)))
        run(['ffmpeg', '-nostdin', '-v', 'error', '-y', '-i', wav, '-af', 'volume=%.2fdB' % gain, '-ar', str(out['sample_rate_hz']), '-ac', str(out['channels']),
             '-c:a', 'libmp3lame', '-b:a', '%dk' % out['bitrate_kbps'], mp3], check=True)
        return open(mp3, 'rb').read(), probe_ms(mp3)


def probe_ms(path):
    dur = run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', path], capture_output=True, text=True).stdout.strip()
    return int(round(float(dur or 0) * 1000))


def spoken_parts(mp3_bytes, min_gap=0.2):
    """The stretches of speech in a clip, as (start ms, end ms), split wherever there is a pause of at least min_gap seconds."""
    with tempfile.NamedTemporaryFile(suffix='.mp3', delete=False) as f:
        f.write(mp3_bytes)
        path = f.name
    try:
        total = probe_ms(path)
        err = run(['ffmpeg', '-nostdin', '-hide_banner', '-i', path, '-af', 'silencedetect=noise=-36dB:d=%.2f' % min_gap, '-f', 'null', '-'], capture_output=True, text=True).stderr
    finally:
        os.unlink(path)
    starts = [float(x) * 1000 for x in re.findall(r'silence_start: (-?[\d.]+)', err)]
    ends = [float(x) * 1000 for x in re.findall(r'silence_end: (-?[\d.]+)', err)]
    gaps = list(zip(starts, ends + [total] * (len(starts) - len(ends))))
    parts, at = [], 0.0
    for s, e in gaps:
        if s - at > 60:
            parts.append((int(at), int(s)))
        at = e
    if total - at > 60:
        parts.append((int(at), int(total)))
    return parts, total


def mock_audio(entry):
    """Test tones with the same shape as the real thing: one tone per spoken piece, a pause between them."""
    pieces = [p.strip() for p in entry['script'].split(PAUSE)]
    with tempfile.TemporaryDirectory() as d:
        files = []
        for i, p in enumerate(pieces):
            secs = max(0.28, min(6.0, 0.14 + 0.07 * len(A.strip_marks(p))))
            f = os.path.join(d, '%d.wav' % i)
            run(['ffmpeg', '-nostdin', '-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=frequency=%d:duration=%.2f' % (300 + 40 * (i % 5), secs), '-af', 'volume=0.4,afade=t=in:d=0.01,afade=t=out:st=%.2f:d=0.02' % (secs - 0.02),
                 '-ar', '24000', '-ac', '1', f], check=True)
            files.append(f)
            if i < len(pieces) - 1:
                g = os.path.join(d, 'g%d.wav' % i)
                run(['ffmpeg', '-nostdin', '-v', 'error', '-y', '-f', 'lavfi', '-i', 'anullsrc=r=24000:cl=mono', '-t', '0.45', g], check=True)
                files.append(g)
        lst = os.path.join(d, 'l.txt')
        open(lst, 'w').write(''.join("file '%s'\n" % f for f in files))
        out = os.path.join(d, 'out.wav')
        run(['ffmpeg', '-nostdin', '-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', lst, '-ar', '24000', '-ac', '1', out], check=True)
        return open(out, 'rb').read()


# ------------------------------------------------------------------------------------------------ listening check
def skeleton(text):
    """What was said, with spelling differences that cannot be heard removed."""
    words = []
    for w in A.strip_punct(text.replace(PAUSE, ' ')).split():
        try:
            w = A.phonetic_word(w)
        except ValueError:
            pass
        w = A.strip_marks(w)
        w = re.sub('[أإآٱ]', 'ا', w).replace('ى', 'ي').replace('ة', 'ه').replace('ؤ', 'ء').replace('ئ', 'ء')
        words.append(re.sub('[^\u0621-\u064a]', '', w))
    return re.sub(r'(.)\1+', r'\1', ''.join(words))      # a held letter written three times is still one letter


def edits(a, b):
    """How many letters differ between two strings (insert, delete or swap)."""
    prev = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        cur = [i]
        for j, cb in enumerate(b, 1):
            cur.append(min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (ca != cb)))
        prev = cur
    return prev[-1]


LOOK_ALIKES = {'س': 'صث', 'ص': 'س', 'ث': 'س', 'ت': 'ط', 'ط': 'ت', 'د': 'ض', 'ض': 'دظ', 'ذ': 'زظ', 'ز': 'ذ', 'ظ': 'ذض', 'ح': 'هخ', 'ه': 'ح', 'خ': 'حغ', 'غ': 'خ',
               'ع': 'ء', 'ء': 'ع', 'أ': 'ع', 'إ': 'ع', 'ق': 'ك', 'ك': 'ق'}


def rivals(script):
    """Sounds a careless reading could turn `script` into: another vowel, a stretched or shortened vowel, a look-alike letter."""
    out = []
    try:
        us = A.units(script)
    except ValueError:
        return out
    l0, m0 = us[0]
    v = A._vowel(m0)
    rest = ''.join(l + m for l, m in us[1:])
    for other in A.SHORT:
        if v and v in A.SHORT and other != v and len(us) <= 2:
            alt_rest = rest
            if len(us) == 2 and not us[1][1]:
                alt_rest = {A.FATHA: 'ا', A.KASRA: 'ي', A.DAMMA: 'و'}[other]
            out.append(l0 + m0.replace(v, other) + alt_rest)
    if v and v in A.SHORT and len(us) == 1:
        out.append(l0 + m0 + {A.FATHA: 'ا', A.KASRA: 'ي', A.DAMMA: 'و'}[v])        # stretched
    if v and v in A.SHORT and len(us) == 2 and not us[1][1]:
        out.append(l0 + m0)                                                        # shortened
    if len(us) == 2 and us[1] == ('ن', A.SUKUN):
        out.append(l0 + m0)                                                        # the noon of tanween dropped
        out.append(l0 + m0 + {A.FATHA: 'ا', A.KASRA: 'ي', A.DAMMA: 'و'}.get(v, ''))
    if len(us) == 2 and us[1][1] == A.SUKUN:
        for alt in LOOK_ALIKES.get(us[1][0], ''):
            if alt != 'ء':
                out.append(l0 + m0 + alt + A.SUKUN)                                   # a look-alike closing letter
    for alt in LOOK_ALIKES.get(l0, ''):
        seat = alt
        if alt == 'ء':
            seat = 'إ' if v == A.KASRA else 'أ'
        out.append(seat + m0 + rest)
    seen, uniq = {script}, []
    for o in out:
        if o not in seen:
            seen.add(o)
            uniq.append(o)
    return uniq[:5]


def ask_listener(mp3, question, key, model):
    body = {'contents': [{'role': 'user', 'parts': [{'inlineData': {'mimeType': 'audio/mp3', 'data': base64.b64encode(mp3).decode()}}, {'text': question}]}]}
    data = call_with_backoff(lambda: post('models/%s:generateContent' % model, body, key), tries=3)
    return data['candidates'][0]['content']['parts'][0]['text'].strip()


def listen(mp3, entry, key, model):
    """-> (verdict, heard, note). verdict: True = matches, False = wrong (make it again), None = could not be checked."""
    script, style = entry['script'], entry.get('style', '')
    try:
        if style == 'bk_sound' and ' ' not in script.strip() and len(A.units(script)) <= 2 and len(rivals(script)) >= 2:
            options = rivals(script) + [script]
            random.Random(entry['key']).shuffle(options)
            q = ('This is a recording of ONE short Arabic sound made for a child learning to read. Which of these was said?\n'
                 + '\n'.join('%d) %s' % (i + 1, o) for i, o in enumerate(options)) + '\n%d) none of these\n' % (len(options) + 1)
                 + 'Listen for the exact consonant, for which short vowel it carries, for whether the vowel is short or long, and for a final "n". Answer with the number only.')
            ans = ask_listener(mp3, q, key, model)
            m = re.search(r'\d+', ans)
            pick = int(m.group()) if m else 0
            heard = options[pick - 1] if 1 <= pick <= len(options) else 'none of the choices'
            return heard == script, heard, 'chosen from %d look-alike sounds' % len(options)
        q = ('You are checking a recording made for a child learning to read Arabic. Write exactly what the speaker says, in Arabic script with full '
             'vowel marks, and nothing else on the first line. On the second line write one short sentence in English on any pronunciation problem, or OK.')
        txt = ask_listener(mp3, q, key, model).split('\n')
        heard, note = txt[0].strip(), (txt[1].strip() if len(txt) > 1 else '')
    except Exception as e:
        return None, '', 'listening check could not run: %s' % str(e)[:120]
    want, got = skeleton(script), skeleton(heard)
    if entry.get('recipe') == 'tail':
        last = skeleton(script.split(PAUSE)[-1])
        return (bool(got) and got.endswith(last)), heard, note
    if not got:
        return False, heard, note
    if got == want:
        return True, heard, note
    if style in ('bk_line', 'quran') and edits(got, want) <= max(2, len(want) // 12):
        return True, heard, note + ' (one small spelling difference in what was heard)'
    if want.endswith('ن') and got == want[:-1]:
        return False, heard, 'the final "n" of the tanween was not heard'
    return False, heard, note


# ------------------------------------------------------------------------------------------------ index.html
def read_line(lines, name):
    i = [n for n, l in enumerate(lines) if l.lstrip().startswith('const %s = ' % name)][0]
    return i, json.loads(lines[i].strip()[len('const %s = ' % name):].rstrip(';'))


def write_index(path, lines, ci, clips, si, slices):
    lines[ci] = '    const EMBEDDED_CLIPS = ' + json.dumps(clips, ensure_ascii=False, separators=(',', ':')) + ';'
    lines[si] = '    const BOOK_SLICES = ' + json.dumps(slices, ensure_ascii=False, separators=(',', ':')) + ';'
    tmp = path + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as f:
        f.write('\n'.join(lines))
    os.replace(tmp, path)


def app_data(lines):
    chapters = read_line(lines, 'CHAPTERS')[1]
    alias = read_line(lines, 'CLIP_ALIAS')[1]
    chains = read_line(lines, 'AUDIO_CHAIN_MAP')[1]
    old_slices = set(re.findall(r"^\s+(\w+):\s*\{ src: '", '\n'.join(lines), re.M))
    return chapters, alias, chains, old_slices


def status(lines, clips, slices, job):
    """Chapter by chapter: lessons that can be shown today out of lessons written."""
    chapters, alias, chains, old_slices = app_data(lines)

    def has(key, depth=0):
        if depth > 4:
            return False
        if key in clips:
            return True
        if key in slices:
            return slices[key]['src'] in clips
        if key in alias:
            return has(alias[key], depth + 1)
        if key in old_slices:
            return True
        if key in chains:
            return all(has(p, depth + 1) for p in chains[key])
        return False
    rows, open_cards, all_cards = [], 0, 0
    for ch in chapters:
        shown, still = 0, True
        for isl in ch['islands']:
            need = [t for t in isl['tiles'] if not t.get('opt') or has(t['id'])]
            ready = bool(need) and all(has(t['id']) for t in need)
            if still and ready:
                shown += 1
                open_cards += len(need)
            else:
                still = False
            all_cards += len(isl['tiles'])
        rows.append((ch['id'], ch['enTitle'], shown, len(ch['islands'])))
    made = sum(1 for e in job['clips'] if e['key'] in clips)
    return rows, made, len(job['clips']), open_cards, all_cards


def print_status(rows, made, total, open_cards, all_cards):
    say('clips made: %d of %d in the voice job' % (made, total))
    say('cards open in the app: %d of %d' % (open_cards, all_cards))
    for cid, title, shown, n in rows:
        say('  %2d  %-50s %3d / %-3d %s' % (cid, title[:50], shown, n, 'complete' if shown == n else ''))


# ------------------------------------------------------------------------------------------------ one clip
def make_clip(job, e, key, model, listener, a):
    """-> dict with either 'clip' (ready to write) or 'error'. Runs in a worker thread."""
    best = None
    for attempt in range(1, a.tries + 1):
        try:
            audio = mock_audio(e) if a.mock else tts(job, e, key, model)
            mp3, dur = encode(audio, job['output'])
        except Exception as ex:
            best = best or {'error': str(ex)[:200]}
            continue
        res = {'mp3': mp3, 'dur': dur, 'model': 'mock' if a.mock else model}
        if e.get('recipe') == 'tail':
            parts, total = spoken_parts(mp3)
            res['parts'] = parts
            res['split_ok'] = len(parts) == e['parts'] + 1 and parts[-1][1] - parts[-1][0] >= 180
        if dur < 120 or dur > 60000:
            res.update(ok=False, heard='', note='the clip is %d ms long' % dur)
        elif a.mock:
            res.update(ok=True, heard=e['script'], note='mock tone')
        elif a.no_listen or not listener:
            res.update(ok=None, heard='', note='listening check skipped')
        else:
            ok, heard, note = listen(mp3, e, key, listener)
            res.update(ok=ok, heard=heard, note=note)
        good = res['ok'] is not False and res.get('split_ok', True)
        if best is None or 'mp3' not in best or good or (res['ok'] is not False and best.get('ok') is False):
            best = res
        if good:
            break
    return best


def main():
    ap = argparse.ArgumentParser(description='Make the voice clips for Alif to Ayah.')
    ap.add_argument('--status', action='store_true')
    ap.add_argument('--task', action='append', choices=['book', 'fix'])
    ap.add_argument('--chapter', type=int, action='append')
    ap.add_argument('--page', type=int, action='append')
    ap.add_argument('--only', nargs='*')
    ap.add_argument('--limit', type=int, default=0)
    ap.add_argument('--tries', type=int, default=3)
    ap.add_argument('--jobs', type=int, default=4)
    ap.add_argument('--no-listen', action='store_true')
    ap.add_argument('--model')
    ap.add_argument('--listen-model')
    ap.add_argument('--force', action='store_true')
    ap.add_argument('--dry-run', action='store_true')
    ap.add_argument('--mock', action='store_true')
    ap.add_argument('--index', default=INDEX)
    a = ap.parse_args()

    job = json.load(open(JOBFILE, encoding='utf-8'))
    lines = open(a.index, encoding='utf-8').read().split('\n')
    ci, clips = read_line(lines, 'EMBEDDED_CLIPS')
    si, slices = read_line(lines, 'BOOK_SLICES')
    if a.status:
        print_status(*status(lines, clips, slices, job))
        return 0

    tasks = set(a.task or ['book', 'fix'])
    todo = [e for e in job['clips'] if e.get('task', 'book') in tasks]
    if a.only:
        todo = [e for e in job['clips'] if e['key'] in set(a.only)]
    if a.chapter:
        todo = [e for e in todo if e.get('chapter') in a.chapter]
    if a.page:
        todo = [e for e in todo if e.get('page') in a.page]

    def done(e):
        c = clips.get(e['key'])
        if not c or a.force:
            return False
        if e.get('task') == 'fix':
            return str(c.get('note', '')).startswith(TAG) and c.get('ttsUsed') == e['script']
        return c.get('ttsUsed') == e['script']
    todo = [e for e in todo if not done(e)]
    if a.limit:
        todo = todo[:a.limit]
    say('%d clips to make' % len(todo))
    if a.dry_run:
        for e in todo:
            say('  %-18s p.%-3s %-9s %s' % (e['key'], e.get('page', ''), e.get('style', ''), e['script'][:70]))
        return 0
    if not todo:
        print_status(*status(lines, clips, slices, job))
        return 0
    if subprocess.run(['ffmpeg', '-version'], capture_output=True).returncode != 0:
        say('ffmpeg is needed and was not found.')
        return 2
    key = os.environ.get('GEMINI_API_KEY', '') or os.environ.get('GOOGLE_API_KEY', '')
    model = listener = None
    if not a.mock:
        if not key:
            say('Set GEMINI_API_KEY first (export GEMINI_API_KEY=...).')
            return 2
        model = pick_model(job, key, a.model)
        listener = None if a.no_listen else pick_listener(key, a.listen_model)
        say('voice model: %s   voice: %s   listening check: %s' % (model, job['voice'], listener or 'OFF'))

    tag = '%s %dk/%dHz' % (TAG, job['output']['bitrate_kbps'], job['output']['sample_rate_hz'])
    report = {'written': [], 'failed': [], 'unchecked': [], 'recorded_word_separately': [], 'length_flags': []}
    by_key = {e['key']: e for e in job['clips']}
    lock = threading.Lock()
    n_done = [0]

    def store(e, r):
        """Write one finished clip (and its cut word) into memory. Called with the lock held."""
        if not r or 'mp3' not in r:
            report['failed'].append({'key': e['key'], 'shows': e.get('shows'), 'why': (r or {}).get('error', 'no audio')})
            say('  FAILED   %-18s %s' % (e['key'], (r or {}).get('error', 'no audio')[:90]))
            return False
        if r['ok'] is False:
            report['failed'].append({'key': e['key'], 'shows': e.get('shows'), 'why': 'heard "%s", wanted "%s"' % (r['heard'], e['script']), 'note': r['note']})
            say('  REJECTED %-18s heard: %s' % (e['key'], r['heard'][:60]))
            return False
        if r['ok'] is None:
            report['unchecked'].append(e['key'])
        clips[e['key']] = {'durMs': r['dur'], 'verdict': 'PASS' if r['ok'] else 'UNCHECKED', 'heard': r['heard'] if r['ok'] else '',
                           'note': '%s · %s · %s' % (tag, r['model'], r['note'] or 'OK'), 'ttsUsed': e['script'], 'mp3Base64': base64.b64encode(r['mp3']).decode()}
        report['written'].append({'key': e['key'], 'ms': r['dur']})
        if e.get('recipe') == 'tail':
            word_key = e['key'] + '__darj'
            if r.get('split_ok'):
                start = max(0, r['parts'][-1][0] - 90)
                slices[word_key] = {'src': e['key'], 'startMs': start, 'endMs': r['dur'] + 60}
                clips.pop(word_key, None)
            else:
                slices.pop(word_key, None)
                return 'word'
        return True

    def work(e):
        r = make_clip(job, e, key, model, listener, a)
        extra = None
        with lock:
            res = store(e, r)
        if res == 'word':
            # the pauses could not be found: record the whole word on its own
            word = dict(e, key=e['key'] + '__darj', script=e['script'].split(PAUSE)[-1].strip(), style='bk_word', recipe='single')
            word.pop('parts', None)
            extra = make_clip(job, word, key, model, listener, a)
            with lock:
                if store(word, extra):
                    report['recorded_word_separately'].append(e['key'])
        with lock:
            n_done[0] += 1
            if res:
                say('  ok       %-18s %5d ms  %s' % (e['key'], r['dur'], e.get('shows', '')[:40]))
            if n_done[0] % 25 == 0:
                write_index(a.index, lines, ci, clips, si, slices)
                say('  ... %d of %d done, saved' % (n_done[0], len(todo)))

    try:
        with concurrent.futures.ThreadPoolExecutor(max_workers=max(1, a.jobs)) as pool:
            list(pool.map(work, todo))
    except KeyboardInterrupt:
        say('stopped; saving what is finished')
    write_index(a.index, lines, ci, clips, si, slices)

    # clips of the same kind that are much longer or shorter than their neighbours are worth a listen
    groups = collections.defaultdict(list)
    for e in job['clips']:
        if e['key'] in clips and e.get('style') in ('bk_sound', 'bk_word') and e.get('recipe') != 'tail':
            groups[(e.get('page'), e.get('style'))].append((e['key'], clips[e['key']]['durMs']))
    for g, items in groups.items():
        if len(items) < 5:
            continue
        ds = sorted(d for _, d in items)
        mid = ds[len(ds) // 2]
        for k, d in items:
            if mid and (d > mid * 2.2 or d < mid * 0.4):
                report['length_flags'].append({'key': k, 'ms': d, 'usual_ms': mid, 'page': g[0], 'shows': by_key[k].get('shows')})
    json.dump(report, open(REPORT, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    say('\nwritten %d, failed %d, not checked %d, word recorded separately %d, length flags %d  ->  audio-job/report.json'
        % (len(report['written']), len(report['failed']), len(report['unchecked']), len(report['recorded_word_separately']), len(report['length_flags'])))
    print_status(*status(lines, clips, slices, job))
    return 1 if report['failed'] else 0


if __name__ == '__main__':
    sys.exit(main())
