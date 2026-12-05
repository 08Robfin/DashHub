"""How loud the effects are against the song in a render. Subtracts the song (as the film plays it) from the render's sound,
then compares the two over 100 ms windows. Usage: python analysis/sfx_check.py <render.mp4> <song.wav> <fade_from_s> <end_s>"""
import subprocess, sys, numpy as np, soundfile as sf

sr = 48000
raw = subprocess.run(["ffmpeg", "-v", "error", "-i", sys.argv[1], "-ac", "1", "-ar", str(sr), "-f", "f32le", "-"], capture_output=True).stdout
mix = np.frombuffer(raw, np.float32)
song, _ = sf.read(sys.argv[2], dtype="float32")
song = song.mean(axis=1)
fade_from, end = float(sys.argv[3]), float(sys.argv[4])
t = np.arange(len(song)) / sr
song = song * 0.9 * np.clip((end - t) / (end - fade_from), 0, 1)
n = min(len(mix), len(song))
seg = slice(sr * 2, sr * 12)
lags = range(-4000, 4000, 8)
lag = max(lags, key=lambda L: float(np.dot(mix[seg], np.roll(song, L)[seg])))
song = np.roll(song, lag)[:n]
fx = mix[:n] - song
w = sr // 10
db = lambda x: 20 * np.log10(np.sqrt(np.mean(x ** 2)) + 1e-9)
rows = [(i / sr, db(fx[i:i + w]), db(song[i:i + w])) for i in range(0, n - w, w)]
loud = sorted(rows, key=lambda r: r[1] - r[2], reverse=True)[:8]
print(f"lag {lag / sr * 1000:.1f} ms, residual where no effect plays: {np.median([r[1] for r in rows]):.1f} dB")
for at, f, m in loud:
    print(f"{at:6.1f} s  effects {f:6.1f} dB  song {m:6.1f} dB  ({f - m:+.1f})")
