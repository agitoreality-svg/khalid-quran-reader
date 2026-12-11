# Voice job

This page is for whoever makes the voice clips, a person or an AI. Follow it top to bottom. You do not need to ask
anything, and you do not need to read or change any code.

**The goal:** every card of the book gets its voice clip, written into `index.html`. The app shows a lesson as soon
as all of its clips exist, so when this job is done the whole book is live.

**The one rule:** only `tools/voice_job.py` writes clips. Do not edit lesson data, code or layout, and never paste a
clip into `index.html` by hand.

## 1. What you need

- Python 3.9 or newer, and `ffmpeg` on the PATH (`ffmpeg -version` must print a version).
- A Gemini API key, in the environment, never in a file of this repo:

```
export GEMINI_API_KEY=your-key
```

## 2. See what is missing

```
python3 tools/voice_job.py --status
```

It prints, chapter by chapter, how many lessons can be shown today out of how many are written. No key is needed.

## 3. Make the clips

```
python3 tools/voice_job.py
```

That is the whole job: 1,250 clips for the book, the names of the seven marks and 25 corrections to older clips,
made four at a time, in book order. Expect one to two hours.
It is safe to stop it (Ctrl-C) and start it again; finished clips are skipped.

To go in steps instead, a chapter at a time:

```
python3 tools/voice_job.py --chapter 2
python3 tools/voice_job.py --chapter 3 --chapter 4 --chapter 5
```

What the tool does for each clip:

1. Asks Gemini TTS, voice **Charon**, to say the script from `audio-job/job.json`.
2. Trims silence, levels the clip, and saves it as a small mono MP3 (32 kbps, 24 kHz).
3. **Listens to the clip with Gemini and compares it with the script.** A single sound is checked by asking which of
   several look-alike sounds was said (بَ or بِ or بَا, سَ or صَ). A clip that fails is made again, three times at most.
4. Writes the clip into `index.html`.

A word of the sukoon and shaddah chapters is recorded as "piece … piece … whole word". The tool finds where the
whole word starts and lets the app play it alone. If it cannot find the pauses, it records the whole word separately.
You do not need to do anything for this.

## 4. Read the report

When it finishes it prints one line of totals and writes `audio-job/report.json`:

| In the report | What it means | What to do |
| --- | --- | --- |
| `failed` | The clip was wrong three times, or Google gave an error. **It was not written.** | Run step 5 |
| `unchecked` | The clip was written, but the listening check could not run | Run step 5 with these keys and `--force` |
| `length_flags` | The clip is much longer or shorter than the others on its page | Listen to it (step 6); remake it if it is wrong |
| `recorded_word_separately` | Information only | Nothing |

## 5. Remake what failed

```
python3 tools/voice_job.py                          # makes everything still missing, so it retries the failed ones
python3 tools/voice_job.py --only KEY1 KEY2 --force # remake these clips even though they exist
```

Run it until `failed` is empty. If one clip keeps failing after several runs, leave it and list it in your hand-over
note; its lesson simply stays hidden until the clip exists.

## 6. Listen to a few yourself

The check in step 3 is good but it is not a teacher's ear. Open `index.html`, tap the shield, answer the sum, tap
**Test all chapters**, and listen to at least these:

- Chapter 2, first lesson: each of أَ بَ تَ ثَ جَ is one short beat, not "baa".
- Chapter 2, a word lesson: "da … ra … sa … darasa", and the last vowel of the whole word is heard.
- Chapter 9: بًا says "ban", with the n.
- Chapter 12: أَنْ closes cleanly, with no extra vowel after the n.
- Chapter 15: أَثَّرَ holds the doubled letter.
- Chapter 14: one line read slowly and evenly.

To remake one that sounds wrong: `python3 tools/voice_job.py --only ITS_KEY --force`
(the key is the card id shown in `content/lesson_index.md`; for a word whose slow form is built from grid sounds,
the recorded clip is `ID__darj`).

## 7. Check and publish

```
pip install playwright fonttools brotli && playwright install chromium
python3 tests/check_app.py
```

It must end with `0 failed`. Then commit `index.html` and push to `main`.
If you cannot push, hand over **one zip** with `index.html`, `audio-job/report.json` and the last 60 lines of the
check output.

## If something goes wrong

| What you see | What to do |
| --- | --- |
| `No voice model answered` | The model names in `audio-job/job.json` (`models`) are out of date or the key is wrong. Find the current Gemini text-to-speech model name and run with `--model THAT_NAME`. |
| Every clip fails with an HTTP error after a Google API change | The two calls are the functions `tts_interactions` and `tts_generate_content` near the top of `tools/voice_job.py`, about 15 lines each. Bring the request and the place the audio is read from in line with Google's current speech-generation page. Change nothing else. |
| `HTTP 429` (too many requests) | The tool already waits and retries. If it still fails, run with `--jobs 1`. |
| The listening check rejects clips that sound right to you | Run those keys with `--only ... --force --no-listen`, then listen to each one yourself. |
| You want to try the pipeline without a key | `python3 tools/voice_job.py --mock --page 15 --index /tmp/copy.html` on a copy of `index.html`. It writes test tones. Never commit a file made with `--mock`. |

## What is in the job

`audio-job/job.json` is written by `tools/build_book.py` from the book file. Do not edit it by hand.

| Style | Count | What is said |
| --- | --- | --- |
| `bk_sound` | 400 | One sound of a grid: بَ, بَا, بَنْ, أَبْوَا, أَلَّا |
| `bk_word` | 551 | One whole word. Tanween is spelled out for the voice (دَرَسَنْ) so the n is never dropped |
| `bk_spell` | 243 | A word in pieces and then whole (أَكْ … لُنْ … أَكْلُنْ), or a two-word sentence word by word and then together |
| `bk_line` | 52 | One line of a passage, read slowly |
| `quran` | 4 | The four closing verses of the book |
| `bk_name` | 7 | The name of a mark, said once when the child first meets it: فَتْحَة, كَسْرَة, ضَمَّة, مَدّ, تَنْوِين, سُكُون, شَدَّة |
| `bk_say` | 2 | The teacher's own words while the child reads aloud: اِقْرَأْ (`say_read`), مَرَّةً أُخْرَى (`say_again`) |

The job also holds 25 corrections to clips of the Quran stage and three letter names (`"task": "fix"`). Each says why
in its `why` field. They are made in the same run. To make only them: `python3 tools/voice_job.py --task fix`.

Each entry has `key` (where the clip is stored), `script` (what the voice says), `shows` (what the card shows),
`page` (the page of the book) and `chapter`.

Grid cells that were voiced before the move to this book play their older clip until this job replaces it.
Older clips are lower quality (8 to 13 kbps), so the job records every cell fresh.

## Prompt to hand to an AI

> Repo: `agitoreality-svg/khalid-quran-reader`, branch `main`.
> Read `audio-job/README.md` and do exactly what it says, steps 1 to 7. The Gemini API key is in the environment as
> `GEMINI_API_KEY`. Change only what `tools/voice_job.py` writes. When `python3 tests/check_app.py` ends with
> `0 failed`, commit and push `index.html` to `main`. If you cannot push, give me one zip with `index.html`,
> `audio-job/report.json` and the last 60 lines of the check output. Tell me which keys, if any, are still in `failed`.
