"""Turns the director's WAV recordings into the radio's MP3 clips and lists them in radio-clips.json.

Run it after record-director.py. The commentator's clips stay as they are. See README.md in this folder.
"""
import argparse, concurrent.futures, json, pathlib
from mp3 import clip_id, to_mp3

ROOT = pathlib.Path(__file__).parent.parent.parent
OUT = ROOT / "apps/web/public/radio"
MANIFEST = ROOT / "apps/web/src/modules/course-view/radio-clips.json"

p = argparse.ArgumentParser()
p.add_argument("lines")
p.add_argument("wavs", type=pathlib.Path)
p.add_argument("--all", action="store_true", help="make the MP3s again that exist already")
a = p.parse_args()

def make(text):
    clip = clip_id(text)
    # The new voice gets a name of its own, so that no browser plays an old copy
    name = f"fr-{clip}"
    if a.all or not (OUT / f"{name}.mp3").exists():
        to_mp3(a.wavs / f"{clip}.wav", OUT / f"{name}.mp3")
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
