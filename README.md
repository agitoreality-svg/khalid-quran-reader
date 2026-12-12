# Alif to Ayah

A web app that teaches a child to read Arabic, and then the Quran.

It follows **Al-Qaida Al-Baghdadiyya** (the green book; Maktabat al-Sahaba edition, Sharjah) page by page and row by
row: the letters, the three short vowels, the long vowels, tanween, sukoon and shaddah, with every grid, drill and
reading passage of the book. After the book comes a Quran stage: mushaf spelling, tajweed and stopping, Al-Fatihah
and five short surahs.

The child uses it alone. A parent listens to him read at the end of each chapter and signs it off.

## The path

| Chapters | What | Book pages |
| --- | --- | --- |
| 1 | The letters (with the book's لا) | 13 |
| 2 to 5 | Fatha, kasra, damma, then the first two-word sentences | 14 to 23 |
| 6 to 8 | Long vowels with alif, yaa and waw, then four sentences | 24 to 29 |
| 9 to 11 | Tanween with fatha, kasra and damma, then short passages | 30 to 37 |
| 12 to 14 | Sukoon, long and soft letters, then reading passages | 38 to 44 |
| 15 to 18 | Shaddah with each vowel, shaddah with tanween, the final passage, the closing verses, abjad | 45 to 53 |
| 19 to 34 | The Quran stage | |

The book part is 1,279 cards in 286 lessons. One lesson is one printed row (a long row is cut in two), so the child
and the parent can open the book to the same page: every lesson shows its page number.
`content/lesson_index.md` lists every chapter, lesson and card.

How a card is taught:

- **A sound** (a grid cell such as بَ) is heard on its own. A long vowel or tanween cell is taught the book's way:
  the short sound first, then the new one (بَ … بَنْ).
- **A word** is spelled out piece by piece and then said whole (دَ … رَ … سَ … دَرَسَ). Nothing is ever spelled by
  letter names ("baa fatha ba"); the book's author asks for sounds only.
- **A sentence** is read once, slowly, and each word can be tapped.

### Meeting a mark

The cards teach sounds, so they never say what a mark is called. The first time a chapter brings a new mark, the app
stops once before the lesson: it shows the mark by itself on a pale letter, says its name, and shows what it does
(ب → بَ). Then the lessons go on, sound first, as before.

- There are eleven of these, one for each chapter that brings something new: fatha, kasra, damma, the three long
  vowels (madd), the three tanween, sukoon and shaddah.
- For fatha, kasra and damma the example is spelled out once the way a teacher does it: "baa, fatha, ba".
- A child who was already past a mark when the intros were added is told its name before the next lesson, and
  hears the names of the earlier marks first.
- The button with the mark's name on the chapter's home screen opens it again at any time. Every mark the child has
  met so far is listed at the bottom; tap one to hear its name.
- The seven names are short clips in the voice job (`nm_fatha` and so on). Until they are recorded, fatha, kasra
  and damma are named by older "baa, fatha, ba" clips, and the other intros show the name and play the example.
- The intros are written in `tools/build_book.py` (`MARKS` and `MEET`).

## Reading aloud

A parent can turn on **reading aloud** in the parent console. The child then reads a card and the app listens.

- **It listens on the device.** The speech model runs in the browser. The child's voice is not stored and not sent
  anywhere. The model is `HisnLabs/tajweed-v2` (23 MB, Apache-2.0): it hears Arabic recitation and writes what it heard
  in a phonetic script of 42 symbols. It has no language model, so it cannot quietly "correct" a misreading.
- **Where the files are.** The listening code and the engine that runs the model are in `ear/`, fetched only when
  reading aloud is on. The model itself is fetched once from Hugging Face and kept on the device, or from
  `ear/model/tajweed-v2-int8.onnx` if that file is put next to the app (`ear/NOTICE.md` says how). Without the `ear/`
  folder the app works as before, by tapping.
- **What a card should sound like.** `tools/ear_script.py` writes every card of the letters, the book and the single
  words of the Quran stage in the model's script, read the way the book reads it (every vowel sounded, tanween as a
  vowel and a noon, a long vowel as two counts). The build puts that on each card (`e`). The 32 Quran verses are
  written by the model makers' own tool, `quran-transcript`: `tools/quran_ear.py` runs it once and keeps the result in
  `content/quran_ear.json`, so building the app does not need that package.
- **Lines and verses, word by word.** A line of the book or a Quran verse also carries its words one by one (`eu`),
  each with the ways it may rightly be read: read on from the word before, begun afresh after a pause, or stopped on.
  The ear finds where each word was said and judges each on its own stretch of sound.
- **The ear earns each card.** Before it may judge a card it must hear the teacher's own clip of that card as right.
  A card it has not earned is never judged by ear.
- **Three answers.** Right; wrong, with the slip named (another vowel, a long sound said short, a look-alike letter…);
  or not sure. It says "wrong" only when the model clearly heard one particular other reading. Anything less is
  "not sure".
- **Proof on the child's own voice.** At each chapter gate the parent marks the reading as before. With reading aloud
  on, the ear hears the same reading and its marks are set beside the parent's in the parent console: how often it
  wrongly said "wrong", and how many real slips it caught.
- **Speed.** The model is loaded and has already run once before the first card. The microphone is opened once and
  stays warm; listening needs no button and ends by itself when the child stops.
- **In the lessons: "read to me".** When a lesson is mastered, and before each day's celebration, the child reads its
  cards aloud one by one: letters, single sounds, words, lines and Quran verses (only cards the ear has earned). A
  small sound says it is his turn. Right: a chime and the next card. A slip: what was heard is shown beside what is
  written, the letter it was on is marked, the card is said for him, and he reads it once more. Not sure twice: the
  sound is played and he checks himself, as before reading aloud existed. The 🔊 button does the same at any time. A
  word gets a longer pause than a single sound before the turn ends, and a word sounded out and then said whole in one
  breath is right.
- **A line or a verse.** Each word is marked as he reads: green for right, gold for a slip. What was green stays green
  when he reads the line again, so a line read in two halves is a line read. While he is getting further he has a
  third try. A pause of 1.5 seconds ends the turn.
- **Practice first, then it counts.** At the start a reading never changes what is mastered. The parent console shows
  the gate proof and advises counting after 20 gate readings with at most 1 in 20 wrongly marked "wrong"; the parent
  decides. When reading counts, a card read wrongly twice goes back for more practice and is read once more at the end
  of the lesson; a second miss ends the lesson anyway and lists the card for the parent to hear. A slip that is
  another card's reading is added to that card's look-alikes for the tapping rounds. "Not sure" never counts.
- **A second opinion from Google, only if the parent allows it.** Off by default, and it needs the parent's Gemini
  key on the device. When on, a reading the device is not sure of (or a card it has not earned) is sent as one short
  recording to Gemini (`gemini-3.8-flash`), which is asked which of a few look-alike readings it heard and is not told
  which one is on the screen. It can only confirm a reading as right. It never marks the child wrong. Two failed
  calls in a lesson stop it for that lesson. Whole lines and verses are never sent.
- **The teacher's two words.** "اِقْرَأْ" (read) at the start of a turn and "مَرَّةً أُخْرَى" (once more) are in the
  voice job (`say_read`, `say_again`). Until they are recorded the app uses the small sound alone.

What is tested here and what is not: `tests/check_ear.py` checks the arithmetic against a reference, and the whole
path from microphone to verdict in a browser, with a small stand-in model and a pretend microphone. In the
second-opinion checks Google is played by the test, so the real Gemini call has not been made here. The real model
cannot be downloaded where these checks run, so how well it hears a real child is measured on the device: the
"earns each card" count and the proof table in the parent console.

## The book's own pages and timetable

- **Revision pages.** The alphabet page (13) and the book's three revision grids (pages 19, 23 and 37) open from the
  home screen of their chapter as charts. Tap a sound to hear it, or press play and the whole page is read in order,
  the way the book asks the pupil to chant it. A chart appears once every sound on it is voiced.
- **Sessions.** The book sets out 70 sessions. The parent console shows which session the child has reached.
- **Reading record.** Each time the child reads a chapter to the parent at its gate, the date and a mark out of ten
  are written into a table in the parent console, like the pupil's table at the back of the book.

## Lessons appear when their voice clips exist

Every lesson of the book is already written into the app. **A lesson is shown only when every card in it has a voice
clip**, and lessons open in order. Today chapter 1 and the whole Quran stage are voiced, plus the first rows of the
fatha and kasra grids. The rest waits for the voice job:

```
python3 tools/voice_job.py --status     # what is voiced and what is missing
python3 tools/voice_job.py              # make every missing clip (needs a Gemini API key)
```

Full instructions, written so that a person or an AI can follow them without asking anything, are in
[`audio-job/README.md`](audio-job/README.md).

While lessons are waiting, the child's home screen says so kindly and offers a review of what he has mastered.
The chapter gate stays closed until the whole chapter is in the app.

## How it is built

- **One file.** The whole app is `index.html`: styles, code, lesson data, the Arabic font and every voice clip.
- **Voice.** Every clip is Google (Gemini) TTS, voice "Charon". This is a deliberate choice.
- **No accounts, no tracking.** Progress is saved in the browser on the device. Nothing is sent anywhere.
  The only outside call is the optional "re-record" button in the parent console, which needs a Google API key.

| Path | What it is |
| --- | --- |
| `index.html` | The app |
| `content/baghdadi_book.txt` | The book, page by page: the master list the lessons are built from |
| `content/quran_stage.json` | The Quran stage |
| `content/quran_ear.json` | The Quran verses in the ear's phonetic script, word by word (written by `tools/quran_ear.py`) |
| `content/lesson_index.md` | A plain list of every chapter, lesson and card (written by the build) |
| `tools/build_book.py` | Builds the lessons and the voice job from the two files above |
| `tools/voice_job.py` | Makes the voice clips and writes them into `index.html` |
| `audio-job/job.json` | Every clip to make, with its script (written by the build) |
| `content/mushaf_reference.json` | The verses used as verse cards, in the Madinah mushaf spelling, for the checks |
| `tests/check_app.py` | 134 automated checks |
| `tests/check_ear.py` | 150 checks of reading aloud |
| `ear/` | The listening ear: microphone, sound picture, verdicts, and the engine that runs the model |
| `tools/ear_script.py` | Writes each card the way the ear should hear it |
| `tools/quran_ear.py` | Writes the Quran verses the way the ear should hear them, with `quran-transcript` (run once; needs `pip install quran-transcript`) |
| `tests/playthrough.py` | A bot that plays a full lesson, wrong answers included |
| `manifest.webmanifest`, `sw.js`, `icons/` | Lets the app be installed to a home screen and opened with no signal |

## The Quran stage

Chapters 19 to 34 are the lessons the app had before the book came first: first Quranic words, the standing vowels
and other mushaf spellings, sukoon and shaddah as the mushaf writes them, sun and moon letters, the disjoined
letters, tajweed and stopping, joining across words, Al-Fatihah and five short surahs.
Every verse card is checked against the Madinah mushaf text, letter for letter and mark for mark.

Some of its cards are being corrected (25 clips in the voice job, marked `fix`). A correction that needs a new
recording, such as the al- on ٱلۡمُدَّثِّرُ, takes effect by itself when that recording is in the app, so a card and its
voice always agree.

## Changing a lesson

Never edit lesson data inside `index.html`. Edit the book file and rebuild:

1. Fix the word in `content/baghdadi_book.txt` (each line is one printed row, right to left).
2. `python3 tools/build_book.py` — it checks the whole file and refuses to write if anything is wrong: every letter
   has its mark, every grid follows the alphabet rule it is printed on, every drill word has the vowel pattern its
   drill practises (so one slipped fatha or kasra is caught), and the sessions add up to the book's 70.
   `python3 tools/build_book.py --check` runs the checks alone and writes nothing.
3. `python3 tests/check_app.py`
4. If the word already had a clip, `python3 tools/voice_job.py` makes it again, because its script changed.

Card ids come from the page and position (`p15a_03` is page 15, first block, third item), so fixing a word never
moves an id and never touches a child's progress.

Where the book's print differs from common usage, the print is kept and noted in the book file
(for example يَهِزُّ on page 49 and كَلِمَنْ on page 53).

The book file was typed from the printed pages and then proofed three ways: each page read back against an enlarged
scan, the rule checks above (661 drill words and 469 grid cells follow a rule the build can test), and a last pass
with every scanned page set beside the typed rows.

## Using it

Open `index.html` in a browser. To install it on a phone, it has to be served from a web address:

1. On GitHub: **Settings → Pages → Deploy from a branch → `main` → `/ (root)`**.
2. Open the address GitHub gives you on the phone.
3. Share → **Add to Home Screen**. After the first load it works offline.

### The parent console

Tap the shield on the home screen and answer the multiplication question (typed; two misses lock it for 30 seconds).

- **Where the child stands**: chapters passed, the book session reached, items mastered, practice days, what comes next.
- **Reading record**: the date and mark of every chapter gate.
- **Backup**: save a backup file or copy it as text; restore from either. Do this before changing phones or
  clearing browser data. The Google API key is never part of a backup.
- **Test all chapters**: opens every voiced lesson on a practice profile that never touches the child's progress.
  You stay in parent mode for 15 minutes; a button at the bottom of every screen leads back to the console.
- **Read-to-Baba gate**: the child reads a sample of the chapter aloud and you mark each card. A long book chapter is
  tested on at most 14 cards. In the Quran stage three unseen Quran words are part of every gate, and a missed unseen
  word blocks the pass.
- **Audio checks and re-record**: folded away at the bottom.

### Progress from before the book

The app used to follow a different order with 20 chapters. Progress saved then is carried over the first time the
new version opens: chapter 1 stays chapter 1, Quran-stage chapters keep their progress under their new numbers, and
an untouched copy of the old progress is kept on the device. Backups made before the change restore correctly.

## Checking a change

```
pip install playwright fonttools brotli && playwright install chromium
python3 tests/check_app.py        # about three minutes
python3 tests/check_ear.py        # reading aloud, about two minutes (needs node)
python3 tests/playthrough.py      # about five minutes
EAR=1 START_JS="(()=>{state.unlocked[2]=true;state.passed[1]=true;state.activeChapterId=2;state.metMarks={fatha:true};launchIsland(2,'i14a_1','lesson')})()" \
  python3 tests/playthrough.py    # the same bot with reading aloud on: it also reads the cards aloud at the end
```

Both exit with an error code if anything fails. `check_app.py` also opens a throw-away copy of the app in which
every clip of the voice job exists as a placeholder sound, so the lessons that are still waiting for their clips
are checked too. `tests/ci-workflow.yml.example` runs the checks on every push; copy it to
`.github/workflows/checks.yml` to switch it on.

## Things to leave alone

These parts were graded highest in review: the mastery rule (0.95 score plus two clean answers with no hints),
the review of older items every fourth round, the confused-pair tracking, the fade from colour to plain ink,
and the mushaf verse text with its embedded Amiri Quran font.
