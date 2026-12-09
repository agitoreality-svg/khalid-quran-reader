#!/usr/bin/env python3
"""Runs the Google voice job for Alif to Ayah.

Reads audio-job/job.json, makes each clip with Gemini TTS (voice Charon, the same call the app's own re-record
button uses), checks it, and writes it into EMBEDDED_CLIPS inside index.html. New lesson items appear in the
app by themselves once their clip is there.

  export GEMINI_API_KEY=...            (never put the key in a file in this repo)
  python3 tools/voice_job.py --task new --task redo        make new clips and the eight re-dos
  python3 tools/voice_job.py --task reexport               regenerate the old clips at full quality
  python3 tools/voice_job.py --only c20_ns3 c20_ik4        just these keys
  python3 tools/voice_job.py --dry-run                     list what would be made
  python3 tools/voice_job.py --mock                        no API calls: writes test tones (for testing the pipeline)

Needs: Python 3.9+, ffmpeg on the PATH. No Python packages.
Each clip is: generated at 24 kHz, trimmed, leveled to an average of about -18 dB with peaks under -1.5 dB, saved as 48 kbps mono MP3,
then (unless --no-listen) played back to Gemini, which writes down what it heard. A clip whose heard text does not
match its script is retried up to --tries times and, if it still fails, is NOT written and is listed in the report.
Clips that share a beat count in the same chapter are compared, and any that run more than 15% away from the
group's middle length are flagged in the report (fix 11).
Safe to stop and re-run: clips already written with this job's quality are skipped unless --force.
"""
import argparse, base64, json, os, re, statistics, subprocess, sys, tempfile, time, urllib.request, urllib.error

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
INDEX = os.path.join(ROOT, 'index.html')
JOBFILE = os.path.join(ROOT, 'audio-job', 'job.json')
REPORT = os.path.join(ROOT, 'audio-job', 'report.json')
API = 'https://generativelanguage.googleapis.com/v1beta/models/%s:generateContent'
MARKS = re.compile('[ً-ٰٟۖ-ۭـٕٓٔ]')


def post(model, body, key, timeout=60):
    req = urllib.request.Request(API % model, data=json.dumps(body).encode(), headers={'Content-Type': 'application/json', 'x-goog-api-key': key})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.loads(r.read())


def tts(job, entry, key):
    """Returns raw 24 kHz 16-bit mono PCM from Gemini TTS."""
    style = job['styles'].get(entry.get('style') or 'letter', '')
    text = style + '\nPronounce strictly: ' + entry['script']
    last = None
    for model in job['models']:
        body = {'contents': [{'role': 'user', 'parts': [{'text': text}]}],
                'generationConfig': {'responseModalities': ['AUDIO'], 'speechConfig': {'voiceConfig': {'prebuiltVoiceConfig': {'voiceName': job['voice']}}}}}
        try:
            data = post(model, body, key)
            b64 = data['candidates'][0]['content']['parts'][0]['inlineData']['data']
            return base64.b64decode(b64), model
        except urllib.error.HTTPError as e:
            last = 'HTTP %s %s' % (e.code, e.read()[:200])
            if e.code in (429, 404, 500, 503):
                time.sleep(2); continue
            raise RuntimeError(last)
        except Exception as e:
            last = str(e)
    raise RuntimeError(last or 'no audio returned')


def mock_pcm(entry):
    secs = max(0.5, min(8.0, 0.35 + 0.12 * len(MARKS.sub('', entry['script']))))
    out = subprocess.run(['ffmpeg', '-nostdin', '-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=330:duration=%.2f' % secs, '-af', 'volume=0.4', '-ar', '24000', '-ac', '1', '-f', 's16le', '-'], capture_output=True, check=True, stdin=subprocess.DEVNULL, timeout=60)
    return out.stdout, 'mock'


def encode(pcm, out):
    """PCM -> trimmed, leveled MP3. Returns (mp3 bytes, duration ms)."""
    o = out
    run = lambda cmd, **k: subprocess.run(cmd, stdin=subprocess.DEVNULL, timeout=120, **k)
    with tempfile.TemporaryDirectory() as d:
        raw, wav, mp3 = os.path.join(d, 'a.pcm'), os.path.join(d, 'a.wav'), os.path.join(d, 'a.mp3')
        open(raw, 'wb').write(pcm)
        # 1. trim leading and trailing silence
        trim = 'silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.04,areverse,silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.08,areverse'
        run(['ffmpeg', '-nostdin', '-v', 'error', '-y', '-f', 's16le', '-ar', '24000', '-ac', '1', '-i', raw, '-af', trim, wav], check=True)
        # 2. measure, then apply one fixed gain: average level to the target, never past the peak ceiling
        m = run(['ffmpeg', '-nostdin', '-hide_banner', '-i', wav, '-af', 'volumedetect', '-f', 'null', '-'], capture_output=True, text=True).stderr
        mean = re.search(r'mean_volume: (-?[\d.]+)', m); peak = re.search(r'max_volume: (-?[\d.]+)', m)
        gain = 0.0
        if mean and peak:
            gain = min(o['loudness_lufs'] - float(mean.group(1)), o['peak_ceiling_db'] - float(peak.group(1)))
        run(['ffmpeg', '-nostdin', '-v', 'error', '-y', '-i', wav, '-af', 'volume=%.2fdB' % gain,
             '-ar', str(o['sample_rate_hz']), '-ac', str(o['channels']), '-c:a', 'libmp3lame', '-b:a', '%dk' % o['bitrate_kbps'], mp3], check=True)
        dur = run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', mp3], capture_output=True, text=True).stdout.strip()
        return open(mp3, 'rb').read(), int(round(float(dur or 0) * 1000))


def norm(t):
    t = MARKS.sub('', t or '')
    t = re.sub('[أإآٱ]', 'ا', t).replace('ى', 'ي').replace('ة', 'ه')
    return re.sub(r'[^ء-ي]', '', t)


def listen(mp3, entry, key, model):
    """Asks Gemini to write down what the clip says. Returns (heard, ok, note)."""
    if entry.get('style') == 'guide':
        return entry['script'], True, 'English guidance line (not checked against Arabic)'
    q = ('You are checking a recording made for a child learning to read Arabic. Write exactly what the speaker says, in Arabic script with full '
         'vowel marks, and nothing else on the first line. On the second line write one short sentence in English on any pronunciation problem, or OK.')
    body = {'contents': [{'role': 'user', 'parts': [{'inlineData': {'mimeType': 'audio/mp3', 'data': base64.b64encode(mp3).decode()}}, {'text': q}]}]}
    try:
        data = post(model, body, key)
        txt = data['candidates'][0]['content']['parts'][0]['text'].strip().split('\n')
        heard, note = txt[0].strip(), (txt[1].strip() if len(txt) > 1 else '')
    except Exception as e:
        return '', None, 'listening check could not run: %s' % str(e)[:120]
    want = norm(entry['script'].replace('<short pause>', ' '))
    got = norm(heard)
    ok = bool(got) and (got == want or want in got or got in want)
    return heard, ok, note


def read_clips(src):
    lines = src.split('\n')
    i = [n for n, l in enumerate(lines) if l.lstrip().startswith('const EMBEDDED_CLIPS = ')][0]
    return lines, i, json.loads(lines[i].strip().split('=', 1)[1].strip().rstrip(';'))


def main():
    ap = argparse.ArgumentParser(description='Run the Alif to Ayah voice job.')
    ap.add_argument('--task', action='append', choices=['new', 'redo', 'reexport'], help='which kinds of clip to make (default: new and redo)')
    ap.add_argument('--only', nargs='*', help='only these clip keys')
    ap.add_argument('--chapter', type=int, action='append', help='only clips for this chapter (can repeat)')
    ap.add_argument('--limit', type=int, default=0, help='stop after this many clips')
    ap.add_argument('--tries', type=int, default=3)
    ap.add_argument('--no-listen', action='store_true', help='skip the listening check')
    ap.add_argument('--listen-model', default='gemini-2.5-flash')
    ap.add_argument('--force', action='store_true', help='remake clips this job already wrote')
    ap.add_argument('--dry-run', action='store_true')
    ap.add_argument('--mock', action='store_true', help='test tones instead of the API (pipeline test only; never ship these)')
    ap.add_argument('--index', default=INDEX)
    a = ap.parse_args()
    job = json.load(open(JOBFILE, encoding='utf-8'))
    tasks = set(a.task or ['new', 'redo'])
    todo = [e for e in job['clips'] if e['task'] in tasks]
    if a.only: todo = [e for e in job['clips'] if e['key'] in set(a.only)]
    if a.chapter: todo = [e for e in todo if e.get('chapter') in a.chapter]
    src = open(a.index, encoding='utf-8').read()
    lines, ci, clips = read_clips(src)
    tag = 'voice-job %dk/%dHz' % (job['output']['bitrate_kbps'], job['output']['sample_rate_hz'])
    if not a.force:
        todo = [e for e in todo if not (clips.get(e['key'], {}).get('note', '').startswith(tag))]
    if a.limit: todo = todo[:a.limit]
    print('%d clips to make (%s)' % (len(todo), ', '.join(sorted(tasks)) if not a.only else 'selected keys'))
    if a.dry_run:
        for e in todo: print('  %-22s %-9s %s' % (e['key'], e['task'], e['script'][:60]))
        return 0
    key = os.environ.get('GEMINI_API_KEY', '')
    if not a.mock and not key:
        print('Set GEMINI_API_KEY first (export GEMINI_API_KEY=...).'); return 2
    report = {'written': [], 'failed': [], 'unchecked': [], 'beat_flags': []}
    done = 0
    for e in todo:
        best = None
        for attempt in range(1, a.tries + 1):
            try:
                pcm, model = mock_pcm(e) if a.mock else tts(job, e, key)
                mp3, dur = encode(pcm, job['output'])
            except Exception as ex:
                best = best or {'err': str(ex)[:160]}; time.sleep(1.5); continue
            heard, ok, note = (e['script'], True, 'mock tone') if a.mock else (e['script'], None, 'listening check skipped') if a.no_listen else listen(mp3, e, key, a.listen_model)
            best = {'mp3': mp3, 'dur': dur, 'heard': heard, 'ok': ok, 'note': note, 'model': model}
            if ok is not False: break
        if not best or 'mp3' not in best:
            report['failed'].append({'key': e['key'], 'why': (best or {}).get('err', 'no audio')}); print('  FAILED  %s' % e['key']); continue
        if best['ok'] is False:
            report['failed'].append({'key': e['key'], 'why': 'heard "%s", wanted "%s"' % (best['heard'], e['script']), 'note': best['note']}); print('  REJECTED %s (heard: %s)' % (e['key'], best['heard'])); continue
        if best['ok'] is None: report['unchecked'].append(e['key'])
        clips[e['key']] = {'durMs': best['dur'], 'verdict': 'PASS' if best['ok'] else 'UNCHECKED', 'heard': best['heard'] if best['ok'] else '',
                           'note': '%s · %s · %s' % (tag, best['model'], best['note'] or 'OK'), 'ttsUsed': e['script'], 'mp3Base64': base64.b64encode(best['mp3']).decode()}
        report['written'].append({'key': e['key'], 'ms': best['dur']}); done += 1
        print('  ok      %-22s %5d ms' % (e['key'], best['dur']))
        if done % 20 == 0:  # save as we go
            lines[ci] = lines[ci][:lines[ci].index('{')] + json.dumps(clips, ensure_ascii=False, separators=(',', ':')) + ';'
            open(a.index, 'w', encoding='utf-8').write('\n'.join(lines))
    lines[ci] = lines[ci][:lines[ci].index('{')] + json.dumps(clips, ensure_ascii=False, separators=(',', ':')) + ';'
    open(a.index, 'w', encoding='utf-8').write('\n'.join(lines))
    # beat-length consistency (fix 11): same chapter + same beats + single-syllable style drills
    groups = {}
    for e in job['clips']:
        if e.get('beats') and e['key'] in clips and e.get('chapter') in (None, 3, 7, 10, 12) and not e['key'].endswith('__darj'):
            groups.setdefault((e.get('chapter') or 3, e['beats'], len(norm(e['script']))), []).append((e['key'], clips[e['key']]['durMs']))
    for g, items in groups.items():
        if len(items) < 3: continue
        mid = statistics.median(d for _, d in items)
        for k, d in items:
            if mid and abs(d - mid) / mid > 0.15:
                report['beat_flags'].append({'key': k, 'ms': d, 'group_middle_ms': int(mid), 'chapter': g[0], 'beats': g[1]})
    json.dump(report, open(REPORT, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print('\nwritten %d, failed %d, unchecked %d, beat-length flags %d  ->  audio-job/report.json' % (len(report['written']), len(report['failed']), len(report['unchecked']), len(report['beat_flags'])))
    return 1 if report['failed'] else 0


if __name__ == '__main__':
    sys.exit(main())
