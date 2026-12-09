# Alif to Ayah

A web app that teaches a child to read Arabic and then the Quran, from the first letter to full surahs.
It follows the order of Al-Qaida An-Nuraniyyah (the green book): single letters, joined letters, the
disjoined openers, short vowels, tanween, standing vowels, madd and leen, sukoon, shaddah, tajweed and
stopping, then Al-Fatihah and five short surahs.

The child uses it alone. A parent listens to him read at the end of each chapter and signs it off.

## How it is built

- **One file.** The whole app is `index.html`: styles, code, lesson data, the Quran font and every voice clip.
- **Voice.** Every clip is Google (Gemini) TTS, voice "Charon". This is a deliberate choice.
- **No accounts, no tracking.** Progress is saved in the browser on the device. Nothing is sent anywhere.
  The only outside call is the optional "re-record" button in the parent console, which needs a Google API key.

| Path | What it is |
| --- | --- |
| `index.html` | The app |
| `manifest.webmanifest`, `sw.js`, `icons/` | Lets the app be installed to a home screen and opened with no signal |
| `tests/check_app.py` | 65 automated checks plus a coverage report |
| `tests/playthrough.py` | A bot that plays a full first lesson, wrong answers included |
| `tools/build_content.py` | Builds the new lesson items and the voice job |
| `tools/voice_job.py` | Makes the voice clips and writes them into `index.html` |
| `audio-job/` | The list of clips to make (`job.json`) and how to run it |

## Letter shapes chart

The button showing `بـ ـبـ ـب` on the home screen opens a chart of all 29 letters: alone, and at the start, middle
and end of a word. Tap a row to hear the letter. The six letters that never join forward are tinted gold.

## Using it

Open `index.html` in a browser. To install it on a phone, it has to be served from a web address:

1. On GitHub: **Settings → Pages → Deploy from a branch → `main` → `/ (root)`**.
2. Open the address GitHub gives you on the phone.
3. Share → **Add to Home Screen**. After the first load it works offline.

### The parent console

Tap the shield on the home screen and answer the multiplication question (typed; two misses lock it for 30 seconds).

- **Where the child stands**: chapters passed, items mastered, practice days, what comes next.
- **Backup**: save a backup file or copy it as text; restore from either. Do this before changing phones or
  clearing browser data. The Google API key is never part of a backup.
- **Test all chapters**: opens every lesson on a practice profile that never touches the child's progress.
  You stay in parent mode for 15 minutes; a button at the bottom of every screen leads back to the console.
- **Read-to-Baba gate**: the child reads each card aloud and you mark it. Three unseen Quran words are part of
  every gate from chapter 6 on, and a missed unseen word blocks the pass.
- **Audio checks and re-record**: folded away at the bottom.

## New lesson items and the voice job

225 new lesson items are already written into `index.html` (`PENDING_CONTENT`): the full short-vowel and tanween
grids, sukoon on every letter, and more words for the rule chapters.
**Each one stays hidden until a voice clip with the same id exists.** Run the voice job and they appear.

Chapter 2 is different. Its 27 added cards (every letter at the start, middle and end of a word) only name
letters, so they are voiced by playing the lesson-1 letter clips back to back (`AUDIO_CHAIN_MAP`) and are live now.
See [`audio-job/README.md`](audio-job/README.md).

## Checking a change

```
pip install playwright fonttools brotli && playwright install chromium
python3 tests/check_app.py        # about one minute
python3 tests/playthrough.py      # about five minutes
```

Both exit with an error code if anything fails. `tests/ci-workflow.yml.example` runs them on every push;
copy it to `.github/workflows/checks.yml` to switch it on.

## Things to leave alone

These parts were graded highest in review: the mastery rule (0.95 score plus two clean answers with no hints),
the review of older items every fourth round, the confused-pair tracking, the fade from colour to plain ink,
and the Uthmani verse text with its embedded Amiri Quran font.
