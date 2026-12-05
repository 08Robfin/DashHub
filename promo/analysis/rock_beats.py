"""Beat map of the film's soundtrack (public/audio/rock.wav): grid fit, kick / snare / hihat on every eighth, bar energy.
Writes analysis/rock_beats.json and src/rockBeats.json (the frame of each beat, on the kick where there is one). Run with a Python that has librosa."""
import json, numpy as np, librosa
from scipy.signal import butter, sosfilt

y, sr = librosa.load("public/audio/rock.wav", sr=44100, mono=True)
_, perc = librosa.effects.hpss(y)
_, beats = librosa.beat.beat_track(y=perc, sr=sr, tightness=400, units="time")
i = np.arange(len(beats))
(T, t0), *_ = np.linalg.lstsq(np.vstack([i, np.ones_like(i)]).T, beats, rcond=None)
t0 = t0 % T
hop = 128
def env(lo, hi):
    e = librosa.onset.onset_strength(y=sosfilt(butter(4, [lo, hi], btype="band", fs=sr, output="sos"), perc), sr=sr, hop_length=hop)
    return e / (np.percentile(e, 99) + 1e-9)
times = librosa.times_like(env(40, 160), sr=sr, hop_length=hop)
K, S1, S2, H = env(40, 160), env(150, 500), env(1000, 3000), env(6000, 14000)
def at(e, t, w=0.035):
    m = (times > t - w) & (times < t + w)
    j = np.argmax(e[m]); return float(e[m][j]), float(times[m][j])
n_beats = int((len(y) / sr - t0 - 0.05) / T) + 1
rows = []
for n in range(n_beats * 2):
    t = t0 + n * T / 2
    k, kt = at(K, t); s = min(at(S1, t)[0], at(S2, t)[0]); h = at(H, t)[0]
    rows.append({"eighth": n, "beat": n / 2, "t": round(t, 4), "kick": round(k, 2), "kick_t": round(kt, 4), "snare": round(s, 2), "hat": round(h, 2)})
rms = librosa.feature.rms(y=y, frame_length=4096, hop_length=1024)[0]
rt = librosa.times_like(rms, sr=sr, hop_length=1024)
bars = [round(float(rms[(rt >= t0 + b * 4 * T) & (rt < t0 + (b + 1) * 4 * T)].mean()), 3) for b in range(n_beats // 4 + 1)]
out = {"bpm": 60 / T, "t0": t0, "T": T, "eighths": rows, "bar_rms": bars}
json.dump(out, open("analysis/rock_beats.json", "w"), indent=0)
frames = [round((r["kick_t"] if r["kick"] > 0.45 else r["t"]) * 30) for r in rows[::2]] + [round(len(y) / sr * 30)]
json.dump(frames, open("src/rockBeats.json", "w"))
print(f"bpm {60/T:.3f} t0 {t0:.4f} T {T:.5f} beats {n_beats}")
print("bar rms", bars)
for b in range(0, n_beats):
    line = "".join(("K" if r["kick"] > .45 else "k" if r["kick"] > .25 else ".") + ("S" if r["snare"] > .45 else "s" if r["snare"] > .25 else ".") + ("h" if r["hat"] > .3 else " ") + " " for r in rows[b * 2:b * 2 + 2])
    print(f"{'|' if b % 4 == 0 else ' '}b{b:3d} {line}")
