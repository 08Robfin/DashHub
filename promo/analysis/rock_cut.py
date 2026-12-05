"""The film's soundtrack: one unbroken stretch of the song, from the "Oh, oh, oh" pickup into bar 17 (the pre-chorus)
to the end of the first chorus (bar 35). It starts a little before the downbeat so the pickup is whole, with a short fade-in.
Writes the start time to analysis/rock_cut.json (capture/rock.mjs times the lyrics take with it). Run with a Python that has librosa.
Usage: python analysis/rock_cut.py <song.wav> <out.wav>"""
import json, sys, numpy as np, librosa, soundfile as sf
from scipy.signal import butter, sosfilt

T, T0 = 0.631558, 0.316
BAR = 4 * T
PICKUP = 0.4
y, sr = librosa.load(sys.argv[1], sr=48000, mono=False)
mono = y.mean(axis=0)
env = librosa.onset.onset_strength(y=sosfilt(butter(4, [40, 160], btype="band", fs=sr, output="sos"), mono), sr=sr, hop_length=128)
times = librosa.times_like(env, sr=sr, hop_length=128)
near = (times > T0 + 17 * BAR - 0.04) & (times < T0 + 17 * BAR + 0.04)
downbeat = float(times[near][np.argmax(env[near])])
start, end = downbeat - PICKUP, T0 + 35 * BAR
out = y[:, int(start * sr):int(end * sr)].copy()
fade = int(0.04 * sr)
out[:, :fade] *= np.linspace(0, 1, fade)
sf.write(sys.argv[2], out.T, sr, subtype="PCM_24")
json.dump({"start": round(start, 4), "downbeat": round(downbeat, 4), "length_s": round(out.shape[1] / sr, 3)}, open("analysis/rock_cut.json", "w"))
print(open("analysis/rock_cut.json").read())
