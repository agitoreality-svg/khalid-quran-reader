"""Make a release inventory. Reviewers maintain only the final two columns."""
from pathlib import Path
import base64, csv, hashlib, json, sys, unicodedata

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'tests'))
import fixtures
import arabic

def digest(value):
    data = json.dumps(value, sort_keys=True, ensure_ascii=False).encode()
    return hashlib.sha256(data).hexdigest()

def update(name, fields, rows):
    path = ROOT / 'content' / name
    decisions = {}
    if path.exists():
        with path.open(encoding='utf8', newline='') as stream:
            for row in csv.DictReader(stream):
                decisions[row['ID'], row['Version']] = row['Reviewer'], row['Decision']
    with path.open('w', encoding='utf8', newline='') as stream:
        writer = csv.writer(stream, lineterminator='\n')
        writer.writerow(['ID', *fields, 'Version', 'Reviewer', 'Decision'])
        for row in rows:
            key = row[0], row[-1]
            writer.writerow([*row, *decisions.get(key, ('', 'Pending'))])
    print(name, len(rows))

def main():
    data = fixtures.load_app_data()
    cards, clips = [], []
    verses = json.loads((ROOT / 'content/mushaf_reference.json').read_text())['verses']
    names = {'الفاتحة':1, 'الأنعام':6, 'الصافات':37, 'العصر':103, 'الكوثر':108,
             'الإخلاص':112, 'الفلق':113, 'الناس':114}
    labels = {}
    for ch in data['chapters']:
        for lesson in ch['islands']:
            for t in lesson['tiles']:
                key, text = t['id'], t['ar']
                ref = label = ''
                if t.get('surah') and t.get('ayah'):
                    name = arabic.strip_marks(t['surah']).replace('سورة','').strip()
                    ref = str(names[name])+':'+str(int(''.join(s for s in t['ayah'] if s.isdigit())))
                    exact = unicodedata.normalize('NFC', text) == unicodedata.normalize('NFC', verses[ref])
                    label = 'NFC match' if exact else 'Check rendering'
                    if not exact:
                        print('Check rendering',key,ref)
                page = t.get('pg',lesson.get('pg',''))
                owner = 'Hafs teacher' if ref or ch['id']>18 else 'Qaida teacher'
                labels[key] = text
                cards.append([key,ch['id'],lesson['id'],page,text,ref,label,owner,
                              digest([t,page,ref,verses.get(ref)])])
    for key, clip in sorted(data['clips'].items()):
        shown = labels.get(key.split('__')[0], '')
        recorded = hashlib.sha256(base64.b64decode(clip['mp3Base64'])).hexdigest()
        slices = {k:s for k,s in data['slices'].items() if s['src']==key}
        script = clip.get('ttsUsed','')
        clips.append([key,shown,script,clip['verdict'],'Recitation teacher',digest([shown,script,recorded,slices])])
    update('card_review.csv',['Chapter','Lesson','Page','Display','Verse','Text check','Owner'],cards)
    update('audio_review.csv',['Display','Script','Machine status','Owner'],clips)

if __name__=='__main__':
    main()
