# Music and sound effects for the Tieout film, synthesized in code from out/events.json.
# usage: python src/audio.py   -> out/mix.wav (48 kHz stereo)
import json, zlib, os, sys
import numpy as np
from scipy.signal import butter, sosfilt, fftconvolve

SR = 48000
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'out')
ev = json.load(open(os.path.join(OUT, 'events.json')))
DUR = ev['duration'] + 0.0
N = int(DUR * SR)
music = np.zeros((N, 2)); sfx = np.zeros((N, 2))

def rng(key): return np.random.default_rng(zlib.crc32(key.encode()))
def hz(midi): return 440.0 * 2 ** ((midi - 69) / 12)
def env(n, a=0.005, d=0.3, curve=4.0):
    t = np.arange(n) / SR
    e = np.minimum(1, t / max(a, 1e-4)) * np.exp(-curve * np.maximum(0, t - a) / max(d, 1e-4))
    return e
def lp(x, f, order=2): return sosfilt(butter(order, min(f, SR / 2 - 100) / (SR / 2), 'low', output='sos'), x)
def hp(x, f, order=2): return sosfilt(butter(order, f / (SR / 2), 'high', output='sos'), x)
def bp(x, lo, hi, order=2): return sosfilt(butter(order, [lo / (SR / 2), min(hi, SR / 2 - 100) / (SR / 2)], 'band', output='sos'), x)
def saw(f, n, ph=0.0):
    # band-limited saw by additive partials (cheap enough for short notes)
    t = np.arange(n) / SR; x = np.zeros(n); k = 1
    while k * f < 12000 and k < 40:
        x += np.sin(2 * np.pi * k * f * t + ph * k) / k; k += 1
    return x * 0.6
def put(buf, t, x, pan=0.5, gain=1.0):
    i = int(round(t * SR))
    if i < 0: x = x[-i:]; i = 0
    if i >= N: return
    x = x[: N - i]
    l = np.cos(pan * np.pi / 2); r = np.sin(pan * np.pi / 2)
    buf[i:i + len(x), 0] += x * gain * l * 1.41
    buf[i:i + len(x), 1] += x * gain * r * 1.41

# ---------------- instruments ----------------
def kick(v=1.0):
    n = int(0.45 * SR); t = np.arange(n) / SR
    f = 45 + 110 * np.exp(-t * 28)
    x = np.sin(2 * np.pi * np.cumsum(f) / SR) * env(n, 0.002, 0.28, 3.5)
    x[:200] += rng('kc').standard_normal(200) * np.linspace(0.5, 0, 200)
    return np.tanh(x * 1.6) * v
def hat(v=0.3, open_=False, key='h'):
    n = int((0.25 if open_ else 0.05) * SR)
    x = hp(rng(key).standard_normal(n), 7000) * env(n, 0.001, 0.12 if open_ else 0.02, 3)
    return x * v
def snare(v=0.5, key='s'):
    n = int(0.25 * SR); t = np.arange(n) / SR
    x = bp(rng(key).standard_normal(n), 1200, 7000) * env(n, 0.001, 0.12, 4) + np.sin(2 * np.pi * 190 * t) * env(n, 0.001, 0.06, 4) * 0.6
    return x * v
def pluck(midi, dur=0.5, v=0.4, bright=3000):
    n = int(dur * SR); f = hz(midi)
    x = (saw(f, n) + 0.5 * saw(f * 1.005, n, 1.3)) * env(n, 0.003, dur * 0.35, 3)
    return lp(x, bright) * v
def pad(midis, dur, v=0.12, cutoff=1400, key='p'):
    n = int(dur * SR); x = np.zeros(n); r = rng(key)
    for m in midis:
        for d in (-0.07, 0.0, 0.06):
            x += saw(hz(m + d), n, r.uniform(0, 6))
    a = np.minimum(1, np.arange(n) / (0.4 * SR)) * np.minimum(1, (n - np.arange(n)) / (0.5 * SR))
    return lp(x * a, cutoff) * v / len(midis)
def bass(midi, dur, v=0.35):
    n = int(dur * SR); t = np.arange(n) / SR; f = hz(midi)
    x = np.sin(2 * np.pi * f * t) + 0.35 * np.tanh(3 * np.sin(2 * np.pi * f * t))
    return lp(x * env(n, 0.004, dur * 0.8, 2.2), 900) * v
def bell(midi, dur=1.6, v=0.25):
    n = int(dur * SR); t = np.arange(n) / SR; f = hz(midi)
    idx = 2.2 * np.exp(-t * 5)
    x = np.sin(2 * np.pi * f * t + idx * np.sin(2 * np.pi * f * 3.5 * t)) * env(n, 0.002, dur * 0.45, 3)
    return x * v
def noise(n, key): return rng(key).standard_normal(n)
def sweep(dur, f0, f1, key, v=0.3):
    n = int(dur * SR); x = noise(n, key); out = np.zeros(n); seg = 1024
    for i in range(0, n, seg):
        p = i / n; f = f0 * (f1 / f0) ** p
        out[i:i + seg] = bp(x[i:i + seg], max(60, f * 0.7), f * 1.4, 1)
    shape = np.sin(np.pi * np.linspace(0, 1, n)) ** 1.5
    return out * shape * v

# ---------------- music: A minor, 120 BPM, sections follow the picture ----------------
B = 0.5  # beat
CH = [[57, 60, 64, 67], [53, 57, 60, 64], [48, 52, 55, 59], [55, 59, 62, 66]]  # Am7 Fmaj7 Cmaj7 G(add)
ROOT = [45, 41, 48, 43]
# hook pulse 3.0 - 7.4: kick on beats, bass A
for k in range(9):
    tt = 3.0 + k * B
    if tt < 7.3: put(music, tt, kick(0.6 + 0.04 * k), gain=0.8)
put(music, 3.0, bass(33, 4.3, 0.3))
put(music, 0.0, pad([57, 64], 3.0, 0.07, 900, 'hp0'))
# proof field 7.4 - 9.6: open chord
put(music, 7.4, pad([57, 60, 64, 71], 2.3, 0.12, 2600, 'hp1'))
put(music, 7.4, kick(1.0))
# drop to near silence 9.6 - 12.6: one low drone
put(music, 9.7, pad([33, 40], 3.0, 0.08, 400, 'drone'))
# groove 13.5 - 66: bars of 2 s, chord changes every bar, layers change every 4 bars
G0 = 13.5
bar = 0
while G0 + bar * 2 < 66.0:
    t0 = G0 + bar * 2; ci = bar % 4; sec = bar // 4
    calm = 35.0 <= t0 < 43.0  # Claude judges: half-time, softer
    put(music, t0, pad(CH[ci], 2.05, 0.10 if not calm else 0.13, 1500 + 300 * (sec % 3), f'pad{bar}'))
    for b in range(4):
        tb = t0 + b * B
        if tb >= 65.8: break
        if not calm or b == 0: put(music, tb, kick(0.85), gain=0.75)
        if not calm and b in (1, 3) and sec >= 1: put(music, tb, snare(0.35, f'sn{bar}{b}'), 0.55)
        for h in range(2):
            if sec >= 1 or h == 1: put(music, tb + h * 0.25, hat(0.16 + 0.05 * rng(f'hv{bar}{b}{h}').random(), False, f'h{bar}{b}{h}'), 0.65)
        put(music, tb, bass(ROOT[ci] - (12 if b % 2 == 0 else 0), 0.45, 0.28 if not calm else 0.18))
    if sec % 2 == 1 and not calm:
        for j, m in enumerate([69, 72, 76, 74]):
            put(music, t0 + 0.25 + j * 0.5, pluck(m + (0 if ci < 2 else -2), 0.35, 0.12), 0.35 + 0.1 * j)
    bar += 1
# recap 66 - 76: breakdown, pad and plucks, no drums
for i in range(5):
    t0 = 66.5 + i * 2; ci = i % 4
    put(music, t0, pad(CH[ci], 2.1, 0.12, 1100, f'rp{i}'))
    put(music, t0, bass(ROOT[ci] - 12, 1.9, 0.18))
    for j, m in enumerate([76, 72, 69]):
        put(music, t0 + 0.5 + j * 0.5, pluck(m, 0.6, 0.09, 2200), 0.3 + 0.2 * j)
# breadth 76 - 87: build, sixteenth hats, snare roll at the end
for i in range(6):
    t0 = 76.0 + i * 2 - 0.5; ci = i % 4
    if t0 + 2 > 87.6: break
    put(music, t0, pad(CH[ci], 2.05, 0.11, 1800 + i * 300, f'bp{i}'))
    for b in range(4):
        tb = t0 + b * B
        if tb >= 87.4: break
        put(music, tb, kick(0.9), gain=0.8)
        if b in (1, 3): put(music, tb, snare(0.4, f'bs{i}{b}'), 0.5)
        for h in range(4): put(music, tb + h * 0.125, hat(0.12, False, f'bh{i}{b}{h}'), 0.7)
        put(music, tb, bass(ROOT[ci] - (12 if b % 2 == 0 else 0), 0.45, 0.3))
for k in range(8): put(music, 86.75 + k * 0.125, snare(0.15 + k * 0.04, f'roll{k}'), 0.5)
# ending: resolved C major add9 on the logo hit, long tail
put(music, 87.75, pad([48, 55, 60, 64, 74], 8.0, 0.16, 2400, 'end'))
put(music, 87.75, bass(36, 4.0, 0.35))
for j, m in enumerate([72, 76, 79, 84]): put(music, 87.75 + j * 0.12, bell(m, 3.0, 0.12), 0.3 + 0.13 * j)

# ---------------- effects from the picture's event map ----------------
def fx(e):
    k, t, x, key = e['kind'], e['time'], e.get('x', 0.5), e['id']
    r = rng(key); dv = 1 + r.uniform(-0.05, 0.05)
    if k in ('stab', 'stab-hi', 'stab-lo'):
        base = {'stab': 69, 'stab-hi': 76, 'stab-lo': 57}[k]
        for m in (base, base + 3, base + 7): put(sfx, t, pluck(m, 0.35, 0.10 * dv, 4200), x)
        put(sfx, t, kick(0.35), 0.5, 0.6)
    elif k == 'click':
        n = int(0.06 * SR); y = bp(noise(n, key), 2500, 6000) * env(n, 0.001, 0.012, 3) * 0.5
        y += np.sin(2 * np.pi * 160 * np.arange(n) / SR) * env(n, 0.001, 0.03, 3) * 0.4
        put(sfx, t, y, x)
    elif k in ('whoosh', 'whoosh-down', 'whoosh-up', 'move'):
        d = e.get('dur', 0.6) if k != 'move' else 0.5
        f0, f1 = {'whoosh': (400, 3000), 'whoosh-down': (3000, 300), 'whoosh-up': (300, 3000), 'move': (500, 1500)}[k]
        put(sfx, t, sweep(d, f0, f1, key, 0.35 if k != 'move' else 0.12), x)
    elif k == 'ticks':
        n_ = e.get('n', 20); d = e.get('dur', 0.7)
        for i in range(n_):
            m = int(0.012 * SR); y = np.sin(2 * np.pi * (1800 + 40 * i) * np.arange(m) / SR) * env(m, 0.0005, 0.004, 3) * 0.12
            put(sfx, t + d * i / n_, y, x)
    elif k == 'land':
        n = int(0.2 * SR); tt = np.arange(n) / SR
        y = np.sin(2 * np.pi * (120 + 300 * np.exp(-tt * 40)) * tt) * env(n, 0.001, 0.08, 3) * 0.35
        y[:150] += noise(150, key) * 0.2
        put(sfx, t, y, x)
    elif k == 'swarm':
        d = e.get('dur', 0.8)
        for i in range(40):
            m = int(0.02 * SR); y = bp(noise(m, key + str(i)), 1500, 6000) * env(m, 0.001, 0.006, 3) * 0.16
            put(sfx, t + d * (i / 40) ** 0.7 + r.uniform(0, 0.02), y, r.uniform(0.2, 0.8))
    elif k == 'swipe':
        put(sfx, t, sweep(0.45, 600, 2400, key, 0.25), x)
    elif k == 'riser-end':
        d = 1.2; y = sweep(d, 200, 6000, key, 0.22)
        y *= np.linspace(0.2, 1, len(y)) ** 2
        put(sfx, t - d, y, x)
    elif k in ('impact', 'logo-hit'):
        n = int(1.4 * SR); tt = np.arange(n) / SR
        y = np.sin(2 * np.pi * (42 + 60 * np.exp(-tt * 12)) * tt) * env(n, 0.002, 0.6, 3) * 0.7
        y += lp(noise(n, key), 3000) * env(n, 0.001, 0.15, 4) * 0.3
        if k == 'logo-hit': y += hp(noise(n, key + 's'), 6000) * env(n, 0.01, 1.0, 2) * 0.08
        put(sfx, t, y, 0.5, 1.0 if k == 'logo-hit' else 0.8)
    elif k == 'tick-cloud':
        d = e.get('dur', 1.0)
        for i in range(70):
            m = int(0.01 * SR); f = 1400 + 2400 * (i / 70) + r.uniform(-100, 100)
            y = np.sin(2 * np.pi * f * np.arange(m) / SR) * env(m, 0.0005, 0.003, 3) * 0.07
            put(sfx, t + d * (i / 70) + r.uniform(0, 0.015), y, r.uniform(0.3, 0.9))
    elif k in ('chime', 'chime-small'):
        notes = [76, 81, 84] if k == 'chime' else [81]
        for j, m in enumerate(notes): put(sfx, t + j * 0.06, bell(m, 1.8, 0.16 if k == 'chime' else 0.1), 0.4 + 0.1 * j)
    elif k == 'error':
        n = int(0.6 * SR); tt = np.arange(n) / SR
        y = np.sign(np.sin(2 * np.pi * 55 * tt)) * 0.5 + np.sin(2 * np.pi * 58.3 * tt) * 0.5
        y = np.round(y * 6) / 6
        y = lp(y, 900) * env(n, 0.003, 0.35, 3) * 0.32
        put(sfx, t, y, x)
    elif k in ('caption', 'tag'):
        n = int(0.05 * SR); y = bp(noise(n, key), 900 if k == 'caption' else 2000, 3500) * env(n, 0.001, 0.015, 3) * 0.10
        put(sfx, t, y, x)
    elif k == 'key':
        n = int(0.04 * SR); y = bp(noise(n, key), r.uniform(1500, 3000), 6000) * env(n, 0.0008, 0.01, 3) * r.uniform(0.18, 0.26)
        put(sfx, t, y, 0.35)

for e in ev['events']: fx(e)

# ---------------- space and mix ----------------
def reverb(x, secs=1.6, key='ir'):
    n = int(secs * SR); ir = np.zeros((n, 2))
    for c in range(2):
        ir[:, c] = lp(noise(n, key + str(c)), 5000) * np.exp(-np.arange(n) / SR * 4.0)
    ir[: int(0.02 * SR)] = 0
    out = np.stack([fftconvolve(x[:, c], ir[:, c])[: len(x)] for c in range(2)], 1)
    return hp(out.T, 200).T * 0.08
music_w = music + reverb(music, 1.8, 'irm')
sfx_w = sfx + reverb(sfx, 1.2, 'irs')
# duck music under effects
envs = np.abs(sfx).max(1)
k = int(0.08 * SR); sm = np.convolve(envs, np.ones(k) / k, 'same')
duck = 1 - 0.35 * np.clip(sm / (sm.max() + 1e-9) * 4, 0, 1)
mix = np.tanh(music_w * duck[:, None] * 0.9 + sfx_w * 1.0)
# fade the end tail inside the film
fade = int(1.5 * SR); mix[-fade:] *= np.linspace(1, 0, fade)[:, None] ** 2
mix /= np.abs(mix).max() + 1e-9
mix *= 0.89
import wave
pcm = (mix * 32767).astype('<i2')
with wave.open(os.path.join(OUT, 'mix.wav'), 'wb') as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm.tobytes())
print('mix.wav', DUR, 's')
