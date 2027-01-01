"""Turns the director's WAV recordings into the radio's MP3 clips and lists them in radio-clips.json.

Run it after record-director.py. The commentator's clips stay as they are. See README.md in this folder.
"""
import argparse, concurrent.futures, hashlib, json, pathlib, subprocess
import numpy as np
import soundfile as sf

ROOT = pathlib.Path(__file__).parent.parent.parent
OUT = ROOT / "apps/web/public/radio"
MANIFEST = ROOT / "apps/web/src/modules/course-view/radio-clips.json"
LOUDNESS = 0.12
SILENCE = 0.012

p = argparse.ArgumentParser()
p.add_argument("lines")
p.add_argument("wavs", type=pathlib.Path)
a = p.parse_args()

def make(text):
    clip = hashlib.sha1(f"director:{text}".encode()).hexdigest()[:10]
    audio, rate = sf.read(a.wavs / f"{clip}.wav", dtype="float32")
    sound = np.flatnonzero(np.abs(audio) > SILENCE * np.abs(audio).max() * 2)
    audio = audio[max(0, sound[0] - rate // 50) : sound[-1] + rate // 12]
    fade = rate // 100
    audio[-fade:] *= np.linspace(1, 0, fade)
    loud = audio[np.abs(audio) > 0.02]
    audio = np.clip(audio * (LOUDNESS / np.sqrt(np.mean(loud**2))), -1, 1)
    # The new voice gets a name of its own, so that no browser plays an old copy
    name = f"fr-{clip}"
    subprocess.run(
        ["ffmpeg", "-loglevel", "error", "-y", "-f", "f32le", "-ar", str(rate), "-ac", "1", "-i", "-",
         "-map_metadata", "-1", "-b:a", "40k", str(OUT / f"{name}.mp3")],
        input=audio.astype("<f4").tobytes(), check=True)
    return text, name

texts = [x["text"] for x in json.load(open(a.lines))]
with concurrent.futures.ThreadPoolExecutor(4) as pool:
    director = dict(pool.map(make, texts))
manifest = json.loads(MANIFEST.read_text())
manifest["director"] = director
wanted = {c for clips in manifest.values() for c in clips.values()}
for old in OUT.glob("*.mp3"):
    if old.stem not in wanted:
        old.unlink()
MANIFEST.write_text(json.dumps(manifest, ensure_ascii=False, indent=1, sort_keys=True) + "\n")
print(len(director), "director clips")
