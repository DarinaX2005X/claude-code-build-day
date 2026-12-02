#!/usr/bin/env python3
"""Coalmine film: music + sound design, synthesized entirely in code.

usage: python audio.py [events.json] [out.wav]      (defaults: build/events.json -> build/mix.wav)
       python audio.py --stub                       (write build/events.stub.json)

Pipeline: song data (sections/chords/patterns) -> stems -> music bus (sidechain, convolution
reverb, delay, glue) -> SFX by event id (seeded by crc32) -> ducking -> master limiter ->
two-pass ffmpeg loudnorm (-15 LUFS, TP <= -1.5 dBTP).  Deterministic: no hash(), no clock.
"""
import sys, os, json, zlib, subprocess, time, re, itertools
from types import SimpleNamespace
import numpy as np
from scipy import signal
from scipy.io import wavfile
from scipy.ndimage import maximum_filter1d, uniform_filter1d

SR = 48000
FFMPEG = r"C:\Program Files\ffmpeg-7.1-full_build\bin\ffmpeg.exe"
HERE = os.path.dirname(os.path.abspath(__file__))
BUILD = os.path.normpath(os.path.join(HERE, "..", "build"))
BEAT = 0.5
STEP = 0.125

# ----------------------------------------------------------------------------- basics
def seed_of(s): return zlib.crc32(str(s).encode("utf8")) & 0xFFFFFFFF
def rng_of(s): return np.random.default_rng(seed_of(s))
def mtof(m): return 440.0 * 2.0 ** ((np.asarray(m, float) - 69.0) / 12.0)
def dbl(x): return 10.0 ** (x / 20.0)
def T(n): return np.arange(n) / SR

def rbj(kind, fc, q=0.707):
    fc = min(max(float(fc), 20.0), SR * 0.45)
    w = 2 * np.pi * fc / SR; c = np.cos(w); al = np.sin(w) / (2 * q)
    if kind == "lp": b = [(1 - c) / 2, 1 - c, (1 - c) / 2]
    elif kind == "hp": b = [(1 + c) / 2, -(1 + c), (1 + c) / 2]
    else: b = [al, 0.0, -al]
    a0 = 1 + al
    return np.array(b) / a0, np.array([a0, -2 * c, 1 - al]) / a0
def lp(x, fc, q=0.707): b, a = rbj("lp", fc, q); return signal.lfilter(b, a, x, axis=-1)
def hp(x, fc, q=0.707): b, a = rbj("hp", fc, q); return signal.lfilter(b, a, x, axis=-1)
def bp(x, fc, q=1.0): b, a = rbj("bp", fc, q); return signal.lfilter(b, a, x, axis=-1)
def lp4(x, fc, q=0.8): return lp(lp(x, fc, q), fc, q)
def hp4(x, fc): return hp(hp(x, fc), fc)

def saw_blep(f, n, ph0=0.0):
    f = np.broadcast_to(np.asarray(f, float), (n,))
    dt = f / SR
    ph = (ph0 + np.cumsum(dt)) % 1.0
    y = 2 * ph - 1
    m = ph < dt
    t = ph[m] / dt[m]; y[m] -= (t + t - t * t - 1)
    m = ph > 1 - dt
    t = (ph[m] - 1) / dt[m]; y[m] -= (t * t + t + t + 1)
    return y

def pitch_sine(f_end, f_start, tau, n):
    t = T(n); f = f_end + (f_start - f_end) * np.exp(-t / tau)
    return np.sin(2 * np.pi * np.cumsum(f) / SR)

def fade_out(x, sec):
    n = x.shape[-1]; m = min(n, max(1, int(sec * SR)))
    x = x.copy(); x[..., n - m:] *= np.linspace(1, 0, m) ** 1.5
    return x
def fade_in(x, sec):
    m = min(x.shape[-1], max(1, int(sec * SR)))
    x = x.copy(); x[..., :m] *= np.linspace(0, 1, m); return x

def pan2(x, xpos, w=1.0):
    p = 0.5 + (float(xpos) - 0.5) * w
    th = np.clip(p, 0, 1) * np.pi / 2
    return np.stack([x * np.cos(th) * np.sqrt(2), x * np.sin(th) * np.sqrt(2)])

def add(buf, sig, i0, gain=1.0):
    n = sig.shape[-1]; N = buf.shape[-1]
    if i0 >= N or i0 + n <= 0: return
    a = max(0, -i0); b = min(n, N - i0)
    buf[..., i0 + a:i0 + b] += (sig[..., a:b] * gain).astype(np.float32)

def put(stem, sig, t, g=1.0, p=0.5):
    """place a mono signal into a mono (N,) or stereo (2,N) stem at time t."""
    i0 = int(round(t * SR))
    if stem.ndim == 1: add(stem, sig, i0, g)
    else: add(stem, pan2(sig, p, 1.0), i0, g)

GRID = np.geomspace(120, 16000, 12)
def sweep_lp(x, cut, q=0.8):
    """time-varying 4-pole low-pass by crossfading fixed-cutoff versions."""
    lg = np.log(GRID)
    pos = np.interp(np.log(np.clip(cut, GRID[0], GRID[-1])), lg, np.arange(len(GRID)))
    out = np.zeros(x.shape, np.float32)
    for i, g in enumerate(GRID):
        w = np.maximum(0.0, 1 - np.abs(pos - i))
        if w.max() <= 1e-4: continue
        out += (lp4(x, g, q) * w).astype(np.float32)
    return out

def band_morph(nz, centres, pos, q=1.4, sharp=0.9):
    out = np.zeros(nz.shape)
    for i, c in enumerate(centres):
        w = np.exp(-0.5 * ((pos - i) / sharp) ** 2)
        if w.max() < 1e-3: continue
        out += bp(nz, c, q) * w
    return out

def curve(points, N):
    """piecewise-linear automation, points [(t, value)], per-sample array."""
    ts = np.array([p[0] for p in points], float); vs = np.array([p[1] for p in points], float)
    return np.interp(np.arange(N) / SR, ts, vs)

def make_ir(rt, seed, pre=0.02, bright=0.5, ln=None):
    r = rng_of(seed); n = int(SR * (ln or rt * 1.25)); t = T(n)
    ir = np.zeros((2, n))
    for ch in range(2):
        a = r.standard_normal(n); b = r.standard_normal(n)
        lo = lp(a, 2500) * np.exp(-6.9 * t / rt)
        hi = hp(b, 4000) * np.exp(-6.9 * t / (rt * 0.35)) * bright
        ir[ch] = lo + hi
        for k in range(7):                       # early reflections
            ir[ch][int((0.004 + 0.011 * k + 0.003 * r.random()) * SR)] += r.uniform(-1, 1) * 1.5
    ip = int(pre * SR); ir = np.concatenate([np.zeros((2, ip)), ir], 1)
    ir = hp(ir, 220)
    ir *= np.minimum(1, np.arange(ir.shape[1]) / (0.004 * SR))
    ir /= np.sqrt(np.sum(ir ** 2) / 2) + 1e-9
    return ir.astype(np.float32)

def reverb(x, ir):
    return signal.fftconvolve(x, ir, axes=-1)[..., :x.shape[-1]].astype(np.float32)

def pingpong(x, td=0.375, fb=0.45, reps=4, lpf=3600):
    wet = np.zeros_like(x)
    for k in range(1, reps + 1):
        sh = int(k * td * SR)
        if sh >= x.shape[-1]: break
        src = x[::-1] if k % 2 else x
        wet[..., sh:] += src[..., :-sh] * fb ** k
    return lp(wet, lpf).astype(np.float32)

def duck_env(times, depth, tau, N, attack=0.004):
    g = np.ones(N, np.float32)
    L = int(tau * 6 * SR); x = np.arange(L) / SR
    sh = (1 - depth * np.minimum(x / attack, 1) * np.exp(-x / tau)).astype(np.float32)
    for t in times:
        i = int(t * SR)
        if i >= N: continue
        m = min(L, N - i); g[i:i + m] = np.minimum(g[i:i + m], sh[:m])
    return g

def bus_comp(x, thr_db=-16.0, ratio=2.0, att=0.02, rel=0.2):
    B = 480; nb = x.shape[-1] // B
    p = np.sqrt(np.mean(x[:, :nb * B].astype(np.float64).reshape(2, nb, B) ** 2, axis=(0, 2))) + 1e-9
    over = np.maximum(20 * np.log10(p) - thr_db, 0) * (1 - 1 / ratio)
    ca = np.exp(-B / SR / att); cr = np.exp(-B / SR / rel); g = np.zeros(nb); s = 0.0
    for i in range(nb):
        c = ca if over[i] > s else cr
        s = c * s + (1 - c) * over[i]; g[i] = s
    gl = dbl(-g)
    xs = (np.arange(nb) + 0.5) * B
    full = np.interp(np.arange(x.shape[-1]), xs, gl)
    return (x * full).astype(np.float32)

# ----------------------------------------------------------------------------- song data
CHORDS = {
    "Am": (57, [0, 3, 7]), "Am7": (57, [0, 3, 7, 10]), "Am9": (57, [0, 3, 7, 14]),
    "F": (53, [0, 4, 7]), "Fmaj7": (53, [0, 4, 7, 11]),
    "C": (48, [0, 4, 7]), "Cadd9": (48, [0, 4, 7, 14]), "Cmaj7": (48, [0, 4, 7, 11]),
    "G": (55, [0, 4, 7]), "Gsus": (55, [0, 5, 7]),
    "Em": (52, [0, 3, 7]), "E7": (52, [0, 4, 7, 10]),
    "Dm": (50, [0, 3, 7]), "Dm7": (50, [0, 3, 7, 10]),
}
ORDER = ["hook", "name", "run", "breach", "fix", "regression", "compare", "build", "end"]
DEFAULT_SEC = {"hook": (0, 10), "name": (10, 20), "run": (20, 38), "breach": (38, 47), "fix": (47, 51),
               "regression": (51, 60), "compare": (60, 73), "build": (73, 100), "end": (100, 112)}
# (chord, seconds); scaled to the section length if the picture moved the section
PLAN = {
    "hook": [("Am9", 4), ("F", 2), ("Dm7", 2), ("E7", 2), ("Am", .6), ("Cadd9", .8), ("Am", .6)],
    "name": [("Am", 2), ("F", 2), ("C", 2), ("G", 2), ("Dm7", 2), ("E7", 2)],
    "run": [("Am", 2), ("F", 2), ("C", 2), ("G", 2), ("Am", 2), ("Dm7", 2), ("F", 2), ("E7", 2), ("Am", 2)],
    "breach": [("Am", 2), ("Fmaj7", 2), ("Dm", 2), ("E7", 3)],
    "fix": [("Fmaj7", 2), ("Gsus", 2)],
    "regression": [("C", 2), ("G", 2), ("Am7", 2), ("Fmaj7", 3)],
    "compare": [("Cadd9", 2), ("Am7", 2), ("Fmaj7", 2), ("G", 2), ("Cmaj7", 2), ("Am9", 2), ("Gsus", 1)],
    "build": [("C", 2), ("G", 2), ("Am", 2), ("F", 2), ("C", 2), ("Em", 2), ("Am", 2), ("F", 2),
              ("Dm7", 2), ("F", 2), ("G", 2), ("Gsus", 1)],
    "end": [("F", 2), ("G", 2), ("Cadd9", 8)],
}
# motif: semitone offsets from tonic; two colours
MOT = {"min": [0, 3, 7, 5, 3], "maj": [0, 4, 7, 5, 4]}
# patterns: (step, velocity) per 16-step bar
K4 = [(0, 1.0), (4, .9), (8, .95), (12, .9)]
H8 = [(s, .55) for s in (2, 6, 10, 14)] + [(s, .24) for s in (0, 4, 8, 12)]
H16 = [(s, .5 if s % 4 == 2 else (.3 if s % 2 == 0 else .16)) for s in range(16)]
# bass patterns: (step, semitones over root, length in steps, velocity)
BP = {
    "p1": [(0, 0, 3, 1), (3, 0, 1, .6), (6, 12, 1, .7), (8, 0, 3, .95), (11, 7, 1, .7), (14, 10, 2, .8)],
    "p2": [(0, 0, 2, 1), (2, 0, 2, .7), (4, 0, 2, .85), (6, 12, 2, .7), (8, 0, 2, .95), (10, 0, 2, .7),
           (12, 0, 2, .85), (14, 7, 2, .75)],
    "p3": [(0, 0, 3, 1), (3, 0, 2, .7), (6, 7, 1, .65), (8, 0, 2, .9), (11, 0, 2, .7), (13, 12, 1, .6),
           (14, 10, 2, .75)],
    "p4": [(0, 0, 8, 1), (8, 0, 5, .85), (14, 0, 2, .6)],
    "long": [(0, 0, 16, .9)],
}
# the picture's pace warp: (source second, shown second); automation below is written in source seconds
WARP = [(0, 0), (112, 112)]
def wl(points): return [(float(np.interp(t, [a for a, _ in WARP], [b for _, b in WARP])), v) for t, v in points]
# automation (t, value) -- dB for music master, Hz for filters
MUS_DB = [(0, -9), (8, -7), (9.97, -7), (10.0, 0), (38, 0), (38.02, -2), (46.6, -2), (47, -8), (50.5, -6),
          (51, 0.5), (60, 0), (73, -5), (89, -3), (100, -1), (104, 0), (111, -2), (112, -3)]
PAD_CUT = [(0, 450), (7, 800), (9.5, 1500), (10, 1100), (17, 3800), (20, 3000), (28, 2200), (36, 3600),
           (38, 900), (46, 1200), (47, 500), (51, 2400), (51.01, 5200), (60, 3800), (73, 2200), (89, 3400),
           (100, 3000), (104, 4200), (112, 800)]
LEAD_CUT = [(0, 520), (7, 700), (10, 900), (17, 9000), (20, 7000), (38, 700), (47, 2000), (51, 7500),
            (60, 4200), (73, 4800), (100, 6200), (112, 5000)]

def voice(prev, root, ivs):
    pcs = sorted({(root + i) % 12 for i in ivs})
    cands = [[m for m in range(52, 80) if m % 12 == pc] for pc in pcs]
    best, bc = None, 1e9
    for combo in itertools.product(*cands):
        c = sorted(combo); sp = c[-1] - c[0]
        if sp > 17 or sp < 6: continue
        if prev:
            cost = sum(min(abs(n - p) for p in prev) for n in c) + 0.4 * abs(np.mean(c) - np.mean(prev))
        else:
            cost = abs(np.mean(c) - 64)
        if cost < bc: bc, best = cost, c
    return best

def build_chords(SEC):
    out = []; prev = None
    for name in ORDER:
        s, e = SEC[name]; plan = PLAN[name]; sc = (e - s) / sum(d for _, d in plan); t = s
        for cn, d in plan:
            root, ivs = CHORDS[cn]; v = voice(prev, root, ivs); prev = v
            out.append(dict(t0=t, t1=t + d * sc, root=root, name=cn, v=v, sec=name, pcs=sorted({(root + i) % 12 for i in ivs})))
            t += d * sc
        out[-1]["t1"] = e
    return out

def bass_midi(pc):
    m = pc % 12 + 24
    while m < 33: m += 12
    while m > 44: m -= 12
    return m

# ----------------------------------------------------------------------------- drum voices (variants cached)
_cache = {}
def memo(key, fn):
    if key not in _cache: _cache[key] = fn()
    return _cache[key]

def mk_kick(v):
    r = rng_of(f"kick{v}"); n = int(.5 * SR); t = T(n)
    f = 46 + (104 + 6 * v) * np.exp(-t / 0.03)
    y = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / (0.17 + 0.02 * v))
    cl = hp(r.standard_normal(n) * np.exp(-t / 0.003), 1500) * .35
    y = np.tanh((y + cl) * 1.7) * .95
    return fade_out(y, .03)
def mk_clap(v):
    r = rng_of(f"clap{v}"); n = int(.4 * SR); t = T(n)
    env = sum(np.exp(-np.clip(t - k * (0.010 + .001 * v), 0, None) / .003) * (t >= k * (0.010 + .001 * v)) for k in range(3))
    env = env + np.where(t > .03, np.exp(-(t - .03) / (0.075 + .01 * v)), 0) * .55
    y = bp(r.standard_normal(n) * env, 1500 + 120 * v, .8) * 1.3 + np.sin(2 * np.pi * 205 * t) * np.exp(-t / .05) * .2
    return fade_out(y, .05)
def mk_snare(v):
    r = rng_of(f"snare{v}"); n = int(.3 * SR); t = T(n)
    y = bp(r.standard_normal(n), 2400, .7) * np.exp(-t / .07) + pitch_sine(190 + 8 * v, 260, .02, n) * np.exp(-t / .06) * .7
    return fade_out(y, .04)
def mk_hat(v, kind):
    r = rng_of(f"hat{kind}{v}")
    if kind == "c":
        n = int(.16 * SR); t = T(n); y = hp4(r.standard_normal(n), 7200) * np.exp(-t / (0.014 + .004 * v))
    elif kind == "o":
        n = int(.6 * SR); t = T(n); y = hp4(r.standard_normal(n), 6400) * (np.exp(-t / .13) + .0)
    else:  # crash
        n = int(3.0 * SR); t = T(n); y = bp(r.standard_normal(n), 6500, .5) * np.exp(-t / .9) * 1.2 + hp(r.standard_normal(n), 3000) * np.exp(-t / .35) * .5
    return fade_out(y, .04) * .8
def mk_rim(v):
    r = rng_of(f"rim{v}"); n = int(.08 * SR); t = T(n)
    return (np.sin(2 * np.pi * (1650 + 120 * v) * t) * np.exp(-t / .006) + bp(r.standard_normal(n), 3500, 2) * np.exp(-t / .004)) * .8

def ks_note(midi, v, T60=1.3):
    def f():
        r = rng_of(f"ks{midi}.{v}"); n = int(2.4 * SR); D = SR / mtof(midi)
        N = int(np.floor(D)); s = D - N
        g = min(10 ** (-3 * N / (SR * T60)), 0.9985)
        a = np.zeros(N + 2); a[0] = 1; a[N] = -g * (1 - s * 0.5); a[N + 1] = -g * s * 0.5 - 0.0
        a[N] -= 0.0
        exc = r.standard_normal(N); exc = lp(exc, 2200 + 2500 * (v == 0)); exc *= np.hanning(N) ** 0.3 + 0.0
        x = np.zeros(n); x[:N] = exc
        y = signal.lfilter([1.0], a, x)
        y = lp(y, 5500 if v == 0 else 3200)
        y /= np.max(np.abs(y)) + 1e-9
        return fade_out(y * (1 - np.exp(-T(n) / 0.002)), .1).astype(np.float32)
    return memo(("ks", midi, v), f)

# ----------------------------------------------------------------------------- melodic voices
def adsr_env(n, dur, att, rel):
    t = T(n); e = np.minimum(t / max(att, 1e-4), 1.0)
    e = np.where(t < dur, e, e[min(n - 1, int(dur * SR))] * np.exp(-(t - dur) * 5.0 / rel))
    return e

def pad_note(midi, dur, att, rel, r):
    n = int((dur + rel) * SR); f0 = mtof(midi)
    L = np.zeros(n); R = np.zeros(n)
    for c, p in zip((-14, -5, 6, 13), (.12, .38, .62, .88)):
        f = f0 * 2 ** ((c + r.uniform(-2, 2)) / 1200)
        s = saw_blep(f, n, r.random())
        L += s * np.cos(p * np.pi / 2); R += s * np.sin(p * np.pi / 2)
    e = adsr_env(n, dur, att, rel) ** 1.4
    return np.stack([L, R]) * e * .22

def lead_note(midi, dur, vel, cut, r, rel=.4):
    n = int((dur + rel) * SR); t = T(n); f0 = mtof(midi)
    vib = 1 + .0035 * np.clip((t - .25) / .3, 0, 1) * np.sin(2 * np.pi * (5.2 + r.uniform(-.3, .3)) * t)
    f = f0 * vib * (1 + .02 * np.exp(-t / .03))
    s1 = saw_blep(f * 2 ** (6 / 1200), n, r.random()); s2 = saw_blep(f * 2 ** (-6 / 1200), n, r.random())
    sub = np.sin(2 * np.pi * np.cumsum(f) / SR) * .4
    w = .3 + .7 * np.exp(-t / .3)
    hi = cut * (.5 + vel); lo = cut * .28
    L = .6 * s1 + .4 * s2 + sub; R = .4 * s1 + .6 * s2 + sub
    y = np.stack([L, R]); y = w * lp(y, hi, 1.1) + (1 - w) * lp(y, lo, 1.1)
    e = np.minimum(t / .008, 1) * (.85 + .15 * np.exp(-t / .5))
    e = np.where(t < dur, e, e[min(n - 1, int(dur * SR))] * np.exp(-(t - dur) * 5 / rel))
    return y * e * vel * .5

def fm_bell(f, dur, vel, ratio=3.5, idx=2.4, tau=None):
    n = int(dur * SR); t = T(n); tau = tau or dur / 4.5
    mod = np.sin(2 * np.pi * f * ratio * t) * idx * np.exp(-t / (tau * .45))
    y = (np.sin(2 * np.pi * f * t + mod) + .25 * np.sin(2 * np.pi * f * 2 * t + mod * .5) * np.exp(-t / (tau * .5))) * np.exp(-t / tau)
    y *= np.minimum(t / .002, 1)
    return fade_out(y, min(.05, dur / 4)) * vel * .6

def bass_note(midi, dur, vel, drive=1.4, cut=700):
    n = int((dur + .05) * SR); f = float(mtof(midi)); t = T(n)
    sub = np.sin(2 * np.pi * f * t)
    mid = np.tanh(drive * 1.6 * lp(saw_blep(f, n), cut * (.6 + .8 * vel), 1.0))
    mid = hp(mid, 90)
    y = sub * .85 + mid * .38
    e = np.minimum(t / .004, 1) * (.75 + .25 * np.exp(-t / .2))
    e = np.where(t < dur, e, e[min(n - 1, int(dur * SR))] * np.exp(-(t - dur) * 5 / .05))
    return y * e * vel

def reverse_swell(r, dur, hi=9000):
    n = int(dur * SR); u = np.arange(n) / n
    cs = np.geomspace(300, hi, 9)
    L = band_morph(r.standard_normal(n), cs, u ** 1.3 * 8, 1.0, 1.1)
    R = band_morph(r.standard_normal(n), cs, u ** 1.3 * 8, 1.0, 1.1)
    return np.stack([L, R]) * (u ** 2.4) * .8

# ----------------------------------------------------------------------------- music
def render_music(N, SEC, chords, events):
    def chord_at(t):
        for c in chords:
            if c["t0"] <= t < c["t1"]: return c
        return chords[-1] if t >= chords[-1]["t1"] else chords[0]
    S = {k: np.zeros((2, N), np.float32) for k in ("pad", "lead", "pluck", "fx", "hats", "snr")}
    S["kick"] = np.zeros(N, np.float32); S["bass"] = np.zeros(N, np.float32)
    kicks = []
    zones = [(e["t"] - .03, e["t"] + .6) for e in events if e.get("kind") in ("drop", "logo")]
    def quiet(t): return any(a <= t <= b for a, b in zones)
    RK, RB, RL, RP, RD, RF = [rng_of("music." + n) for n in ("kick", "bass", "lead", "pluck", "drum", "fx")]
    def kick(t, v=1.0):
        if quiet(t): return
        t = t + RK.normal(0, .0015)
        put(S["kick"], memo(("kick", int(RK.integers(3))), lambda: None) if False else mk_kick_c(int(RK.integers(3))), t, .9 * v * (1 + RK.uniform(-.08, .08)))
        kicks.append(t)
    def mk_kick_c(i): return memo(("kick", i), lambda: mk_kick(i))
    def clap(t, v=1.0, snare=False, p=.5):
        i = int(RD.integers(4 if not snare else 3))
        sig = memo(("snare", i), lambda: mk_snare(i)) if snare else memo(("clap", i), lambda: mk_clap(i))
        put(S["snr"], sig, t + RD.normal(0, .003), .75 * v * (1 + RD.uniform(-.1, .1)), p)
    def hat(t, v, kind="c", p=None):
        i = int(RD.integers(4 if kind == "c" else 2))
        sig = memo(("hat" + kind, i), lambda: mk_hat(i, kind))
        put(S["hats"], sig, t + RD.normal(0, .002), .5 * v * (1 + RD.uniform(-.15, .15)), p if p is not None else RD.uniform(.35, .65))
    def rim(t, v):
        i = int(RD.integers(3)); put(S["snr"], memo(("rim", i), lambda: mk_rim(i)), t + RD.normal(0, .002), .6 * v, RD.uniform(.3, .7))
    def crash(t, v=.8):
        i = int(RD.integers(2)); put(S["fx"], np.stack([memo(("hatx", i), lambda: mk_hat(i, "x"))] * 2), t, v * .5, 0) if False else add(S["fx"], pan2(memo(("hatx", i), lambda: mk_hat(i, "x")), .5, 1.0), int(t * SR), v * .5)
    def swell(t_end, dur, v=1.0):
        sig = reverse_swell(RF, dur); add(S["fx"], sig, int((t_end - dur) * SR), .5 * v)
    def pad(c, att, lvl, rel=1.4):
        r = rng_of(f"pad{c['t0']:.2f}")
        for m in c["v"]:
            add(S["pad"], pad_note(m, c["t1"] - c["t0"], att, rel, r), int(c["t0"] * SR), lvl)
    def lead(t, midi, dur, vel, cut, oct_layer=False):
        t += RL.normal(0, .004); vel = vel * (1 + RL.uniform(-.12, .12))
        add(S["lead"], lead_note(midi, dur, vel, cut, RL), int(t * SR), 1.0)
        if oct_layer: add(S["lead"], lead_note(midi + 12, dur, vel * .45, cut, RL), int(t * SR), 1.0)
    def bell(t, midi, dur, vel):
        add(S["lead"], pan2(fm_bell(float(mtof(midi)), dur, vel, 3.5 + RL.uniform(-.02, .02)), RL.uniform(.35, .65), .8), int((t + RL.normal(0, .003)) * SR), 1.0)
    def pluck(t, midi, vel, p=.5, v=None):
        v = int(RP.integers(2)) if v is None else v
        sig = ks_note(int(midi), v)
        put(S["pluck"], sig, t + RP.normal(0, .003), vel * (1 + RP.uniform(-.15, .15)) * .8, p)
    def motif(t0, tonic, colour, rhythm, octv=0, vel=.8, cut=1500, dur_scale=1.0, notes=None, layer=False):
        sh = MOT[colour]
        for k, (b, d) in enumerate(rhythm):
            if notes is not None and k not in notes: continue
            lead(t0 + b * BEAT, tonic + 12 * octv + sh[k % len(sh)], d * BEAT * dur_scale, vel * (1 if k < len(rhythm) - 1 else .95), cut, layer)
    R1 = [(0, 1.2), (1, 1.4), (2.5, 1), (3.5, 1.3), (5, 3)]
    R2 = [(0, .9), (1, .9), (2, 1.4), (3.5, .9), (4.5, 3.2)]

    def drums(s0, s1, pat, fill=True, swing=0.0, fillv=1.0):
        bar = 0
        while s0 + bar * 2.0 < s1 - 1e-6:
            P = pat(bar); bs = s0 + bar * 2.0
            for key, fn in (("k", lambda t, v: kick(t, v)), ("c", lambda t, v: clap(t, v)),
                            ("h", lambda t, v: hat(t, v)), ("o", lambda t, v: hat(t, v, "o")), ("r", lambda t, v: rim(t, v)),
                            ("s", lambda t, v: clap(t, v, True))):
                for st, v in P.get(key, []):
                    t = bs + st * STEP + (swing * STEP if st % 2 == 1 else 0)
                    if t >= s1 - 1e-6 or (fill and t >= s1 - 1.0 + 1e-6): continue
                    fn(t, v)
            bar += 1
        if fill: do_fill(s1, fillv)
    def do_fill(s1, v=1.0):
        f0 = s1 - 1.0; kind = int(RD.integers(2))
        kick(f0, .9 * v); kick(f0 + .5, .8 * v)
        for k in range(8):
            if kind == 1 and k < 4 and k % 2: continue
            clap(f0 + k * STEP, v * (.3 + .7 * k / 7), True)
            if k % 2 == 0: hat(f0 + k * STEP + STEP * .5, .3 * v)
        hat(f0 + .5, .6, "o")
        swell(s1, 1.0, .8 * v)

    def bass(s0, s1, patname, drive=1.4, cut=700, vel=1.0, until=None, fn=None):
        end = min(s1, until if until else s1)
        bar = 0
        while s0 + bar * 2.0 < end - 1e-6:
            pn = fn(bar) if fn else patname
            if pn is None: bar += 1; continue
            bs = s0 + bar * 2.0
            for st, off, ln, v in BP[pn]:
                t = bs + st * STEP + RB.normal(0, .002)
                if t >= end - 1e-6 or quiet(t): continue
                ch = chord_at(t); m = bass_midi(ch["root"]) + off
                # passing note: last note of a bar leads into the next root
                dur = min(ln * STEP * .92, end - t)
                nxt = chord_at(t + ln * STEP + .01)
                if nxt is not ch and st + ln >= 16 and ln <= 2:
                    nr = bass_midi(nxt["root"]); m = nr + (-2 if nr % 12 in (0, 5) else -1)  # diatonic step below
                    if (m % 12) in (1, 3, 6, 8, 10): m -= 1
                add_b = bass_note(m, dur, v * vel * (1 + RB.uniform(-.1, .1)), drive, cut)
                add(S["bass"], add_b, int(t * SR), .9)
            bar += 1

    sec = lambda n: SEC[n]
    # ---- hook 0-10
    s0, s1 = sec("hook")
    for k, c in enumerate([c for c in chords if c["sec"] == "hook"]):
        pad(c, 1.2, .5 if c["name"] != "Cadd9" else .6, 1.5)
    for t, v in ((2.0, .5), (2.375, .3), (4.0, .6), (4.375, .35), (6.0, .7), (6.375, .4), (s1 - 3, .6), (s1 - 2, .6), (s1 - 1, .6)):
        add(S["kick"], fade_out(pitch_sine(52, 95, .05, int(.5 * SR)) * np.exp(-T(int(.5 * SR)) / .18), .05), int(t * SR), v * .8)
    motif(2.0, 69, "min", R1, 0, .55, 520)
    motif(5.0, 69, "min", R1, 0, .6, 600, notes=[0, 1, 2])
    for k, m in enumerate((72, 76, 79)): bell(s1 - 1.4 + .25 * k, m + 12, 1.4, .6)
    # ---- name 10-20 (drop)
    s0, s1 = sec("name")
    for c in [c for c in chords if c["sec"] == "name"]: pad(c, .25, .6)
    motif(s0, 69, "min", R2, 0, .9, 1500, layer=True)
    motif(s0 + 4, 69, "min", [(0, .9), (1, .9), (2, 1.4), (3.5, .9), (4.5, 1.5)], 0, .85, 1500, layer=True)
    lead(s0 + 7.0, 76, .5, .6, 1500); lead(s0 + 7.5, 79, .5, .6, 1500); lead(s0 + 8, 81, 1.2, .8, 1500)
    for k in range(8): lead(s1 - 2 + k * .25 + 0, 69 + [0, 3, 7, 12, 15, 19, 24, 27][k] - 12 * 0, .22, .45 + .05 * k, 2000)
    def p_name(b):
        k = K4 + ([(14, .55)] if b % 2 else []) + ([(10, .5)] if b % 4 == 3 else [])
        h = H8 if b < 2 else H16
        return dict(k=k, c=[(4, 1), (12, 1)] + ([(15, .3)] if b % 2 else []), h=h, o=[(14, .6)] if b % 4 == 3 else [])
    drums(s0, s1, p_name, fill=True)
    bass(s0, s1, None, fn=lambda b: "p1" if b < 4 else "long", cut=800)
    # ---- run 20-38
    s0, s1 = sec("run")
    for c in [c for c in chords if c["sec"] == "run"]: pad(c, .5, .4)
    def p_run(b):
        if b < 2:
            return dict(k=K4 + ([(15, .5)] if b == 3 else []), c=[(4, 1), (12, 1)] + ([(14, .3)] if b == 3 else []),
                        h=H8, o=[(14, .5)] if b % 2 else [])
        return dict(k=K4 + [(10, .55)] if b % 2 else K4, c=[(4, 1), (12, 1)], s=[(7, .25), (15, .3)] if b % 2 else [(15, .25)],
                    h=H16, o=[(6, .5), (14, .6)])
    drums(s0, s1, p_run, fill=True)
    bass(s0, s1, None, fn=lambda b: "p1" if b < 2 else ("p2" if b < 8 else "long"), cut=900, until=s1 - 1.0)
    bell(s0 + 4, 88, 2.0, .45); bell(s0 + 5, 91, 2.0, .4)
    for b in range(4, 9):                                      # counter-melody from bar 4
        ch = chord_at(s0 + b * 2.0 + .1)
        arp = sorted(ch["v"] + [m + 12 for m in ch["v"]])
        for st, ix in zip((0, 3, 6, 8, 11, 14), (0, 2, 1, 3, 2, 4)):
            t = s0 + b * 2.0 + st * STEP
            if t < s1 - 1.0: pluck(t, arp[ix % len(arp)] + 12 * (b % 2 == 0), .5, .3 + .4 * ((st // 3) % 2))
    # ---- breach 38-47
    s0, s1 = sec("breach")
    for c in [c for c in chords if c["sec"] == "breach"]: pad(c, .6, .45)
    def p_breach(b):
        k = [(0, 1.0), (10, .8)] + ([(7, .5)] if b % 2 else [])
        return dict(k=k, c=[(8, .9)], h=[(s, .22) for s in (0, 4, 8, 12)], r=[(3, .5), (11, .4)] if b >= 2 else [])
    drums(s0, s1 - .8, p_breach, fill=False)
    bass(s0, s1, "p4", drive=3.2, cut=1100, vel=.95, fn=lambda b: "p4" if b % 2 == 0 else "long")
    motif(s0, 57, "min", R1, 0, .75, 520, dur_scale=1.2)
    motif(s0 + 4, 57, "min", R1, 0, .8, 560, dur_scale=1.2, notes=[0, 1, 2, 3])
    lead(s0 + 8.0, 56, .9, .7, 500)
    # ---- fix 47-51 (breakdown: pad only)
    s0, s1 = sec("fix")
    for c in [c for c in chords if c["sec"] == "fix"]: pad(c, 1.0, .75, 1.6)
    bell(s0 + 1.0, 79, 3.0, .35); bell(s0 + 1.5, 76, 3.0, .3)
    for k in range(8):                                         # pickup into 51
        t = s1 - 1.0 + k * STEP; hat(t, .15 + .6 * k / 7, "c", .5); clap(t, .25 + .7 * k / 7, True) if k >= 2 else None
    kick(s1 - .25, .8); swell(s1, 1.6, 1.0)
    # ---- regression 51-60
    s0, s1 = sec("regression")
    crash(s0, 1.0)
    for c in [c for c in chords if c["sec"] == "regression"]: pad(c, .3, .55)
    def p_reg(b):
        return dict(k=K4 + ([(10, .6), (15, .45)] if b % 2 else []), c=[(4, 1), (12, 1)], s=[(7, .25)] if b == 3 else [],
                    h=H16, o=[(6, .55), (14, .65)] if b >= 1 else [(14, .5)])
    drums(s0, s1, p_reg, fill=True)
    bass(s0, s1, None, fn=lambda b: "p1" if b < 2 else "p2", cut=1200, until=s1 - 1.0)
    motif(s0, 72, "maj", R2, 0, .85, 4500, layer=True)
    motif(s0 + 4, 72, "maj", [(0, .9), (1, .9), (2, 1.4), (3.5, .9), (4.5, 1.2)], 0, .85, 4500, layer=True)
    for st in range(0, 16, 3):
        pass
    # ---- compare 60-73
    s0, s1 = sec("compare")
    crash(s0, .7)
    for c in [c for c in chords if c["sec"] == "compare"]: pad(c, .4, .5)
    def p_cmp(b):
        k = [(0, 1), (6, .7), (8, .9), (11, .6)] + ([(14, .5)] if b % 2 else [])
        return dict(k=k, c=[(4, 1), (12, 1)], s=[(7, .22), (15, .25)] if b % 2 == 0 else [(9, .2)],
                    h=[(s, .5 if s % 4 == 0 else (.28 if s % 2 == 0 else .14)) for s in range(16)], o=[(10, .5)] if b >= 2 else [],
                    r=[(3, .55), (10, .5), (13, .4)] if b >= 4 else [])
    drums(s0, s1, p_cmp, fill=True, swing=.22)
    bass(s0, s1, "p3", cut=1300, until=s1 - 1.0)
    for k, (b, m, d) in enumerate([(0, 79, 1.5), (1.5, 76, 1.0), (3, 72, 2.0), (6, 74, 1.5), (7.5, 76, 1.0), (9, 79, 3)]):
        bell(s0 + 0.0 + b * BEAT * 1.0 + (0 if k < 3 else 4.0), m, d, .6)
    for k in range(8, 13):
        c = chord_at(s0 + k * 1.0); arp = sorted(c["v"] + [m + 12 for m in c["v"]])
        for st, ix in zip((2, 5, 10), (1, 3, 2)):
            t = s0 + 8.0 + (k - 8) * 1.0 + st * STEP * .5
            if t < s1 - 1: pluck(t, arp[ix % len(arp)] + 12, .4, .6)
    # ---- build 73-100
    s0, s1 = sec("build")
    crash(s0, .5)
    for c in [c for c in chords if c["sec"] == "build"]: pad(c, .6, .30 if c["t0"] < s0 + 8 else .42)
    pats = [[0, 1, 2, 3, 2, 1, 0, 1], [0, 2, 1, 3, 2, 4, 3, 2], [0, 1, 2, 3, 4, 3, 2, 1]]
    t = s0; k = 0
    while t < s1 - 1.0:
        st = int(round((t - s0) / .25)); stage = min(3, int((t - s0) // 8))
        ch = chord_at(t + .01); arp = sorted(ch["v"] + [m + 12 for m in ch["v"]])
        pat = pats[(int((t - s0) // 2)) % 3]
        pluck(t, arp[pat[st % 8] % len(arp)] + (12 if stage >= 2 and st % 8 in (3, 6) else 0), .55 + .1 * (st % 4 == 0), .25 + .5 * (st % 2), v=int(stage >= 2))
        if stage >= 2 and st % 2 == 1: pluck(t + .125, arp[(pat[st % 8] + 2) % len(arp)] + 12, .3, .6)
        t += .25; k += 1
    # layers
    for t_ in np.arange(s0 + 8, s1 - 1.0, STEP):
        stage = int((t_ - s0) // 8); st16 = int(round((t_ - s0) / STEP)) % 16
        if stage >= 1 and st16 in (2, 6, 10, 14): hat(t_, .3 + .1 * (stage - 1), "c")
        if stage >= 1 and st16 == 0 and int((t_ - s0) / 2) % 2 == 1: hat(t_ - STEP, .5, "o")
        if stage >= 1 and st16 in (0, 4, 8, 12): kick(t_, .55 + .15 * (stage - 1))
        if stage >= 2 and st16 in (4, 12): clap(t_, .75 + .05 * (stage - 2))
        if stage >= 2 and st16 % 2 == 1: hat(t_, .2)
    bass(s0 + 8, s1, None, fn=lambda b: ("long" if b < 4 else ("p1" if b < 8 else "p2")), cut=700, vel=.85, until=s1 - 1.0)
    for b0 in (89, 97):
        mc = int(b0 - 73)
        if b0 == 89: motif(s1 - 11, 72, "maj", R2, 1, .55, 4800)
        else: motif(s1 - 3, 72, "maj", [(0, .9), (1, .9), (2, .8)], 1, .6, 5000)
    motif(81, 72, "maj", R1, 1, .4, 4200, notes=[0, 1, 2]) if False else None
    do_fill(s1, .9)
    # ---- end 100-112
    s0, s1 = sec("end")
    for c in [c for c in chords if c["sec"] == "end"]:
        pad(c, .4 if c["name"] != "Cadd9" else .25, .5 if c["name"] != "Cadd9" else .8, 1.2 if c["name"] != "Cadd9" else 6.5)
    ch = [c for c in chords if c["sec"] == "end"]
    figs = [60, 64, 67, 72, 71, 74, 76, 79]                      # rising figure 100-104
    notes = [60, 62, 65, 69, 72, 74, 77, 79, 76, 79, 81, 84, 79, 83, 86, 88]
    for k in range(16):
        t = s0 + k * .25
        pluck(t, notes[k] - (0 if k > 3 else 0), .5 + .3 * k / 15, .25 + .5 * (k % 2), v=0)
        if k >= 8: bell(t + .125, notes[k] + 12, .6, .25 + .1 * (k - 8) / 7)
    add(S["lead"], lead_note(72 + 12, 6.5, .8, 5200, RL, rel=3.0), int((s0 + 4.0) * SR), 1.0)   # motif's last note
    bell(s0 + 4.0, 96, 8.0, .6)
    for k, (dt, m) in enumerate(((5.5, 88), (6.4, 91), (7.6, 95), (9.3, 100))):
        bell(s0 + dt, m, 3.0, .22 - .04 * k)
    return S, kicks, chord_at

def mix_music(N, S, kicks, events):
    tm = time.time()
    ir = make_ir(2.3, "ir.music", .022, .45)
    kd_bass = duck_env(kicks, .35, .09, N); kd_pad = duck_env(kicks, .5, .17, N); kd_hi = duck_env(kicks, .18, .12, N)
    pad = S["pad"] * kd_pad
    pad = hp(pad, 140).astype(np.float32)
    pad_cut = curve(wl(PAD_CUT), N) * (1 + .12 * np.sin(2 * np.pi * .09 * np.arange(N) / SR))
    pad = sweep_lp(pad, pad_cut)
    lead = sweep_lp(hp(S["lead"], 160).astype(np.float32), curve(wl(LEAD_CUT), N)) * kd_hi
    lead = lead + .4 * pingpong(lead, .375, .5, 4)
    pluck = hp(S["pluck"], 180).astype(np.float32) * kd_hi
    pluck = pluck + .45 * pingpong(pluck, .375, .5, 4, 4200)
    bass = hp(S["bass"], 32).astype(np.float32) * kd_bass
    kick = S["kick"]
    hats = hp(S["hats"], 500).astype(np.float32)
    snr = hp(S["snr"], 150).astype(np.float32)
    fx = S["fx"] * kd_hi
    dry = (np.stack([kick, kick]) * 1.0 + np.stack([bass, bass]) * .95 + hats * .38 + snr * .62
           + pad * 1.0 + lead * .9 + pluck * .85 + fx * .7)
    send = pad * .5 + lead * .55 + pluck * .55 + snr * .3 + fx * .6 + hats * .06
    wet = reverb(hp(send, 250).astype(np.float32), ir)
    bus = dry + wet * .8
    bus = bus_comp(bus, -17.0, 2.2)
    bus = (np.tanh(bus * 1.5) / 1.5).astype(np.float32)
    # contour automation + near silence 7.0-7.2 + ducking under hits
    g = dbl(curve(wl(MUS_DB), N))
    gap = curve(wl([(0, 1), (6.97, 1), (7.0, .02), (7.2, .02), (7.23, 1), (112, 1)]), N)
    g = g * gap
    dd = {"hit": 2.5, "drop": 4.0, "break": 3.5, "stamp": 2.5, "logo": 4.0}
    for e in events:
        if e.get("kind") in dd:
            d = dd[e["kind"]]; t = e["t"]
            n = int(1.6 * SR); x = np.arange(n) / SR - .012
            sh = np.where(x < 0, 1 + (dbl(-d) - 1) * np.clip((x + .012) / .012, 0, 1), 1 - (1 - dbl(-d)) * np.where(x < .07, 1, np.exp(-(x - .07) / .28)))
            i = int((t - .012) * SR)
            if 0 <= i < N: g[i:i + n] = np.minimum(g[i:i + n], g[i:i + n][:len(sh)] * sh[:min(n, N - i)] if False else g[i:i + n] * sh[:min(n, N - i)])
    bus = bus * g.astype(np.float32)
    print(f"  music mixed in {time.time() - tm:.1f}s", flush=True)
    return bus

# ----------------------------------------------------------------------------- SFX
PENT_MAJ = [0, 2, 4, 7, 9]; PENT_MIN = [0, 3, 5, 7, 10]
def pent(n, minor, root):
    o, d = divmod(int(n), 5); return root + 12 * o + (PENT_MIN if minor else PENT_MAJ)[d]

def s_hit(r, ev, c):
    base = [45, 50, 55, 60][c.v] * c.pf; n = int(1.2 * SR); t = T(n)
    sub = pitch_sine(base, base * 2.7, .045, n) * np.exp(-t / .34)
    punch = pitch_sine(base * 2.2, base * 5, .02, n) * np.exp(-t / .08) * .6
    tr = bp(r.standard_normal(n) * np.exp(-t / .006), 1300 + 250 * c.v, .8) * 1.1
    grit = lp(r.standard_normal(n) * np.exp(-t / .16), 520) * .45
    y = np.tanh((sub + punch) * 1.3) + tr + grit
    return fade_out(y, .05), 0
def s_stab(r, ev, c):
    V = ([[57, 60, 64, 69], [60, 64, 69, 72], [57, 64, 69, 72], [52, 57, 60, 64]] if c.minor else
         [[60, 64, 67, 72], [55, 60, 64, 67], [64, 67, 72, 76], [48, 55, 64, 67]])[c.v]
    n = int(.7 * SR); t = T(n); y = np.zeros(n)
    for m in V:
        for dc in (-8, 8):
            y += saw_blep(mtof(m) * 2 ** ((dc + r.uniform(-4, 4)) / 1200), n, r.random())
    w = np.exp(-t / .06)
    y = w * lp(y, 4800, 1.2) + (1 - w) * lp(y, 700, 1.2)
    e = np.minimum(t / .003, 1) * np.exp(-t / .16)
    y = y * e + hp(r.standard_normal(n) * np.exp(-t / .004), 2000) * .6
    return fade_out(y, .08), 0
def s_thud(r, ev, c):
    f = [66, 74, 82, 90][c.v] * c.pf; n = int(.5 * SR); t = T(n)
    y = pitch_sine(f, f * 1.28, .03, n) * np.exp(-t / .13) * 1.2
    y += lp(r.standard_normal(n) * np.exp(-t / .035), 420) * .9 + hp(r.standard_normal(n) * np.exp(-t / .004), 900) * .15
    return fade_out(np.tanh(y * 1.2), .06), 0
def s_glitch(r, ev, c):
    n = int(.3 * SR); t = T(n); f0 = [380, 620, 910, 1400][c.v] * c.pf
    src = np.sign(np.sin(2 * np.pi * np.cumsum(f0 * (1 + .6 * np.sin(2 * np.pi * 37 * t))) / SR)) * .6 + .4 * r.standard_normal(n) * .5
    out = np.zeros(n); pos = 0
    while pos < n:
        g = int(r.uniform(.005, .018) * SR); st = int(r.uniform(0, .12) * SR); reps = int(r.integers(1, 4))
        gr = src[st:st + g] * np.hanning(len(src[st:st + g]))
        for _ in range(reps):
            m = min(len(gr), n - pos)
            if m <= 0: break
            out[pos:pos + m] += gr[:m]; pos += len(gr) + int(r.integers(0, 60))
    q = 2 ** int(r.integers(3, 6)); out = np.round(out * q) / q
    k = int(r.integers(2, 6)); out = np.repeat(out[::k], k)[:n]
    return fade_out(hp(out, 350) * np.exp(-t / .16), .03), 0
def s_grind(r, ev, c):
    dur = ev["dur"] if ev.get("dur", 0) > .1 else .9; n = int((dur + .12) * SR); t = T(n); u = np.clip(t / dur, 0, 1)
    f = 62 * c.pf * (1 + 1.1 * u ** 1.2)
    motor = lp(saw_blep(f, n), 650, 1.2) * .8 + np.sin(2 * np.pi * np.cumsum(2 * f) / SR) * .25
    motor *= .72 + .28 * np.sin(2 * np.pi * np.cumsum(20 + 14 * u) / SR)
    nz = r.standard_normal(n)
    cs = [800, 1500, 2600, 4200]
    gr = band_morph(nz, cs, u * 2.6 + .2 * c.v, 1.2, .8)
    crumble = .55 + .45 * np.clip(lp(r.standard_normal(n), 260) * 3.2, -1, 1)
    y = motor * .9 + gr * crumble * .8
    e = np.minimum(t / .03, 1) * np.where(t < dur, 1, np.exp(-(t - dur) * 28))
    return y * e, 0
def s_dust(r, ev, c):
    n = int(.7 * SR); t = T(n); f = [58, 64, 70, 76][c.v] * c.pf
    th = pitch_sine(f, f * 1.25, .03, n) * np.exp(-t / .1)
    imp = (r.random(n) > .9985) * r.uniform(.4, 1, n)
    crumb = hp(lp(r.standard_normal(n), 5200), 650) * np.exp(-t / .13) * (.35 + lp(imp, 1500) * 40 + 0) * (1 + 0)
    return fade_out(th * 1.1 + crumb * .8 + hp(r.standard_normal(n) * np.exp(-t / .004), 1000) * .3, .1), 0
def s_clink(r, ev, c):
    f0 = [1250, 1480, 1710, 1930][c.v] * c.pf; n = int(1.0 * SR); t = T(n); y = np.zeros(n)
    for ra, tau, a in zip((1, 2.32, 4.25, 6.63, 9.38), (.4, .25, .16, .1, .06), (1, .7, .5, .33, .22)):
        y += a * np.sin(2 * np.pi * f0 * ra * t + r.uniform(0, 6)) * np.exp(-t / tau)
    y += hp(r.standard_normal(n) * np.exp(-t / .002), 3000) * .8
    return fade_out(y, .1), 0
def s_break(r, ev, c):
    n = int(2.0 * SR); t = T(n); L = np.zeros(n); R = np.zeros(n)
    crack = r.standard_normal(n) * np.exp(-t / .002) * 1.6 + hp(r.standard_normal(n), 1500) * np.exp(-t / .035)
    for _ in range(16):
        f = r.uniform(1800, 9500) * c.pf; on = int(r.uniform(0, .05) * SR); tau = r.uniform(.12, .6); a = r.uniform(.2, .6)
        w = np.zeros(n); m = n - on
        w[on:] = np.sin(2 * np.pi * f * T(m) + r.uniform(0, 6)) * np.exp(-T(m) / tau) * a
        p = r.random(); L += w * np.cos(p * np.pi / 2); R += w * np.sin(p * np.pi / 2)
    low = pitch_sine(52 * c.pf, 130, .05, n) * np.exp(-t / .5) * 1.4 + lp(r.standard_normal(n) * np.exp(-t / .3), 240) * .8
    low = np.tanh(low * 1.2)
    return fade_out(np.stack([L * .5 + crack * .6 + low, R * .5 + crack * .6 + low]), .2), 0
def s_chirp(r, ev, c):
    nch = 2 + c.v % 2; ends = [2637, 3136, 4186][:nch]; out = np.zeros(int(1.0 * SR))
    for k in range(nch):
        d = .07 + .02 * r.random(); n = int(d * SR); u = np.arange(n) / n; fe = ends[k] * (1 + (c.pf - 1) * .5); f0 = fe * .56
        f = f0 * (fe / f0) ** (u ** .8)
        mod = np.sin(2 * np.pi * np.cumsum(f * 2.0) / SR) * (3.2 * (1 - u) + .7)
        y = np.sin(2 * np.pi * np.cumsum(f) / SR + mod) * np.sin(np.pi * u) ** .6
        y += .3 * np.sin(2 * np.pi * np.cumsum(f * 2) / SR) * np.sin(np.pi * u)
        for dl, g in ((0, 1.0), (int(.012 * SR), .6)):
            i0 = int((k * (.13 + .01 * r.random())) * SR) + dl
            out[i0:i0 + n] += y * g
    return fade_out(out[:int((nch * .14 + .12) * SR)], .03), 0
def s_whoosh(r, ev, c):
    dur = ev["dur"] if ev.get("dur", 0) > .1 else .8; n = int(dur * SR); u = np.arange(n) / n
    cs = np.geomspace(300, 6500, 8); pos = 1 + 5.2 * np.sin(np.pi * u ** .85)
    L = band_morph(r.standard_normal(n), cs, pos); R = band_morph(r.standard_normal(n), cs, pos)
    e = np.sin(np.pi * u ** .75) ** 2
    return np.stack([L, R]) * e * (1 if True else 0), 0
def s_zip(r, ev, c):
    dur = max(ev.get("dur", 0), .3); r0, r1 = 14.0, 70.0; kk = (r1 - r0) / dur
    ntot = int(r0 * dur + kk * dur * dur / 2); k = np.arange(1, ntot + 1)
    tk = (-r0 + np.sqrt(r0 * r0 + 2 * kk * k)) / kk; n = int((dur + .1) * SR); out = np.zeros(n)
    scale = [0, 2, 4, 5, 7, 9, 11]; ms = 84 + 24 * np.clip(tk / dur, 0, 1)
    for t_, m in zip(tk, ms):
        m = int(round(m));
        while (m % 12) not in scale: m += 1
        f = float(mtof(m)) * c.pf; mlen = int(.014 * SR); tt = T(mlen); u = t_ / dur
        click = (np.sin(2 * np.pi * f * tt) * np.exp(-tt / .003) + bp(r.standard_normal(mlen) * np.exp(-tt / .0015), 5000, 2) * .8)
        a = (.5 + .5 * u) * r.uniform(.7, 1)
        i = int(t_ * SR); out[i:i + mlen] += click[:max(0, min(mlen, n - i))] * a
    return fade_out(out, .05), 0
def s_chord(r, ev, c):
    V = [48, 55, 64, 67, 72, 74]; n = int(2.4 * SR); t = T(n); L = np.zeros(n); R = np.zeros(n)
    for m in V:
        for dc, p in ((-9, .25), (9, .75)):
            s = saw_blep(mtof(m) * 2 ** ((dc + r.uniform(-3, 3)) / 1200), n, r.random())
            L += s * np.cos(p * np.pi / 2); R += s * np.sin(p * np.pi / 2)
    y = np.stack([L, R]); w = np.exp(-t / .5); y = w * lp(y, 2800) + (1 - w) * lp(y, 900)
    e = np.minimum(t / .07, 1) * np.exp(-t / .85)
    y = y * e + np.stack([np.sin(2 * np.pi * 1046.5 * t) * np.exp(-t / .7) * .6] * 2)
    return fade_out(y, .4), int(.04 * SR)
def s_drop(r, ev, c):
    n = int(3.8 * SR); t = T(n)
    sub = pitch_sine(46, 130, .08, n) * np.exp(-t / .95) * 1.2
    punch = pitch_sine(52, 190, .03, n) * np.exp(-t / .14) * .9
    boom = lp(r.standard_normal(n) * np.exp(-t / .7), 150) * 1.3
    tr = bp(r.standard_normal(n) * np.exp(-t / .008), 1500, .7) * 1.2 + hp(r.standard_normal(n) * np.exp(-t / .12), 2500) * .35
    low = np.tanh((sub + punch + boom) * 1.25); L = low + tr; R = low.copy() + tr
    for _ in range(18):
        f = r.uniform(2500, 9000); on = int(r.uniform(.0, .06) * SR); w = np.zeros(n); m = n - on
        w[on:] = np.sin(2 * np.pi * f * T(m) + r.uniform(0, 6)) * np.exp(-T(m) / r.uniform(1.0, 2.2)) * r.uniform(.04, .12)
        p = r.random(); L += w * np.cos(p * np.pi / 2); R += w * np.sin(p * np.pi / 2)
    return fade_out(np.stack([L, R]), .5), 0
def s_riser(r, ev, c):
    dur = ev["dur"] if ev.get("dur", 0) > .2 else 2.0; n = int(round(dur * SR)); u = np.arange(n) / n
    cs = np.geomspace(250, 9000, 10); pos = (u ** 1.4) * 9
    nz = np.stack([band_morph(r.standard_normal(n), cs, pos, 1.0, 1.1), band_morph(r.standard_normal(n), cs, pos, 1.0, 1.1)])
    f = 110 * 2 ** (2.2 * u ** 1.3); saws = np.zeros((2, n))
    for dc, p in ((-15, .1), (-6, .35), (4, .6), (14, .9), (0, .5)):
        s = saw_blep(f * 2 ** (dc / 1200), n, r.random()); saws[0] += s * np.cos(p * np.pi / 2); saws[1] += s * np.sin(p * np.pi / 2)
    saws = sweep_lp(saws, 300 + 6500 * u ** 2).astype(np.float64)
    y = (nz * 1.0 + saws * .45) * (u ** 2.0) * (.2 + .8 * u)
    y[:, -int(.003 * SR):] *= np.linspace(1, 0, int(.003 * SR))
    return y, 0
def s_tick(r, ev, c):
    t0 = ev["t"]; minor = c.minor; m = pent(min(ev.get("n", 0), 9), minor, 81 if minor else 84)
    f = float(mtof(m)); n = int(.06 * SR); t = T(n)
    y = np.sin(2 * np.pi * f * t) * np.exp(-t / .011)
    if c.v == 1: y += .3 * np.sin(2 * np.pi * f * 2 * t) * np.exp(-t / .006)
    if c.v == 2: y = np.tanh(y * 2.2) * .7
    y += bp(r.standard_normal(n) * np.exp(-t / .0015), 4200, 1.5) * .5
    return fade_out(y, .01), 0
def s_stamp(r, ev, c):
    n = int(.8 * SR); t = T(n)
    th = pitch_sine(40, 82 + 3 * c.v, .035, n) * np.exp(-t / .24) * 1.4
    slap = lp(r.standard_normal(n) * np.exp(-t / .03), 2200) * .9 + hp(r.standard_normal(n) * np.exp(-t / .002), 1500) * .7
    clank = sum(a * np.sin(2 * np.pi * f * (1 + .03 * c.v) * c.pf * t) * np.exp(-t / tau) for f, a, tau in ((310, .5, .15), (770, .4, .1), (1240, .3, .07), (1990, .25, .05)))
    return fade_out(np.tanh(th * 1.2) + slap + clank * .8, .1), 0
def s_chime(r, ev, c):
    # a struck stone bar locking into place: bar modes 1, 2.76, 5.40 with a dry knock, no bell shimmer
    m = pent(min(ev.get("n", 0), 9), False, 60); f = float(mtof(m)); n = int(1.1 * SR); t = T(n)
    y = sum(a * np.sin(2 * np.pi * f * k * t) * np.exp(-t / tau) for k, a, tau in ((1.0, 1.0, .32), (2.76, .45, .11), (5.40, .22, .045)))
    knock = lp(r.standard_normal(n) * np.exp(-t / .006), 1800) * .8
    thump = pitch_sine(f * .5, f * 1.4, .02, n) * np.exp(-t / .09) * .7
    y = (y + knock + thump) * np.minimum(t / .001, 1)
    return fade_out(np.tanh(y * 1.1), .2), 0
def s_pluck(r, ev, c):
    ch = c.chord; tones = sorted({p + 12 * o for p in ch["v"] for o in (-12 // 12, 0, 1)})
    tones = [m for m in tones if 58 <= m <= 90]
    m = tones[min(ev.get("n", 0), len(tones) - 1)] if ev.get("n", 0) < len(tones) else tones[ev.get("n", 0) % len(tones)]
    return ks_note(int(m), c.v % 2, 1.5).astype(np.float64), 0
def s_key(r, ev, c):
    n = int(.04 * SR); t = T(n); d = r.uniform(.008, .02)
    y = bp(r.standard_normal(n) * np.exp(-t / (d * .4)), r.uniform(1800, 5500), 1.5)
    y += np.sin(2 * np.pi * r.uniform(110, 170) * t) * np.exp(-t / .006) * .4
    return fade_out(y, .01) * r.uniform(.5, 1), 0
def s_logo(r, ev, c):
    n = int(9.0 * SR); t = T(n)
    sub = pitch_sine(65.4, 150, .09, n) * np.exp(-t / 1.6) * 1.2 + np.sin(2 * np.pi * 32.7 * t) * np.exp(-t / 1.2) * .5
    punch = pitch_sine(55, 200, .03, n) * np.exp(-t / .16) * .9
    boom = lp(r.standard_normal(n) * np.exp(-t / .8), 160) * 1.2
    tr = bp(r.standard_normal(n) * np.exp(-t / .007), 1400, .7) * 1.3 + hp(r.standard_normal(n) * np.exp(-t / .15), 2400) * .4
    low = np.tanh((sub + punch + boom) * 1.2); L = low + tr; R = low + tr
    for m, tau in ((84, 5.5), (88, 5.0), (91, 4.8), (96, 4.2), (98, 3.8)):
        on = int(r.uniform(0, .09) * SR); f = float(mtof(m)); w = np.zeros(n); k = n - on; tk = T(k)
        w[on:] = (np.sin(2 * np.pi * f * tk + np.sin(2 * np.pi * f * 3.5 * tk) * 2.0 * np.exp(-tk / .3)) * np.exp(-tk / tau)) * .17
        p = r.uniform(.2, .8); L += w * np.cos(p * np.pi / 2) * 1.4; R += w * np.sin(p * np.pi / 2) * 1.4
    for m in (48, 55, 60, 64, 67, 74):                       # resolved C add9 body
        for dc, p in ((-8, .3), (8, .7)):
            s = saw_blep(mtof(m) * 2 ** (dc / 1200), n, r.random()); s = lp(s, 1600) * np.minimum(t / .06, 1) * np.exp(-t / 2.6) * .05
            L += s * np.cos(p * np.pi / 2); R += s * np.sin(p * np.pi / 2)
    return fade_out(np.stack([L, R]), 1.0), 0
def s_swoosh(r, ev, c):
    dur = ev["dur"] if ev.get("dur", 0) > .05 else .45; n = int(dur * SR); u = np.arange(n) / n
    cs = np.geomspace(400, 3200, 6); pos = 5 * (u if ev.get("x", .5) >= .5 else 1 - u)
    nz = band_morph(r.standard_normal(n), cs, pos, 1.0, 1.0)
    y = nz * np.sin(np.pi * u ** .8) ** 1.6 + pitch_sine(620, 320, .15, n) * np.sin(np.pi * u) * .06
    return y, 0
def s_unknown(r, ev, c):
    n = int(.05 * SR); t = T(n)
    return np.sin(2 * np.pi * 1100 * c.pf * t) * np.exp(-t / .01) * .6, 0

# kind: (fn, peak dBFS, reverb send, pan width, variants)
SFX = {
    "hit": (s_hit, -1.5, .20, .2, 4), "stab": (s_stab, -7, .30, .4, 4), "thud": (s_thud, -5.5, .12, .6, 4),
    "glitch": (s_glitch, -9, .10, .5, 4), "grind": (s_grind, -12, .08, .8, 4), "dust": (s_dust, -6, .15, .8, 4),
    "clink": (s_clink, -8, .35, .8, 4), "break": (s_break, -1.5, .30, .3, 3), "chirp": (s_chirp, -8, .28, 1.0, 4),
    "whoosh": (s_whoosh, -10, .18, 1.0, 1), "zip": (s_zip, -12, .12, 1.0, 1), "chord": (s_chord, -9, .35, 1.0, 1),
    "drop": (s_drop, -.5, .28, 1.0, 1), "riser": (s_riser, -10, .15, 1.0, 1), "tick": (s_tick, -15, .06, .0, 3),
    "stamp": (s_stamp, -2.5, .15, .3, 4), "chime": (s_chime, -11, .30, .6, 3), "pluck": (s_pluck, -11, .22, .8, 4),
    "key": (s_key, -26, .02, .3, 4), "logo": (s_logo, -.2, .38, 1.0, 1), "swoosh": (s_swoosh, -14, .15, 1.0, 1),
}

def render_sfx(N, events, key_change, chord_at):
    dry = np.zeros((2, N), np.float32); send = np.zeros((2, N), np.float32)
    for ev in sorted(events, key=lambda e: (e["t"], e["id"])):
        kind = ev.get("kind", "?"); r = rng_of(ev["id"])
        fn, pk, sd, pw, nv = SFX.get(kind, (s_unknown, -22, .05, .0, 1))
        sgn = 1 if r.random() < .5 else -1
        pf = 1 + sgn * r.uniform(.03, .08)
        v = seed_of(ev["id"]) % nv
        t = float(ev["t"])
        if kind == "key": t += r.uniform(-.008, .008)
        c = SimpleNamespace(pf=pf, v=v, minor=t < key_change, chord=chord_at(t))
        try:
            sig, off = fn(r, ev, c)
        except Exception as ex:                        # never crash on a bad event
            print("  sfx error", ev.get("id"), ex); sig, off = s_unknown(r, ev, c)
        sig = np.asarray(sig, np.float64)
        pk_ = np.max(np.abs(sig)) + 1e-9
        sig = sig / pk_ * dbl(pk + r.uniform(-2, 2))
        if sig.ndim == 1: sig = pan2(sig, ev.get("x", .5), pw)
        elif pw < 1:
            m = sig.mean(0); sig = sig * pw + np.stack([m, m]) * (1 - pw)
            pp = 0.5 + (ev.get("x", .5) - .5) * pw
            th = pp * np.pi / 2; sig = sig * np.array([[np.cos(th) * 1.414], [np.sin(th) * 1.414]])
        i0 = int(round(t * SR)) - off
        add(dry, sig, i0, 1.0); add(send, sig, i0, sd)
    return dry, send

# ----------------------------------------------------------------------------- master
def limiter(x, ceil, width=0.012):
    w = max(3, int(width * SR)) | 1
    pk = np.max(np.abs(x), axis=0)
    env = maximum_filter1d(pk, w, mode="nearest")
    g = np.minimum(1.0, ceil / np.maximum(env, 1e-9))
    g = uniform_filter1d(g, w, mode="nearest")
    return (x * g).astype(np.float32)

def ff(args):
    return subprocess.run([FFMPEG, "-hide_banner", "-y", "-nostdin"] + args, capture_output=True, text=True)

def measure(path, TP=-1.5):
    p = ff(["-i", path, "-af", f"loudnorm=I=-15:TP={TP}:LRA=11:print_format=json", "-f", "null", "-"])
    m = re.findall(r"\{[^{}]*\}", p.stderr)
    return json.loads(m[-1])

def write_f32(path, x):
    wavfile.write(path, SR, np.ascontiguousarray(x.T.astype(np.float32)))

def make_stub(path):
    ev = []
    def E(i, t, kind, x=.5, dur=0, n=0): ev.append(dict(id=i, t=round(t, 3), kind=kind, x=x, dur=dur, n=n))
    E("hook.logo.hit", 0.0, "hit", .3); E("hook.logo.stab", .08, "stab", .5)
    for k, t in enumerate((1.25, 2.0, 2.7)): E(f"hook.layer.{k}", t, "thud", .3 + .2 * k, 0, k)
    E("hook.payload.glitch", 3.3, "glitch", .6); E("hook.payload.glitch2", 3.55, "glitch", .62)
    E("hook.anyone.thud", 4.0, "thud", .5); E("hook.hidden.stab", 4.35, "stab", .5)
    for k, (t, x, d) in enumerate(((4.7, .2, 1.6), (4.95, .4, 1.4), (5.2, .6, 1.2), (5.45, .8, 1.5))): E(f"hook.drill.{k}", t, "grind", x, d, k)
    E("hook.dust.0", 5.95, "dust", .4); E("hook.dust.1", 6.35, "dust", .6); E("hook.clink", 6.7, "clink", .8)
    E("hook.break", 7.2, "break", .8); E("hook.canary.chirp", 7.45, "chirp", .8); E("hook.canary.whoosh", 7.5, "whoosh", .9, 1.0)
    E("hook.fix.zip", 8.6, "zip", .5, .9); E("hook.fix.chord", 9.45, "chord", .5)
    E("name.drop", 10.0, "drop", .5); E("name.word.0", 12.0, "thud", .5); E("name.word.1", 13.5, "stab", .5)
    for k, t in enumerate((14.2, 15.1, 15.9)): E(f"name.swarm.{k}", t, "thud", .3 + .2 * k, 0, k)
    E("name.riser", 17.0, "riser", .5, 3.0)
    E("run.swoosh.0", 20.2, "swoosh", .3, .5)
    for k in range(12): E(f"run.tile.{k}", 22.0 + .22 * k, "tick", .2 + .05 * k, 0, k)
    E("run.whoosh.0", 25.0, "whoosh", .4, .7)
    for k in range(10): E(f"run.tile2.{k}", 26.0 + .3 * k, "tick", .3 + .04 * k, 0, k)
    E("run.clink.0", 30.2, "clink", .5); E("run.breach1", 33.0, "stamp", .4); E("run.breach2", 36.0, "stamp", .6)
    E("breach.swoosh", 38.0, "swoosh", .7, .5); E("breach.dive", 39.5, "whoosh", .5, 1.2); E("breach.hit", 40.9, "hit", .5)
    E("breach.stamp.0", 41.6, "stamp", .4); E("breach.stamp.1", 43.0, "stamp", .5); E("breach.stamp.2", 44.4, "stamp", .6)
    E("breach.stamp.3", 45.6, "stamp", .5); E("breach.chirp", 46.1, "chirp", .5); E("breach.glitch", 45.0, "glitch", .5)
    for k, (t, x) in enumerate(((47.3, .25), (48.2, .5), (49.1, .75))): E(f"fix.zip.{k}", t, "zip", x, .75)
    for k, t in enumerate((49.9, 50.3, 50.65)): E(f"fix.guard.{k}", t, "thud", .3 + .2 * k, 0, k)
    E("fix.stab", 50.0, "stab", .5)
    E("reg.chime.0", 51.0, "chime", .5, 0, 0)
    for k, t in enumerate((53.0, 55.0, 57.0)): E(f"reg.chime.{k + 1}", t, "chime", .4 + .1 * k, 0, k + 1)
    E("reg.pan", 58.0, "swoosh", .5, .6)
    for k in range(3): E(f"cmp.chime.{k}", 62.0 + k * 1.5, "chime", .3 + .2 * k, 0, 2 + 2 * k)
    for k in range(7): E(f"cmp.slot.{k}", 66.0 + .25 * k, "tick", .3 + .06 * k, 0, k)
    E("cmp.stamp", 71.0, "stamp", .5)
    for k in range(18): E(f"cc.layer.{k}", 74.0 + 1.35 * k, "thud", .3 + .4 * ((k * 7) % 5) / 4, 0, k)
    for k in range(24): E(f"cc.key.{k}", 78.0 + .11 * k, "key", .5)
    for k in range(10): E(f"cc.pluck.{k}", 82.0 + 1.9 * k, "pluck", .35 + .3 * (k % 3) / 2, 0, k)
    for k in range(3): E(f"cc.zip.{k}", 90 + 2.5 * k, "zip", .5, .6)
    for k in range(6): E(f"cc.chime.{k}", 94.0 + .45 * k, "chime", .5, 0, k)
    E("end.riser", 100.0, "riser", .5, 4.0); E("end.logo", 104.0, "logo", .5)
    E("end.chirp", 105.4, "chirp", .5); E("end.chime", 106.2, "chime", .55, 0, 5)
    ev.append(dict(id="end.unknown", t=108.0, kind="mystery", x=.5, dur=0, n=0))
    secs = [dict(name=n, start=a, end=b) for n, (a, b) in DEFAULT_SEC.items()]
    json.dump(dict(duration=112, bpm=120, key="A minor -> C major at 47", sections=secs, events=ev), open(path, "w"), indent=1)

def main():
    t_all = time.time()
    if "--stub" in sys.argv:
        os.makedirs(BUILD, exist_ok=True); make_stub(os.path.join(BUILD, "events.stub.json")); print("stub written"); return
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    ev_path = args[0] if args else os.path.join(BUILD, "events.json")
    out_path = args[1] if len(args) > 1 else os.path.join(BUILD, "mix.wav")
    os.makedirs(BUILD, exist_ok=True)
    D = json.load(open(ev_path, encoding="utf8"))
    dur = float(D["duration"]); N = int(round(dur * SR)); events = D.get("events", [])
    global WARP
    if D.get("warp"): WARP = [tuple(p) for p in D["warp"]]
    SEC = dict(DEFAULT_SEC)
    for s in D.get("sections", []):
        if s.get("name") in SEC: SEC[s["name"]] = (float(s["start"]), float(s["end"]))
    m = re.search(r"at\s+([\d.]+)", D.get("key", "")); key_change = float(m.group(1)) if m else 47.0
    print(f"audio: {dur:.1f}s, {len(events)} events", flush=True)

    chords = build_chords(SEC)
    t0 = time.time()
    S, kicks, chord_at = render_music(N, SEC, chords, events)
    print(f"  music stems {time.time() - t0:.1f}s ({len(kicks)} kicks)", flush=True)
    music = mix_music(N, S, kicks, events); del S
    t0 = time.time()
    dry, send = render_sfx(N, events, key_change, chord_at)
    wet = reverb(hp(send, 200).astype(np.float32), make_ir(1.3, "ir.sfx", .012, .7))
    sfx = dry + wet * 1.0
    print(f"  sfx {time.time() - t0:.1f}s", flush=True)

    # level: music about -6 dB under SFX peaks
    mp = np.percentile(np.abs(music), 99.95)
    music *= (0.5 / mp)
    mix = music + sfx
    fade = curve([(0, 1), (min(dur - 3.0, 108.8), 1), (dur - .1, 0), (dur, 0)], N)
    fade = np.where(fade > 0, np.sin(fade * np.pi / 2) ** 2, 0).astype(np.float32)
    mix = hp(mix, 25).astype(np.float32) * fade

    # gain to target, brick-wall limit, re-measure (twice), then ffmpeg two-pass loudnorm
    pre = os.path.join(BUILD, "mix.prenorm.wav")
    gain = 1.0
    peak_ceiling = dbl(-2.6)
    x = mix
    for it in range(3):
        y = limiter(x * gain, peak_ceiling)
        write_f32(pre, y)
        mm = measure(pre)
        li = float(mm["input_i"])
        print(f"  limiter pass {it}: gain {20 * np.log10(gain):+.1f} dB -> {li:.1f} LUFS", flush=True)
        if abs(li + 15.0) < .4: break
        gain *= dbl(-15.0 - li)
    mm = measure(pre)
    af = ("loudnorm=I=-15:TP=-1.5:LRA=11:measured_I={input_i}:measured_TP={input_tp}:measured_LRA={input_lra}:"
          "measured_thresh={input_thresh}:offset={target_offset}:linear=true:print_format=summary").format(**mm)
    af += f",aresample=48000,apad=whole_dur={dur},atrim=end={dur}"
    p = ff(["-i", pre, "-af", af, "-ar", "48000", "-ac", "2", "-c:a", "pcm_s16le", "-fflags", "+bitexact",
            "-map_metadata", "-1", out_path])
    if p.returncode: print(p.stderr[-800:]); raise SystemExit(1)

    # report
    sr, y = wavfile.read(out_path); yf = y.astype(np.float64) / 32768.0
    fm = measure(out_path)
    print(f"output: {len(y) / sr:.3f}s {sr}Hz {y.shape[1]}ch int16 | sample peak {20 * np.log10(np.abs(yf).max() + 1e-12):.2f} dBFS | "
          f"integrated {float(fm['input_i']):.1f} LUFS | true peak {float(fm['input_tp']):.2f} dBTP | LRA {float(fm['input_lra']):.1f}")
    print("per-section RMS (dBFS):")
    for nme in ORDER:
        a, b = SEC[nme]; seg = yf[int(a * sr):int(b * sr)]
        print(f"  {nme:11s} {a:6.1f}-{b:6.1f}  {10 * np.log10(np.mean(seg ** 2) + 1e-12):6.1f}")
    def rms(a, b): return 10 * np.log10(np.mean(yf[int(a * sr):int(b * sr)] ** 2) + 1e-12)
    print(f"  near-silence 7.0-7.2: {rms(7.0, 7.2):.1f} | 9.0-10.0: {rms(9, 10):.1f} | 10.0-11.0: {rms(10, 11):.1f} | "
          f"44-47: {rms(44, 47):.1f} | 47-51: {rms(47, 51):.1f} | 104-108: {rms(104, 108):.1f} | 108-112: {rms(108, 112):.1f}")
    print(f"done in {time.time() - t_all:.1f}s -> {out_path}")

if __name__ == "__main__":
    main()
