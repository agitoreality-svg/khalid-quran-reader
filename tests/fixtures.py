"""Shared helpers for the checks.

The real index.html only shows lessons whose voice clips exist. To check the lessons that are still waiting for
their clips, `voiced_copy` makes a throw-away copy of the app in which every clip of the voice job is present
(as a short placeholder sound). Nothing in the repository is changed.
"""
import functools, http.server, json, os, re, shutil, socketserver, tempfile, threading

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
import sys
sys.path.insert(0, os.path.join(ROOT, 'tools'))
import lesson_audio
INDEX = os.path.join(ROOT, 'index.html')
JOB = os.path.join(ROOT, 'audio-job', 'job.json')


def read_const(src, name):
    """The JSON value of a one-line `const NAME = ...;` in index.html."""
    m = re.search(r'^\s*const ' + re.escape(name) + r' = (.*);\s*$', src, re.M)
    if not m:
        raise SystemExit('index.html has no one-line const ' + name)
    return json.loads(m.group(1))


def load_app_data(path=INDEX):
    src = lesson_audio.read(path)
    return {
        'src': src,
        'chapters': read_const(src, 'CHAPTERS'),
        'alias': read_const(src, 'CLIP_ALIAS'),
        'chains': read_const(src, 'AUDIO_CHAIN_MAP'),
        'carry': read_const(src, 'MASTERY_CARRY'),
        'charts': read_const(src, 'BOOK_CHARTS'),
        'marks': read_const(src, 'MARKS'),
        'clips': read_const(src, 'EMBEDDED_CLIPS'),
        'slices': read_const(src, 'BOOK_SLICES'),
    }


def voiced_copy(dst_dir=None):
    """Writes a copy of the app in which every clip of the voice job exists. Returns the path of its index.html."""
    dst_dir = dst_dir or tempfile.mkdtemp(prefix='alif-voiced-')
    for name in (*lesson_audio.NAMES, 'manifest.webmanifest', 'sw.js', 'level.js','progress.js','practice.js','coach.js','reading.js','handoff.js','sync.js','cloud.js','update.js','vault.js','account.js','admin.js','door.js','read.html','family.html','reading.webmanifest','reading.css'):
        if os.path.exists(os.path.join(ROOT, name)):
            shutil.copy(os.path.join(ROOT, name), dst_dir)
    if os.path.isdir(os.path.join(ROOT, 'icons')) and not os.path.isdir(os.path.join(dst_dir, 'icons')):
        shutil.copytree(os.path.join(ROOT, 'icons'), os.path.join(dst_dir, 'icons'))
    src = lesson_audio.read(INDEX)
    lines = src.split('\n')
    ci = [n for n, l in enumerate(lines) if l.lstrip().startswith('const EMBEDDED_CLIPS = ')][0]
    si = [n for n, l in enumerate(lines) if l.lstrip().startswith('const BOOK_SLICES = ')][0]
    clips = json.loads(lines[ci].strip()[len('const EMBEDDED_CLIPS = '):].rstrip(';'))
    slices = json.loads(lines[si].strip()[len('const BOOK_SLICES = '):].rstrip(';'))
    stand_in = clips['c1_baa']
    job = json.load(open(JOB, encoding='utf-8'))
    for e in job['clips']:
        if e['key'] in clips and e.get('task') != 'fix':
            continue
        clips[e['key']] = {'durMs': stand_in['durMs'], 'verdict': 'PASS', 'heard': '', 'note': 'placeholder for the checks', 'ttsUsed': e['script'], 'mp3Base64': stand_in['mp3Base64']}
        if e.get('recipe') == 'tail':
            slices.setdefault(e['key'] + '__darj', {'src': e['key'], 'startMs': int(stand_in['durMs'] * 0.5), 'endMs': stand_in['durMs']})
    lines[ci] = '    const EMBEDDED_CLIPS = ' + json.dumps(clips, ensure_ascii=False, separators=(',', ':')) + ';'
    lines[si] = '    const BOOK_SLICES = ' + json.dumps(slices, ensure_ascii=False, separators=(',', ':')) + ';'
    out = os.path.join(dst_dir, 'index.html')
    open(out, 'w', encoding='utf-8').write('\n'.join(lines))
    return out


def serve(root):
    class Quiet(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a, **k):
            pass
    handler = functools.partial(Quiet, directory=root)
    srv = socketserver.TCPServer(('127.0.0.1', 0), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, 'http://127.0.0.1:%d/index.html' % srv.server_address[1]
