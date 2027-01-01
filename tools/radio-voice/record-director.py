"""Records the director's lines with Qwen3-TTS, in the voice and mood of the takes in director/.

Keeps what is already recorded, so it can be stopped and started again. See README.md in this folder.
"""
import argparse, hashlib, json, pathlib, time
import numpy as np
import soundfile as sf
import torch
from qwen_tts import Qwen3TTSModel

HERE = pathlib.Path(__file__).parent
TAKES = {
    "calm": "Okay guys, one thing. The next one is steep. Stay near the front, and keep your legs fresh.",
    "attack": "The Dutchman attacks! Go with it! Get on that wheel, now!",
    "shout": "Dig deep! Dig deep! Don't you let go now! Go, go, go!",
    "win": "Yes! You win the sprint! Oh, what a ride! What a ride!",
}

p = argparse.ArgumentParser()
p.add_argument("lines", help="JSON list of {text, mood, language}, in the order to record")
p.add_argument("out", type=pathlib.Path, help="folder for the WAV files")
p.add_argument("--model", default="Qwen/Qwen3-TTS-12Hz-1.7B-Base")
p.add_argument("--batch", type=int, default=32)
p.add_argument("--block", type=int, default=256, help="lines sorted by length within each block")
p.add_argument("--seed", type=int, default=1)
p.add_argument("--threads", type=int, default=4)
a = p.parse_args()

torch.set_num_threads(a.threads)
device = "cuda:0" if torch.cuda.is_available() else "cpu"
tts = Qwen3TTSModel.from_pretrained(a.model, device_map=device, dtype=torch.bfloat16, attn_implementation="sdpa")
moods = {m: tts.create_voice_clone_prompt(ref_audio=str(HERE / f"director/french-{m}.wav"), ref_text=t)[0] for m, t in TAKES.items()}

# The library turns the whole take into sound again before every line and throws it away.
# The decoder only looks back 25 frames, so give it those and fill the rest with silence.
LOOK_BACK = 25
codec_decode = tts.model.speech_tokenizer.decode
take_frames = []

def decode_lines(items):
    skips = [max(0, n - LOOK_BACK) for n in take_frames]
    sounds, rate = codec_decode([{"audio_codes": x["audio_codes"][skip:]} for x, skip in zip(items, skips)])
    frame = tts.model.speech_tokenizer.get_decode_upsample_rate()
    return [np.concatenate([np.zeros(skip * frame, dtype=x.dtype), x]) for x, skip in zip(sounds, skips)], rate

tts.model.speech_tokenizer.decode = decode_lines

def clip(text):
    return hashlib.sha1(f"director:{text}".encode()).hexdigest()[:10]

a.out.mkdir(parents=True, exist_ok=True)
todo = [x for x in json.load(open(a.lines)) if not (a.out / f"{clip(x['text'])}.wav").exists()]
print(len(todo), "lines to record", flush=True)
for b in range(0, len(todo), a.block):
    block = sorted(todo[b : b + a.block], key=lambda x: len(x["text"]))
    for i in range(0, len(block), a.batch):
        part = block[i : i + a.batch]
        torch.manual_seed(a.seed)
        start = time.time()
        take_frames[:] = [len(moods[x["mood"]].ref_code) for x in part]
        audio, rate = tts.generate_voice_clone(
            text=[x["text"] for x in part],
            language=[x["language"] for x in part],
            voice_clone_prompt=[moods[x["mood"]] for x in part],
            max_new_tokens=40 + int(1.6 * len(part[-1]["text"])),
        )
        for x, sound in zip(part, audio):
            sf.write(a.out / f"{clip(x['text'])}.wav", sound, rate)
        print(b + i + len(part), "of", len(todo), f"{sum(map(len, audio)) / rate:.0f} s of speech in {time.time() - start:.0f} s", flush=True)
