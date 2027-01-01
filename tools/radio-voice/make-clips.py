"""Records the radio lines as one MP3 per line. See README.md in this folder."""
import argparse, hashlib, json, pathlib, re, subprocess
import numpy as np
from kokoro_onnx import Kokoro
from misaki import en, espeak

HERE = pathlib.Path(__file__).parent
ROOT = HERE.parent.parent
OUT = ROOT / "apps/web/public/radio"
MANIFEST = ROOT / "apps/web/src/modules/course-view/radio-clips.json"
PEAK_RMS = 0.12

p = argparse.ArgumentParser()
p.add_argument("lines")
p.add_argument("--model", required=True)
p.add_argument("--voices", required=True)
p.add_argument("--commentator", default="bf_emma")
p.add_argument("--all", action="store_true", help="record again what already has a clip, for example after a voice change")
p.add_argument("--out", type=pathlib.Path, default=OUT)
p.add_argument("--manifest", type=pathlib.Path, default=MANIFEST)
a = p.parse_args()

names = json.loads((HERE / "names.json").read_text())
name_re = re.compile(r"(?<!\w)(" + "|".join(map(re.escape, sorted(names, key=len, reverse=True))) + r")(?!\w)")
SPOKEN = [
    (r"(\d+)x(\d+)", r"\1 by \2"),
    (r"(\d+)'(\d+)\"", r"\1 minutes \2"),
    (r"(\d+)\+", r"\1 plus"),
    (r"(\d)\s*W\b", r"\1 watts"),
    (r"\bkm/h\b", "kilometres an hour"),
    (r"\b1 km\b", "1 kilometre"),
    (r"\bkm (?=\d)", "kilometre "),
    (r"\bkm\b", "kilometres"),
    (r"\brpm\b", "R P M"),
    (r"\bTT\b", "time trial"),
    (r"\bKOM\b", "K O M"),
    (r"\bmax\.", "maximum."),
    (r"\bTHE\b", "the"),
    (r"%", " percent"),
    (r"(?<=\w)/(?=\w)", " and "),
    (r"\btop-(?=\d)", "top "),
]

def spoken(text):
    for pattern, to in SPOKEN:
        text = re.sub(pattern, to, text)
    return text

# names.json uses American sounds. British voices know these instead.
VOWEL = "[ˈˌ]?[aæɑɛɪiuʊʌəɜɔAIOQWY]"
BRITISH = [("O", "Q"), ("æ", "a"), ("ɜɹ", "ɜː"), (f"əɹ(?!{VOWEL})", "ə"), (f"([ɑɔ])ɹ(?!{VOWEL})", r"\1ː")]

def said(name, voice):
    sounds = names[name]
    for american, british in BRITISH if voice[0] == "b" else []:
        sounds = re.sub(american, british, sounds)
    return sounds

g2p = {v: en.G2P(trf=False, british=v[0] == "b", fallback=espeak.EspeakFallback(british=v[0] == "b")) for v in (a.commentator,)}
kokoro = Kokoro(a.model, a.voices)

def one_word(phonemes, voice, speed):
    """The model adds a stray sound after a lone word, so say more and cut at the pause."""
    best = (0, 0, None)
    for more in (" ðə nˈɛkst wˈʌn ɪz kˈʌmɪŋ ˈʌp.", " — ðə nˈɛkst wˈʌn ɪz kˈʌmɪŋ ˈʌp.", " ɡˌɛt ɹˈɛdi fɔɹ ðə nˈɛkst wˈʌn."):
        audio, rate = kokoro.create(phonemes + more, voice, speed=speed, is_phonemes=True)
        step = rate // 100
        level = np.array([np.sqrt(np.mean(audio[i : i + step] ** 2)) for i in range(0, len(audio) - step, step)])
        quiet = "".join("1" if x < level.max() * 0.09 else "0" for x in level)
        for m in re.finditer("1+", quiet):
            if 20 < m.start() < len(quiet) * 0.65 and len(m[0]) > best[0]:
                # Keep the start of the pause: it holds the breath of a last "k" or "t"
                best = (len(m[0]), (m.start() + min(14, len(m[0]) - 2)) * step, audio)
        if best[0] >= 8:
            break
    if best[0] < 8:
        print("no pause, recorded alone:", phonemes)
        return kokoro.create(phonemes, voice, speed=speed, is_phonemes=True)
    _, end, audio = best
    return audio[:end] * np.minimum(1, np.arange(end, 0, -1) / (2 * step)), rate

def record(text, voice):
    marked = name_re.sub(lambda m: f"[{m[1]}](/{said(m[1], voice)}/)", spoken(text))
    phonemes = g2p[voice](marked)[0]
    urgent = "!" in text or "Now" in text or " now." in text
    speed = 1.12 if urgent else 1.05
    if " " in phonemes:
        audio, rate = kokoro.create(phonemes, voice, speed=speed, is_phonemes=True)
    else:
        audio, rate = one_word(phonemes, voice, speed)
    loud = audio[np.abs(audio) > 0.02]
    audio = audio * (PEAK_RMS / np.sqrt(np.mean(loud**2)))
    return np.clip(audio, -1, 1), rate, phonemes

lines = {(x["voice"], x["text"]) for race in json.load(open(a.lines)).values() for x in race if x["voice"] == "commentator"}
a.out.mkdir(parents=True, exist_ok=True)
manifest = {"director": json.loads(a.manifest.read_text())["director"], "commentator": {}}
for role, text in sorted(lines):
    voice = getattr(a, role)
    clip = hashlib.sha1(f"{role}:{text}".encode()).hexdigest()[:10]
    manifest[role][text] = clip
    if (a.out / f"{clip}.mp3").exists() and not a.all:
        continue
    audio, rate, phonemes = record(text, voice)
    print(clip, text, "|", phonemes, flush=True)
    subprocess.run(
        ["ffmpeg", "-loglevel", "error", "-y", "-f", "f32le", "-ar", str(rate), "-ac", "1", "-i", "-",
         "-map_metadata", "-1", "-b:a", "40k", str(a.out / f"{clip}.mp3")],
        input=audio.astype("<f4").tobytes(), check=True)
wanted = {c for clips in manifest.values() for c in clips.values()}
for old in a.out.glob("*.mp3"):
    if old.stem not in wanted:
        old.unlink()
a.manifest.write_text(json.dumps(manifest, ensure_ascii=False, indent=1, sort_keys=True) + "\n")
