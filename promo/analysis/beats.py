"""Beat grid of the soundtrack cut (public/audio/bgm.wav). Run with a Python that has librosa."""
import json, sys, numpy as np, librosa
from scipy.signal import butter, sosfilt

y, sr = librosa.load(sys.argv[1], sr=None, mono=True)
_, beats = librosa.beat.beat_track(y=y, sr=sr, tightness=400, units="time")
i = np.arange(len(beats))
(T, t0), *_ = np.linalg.lstsq(np.vstack([i, np.ones_like(i)]).T, beats, rcond=None)
t0 = t0 % T
resid = beats - (t0 + np.round((beats - t0) / T) * T)
sos = butter(4, [40, 160], btype="band", fs=sr, output="sos")
env = librosa.onset.onset_strength(y=sosfilt(sos, y), sr=sr)
times = librosa.times_like(env, sr=sr)
onsets = librosa.onset.onset_detect(onset_envelope=env, sr=sr, units="time")
grid = t0 + np.arange(int((len(y) / sr - t0) / T)) * T
near = np.array([np.abs(onsets - g).min() for g in grid])
rms = librosa.feature.rms(y=y, frame_length=4096, hop_length=1024)[0]
rt = librosa.times_like(rms, sr=sr, hop_length=1024)
bars = [round(float(rms[(rt >= t0 + b * 4 * T) & (rt < t0 + (b + 1) * 4 * T)].mean()), 3) for b in range(int(len(grid) / 4))]
kick = sorted(((float(env[np.argmin(np.abs(times - g))]), n) for n, g in enumerate(grid)), reverse=True)[:8]
out = {"bpm": 60 / T, "t0": float(t0), "T": float(T), "beat_residual_ms": float(np.abs(resid).max() * 1000),
       "kick_match": float((near < 0.03).mean()), "kick_mean_abs_ms": float(near[near < 0.03].mean() * 1000),
       "bar_rms": bars, "strongest_kick_beats": [n for _, n in kick]}
json.dump(out, open(sys.argv[2], "w"), indent=1)
print(json.dumps(out))
