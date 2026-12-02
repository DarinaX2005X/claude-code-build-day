"""Thaw film soundtrack: music + SFX synthesized in code, placed from the picture's events.
python video/src/sound.py  -> video/audio/mix.wav  (reads video/audio/events.json)
120 BPM, D minor; resolves to F major (add9) on the logo hit."""
import json, os, zlib
import numpy as np
from scipy.signal import fftconvolve, butter, sosfilt
from scipy.io import wavfile

SR = 48000
HERE = os.path.dirname(os.path.abspath(__file__))
AUD = os.path.join(HERE, '..', 'audio')
ev = json.load(open(os.path.join(AUD, 'events.json')))
DUR = ev['dur'] + 1.5
N = int(DUR * SR)
BPM = 120; BEAT = 60 / BPM; BAR = BEAT * 4

def rng(key):
    return np.random.default_rng(zlib.crc32(str(key).encode()))

def T(d): return np.arange(int(d * SR)) / SR
def env(d, a=.002, r=None, curve=6.):
    t = T(d); e = 1 - np.exp(-t / max(a, 1e-4))
    rr = r if r else d
    return e * np.exp(-curve * t / rr)
def lp(x, f, o=2):
    return sosfilt(butter(o, min(f, SR * .45) / (SR / 2), 'low', output='sos'), x)
def hp(x, f, o=2):
    return sosfilt(butter(o, f / (SR / 2), 'high', output='sos'), x)
def bp(x, lo, hi, o=2):
    return sosfilt(butter(o, [lo / (SR / 2), min(hi, SR * .45) / (SR / 2)], 'band', output='sos'), x)
def mtof(m): return 440 * 2 ** ((m - 69) / 12)
def saw(f, d, det=0.):
    t = T(d); ph = (f * (1 + det) * t) % 1.0
    return (2 * ph - 1) * .6

def S(*xs):
    n = max(len(x) for x in xs if hasattr(x, '__len__')); o = np.zeros(n)
    for x in xs:
        if hasattr(x, '__len__'): o[:len(x)] += x
    return o

class Bus:
    def __init__(s): s.L = np.zeros(N); s.R = np.zeros(N)
    def add(s, x, t, g=1., pan=0.):
        i = int(round(t * SR));
        if i >= N: return
        if i < 0: x = x[-i:]; i = 0
        x = x[:N - i]
        a = np.clip(pan, -1, 1) * .8
        s.L[i:i + len(x)] += x * g * np.sqrt((1 - a) / 2) * 1.41
        s.R[i:i + len(x)] += x * g * np.sqrt((1 + a) / 2) * 1.41
    def addst(s, l, r, t, g=1.):
        i = int(round(t * SR)); l = l[:N - i]; r = r[:N - i]
        s.L[i:i + len(l)] += l * g; s.R[i:i + len(r)] += r * g

def ir(d=2.2, seed=1, damp=3500):
    r = rng(('ir', seed)); t = T(d)
    l = r.standard_normal(len(t)) * np.exp(-3.2 * t / d); rr = r.standard_normal(len(t)) * np.exp(-3.2 * t / d)
    l = lp(l, damp); rr = lp(rr, damp); pre = int(.018 * SR)
    l = np.concatenate([np.zeros(pre), l]); rr = np.concatenate([np.zeros(pre), rr])
    return l / np.abs(l).sum() * 40, rr / np.abs(rr).sum() * 40

# ---------------- instruments ----------------
def kick(v=1.):
    d = .45; t = T(d); f = 45 + 110 * np.exp(-t * 28)
    ph = 2 * np.pi * np.cumsum(f) / SR
    x = np.sin(ph) * env(d, .001, .38, 5)[:len(t)] + .3 * hp(rng('kc').standard_normal(len(t)), 3000) * np.exp(-t * 300)
    return np.tanh(x * 1.6) * v
def clap(key, v=1.):
    d = .35; t = T(d); r = rng(key); n = r.standard_normal(len(t))
    e = np.zeros(len(t))
    for k, o in enumerate([0, .011, .022]): i = int(o * SR); e[i:] += np.exp(-(t[:len(t) - i]) * (90 if k < 2 else 22))
    x = bp(n, 900, 5000) * e + .4 * np.sin(2 * np.pi * 200 * t) * np.exp(-t * 30)
    return x * v * .8
def hat(key, v=1., open_=False):
    d = .3 if open_ else .06; t = T(d); n = rng(key).standard_normal(len(t))
    return hp(n, 7000) * np.exp(-t * (14 if open_ else 70)) * v * .35
def bass(m, d, v=1.):
    f = mtof(m); t = T(d); x = saw(f, d) * .7 + np.sin(2 * np.pi * f * t) * .8
    x = lp(x, 900) * env(d, .004, d * 1.3, 2.2)
    return np.tanh(x * 1.3) * v
def pad(ms, d, cut=1800, v=1.):
    l = np.zeros(int(d * SR)); r = np.zeros(int(d * SR))
    for j, m in enumerate(ms):
        for k, det in enumerate([-.006, -.002, .003, .007]):
            x = saw(mtof(m), d, det)
            (l if k % 2 == 0 else r)[:] += x
    a = np.minimum(1, T(d) / .6) * np.minimum(1, (d - T(d)) / .5)
    return lp(l, cut) * a * v * .07, lp(r, cut) * a * v * .07
def pluck(m, d=.8, v=1., key=0, bright=.5):
    f = mtof(m); t = T(d); out = np.zeros_like(t); r = rng(('pl', m, key))
    for k in range(1, 14):
        if f * k > 12000: break
        out += np.sin(2 * np.pi * f * k * t + r.random() * 6) / k ** (1.6 - bright) * np.exp(-t * (2.5 + k * 1.8))
    att = np.minimum(1, t / .002)
    return out * att * v * .35
def bell(m, d=1.6, v=1.):
    f = mtof(m); t = T(d); I = 3.0 * np.exp(-t * 4)
    x = np.sin(2 * np.pi * f * t + I * np.sin(2 * np.pi * f * 3.5 * t)) * np.exp(-t * 2.4)
    return x * v * .35

# ---------------- music ----------------
mus = Bus(); drums = Bus(); bassb = Bus(); padb = Bus()
D, F_, A_, Bb, C_ = 62, 65, 69, 58, 60
prog = [[50, 57, 62, 65, 69], [46, 53, 58, 62, 65], [53, 60, 65, 69, 72], [48, 55, 60, 64, 67]]  # Dm Bb F C
roots = [38, 34, 41, 36]
motif = [74, 77, 81, 79, 76]

SH = round(ev['dur'] - 92, 3)  # v4: the hook got reading holds; everything after it moved by SH (a whole number of bars)
def section(t):
    if t < 10 + SH: return 'hook'
    if t < 22 + SH: return 'problem'
    if t < 41 + SH: return 'drop'
    if t < 51.5 + SH: return 'check'
    if t < 68 + SH: return 'reader'
    if t < 75 + SH: return 'fail'
    if t < 84 + SH: return 'cost'
    return 'end'
def shaker(key, v=1.):  # pencil-on-paper grain, a 16th-note texture while the product works
    d = .05; t = T(d); n = rng(key).standard_normal(len(t))
    return bp(n, 2500, 8000) * np.minimum(1, t / .006) * np.exp(-t * 90) * v * .3
walk = [0, 0, 7, 0, 12, 0, 10, 7]

nbars = int((86 + SH) / BAR) + 1
for b in range(nbars):
    t0 = b * BAR; sec = section(t0 + .01); ch = prog[b % 4]; root = roots[b % 4]
    if t0 >= 86 + SH: break
    # pads: everywhere except hook start, filter by section
    cut = {'hook': 900, 'problem': 1300, 'drop': 2400, 'check': 1100, 'reader': 3000, 'fail': 900, 'cost': 2600, 'end': 2000}[sec]
    pv = {'hook': .5, 'problem': .9, 'drop': .7, 'check': .6, 'reader': .7, 'fail': .9, 'cost': .7, 'end': .8}[sec]
    l, r = pad(ch, BAR + .4, cut, pv); padb.addst(l, r, t0)
    for k in range(8):  # eighths
        tt = t0 + k * BEAT / 2; s2 = section(tt + .01)
        if s2 in ('drop', 'reader', 'cost'):
            if k % 2 == 0: drums.add(kick(.95 if k % 4 == 0 else .7), tt)
            if k in (2, 6): drums.add(clap(('cl', b, k)), tt, .7)
            drums.add(hat(('h', b, k), .8 if k % 2 else .5, open_=(k == 7 and b % 2)), tt + (.012 if k % 2 else 0), 1, pan=.3)
            bassb.add(bass(root + walk[k], BEAT * .45, .8 if k % 2 == 0 else .6), tt)
            for q in (0, 1):  # 16ths
                drums.add(shaker(('sh', b, k, q), .9 if q else .5), tt + q * BEAT / 4, 1, pan=-.35)
            if s2 == 'reader' and k == 7 and b % 2: drums.add(kick(.6), tt + BEAT / 4)
        elif s2 == 'hook':
            if k in (0, 3, 6): drums.add(kick(.8), tt)
            if k == 4: drums.add(clap(('hc', b, k), .6), tt, .6)
            if k % 2: drums.add(hat(('hh', b, k), .5), tt, 1, pan=-.2)
            if k in (0, 3, 6): bassb.add(bass(root, BEAT * .7, .6), tt)
        elif s2 == 'problem':
            if k == 0: drums.add(kick(.75), tt)
            if k == 4 and b % 2: drums.add(clap(('pc', b, k), .45), tt, .5)
            if k == 0: bassb.add(bass(root, BAR * .9, .7), tt)
        elif s2 == 'check':
            drums.add(hat(('ch', b, k), .7), tt, 1, pan=-.4)
            if not (43.0 + SH < tt < 47.2 + SH): drums.add(shaker(('csh', b, k), .7), tt + BEAT / 4, 1, pan=.35)
            if k in (0, 3, 4) and not (43.0 + SH < tt < 47.2 + SH): drums.add(kick(.8 if k != 3 else .55), tt)
            if k in (0, 4) and not (43.0 + SH < tt < 47.2 + SH): bassb.add(bass(root, BEAT * 1.6, .6), tt)
        elif s2 == 'fail':
            if k == 0: drums.add(kick(.7), tt); bassb.add(bass(root, BAR * .9, .6), tt)
    # motif plucks
    if sec in ('hook', 'drop', 'reader', 'cost') and b % 2 == 0:
        for j, m in enumerate(motif):
            tt = t0 + j * BEAT * (.5 if sec != 'hook' else .75)
            mus.add(pluck(m - (12 if sec == 'hook' else 0) + (0 if b % 4 == 0 else -2 if j == 3 else 0), .9, .6, key=(b, j), bright=.6), tt, .9, pan=(j - 2) * .25)
# ending: rising figure and resolved chord on the logo hit at 86.0
for j, m in enumerate([62, 65, 69, 72, 74, 77]):
    mus.add(pluck(m, 1.2, .7, key=('end', j)), 84.5 + SH + j * .25, .9, pan=(j - 2.5) * .2)
fin = [41, 53, 60, 65, 69, 72, 79]  # F add9 spread
l, r = pad(fin, 12, 2600, 1.3); padb.addst(l, r, 86.0 + SH)
bassb.add(bass(29, 4, 1.), 86.0 + SH); drums.add(kick(1.2), 86.0 + SH)

# sidechain pads + bass to kicks (rough: envelope from drum low band)
low = lp(drums.L + drums.R, 150); envk = np.abs(low); envk = lp(envk, 12); envk = envk / (envk.max() + 1e-9)
duck = 1 - .45 * envk
music_L = (padb.L * duck + bassb.L * (1 - .3 * envk) + drums.L + mus.L)
music_R = (padb.R * duck + bassb.R * (1 - .3 * envk) + drums.R + mus.R)
# reverb send on pads+plucks
irl, irr = ir(2.4, 1)
sendL = fftconvolve(hp(padb.L * .6 + mus.L, 250), irl)[:N]; sendR = fftconvolve(hp(padb.R * .6 + mus.R, 250), irr)[:N]
music_L += sendL * .35; music_R += sendR * .35
# section automation: near-silence moments
gain = np.ones(N); tt = np.arange(N) / SR
def dip(a, b, g, fade=.08):
    m = (tt > a) & (tt < b); gain[m] = np.minimum(gain[m], g)
dip(43.3 + SH, 44.4 + SH, .25)     # shatter: music drops away
dip(21.9 + SH, 22.0 + SH, .2)      # breath before the drop
dip(9.95 + SH, 10.2 + SH, .35)     # dive breath
gain = lp(gain, 20)
music_L *= gain; music_R *= gain

# ---------------- SFX ----------------
fx = Bus()
def noise(key, d): return rng(key).standard_normal(int(d * SR))
def var(key, a=.06): return 1 + (rng(key).random() - .5) * 2 * a
def whoosh(key, d=.5, lo=300, hi=3000):
    t = T(d); n = noise(key, d); p = np.sin(np.pi * np.clip(t / d, 0, 1)) ** 2
    # sweep band
    out = np.zeros_like(n); segs = 12
    for i in range(segs):
        a, b = int(i * len(n) / segs), int((i + 1) * len(n) / segs); f = lo + (hi - lo) * (i / segs)
        out[a:b] = bp(n, f * .7, f * 1.4)[a:b]
    return out * p * .6
def pop(key, f0=900, f1=220, d=.12, v=1.):
    t = T(d); f = f1 + (f0 - f1) * np.exp(-t * 40); ph = 2 * np.pi * np.cumsum(f) / SR
    return (np.sin(ph) * np.exp(-t * 30) + .3 * hp(noise(key, d), 2000) * np.exp(-t * 400)) * v * .5
def click(key, v=1.):
    d = .06; t = T(d); return (bp(noise(key, d), 2500, 5000) * np.exp(-t * 300) + .5 * np.sin(2 * np.pi * 120 * t) * np.exp(-t * 60)) * v * .6
def paper(key, d=.25, v=1.):
    t = T(d); n = noise(key, d); m = 1 + .8 * np.sin(2 * np.pi * 37 * t + rng(key).random() * 6)
    return bp(n, 1200, 7000) * m * np.exp(-t * 14 / d * .3) * v * .45
def thump(key, v=1., f=70):
    d = .35; t = T(d); fr = f + 60 * np.exp(-t * 30); return np.sin(2 * np.pi * np.cumsum(fr) / SR) * np.exp(-t * 9) * v
def tick(key, f=2000, v=1.):
    d = .04; t = T(d); return np.sin(2 * np.pi * f * t) * np.exp(-t * 120) * v * .4
def swell(d=1., f=600):
    t = T(d); x = saw(mtof(74), d) * .3 + saw(mtof(81), d, .004) * .3
    x = lp(x, 400) * 0 + bp(x, 200, f) ; return x * (t / d) ** 2 * .5
def riser(key, d=1.):
    t = T(d); n = noise(key, d); out = np.zeros_like(n); segs = 16
    for i in range(segs):
        a, b = int(i * len(n) / segs), int((i + 1) * len(n) / segs); f = 400 * (12 ** (i / segs))
        out[a:b] = bp(n, f * .8, f * 1.25)[a:b]
    return out * (t / d) ** 2.2 * .7
def pen(key, v=1.):  # nib touching paper: a dry, short tick with a little wooden body
    d = .05; t = T(d); n = noise(key, d)
    return (bp(n, 2200, 7000) * np.exp(-t * 260) * .8 + np.sin(2 * np.pi * 950 * var(key, .1) * t) * np.exp(-t * 140) * .35) * v * .7
def ink(ms=(41, 48, 53, 57), d=1.8, v=1., key='ink'):  # ink bloom: warm low chord that swells in and soaks away, no bell partials
    t = T(d); x = np.zeros_like(t)
    for j, m in enumerate(ms): x += np.sin(2 * np.pi * mtof(m) * t + .4 * np.sin(2 * np.pi * mtof(m) * .5 * t)) / (1 + j * .5)
    a = np.minimum(1, t / .07) * np.exp(-t * 2.2 / d * 1.8)
    bleed = lp(noise(key, d), 500) * np.minimum(1, t / .15) * np.exp(-t * 3) * .5
    return lp(x * a + bleed, 1400) * v * .45
def page(key, d=.5):  # a sheet lifting: airy paper flutter
    t = T(d); n = noise(key, d); fl = 1 + .7 * np.sin(2 * np.pi * (14 + 10 * t / d) * t + rng(key).random() * 6)
    return bp(n, 700, 6000) * fl * np.sin(np.pi * np.clip(t / d, 0, 1)) ** 1.5 * .35
def chime(m=81, v=1.):
    return S(bell(m, 1.4, v), bell(m + 7, 1.2, v * .6), bell(m + 12, 1.0, v * .3))
def glitch(key, d=.35):
    n = noise(key, d); step = 48 * 12; x = np.repeat(n[::step], step)[:len(n)]
    x = np.round(x * 3) / 3; t = T(d); return x * (np.sin(2 * np.pi * 9 * t) > 0) * .25

for i, e in enumerate(ev['events']):
    t, k, pan = e['t'], e['kind'], e['pan']; key = (k, i); v = var(key)
    if k == 'hit_big': fx.add(S(thump(key, 1.2, 50), 0.6 * paper(key, .4)), t, 1.0, pan)
    elif k == 'smear': fx.add(whoosh(key, .6, 2000, 300), t, .5, pan)
    elif k == 'paper_slam': fx.add(S(paper(key, .35), .7 * thump(key, .7)), t, .8, pan)
    elif k == 'print_run': fx.add(np.concatenate([tick((key, j), 1800 + 300 * j * v, .8) for j in range(1)]), t, .0, pan); [fx.add(tick((key, j), 1500 + 90 * j), t + j * .05, .5, pan + j * .04) for j in range(18)]
    elif k in ('word', 'word_low'): fx.add(S(pen(key, 1. if k == 'word' else .8), .35 * pop(key, 380 * v if k == 'word' else 260 * v, 140, .12, .9)), t, .55, pan)
    elif k == 'stamp': fx.add(S(thump(key, .8, 90), paper(key, .12)), t, .6, pan)
    elif k in ('stamp_big', 'stamp_fail'): fx.add(S(thump(key, 1.1, 55), paper(key, .2, 1.2), (glitch(key, .25) if k == 'stamp_fail' else np.zeros(10))), t, .85, pan)
    elif k == 'thaw_swell': fx.add(swell(.4, 1600), t - .1, .9, pan); fx.add(whoosh(key, .7, 400, 2500), t, .35, pan)
    elif k == 'hit': fx.add(S(thump(key, 1., 60), .4 * hat(key, 1, True)), t, .8, pan)
    elif k in ('refreeze_ticks', 'pops'):
        n = e.get('n', 8); d = e.get('dur', .5)
        for j in range(n):
            f = mtof([74, 77, 81, 84, 86][j % 5] + 12 * (j // 5 % 2)) if k == 'refreeze_ticks' else 900 + 60 * j
            fx.add(S(pen((key, j), .5), pop((key, j, 1), f * .5, f * .35, .08, .5)) if k == 'refreeze_ticks' else pop((key, j), f, 300, .08, .6), t + j * d / n, .5, pan - .5 + j / n)
    elif k == 'chime_ok': fx.add(pen(key, 1.1), t, .8, pan); fx.add(ink((50, 57, 62, 65), 1.6, 1., key), t + .03, .8, pan)
    elif k == 'slide_grow': fx.add(whoosh(key, .5, 300, 1500), t, .4, pan)
    elif k == 'grab': fx.add(click(key, 1.), t, .8, pan)
    elif k == 'drag':
        d = e.get('dur', 1.); tt_ = T(d); n = bp(noise(key, d), 300, 1200) * (.4 + .3 * np.sin(2 * np.pi * 7 * tt_)); fx.add(n * np.sin(np.pi * tt_ / d), t, .35, pan)
    elif k == 'release': fx.add(click(key, .7), t, .6, pan)
    elif k == 'dive': fx.add(riser(key, e.get('dur', 1)), t, .55, 0); fx.add(thump(key, 1.1, 45), t + e.get('dur', 1), .8, 0)
    elif k in ('whoosh_in', 'whoosh'): fx.add(S(.5 * whoosh(key, e.get('dur', .4)), page(key, e.get('dur', .4) + .1)), t, .5, pan)
    elif k == 'tick_soft': fx.add(pen(key, .7), t, .5, pan)
    elif k == 'plate': fx.add(S(pop(key, 500, 120, .2, 1.), paper(key, .1)), t, .7, pan)
    elif k == 'paper_slide': fx.add(paper(key, .45, .9), t, .7, pan)
    elif k == 'scribble':
        d = e.get('dur', .8)
        for j in range(int(d * 14)): fx.add(paper((key, j), .06, .8), t + j / 14 + rng((key, j)).random() * .02, .5, pan)
    elif k == 'glitch': fx.add(glitch(key), t, .8, pan)
    elif k == 'riser': fx.add(riser(key, e.get('dur', 1)), t, .6, 0)
    elif k == 'drop': fx.add(S(thump(key, 1.2, 45), whoosh(key, .3, 3000, 500) * .5), t, .8, 0)
    elif k in ('stage', 'stage_low'): fx.add(S(thump(key, .8, 80 if k == 'stage' else 55), pop(key, 600, 200, .1, .5)), t, .65, pan)
    elif k == 'chip': fx.add(pop(key, 1200, 600, .07, .7), t, .45, pan)
    elif k == 'type_run':
        n = e.get('n', 8); d = e.get('dur', .6)
        for j in range(n): fx.add(click((key, j), .35 + .2 * rng((key, j)).random()), t + j * d / n + rng((key, j, 1)).random() * .02, .45, pan)
    elif k == 'draw':
        d = e.get('dur', .6); tt_ = T(d); fx.add(bp(noise(key, d), 2500, 6000) * .5 * np.sin(np.pi * tt_ / d), t, .45, pan)
    elif k == 'shatter':
        for j in range(16): fx.add(pop((key, j), 2500 + 1500 * rng((key, j)).random(), 1500, .05, .6), t + j * .025, .45, pan - .6 + j * .08)
        fx.add(glitch(key, .4), t, .6, pan)
    elif k == 'needle':
        d = e.get('dur', .8); tt_ = T(d); f = 1500 - 900 * (tt_ / d); fx.add(np.sin(2 * np.pi * np.cumsum(f) / SR) * .12 * (1 - tt_ / d), t, .6, pan)
    elif k == 'counter':
        d = e.get('dur', 1.)
        for j in range(18):
            u = j / 18; fx.add(tick((key, j), 1400 + 600 * u, .7), t + d * (1 - (1 - u) ** 2), .5, pan)
    elif k == 'logo_hit':
        fx.add(thump(key, 1.4, 42), t, 1.0, 0); fx.add(pen(key, 1.3), t, .9, 0); fx.add(ink((41, 48, 53, 57, 60), 3.5, 1.3, key), t + .04, .9, 0); fx.add(whoosh(key, .4, 4000, 800), t - .05, .4, 0)

# fx reverb tail
irl2, irr2 = ir(1.2, 2, 6000)
fxL = fx.L + fftconvolve(hp(fx.L, 300), irl2)[:N] * .22; fxR = fx.R + fftconvolve(hp(fx.R, 300), irr2)[:N] * .22
# duck music under fx
fe = lp(np.abs(fx.L) + np.abs(fx.R), 8); fe = fe / (fe.max() + 1e-9)
mdk = 1 - .35 * np.clip(fe * 3, 0, 1)
L = music_L * mdk * .55 + fxL * .9; R = music_R * mdk * .55 + fxR * .9
L = hp(L, 28); R = hp(R, 28)
# end fade at the very end of the tail
end = ev['dur']; fade = np.clip((end + 1.2 - tt) / 1.2, 0, 1); L *= fade; R *= fade
L = L[:int(end * SR)]; R = R[:int(end * SR)]
pk = max(np.abs(L).max(), np.abs(R).max()); L = np.tanh(L / pk * 1.2) * .8; R = np.tanh(R / pk * 1.2) * .8
wavfile.write(os.path.join(AUD, 'mix_raw.wav'), SR, (np.stack([L, R], 1) * 32767).astype(np.int16))
print('ok', len(L) / SR)
