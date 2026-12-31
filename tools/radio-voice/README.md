# Team radio voice

The course view speaks from recorded clips in `apps/web/public/radio`. They are made with
[Kokoro](https://github.com/thewh1teagle/kokoro-onnx), an open speech model (Apache 2.0). WattLap itself does not need the model.

Run this again after changing a race file, a line in `course-model`, or the voice. The course-model tests fail when a line has no clip.

```bash
# Once: Python 3.12, ffmpeg, and the two model files from the kokoro-onnx release "model-files-v1.0"
pip install kokoro-onnx "misaki[en]"

npm run build
node tools/radio-voice/list-lines.mjs > lines.json
python tools/radio-voice/make-clips.py lines.json --model kokoro-v1.0.onnx --voices voices-v1.0.bin
```

- The director is `bm_george` and the commentator is `bf_emma`.
- `--director` and `--commentator` choose the voices, together with `--all` to record everything again.
- `names.json` says how names are pronounced. Add a rider or climb there when it sounds wrong.
