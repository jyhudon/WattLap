"""Records the lines that only one course file needs and puts them inside that file. See README.md in this folder.

    python record-course.py course.json --work some-folder [--model ...] [--kokoro kokoro-v1.0.onnx --voices voices-v1.0.bin]

Stop it and start it again at will. Recordings of texts that are no longer in the file are taken out.
"""
import argparse, base64, json, pathlib, subprocess, sys
from mp3 import clip_id, to_mp3

HERE = pathlib.Path(__file__).parent
p = argparse.ArgumentParser()
p.add_argument("course", type=pathlib.Path)
p.add_argument("--work", type=pathlib.Path, required=True)
p.add_argument("--model")
p.add_argument("--batch", default="16")
p.add_argument("--kokoro", help="model of the commentator, who tells the race facts. Left out, those facts are only shown.")
p.add_argument("--voices")
p.add_argument("--kokoro-python", default=sys.executable, help="when the two voices are installed in separate environments")
a = p.parse_args()
a.work.mkdir(parents=True, exist_ok=True)

lines = json.loads(subprocess.run(["node", str(HERE / "course-lines.mjs"), str(a.course.resolve())], check=True, capture_output=True, text=True).stdout)
director = [x for x in lines if x["voice"] == "director"]
facts = [x for x in lines if x["voice"] == "commentator"]
print(len(director), "lines for the director,", len(facts), "for the commentator", flush=True)
wanted = a.work / "director.json"
wanted.write_text(json.dumps(director))
wavs = a.work / "wav"
if any(not (wavs / f"{clip_id(x['text'])}.wav").exists() for x in director):
    subprocess.run([sys.executable, str(HERE / "record-director.py"), str(wanted), str(wavs), "--batch", a.batch, *(["--model", a.model] if a.model else [])], check=True)

mp3s = a.work / "mp3"
mp3s.mkdir(exist_ok=True)
encode = lambda path: base64.b64encode(path.read_bytes()).decode()
clips = {"director": {}}
for x in director:
    clip = clip_id(x["text"])
    to_mp3(wavs / f"{clip}.wav", mp3s / f"{clip}.mp3")
    clips["director"][x["text"]] = encode(mp3s / f"{clip}.mp3")
if facts and a.kokoro:
    (a.work / "facts.json").write_text(json.dumps({"course": facts}))
    manifest = a.work / "facts-manifest.json"
    manifest.write_text('{"director": {}}')
    subprocess.run([a.kokoro_python, str(HERE / "make-clips.py"), str(a.work / "facts.json"), "--model", a.kokoro, "--voices", a.voices, "--out", str(a.work / "facts"), "--manifest", str(manifest)], check=True)
    made = json.loads(manifest.read_text())["commentator"]
    clips["commentator"] = {text: encode(a.work / "facts" / f"{name}.mp3") for text, name in made.items()}

course = json.loads(a.course.read_text())
course.setdefault("radio", {})["clips"] = clips
a.course.write_text(json.dumps(course, ensure_ascii=False))
print(f"{a.course.name}: {sum(map(len, clips.values()))} recordings, {a.course.stat().st_size / 1e6:.1f} MB")
