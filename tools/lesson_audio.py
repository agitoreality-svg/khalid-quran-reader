"""Keep the deployed recording files small and support existing single-file builds."""
import hashlib
import json
from pathlib import Path

NAMES = ('lesson-audio-1.js', 'lesson-audio-2.js', 'lesson-audio-3.js')
PREFIX = 'Object.assign(window.lessonAudio ||= {},'
SUFFIX = ');\n'
LINE = '    const EMBEDDED_CLIPS = '
LINK = LINE + 'window.lessonAudio;'


def read(path):
    index = Path(path)
    source = index.read_text(encoding='utf-8')
    if LINK not in source:
        return source
    audio = {}
    for name in NAMES:
        src = (index.parent/name).read_text(encoding='utf-8')
        if not src.startswith(PREFIX) or not src.endswith(SUFFIX):
            raise ValueError('Invalid audio file '+name)
        part = json.loads(src[len(PREFIX):-len(SUFFIX)])
        if audio.keys() & part.keys():
            raise ValueError('Duplicate recording in '+name)
        audio.update(part)
        source = source.replace('  <script src="'+name+'"></script>\n','')
    return source.replace(LINK, LINE+json.dumps(audio, ensure_ascii=False, separators=(',',':'))+';')


def write(path, lines, ci, clips, pack=False):
    index = Path(path)
    packed = pack or LINK in index.read_text(encoding='utf-8')
    result = list(lines)
    if packed:
        result[ci] = LINK
        parts = [{} for _ in NAMES]
        for key, clip in clips.items():
            n = int(hashlib.sha256(key.encode()).hexdigest(),16) % len(parts)
            parts[n][key] = clip
        for name, part in zip(NAMES, parts):
            data = PREFIX+json.dumps(part,ensure_ascii=False,separators=(',',':'))+SUFFIX
            dest = index.parent/name
            if dest.exists() and dest.read_text(encoding='utf-8') == data:
                continue
            tmp = dest.with_suffix('.tmp')
            tmp.write_text(data,encoding='utf-8')
            tmp.replace(dest)
    page = '\n'.join(result)
    if packed:
        tags = ''.join('  <script src="'+n+'"></script>\n' for n in NAMES)
        marker = '  <script src="practice.js"></script>'
        if marker not in page:
            raise ValueError('Cannot find practice script')
        page = page.replace(marker,tags+marker)
    temp = index.with_suffix('.html.tmp')
    temp.write_text(page,encoding='utf-8')
    temp.replace(index)
