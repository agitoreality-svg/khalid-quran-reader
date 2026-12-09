# Voice job

`job.json` lists every clip the Google voice has to make. Same voice as before: Gemini TTS, voice **Charon**,
with the same style prompts the app already uses.

| Kind | Count | What |
| --- | --- | --- |
| `new` | 404 | Clips for the 252 new lesson items (some need a slow and a normal-speed clip) and 9 spoken guidance lines |
| `redo` | 8 | Three letter names, two verses with corrected scripts, three six-beat letters |
| `reexport` | 291 | Every older clip, to replace phone-call quality (8–13 kbps, 16 kHz) with 48 kbps at 24 kHz |

## Run it

```
export GEMINI_API_KEY=...        # never save the key in this repo
python3 tools/voice_job.py --task new --task redo
python3 tools/voice_job.py --task reexport
python3 tests/check_app.py
```

Needs Python 3.9+ and `ffmpeg`. Safe to stop and re-run: finished clips are skipped.

For each clip the tool: generates it at 24 kHz, trims silence, levels it to an average of about −18 dB with peaks under −1.5 dB,
saves 48 kbps mono MP3, then plays it back to Gemini and stores what was heard. A clip that does not match its
script is retried three times; if it still fails it is **not written** and is listed in `audio-job/report.json`.
Clips with the same beat count are compared and outliers are flagged in the same report.

New lesson items appear in the app by themselves once their clip is written. Nothing else needs editing.

## If you still have the original audio

For `reexport` clips, re-encoding the original 24 kHz audio is better than regenerating, because the reading
stays identical. Encode to the settings under `output` in `job.json` and write the clip under the same key.

## Prompt for the builder

Paste this to whichever AI or person built the current clips:

> Repo: `agitoreality-svg/khalid-quran-reader`, branch `panel-fixes-rest`.
> Only one thing changes: voice clips inside `EMBEDDED_CLIPS` in `index.html`. Do not edit lesson data, code or layout.
>
> 1. Set `GEMINI_API_KEY`, then run `python3 tools/voice_job.py --task new --task redo`.
> 2. Run `python3 tools/voice_job.py --task reexport`. If you still have the original 24 kHz audio for a clip,
>    re-encode that instead of regenerating (settings are under `output` in `audio-job/job.json`).
> 3. Open `audio-job/report.json`. For every key under `failed` or `beat_flags`, regenerate with
>    `python3 tools/voice_job.py --only <keys> --force` until the list is empty. Do not hand-edit a failed clip in.
> 4. Run `python3 tests/check_app.py`. It must end with `0 failed`.
> 5. Deliver one zip: the updated `index.html`, `audio-job/report.json`, and the last lines of the check output.
