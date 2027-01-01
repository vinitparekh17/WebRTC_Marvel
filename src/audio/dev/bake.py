#!/usr/bin/env python3
"""Development only: builds public/snd/*.mp3 from the NOX SOUND "Essentials" packs (CC0, see CREDITS.md). The originals are not in the repository.
   python3 -I src/audio/dev/bake.py <folder holding the three *_Essentials_NOX_SOUND folders>      needs ffmpeg and numpy
Loops carry no gapless data: recorded.js trims both ends and crossfades them after decoding."""
import glob, os, subprocess, sys
import numpy as np
SR, SRC, OUT = 44100, sys.argv[1], os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../../public/snd')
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

VO = [v / np.sqrt((v ** 2).mean()) for v in load('*_Surprise_*', 1)]; HA = [v / np.sqrt((v ** 2).mean()) for v in load('*_Laugh_Short_*', 1)]; HL = [v / np.sqrt((v ** 2).mean()) for v in load('*_Laugh_Long_*', 1)]; GA = [v / np.sqrt((v ** 2).mean()) for v in load('*_Breath_Gasp_*', 1)]
def people(seconds, n, mix, rates, when):
    """n voices, each at its own distance, place and pitch, in a loop that wraps round."""
    N = int(seconds * SR); near, far = np.zeros((N, 2)), np.zeros((N, 2))
    for _ in range(n):
        pool = [VO, HA, HL, GA][R.choice(4, p=mix)]; v = pool[R.integers(len(pool))][:, 0]; r = R.uniform(*rates); t = np.arange(0, len(v) - 1, r); x = np.interp(t, np.arange(len(v)), v)
        k = min(len(x) // 3, int(0.03 * SR)); x[:k] *= np.linspace(0, 1, k); x[-k:] *= np.linspace(1, 0, k)
        d = R.uniform(0.12, 1) ** 1.2; p = R.uniform(0.1, 1.47); i = (int(when() * SR) + np.arange(len(x))) % N; b = far if R.random() < 0.7 else near
        b[i, 0] += x * d * np.cos(p); b[i, 1] += x * d * np.sin(p)
    L = int(0.7 * SR); tail = R.normal(size=(L, 2)) * np.exp(-np.arange(L) / SR * 7)[:, None]; tail /= np.sqrt((tail ** 2).sum(0))
    wet = np.fft.irfft(np.fft.rfft(far + near * 0.5, axis=0) * np.fft.rfft(np.pad(tail, ((0, N - L), (0, 0))), axis=0), N, axis=0)  # the concrete under the roof
    return shape(near, 140, 5200) + shape(far, 140, 2600) * 0.8 + shape(wet, 160, 2400) * 0.8
save('crowd', people(20, 1500, [0.55, 0.3, 0.05, 0.1], (0.72, 1.12), lambda: R.uniform(0, 20)), 80, rms=-20)
T = 5; c = people(T, 760, [0.86, 0.04, 0.1, 0], (0.7, 1.2), lambda: 0.05 + 3.3 * R.beta(1.3, 2.2)); u = np.arange(len(c)) / len(c); save('cheer', c * (np.minimum(1, u * 7) * (1 - u) ** 0.8)[:, None], 96)

for name, src in [('hit_heavy', '*Trunk_Close_Impact_*'), ('hit_a', '*Door_Closing_Exterior_Mono_01*'), ('hit_b', '*Door_Closing_Exterior_Mono_02*'), ('hit_c', '*Door_Closing_Exterior_Mono_03*')]:
    save(name, shape(load(src, 1)[0], 140, 15000), 96, peak=0.85)  # the synthesised impact keeps the low thump to itself
