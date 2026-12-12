# What is in this folder, and whose it is

Reading aloud runs on the child's device. These files are fetched only when a parent turns it on.

| File | What it is | Licence |
| --- | --- | --- |
| `ear.js`, `ear-core.js`, `ear-worker.js` | The app's own listening code: microphone, sound picture, verdicts | part of this app |
| `ort/` | ONNX Runtime Web 1.31.1, the engine that runs the model in the browser | MIT, © Microsoft |
| the model (not in this folder) | `HisnLabs/tajweed-v2`, `onnx/model-int8.onnx`, 23 MB: hears Arabic recitation and writes it in a phonetic script | Apache-2.0, © HisnLabs. Base encoder `tarteel-ai/whisper-base-ar-quran` (Apache-2.0); teacher labels `obadx/muaalem-model-v3_2` (MIT) |
| `content/quran_ear.json` (in the app's own data) | The 32 Quran verses written in the model's phonetic script, word by word. Made once by `tools/quran_ear.py` with the Python package `quran-transcript` 0.7.4 | the package is MIT, © its authors (the makers of the model's training labels) |

## Where the model comes from

The app looks for the model in two places, in this order:

1. `ear/model/tajweed-v2-int8.onnx`, next to the app. Put the file there and the app never needs another site.
2. `https://huggingface.co/HisnLabs/tajweed-v2/resolve/main/onnx/model-int8.onnx`, fetched once and then kept on the device.

To keep a copy next to the app:

```
pip install huggingface_hub
hf download HisnLabs/tajweed-v2 onnx/model-int8.onnx --local-dir /tmp/tajweed
mkdir -p ear/model && cp /tmp/tajweed/onnx/model-int8.onnx ear/model/tajweed-v2-int8.onnx
```

The model listens only. It is given sound and returns symbols; the child's voice is not stored and not sent anywhere.
The one exception is the second opinion from Google, which is off until a parent turns it on in the parent console: then a
reading the model is not sure of is sent to Gemini with the parent's own key (single sounds and words only).
