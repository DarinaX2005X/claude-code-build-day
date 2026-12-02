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

# ---------------- music: A minor, 126 BPM, sections from the picture's marks ----------------
MK = {e['id']: e['time'] for e in ev['events'] if e['kind'] == 'mark'}
P_PULSE, P_PROOF, P_DROP, P_GROOVE = MK['m-pulse'], MK['m-proof'], MK['m-drop'], MK['m-groove']
P_CALM, P_CALM_END, P_RECAP, P_BREADTH, P_LOGO = MK['m-calm'], MK['m-calm-end'], MK['m-recap'], MK['m-breadth'], MK['m-logo']
B = 60 / 126; S16 = B / 4
CH = [[57, 60, 64, 67], [53, 57, 60, 64], [48, 52, 55, 59], [55, 59, 62, 66]]  # Am7 Fmaj7 Cmaj7 G
ROOT = [33, 29, 36, 31]

def tick_hat(v, key):
    """a typewriter-like closed hat: a noise click with a short metal body"""
    n = int(0.035 * SR); t = np.arange(n) / SR
    x = hp(noise(n, key), 6000) * env(n, 0.0005, 0.012, 3) + np.sin(2 * np.pi * 3800 * t) * env(n, 0.0005, 0.006, 3) * 0.3
    return x * v

def clap(v, key):
    n = int(0.22 * SR); x = np.zeros(n); r = rng(key)
    for k in range(3):
        o = int(k * 0.011 * SR); m = n - o
        x[o:] += bp(r.standard_normal(m), 900, 4200) * env(m, 0.0005, 0.03 if k < 2 else 0.12, 3)
    return x * v

def seq_note(midi, dur, v, bright):
    n = int(dur * SR); f = hz(midi)
    x = (saw(f, n) + 0.4 * saw(f * 2.003, n, 0.7)) * env(n, 0.002, dur * 0.5, 3.5)
    return lp(x, bright) * v

ARP = [0, 2, 4, 6, 1, 3, 5, 7, 2, 4, 6, 3, 5, 7, 4, 6]

def section_bar(t0, ci, layer, key, bright=2600):
    """one bar of sixteenth steps; layer says which parts play"""
    for s in range(16):
        ts = t0 + s * S16; r = rng(f'{key}{s}')
        if layer.get('kick') and s % 4 == 0: put(music, ts, kick(0.9), gain=0.8)
        if layer.get('half') and s == 0: put(music, ts, kick(0.8), gain=0.7)
        if layer.get('clap') and s in (4, 12): put(music, ts, clap(0.5, f'{key}c{s}'), 0.55)
        if layer.get('hats') and (s % 2 == 1 or layer.get('hats16')):
            put(music, ts + r.uniform(0, 0.004), tick_hat(0.10 + (0.06 if s % 4 == 2 else 0) + 0.03 * r.random(), f'{key}h{s}'), 0.62)
        if layer.get('bass') and (s % 2 == 0 or (layer.get('sync') and s in (3, 11, 14))):
            put(music, ts, bass(ROOT[ci] + (12 if s in (6, 14) else 0), S16 * 1.8, 0.30))
        if layer.get('arp'):
            notes = CH[ci] + [m + 12 for m in CH[ci]]
            put(music, ts, seq_note(notes[ARP[s]], S16 * 1.6, 0.07 + 0.02 * (s % 4 == 0), bright), 0.3 + 0.4 * (s % 8) / 7)

def groove(ta, tb, layer_fn, key):
    t = ta; bar = 0
    while t < tb - 0.05:
        layer = layer_fn(bar, t)
        put(music, t, pad(CH[bar % 4], min(4 * B + 0.05, tb - t + 0.3), layer.get('pad', 0.08), layer.get('padcut', 1400), f'{key}p{bar}'))
        section_bar(t, bar % 4, layer, f'{key}{bar}', layer.get('bright', 2600))
        t += 4 * B; bar += 1

# opening: a muted bass pulse under the words; drums and the sequence join when the camera dives
groove(0.0, P_PULSE, lambda b, t: {'bass': True, 'pad': 0.05, 'padcut': 700}, 'op')
groove(P_PULSE, P_PROOF, lambda b, t: {'kick': True, 'bass': True, 'hats': True, 'arp': True, 'bright': 1200 + 600 * b, 'pad': 0.06}, 'pu')
groove(P_PROOF, P_DROP, lambda b, t: {'kick': True, 'bass': True, 'hats': True, 'hats16': True, 'clap': True, 'arp': True, 'bright': 3600, 'pad': 0.10, 'padcut': 2600}, 'pr')
# the error: everything drops out except a low drone and a slow heartbeat
put(music, P_DROP + 0.1, pad([33, 40], P_GROOVE - P_DROP, 0.08, 400, 'drone'))
for k in range(int((P_GROOVE - P_DROP) / (2 * B))): put(music, P_DROP + 0.4 + k * 2 * B, kick(0.45), gain=0.6)

def main_layers(b, t):
    if P_CALM <= t < P_CALM_END: return {'half': True, 'arp': True, 'bright': 1500, 'pad': 0.11, 'padcut': 1200}
    sec = b // 4
    return {'kick': True, 'bass': True, 'hats': True, 'hats16': sec % 2 == 1, 'clap': sec >= 1, 'sync': sec % 2 == 1, 'arp': True, 'bright': 2000 + 400 * (sec % 3), 'pad': 0.07}

groove(P_GROOVE, P_RECAP, main_layers, 'mn')
groove(P_RECAP, P_BREADTH, lambda b, t: {'arp': True, 'bright': 1300, 'pad': 0.12, 'padcut': 1100, 'bass': b % 2 == 1}, 'rc')
groove(P_BREADTH, P_LOGO - 0.02, lambda b, t: {'kick': True, 'bass': True, 'hats': True, 'hats16': True, 'clap': True, 'sync': True, 'arp': True, 'bright': 2400 + 500 * b, 'pad': 0.09, 'padcut': 2200}, 'br')
for k in range(8): put(music, P_LOGO - 1.0 + k * 0.125, snare(0.15 + k * 0.04, f'roll{k}'), 0.5)
put(music, P_LOGO, pad([48, 55, 60, 64, 74], DUR - P_LOGO, 0.16, 2400, 'end'))
put(music, P_LOGO, bass(24, 4.0, 0.35))
for j, m in enumerate([72, 76, 79, 84]): put(music, P_LOGO + 0.4 + j * 0.24, seq_note(m, 1.2, 0.07, 3000), 0.3 + 0.13 * j)

# ---------------- effects: a ledger office (adding machine keys, ratchet, stamp, paper) ----------------
def reson(n, f, decay, v=1.0):
    t = np.arange(n) / SR
    return np.sin(2 * np.pi * f * t) * np.exp(-t / decay) * v

def key_clunk(key, pitch=1.0, v=0.5):
    """an adding machine key: a click, a wooden body, a short metal ring"""
    n = int(0.12 * SR)
    x = bp(noise(n, key), 1500, 6000) * env(n, 0.0003, 0.004, 3) * 0.8
    x += reson(n, 310 * pitch, 0.035) * 0.7 + reson(n, 1120 * pitch, 0.02) * 0.35 + reson(n, 2650 * pitch, 0.012) * 0.2
    return np.tanh(x * 1.5) * v

def ratchet_total(key, v=0.55):
    """the total: the crank ratchets, the printer strikes, the paper advances"""
    out = np.zeros(int(0.9 * SR))
    for k in range(7):
        c = key_clunk(key + str(k), 1.4 + 0.08 * k, 0.22)
        o = int(k * 0.032 * SR); out[o:o + len(c)] += c[: len(out) - o]
    o = int(0.25 * SR); n = int(0.18 * SR)
    out[o:o + n] += reson(n, 95, 0.05) * 0.9 + lp(noise(n, key + 's'), 2500) * env(n, 0.0005, 0.03, 3) * 0.7
    o2 = int(0.36 * SR); n2 = int(0.4 * SR)
    out[o2:o2 + n2] += bp(noise(n2, key + 'p'), 1800, 6000) * np.abs(np.sin(np.linspace(0, 9 * np.pi, n2))) * np.linspace(1, 0, n2) * 0.18
    return np.tanh(out * 1.3) * v

def stamp(key, v=0.8):
    """a rubber stamp in red ink: thud, slap, squelch"""
    n = int(0.5 * SR); t = np.arange(n) / SR
    x = np.sin(2 * np.pi * (60 + 80 * np.exp(-t * 30)) * t) * np.exp(-t / 0.12)
    x += bp(noise(n, key), 900, 4000) * env(n, 0.0003, 0.012, 3) * 0.8
    x += lp(noise(n, key + 'q'), 600) * env(n, 0.01, 0.09, 3) * 0.5
    return np.tanh(x * 1.6) * v

def card_flip(key, v=0.12, hi=1.0):
    n = int(0.03 * SR); lo = rng(key).uniform(700, 1400) * hi
    return bp(noise(n, key), lo, min(lo * 3.2, 20000)) * env(n, 0.0005, 0.007, 3) * v

def paper_slide(dur, key, v=0.3, up=True):
    return lp(sweep(dur, 400 if up else 2400, 2400 if up else 400, key, v), 5000)

def fx(e):
    k, t, x, key = e['kind'], e['time'], e.get('x', 0.5), e['id']
    r = rng(key)
    if k == 'mark': return
    if k in ('stab', 'stab-hi', 'stab-lo'):
        p = {'stab': 1.0, 'stab-hi': 1.3, 'stab-lo': 0.75}[k] * r.uniform(0.95, 1.05)
        put(sfx, t, key_clunk(key, p, 0.55), x); put(sfx, t, kick(0.3), 0.5, 0.5)
    elif k in ('click', 'land'):
        put(sfx, t, key_clunk(key, r.uniform(1.1, 1.3) if k == 'click' else r.uniform(0.8, 0.9), 0.4 if k == 'click' else 0.5), x)
    elif k in ('whoosh', 'whoosh-down', 'whoosh-up', 'move', 'swipe'):
        d = e.get('dur', 0.6) if k not in ('move', 'swipe') else (0.5 if k == 'move' else 0.45)
        put(sfx, t, paper_slide(d, key, 0.12 if k == 'move' else 0.3, k != 'whoosh-down'), x)
    elif k == 'ticks':
        n_ = e.get('n', 20); d = e.get('dur', 0.7)
        for i in range(n_): put(sfx, t + d * i / n_, card_flip(key + str(i), 0.10, 1.3 + i * 0.03), x)
    elif k in ('swarm', 'tick-cloud'):
        d = e.get('dur', 0.8); cnt = 40 if k == 'swarm' else 80
        for i in range(cnt):
            put(sfx, t + d * (i / cnt) ** (0.7 if k == 'swarm' else 1.0) + r.uniform(0, 0.012), card_flip(key + str(i), 0.09 if k == 'tick-cloud' else 0.12, 0.9 + 0.5 * i / cnt), r.uniform(0.2, 0.85))
    elif k == 'riser-end':
        d = 1.2; y = sweep(d, 200, 5000, key, 0.2) * np.linspace(0.2, 1, int(d * SR)) ** 2
        put(sfx, t - d, y, x)
    elif k == 'impact':
        put(sfx, t, stamp(key, 0.55), 0.5)
    elif k == 'logo-hit':
        put(sfx, t, stamp(key, 0.85), 0.5); put(sfx, t + 0.05, ratchet_total(key + 't', 0.35), 0.5)
    elif k == 'chime':
        put(sfx, t, ratchet_total(key, 0.6), 0.5)
    elif k == 'chime-small':
        put(sfx, t, key_clunk(key, 0.7, 0.45), 0.5)
    elif k == 'error':
        put(sfx, t, stamp(key, 0.8), x)
    elif k in ('caption', 'tag'):
        put(sfx, t, key_clunk(key, r.uniform(1.6, 1.9), 0.16), x)
    elif k == 'key':
        put(sfx, t, key_clunk(key, r.uniform(1.8, 2.2), 0.3), 0.35)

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
