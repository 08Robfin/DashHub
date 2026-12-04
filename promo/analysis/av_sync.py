"""Measure how late the encoded audio track runs: find sharp sound effects in the render and compare with where the timeline puts them.
Usage: av_sync.py <render.mp4> <out.json>   (needs ffmpeg, numpy, scipy)"""
import json, subprocess, sys, numpy as np
from scipy.signal import butter, sosfilt, correlate

SR, FPS = 48000, 30
def load(path):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"], capture_output=True, check=True).stdout
    return sosfilt(butter(4, 2500, btype="high", fs=SR, output="sos"), np.frombuffer(raw, dtype=np.float32))

film = load(sys.argv[1])
# (file, frame the Sequence starts at in the render, as computed by sfxFrom in src/sound.ts)
cues = json.loads(sys.argv[3])
out = []
for name, start in cues:
    clip = load(f"public/audio/sfx/{name}")
    a = max(0, int((start / FPS - 0.25) * SR)); seg = film[a:a + int(0.8 * SR)]
    lag = int(np.argmax(np.abs(correlate(seg, clip, mode="valid")))) + a
    late = (lag / SR - start / FPS) * FPS
    out.append({"file": name, "sequence_from": start, "late_frames": round(late, 2)})
    print(name, "starts", start, "-> late by", round(late, 2), "frames")
json.dump({"render": sys.argv[1], "codec": "aac in mp4, 48 kHz", "remotion": "4.0.484", "measured": out,
           "mean_late_frames": round(float(np.mean([o["late_frames"] for o in out])), 2)}, open(sys.argv[2], "w"), indent=1)
