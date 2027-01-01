# Team radio voice

The course view speaks from recorded clips in `apps/web/public/radio`. WattLap itself does not need the voice models.
Run this again after changing a race file, a line in `course-model`, or the voice. The course-model tests fail when a line has no clip.

## The director

He speaks with [Qwen3-TTS](https://github.com/QwenLM/Qwen3-TTS) (Apache 2.0). His voice is invented: the four takes in `director/`
(calm, attack, shout, win) were made from a written description, and every line copies the voice and mood of one of them.

```bash
# Once: Python 3.12, ffmpeg, and about 5 GB for the model
pip install qwen-tts soundfile

npm run build
node tools/radio-voice/director-lines.mjs > lines.json     # text, mood and language of each line
python tools/radio-voice/record-director.py lines.json wav  # records what is missing
python tools/radio-voice/make-director-clips.py lines.json wav
```

Recording is slow without a graphics card, a few seconds for each line. Listen to lines that matter. Delete a WAV and record again with another `--seed` when one is wrong.

## The commentator

She tells the race history with [Kokoro](https://github.com/thewh1teagle/kokoro-onnx) (Apache 2.0), voice `bf_emma`.

```bash
# Once: the two model files from the kokoro-onnx release "model-files-v1.0"
pip install kokoro-onnx "misaki[en]"
node tools/radio-voice/list-lines.mjs > all-lines.json
python tools/radio-voice/make-clips.py all-lines.json --model kokoro-v1.0.onnx --voices voices-v1.0.bin
```

`names.json` says how she pronounces names.

## One course file

A course file, pro race or Zwift route, can carry its own recordings in `radio.clips`. Only what WattLap has not recorded already goes in: the notes of that course, their `radio.other_ways`, and the names of its climbs and sprints.

```bash
npm run build
python tools/radio-voice/record-course.py my-course.json --work some-folder --kokoro kokoro-v1.0.onnx --voices voices-v1.0.bin
```

Count on two to five minutes for each minute of speech without a graphics card. Keep course files out of this repository.
