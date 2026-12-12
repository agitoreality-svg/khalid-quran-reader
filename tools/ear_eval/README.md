# Which ear is best? The evidence

These three scripts run real listening models over every card's own clip (the teacher's voice in the app), so that the
choice of model rests on numbers and not on a hunch. They need the model files, which are fetched from Hugging Face
and tilawa.dev, so they run wherever those sites can be reached.

```
npm i onnxruntime-node @tilawa/core            # in a scratch folder; set NODE_PATH to its node_modules
python3 tools/ear_eval/clips.py OUT            # every card's clip as 16 kHz sound (needs ffmpeg)
node tools/ear_eval/hisn.mjs OUT model-int8.onnx   # the app's own ear with HisnLabs/tajweed-v2 (onnx/model-int8.onnx)
node tools/ear_eval/tilawa.mjs OUT lite        # Tilawa's listener and engine (also: full)
```

What is measured, the same way for each model:

- **same**: the model's best reading of the clip is exactly the card (consonants, which vowel, long or short).
- **per**: how many sounds differ, out of every 100.
- **x1.15, x1.3**: the clip played faster, which raises pitch and resonances. A rough stand-in for a child's voice. It
  is not a child.
- `hisn.mjs` also runs the app's own verdict: **earned** (the ear hears the teacher's clip as right, the test the app
  runs before it will judge a card) and **rival** (another card of the same lesson is played: is it ever called right?).
- `tilawa.mjs` also runs Tilawa's own engine on the Quran verses as declared passages with Pronunciation Mode on:
  how many words it follows, and whether it stays quiet on a correct reading.
