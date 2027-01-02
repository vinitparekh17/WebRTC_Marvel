#!/usr/bin/env python3
"""Development only: builds public/snd/*.mp3 from the NOX SOUND "Essentials" packs and the Freesound recordings listed in CREDITS.md. The originals are not in the repository.
   python3 -I src/audio/dev/bake.py <folder holding the *_Essentials_NOX_SOUND folders> <folder holding the Freesound WAVs>      needs ffmpeg and numpy
Loops carry no gapless data: recorded.js trims both ends and crossfades them after decoding."""
import glob, os, subprocess, sys
import numpy as np
SR, SRC, FS, OUT = 44100, sys.argv[1], sys.argv[2], os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../../public/snd')
R = np.random.default_rng(7)

def load(pattern, ch):
    hits = sorted(glob.glob(os.path.join(SRC, '*_Essentials_NOX_SOUND', '**', pattern), recursive=True)); assert hits, pattern
    return [np.frombuffer(subprocess.run(['ffmpeg', '-nostdin', '-v', 'error', '-i', f, '-ac', str(ch), '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout, np.float32).reshape(-1, ch).astype(float) for f in hits]

def shape(a, lo, hi):  # gentle 12 dB/oct band limits, zero phase
    f = np.fft.rfftfreq(len(a), 1 / SR)[:, None]; g = 1 / np.sqrt(1 + (lo / np.maximum(f, 1e-3)) ** 4) / np.sqrt(1 + (f / hi) ** 4); return np.fft.irfft(np.fft.rfft(a, axis=0) * g, len(a), axis=0)

def save(name, a, kbps, rms=None, peak=0.8):
    if rms: a = a * 10 ** (rms / 20) / np.sqrt((a ** 2).mean())
    m = np.abs(a).max()
    if rms is None or m > peak: a = a * peak / m
    os.makedirs(OUT, exist_ok=True); p = os.path.join(OUT, name + '.mp3')
    subprocess.run(['ffmpeg', '-nostdin', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', str(a.shape[1]), '-i', '-', '-map_metadata', '-1', '-c:a', 'libmp3lame', '-b:a', f'{kbps}k', p], input=a.astype(np.float32).tobytes(), check=True)
    print(f'{name:10s} {len(a) / SR:5.1f} s  rms {20 * np.log10(np.sqrt((a ** 2).mean())):6.1f} dB  peak {np.abs(a).max():.2f}  {os.path.getsize(p) / 1024:.0f} KB')

for name, src, lo, hi, kbps in [('sea', 'Ambiance_Sea_*', 45, 15000, 80), ('cicadas', 'Ambiance_Cicadas_*', 300, 15000, 80), ('birds', 'Ambiance_Forest_Birds_*', 250, 15000, 72), ('pines', 'Ambiance_Wind_Forest_*', 60, 13000, 64)]:
    save(name, shape(load(src, 2)[0], lo, hi), kbps, rms=-20)

# ---- Freesound recordings: crowd_a (480725), crowd_b (486218), squeal (71736), gravel_blume (685230), gulls (98479)
def fs(name, t0=0, t1=None, lo=60, hi=15000):
    a = np.frombuffer(subprocess.run(['ffmpeg', '-nostdin', '-v', 'error', '-i', os.path.join(FS, name + '.wav'), '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout, np.float32).astype(float)
    return shape(a[:, None], lo, hi)[int(t0 * SR):None if t1 is None else int(t1 * SR), 0]
rms = lambda x: np.sqrt((x ** 2).mean())
def level(x, sec, k=1.0):  # evens out slow swells, leaves the grain alone
    h = SR // 100; p = (x[:len(x) // h * h].reshape(-1, h) ** 2).mean(1); n = max(3, int(sec * 100)); w = np.hanning(n + 2)[1:-1]; e = np.sqrt(np.convolve(np.pad(p, n, 'reflect'), w / w.sum(), 'same')[n:-n] + 1e-12); e = np.interp(np.arange(len(x)), (np.arange(len(e)) + 0.5) * h, e); return x / (e / e.mean()) ** k
def wide(src, starts, sec, air):
    """Old mono film sound: each ear hears its own stretches of it plus a shared one, and the lost top octave is rebuilt from the octave below."""
    n = int(sec * SR); g = lambda t: src[int(t * SR):int(t * SR) + n]; out = np.stack([g(starts[0]) * 0.55 + g(starts[1]) + g(starts[2]) * 0.7, g(starts[0]) * 0.55 + g(starts[3]) + g(starts[4]) * 0.7], 1)
    top = shape(out, 2200, 5000); top = shape(np.abs(top) * np.sign(shape(out, 3500, 9000)), 5200, 11000); return out + top * air * rms(shape(out, 2200, 5000)) / rms(top)
bed = level(fs('crowd_b', 1.5, None, 130, 9000), 4, 0.7); save('crowd', wide(bed, (0, 24, 48, 72, 86), 27, 0.7), 112, rms=-20)
roar = fs('crowd_a', 0, None, 130, 9000)
for name, at in [('cheer', (62, 50, 42, 56, 36)), ('cheer_b', (44, 68, 58, 38, 52))]:
    c = wide(roar, at, 5.6, 0.7); u = np.arange(len(c)) / len(c); save(name, c * (np.minimum(1, u * 9) ** 1.3 * np.minimum(1, (1 - u) / 0.55) ** 1.4)[:, None], 128)

# tyre squeal: two bursts of it are clean. Short overlapping grains from both, tuned together, make eight seconds that never repeat audibly.
q = fs('squeal', 0, None, 650, 9000); src = [(q[int(a * SR):int(b * SR)], f) for a, b, f in [(4.15, 4.42, 1105), (6.06, 6.33, 950)]]; src = [(x / rms(x), f) for x, f in src]
N = 8 * SR; out = np.zeros(N); i = 0; drift = np.cumsum(R.normal(size=400)); drift -= np.linspace(drift[0], drift[-1], 400); drift *= 0.035 / np.abs(drift).max()
while i < N:
    x, f = src[R.integers(2)]; r = 1000 / f * (1 + drift[int(i / N * 400)] + R.normal() * 0.006); g = int(R.uniform(0.09, 0.15) * SR); k = R.uniform(0, max(1, len(x) - g * r - 2)); w = np.interp(k + np.arange(g) * r, np.arange(len(x)), x, right=0)
    out[(i + np.arange(g)) % N] += w * np.hanning(g) * R.uniform(0.75, 1.1); i += int(g * 0.3)
save('squeal', level(out, 0.25, 0.5)[:, None], 80, rms=-20)
save('gravel', level(fs('gravel_blume', 105, 123, 70, 14000), 1.2, 0.8)[:, None], 96, rms=-20)

# gull calls: stretches between two lulls of the flock
g = fs('gulls', 0, None, 700, 11000); h = int(0.05 * SR); e = np.array([rms(g[i:i + h]) for i in range(0, len(g) - h, h)]); e = np.convolve(e, [0.25, 0.5, 0.25], 'same'); db = 20 * np.log10(e / e.max()); cuts = [i for i in range(1, len(db) - 1) if db[i] < -13 and db[i] <= db[i - 1] and db[i] <= db[i + 1]]
calls = [(max(db[a:b]) - 0.5 * (db[a] + db[b]), a, b) for a, b in zip(cuts, cuts[1:]) if 11 <= b - a <= 44]; calls.sort(reverse=True)
for name, (score, a, b) in zip(['gull_a', 'gull_b', 'gull_c', 'gull_d'], calls):
    x = g[a * h:(b + 1) * h].copy(); k = int(0.07 * SR); x[:k] *= np.linspace(0, 1, k); x[-2 * k:] *= np.linspace(1, 0, 2 * k); print(f'  call at {a * 0.05:.2f} s, {score:.0f} dB over its lulls'); save(name, x[:, None], 64, peak=0.6)

for name, src in [('hit_heavy', '*Trunk_Close_Impact_*'), ('hit_a', '*Door_Closing_Exterior_Mono_01*'), ('hit_b', '*Door_Closing_Exterior_Mono_02*'), ('hit_c', '*Door_Closing_Exterior_Mono_03*')]:
    save(name, shape(load(src, 1)[0], 140, 15000), 96, peak=0.85)  # the synthesised impact keeps the low thump to itself
