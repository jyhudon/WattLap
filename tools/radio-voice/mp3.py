"""Turns a WAV recording of the director into an MP3 for the radio."""
import hashlib, subprocess
import numpy as np
import soundfile as sf

LOUDNESS = 0.12
SILENCE = 0.012

def clip_id(text):
    return hashlib.sha1(f"director:{text}".encode()).hexdigest()[:10]

def to_mp3(wav, out):
    audio, rate = sf.read(wav, dtype="float32")
    sound = np.flatnonzero(np.abs(audio) > SILENCE * np.abs(audio).max() * 2)
    audio = audio[max(0, sound[0] - rate // 50) : sound[-1] + rate // 12]
    fade = rate // 100
    audio[-fade:] *= np.linspace(1, 0, fade)
    loud = audio[np.abs(audio) > 0.02]
    audio = np.clip(audio * (LOUDNESS / np.sqrt(np.mean(loud**2))), -1, 1)
    subprocess.run(
        ["ffmpeg", "-loglevel", "error", "-y", "-f", "f32le", "-ar", str(rate), "-ac", "1", "-i", "-",
         "-map_metadata", "-1", "-b:a", "40k", str(out)],
        input=audio.astype("<f4").tobytes(), check=True)
