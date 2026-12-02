# Draws the README pictures: banner.svg, pipeline.svg and the stack chips, with every letter
# converted to outlines from the product font (GitHub shows SVG through <img>, so web fonts never load),
# and the screenshot crops from the real product captures in video/footage/.
# usage (from Everyday/): python docs/readme/make.py      needs fonttools, brotli, Pillow
import os, re
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'docs', 'readme')
FONT = os.path.join(ROOT, 'web', 'fonts', 'InstrumentSans-latin.woff2')

# palette from .vibemachina/DESIGN.md (light theme)
INK, INK2, PAPER, SURFACE, SUNK, RULE = '#17231C', '#4A5A50', '#F1F3EC', '#FBFCF8', '#E4EADF', '#D3DBCE'
BRAND, TINT, MISS, WARN, WARNT, OK, OK2 = '#0E6B4E', '#D3EBDD', '#D9412B', '#8A5A0B', '#F8EBCF', '#2F8F66', '#3A9C71'

_fonts = {}
def face(wght):
    if wght not in _fonts:
        f = TTFont(FONT)
        _fonts[wght] = instantiateVariableFont(f, {'wght': wght, 'wdth': 100})
    return _fonts[wght]

def width(s, size, wght=500):
    f = face(wght); cmap = f.getBestCmap(); hm = f['hmtx']; upm = f['head'].unitsPerEm
    return sum(hm[cmap.get(ord(c), cmap[ord('?')])][0] for c in s) * size / upm

GLYPHS = {}  # (wght, glyph name) -> (id, path in font units); emptied by save()
def glyph(wght, g):
    key = (wght, g)
    if key not in GLYPHS:
        f = face(wght); pen = SVGPathPen(f.getGlyphSet(), ntos=lambda v: str(round(v)))
        f.getGlyphSet()[g].draw(pen)
        GLYPHS[key] = (f'g{wght}{len(GLYPHS)}', pen.getCommands())
    return GLYPHS[key]

def text(s, x, y, size, wght=500, fill=INK, anchor='start'):
    """outlined text built from glyphs defined once per file; y is the baseline"""
    f = face(wght); cmap = f.getBestCmap(); hm = f['hmtx']; k = size / f['head'].unitsPerEm
    if anchor == 'middle': x -= width(s, size, wght) / 2
    if anchor == 'end': x -= width(s, size, wght)
    uses, adv = [], 0
    for c in s:
        g = cmap.get(ord(c), cmap[ord('?')])
        gid, d = glyph(wght, g)
        if d: uses.append(f'<use href="#{gid}" x="{adv}"/>')
        adv += hm[g][0]
    return f'<g fill="{fill}" transform="translate({x:.1f} {y:.1f}) scale({k:.5f} {-k:.5f})">{"".join(uses)}</g>'

def wrap(s, maxw, size, wght=500):
    out, cur = [], ''
    for w in s.split(' '):
        t = (cur + ' ' + w).strip()
        if width(t, size, wght) > maxw and cur: out.append(cur); cur = w
        else: cur = t
    if cur: out.append(cur)
    return out

def logo_inner():
    svg = open(os.path.join(ROOT, 'web', 'assets', 'logo.svg'), encoding='utf8').read()
    return re.search(r'<svg[^>]*>(.*)</svg>', svg, re.S).group(1)

def save(name, body, w, h, alt):
    defs = ''.join(f'<path id="{i}" d="{d}"/>' for i, d in GLYPHS.values() if d)
    GLYPHS.clear()
    open(os.path.join(OUT, name), 'w', encoding='utf8').write(
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}" role="img" aria-label="{alt}"><defs>{defs}</defs>{body}</svg>\n')

# ---------------- banner ----------------
def banner():
    W, H = 1200, 300
    b = [f'<rect x="4" y="4" width="{W-8}" height="{H-8}" rx="28" fill="#FFFFFF" stroke="{INK}" stroke-width="6"/>']
    k = 0.135  # logo units -> px
    b.append(f'<g transform="translate(64 {150 + 300*k}) scale({k})">{logo_inner()}</g>')
    for i, l in enumerate(['Turn the spreadsheet your prices depend on', 'into a form for your team, proved to match it']):
        b.append(text(l, 66, 226 + i * 34, 26, 500, INK2))
    # the product's object: a small proof field, every input one cell, with the selection frame on one cell
    x0, y0, c, g, cols, rows = 790, 46, 26, 6, 12, 5
    b.append(f'<rect x="{x0-14}" y="{y0-14}" width="{cols*(c+g)-g+28}" height="{rows*(c+g)-g+28}" rx="14" fill="{SUNK}"/>')
    for j in range(rows):
        for i in range(cols):
            col = OK if (i * 7 + j * 3) % 5 else OK2
            if i + j > 13: col = TINT
            b.append(f'<rect x="{x0+i*(c+g)}" y="{y0+j*(c+g)}" width="{c}" height="{c}" rx="4" fill="{col}"/>')
    sx, sy = x0 + 8 * (c + g), y0 + 3 * (c + g)
    b.append(f'<rect x="{sx-4}" y="{sy-4}" width="{c+8}" height="{c+8}" rx="5" fill="none" stroke="{INK}" stroke-width="4"/>')
    b.append(f'<rect x="{sx+c-1}" y="{sy+c-1}" width="9" height="9" fill="{INK}" stroke="#FFFFFF" stroke-width="2"/>')
    b.append(text('10,000 of 10,000 inputs match', x0 - 14, y0 + rows * (c + g) + 46, 22, 600, BRAND))
    save('banner.svg', ''.join(b), W, H, 'Tieout: turn the spreadsheet your prices depend on into a form for your team, proved to match it')

# ---------------- pipeline diagram ----------------
def box(x, y, w, h, title, lines, fill=SURFACE, stroke=INK, dash=False, tcol=INK, lcol=INK2, note=None, ts=21, ls=17):
    d = ' stroke-dasharray="8 6"' if dash else ''
    out = [f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="14" fill="{fill}" stroke="{stroke}" stroke-width="2.5"{d}/>']
    out.append(text(title, x + 18, y + 34, ts, 700, tcol))
    yy = y + 34 + ls + 9
    for l in lines:
        for ll in wrap(l, w - 36, ls):
            out.append(text(ll, x + 18, yy, ls, 500, lcol)); yy += ls + 6
    if note:
        for ll in wrap(note, w - 36, ls - 1):
            out.append(text(ll, x + 18, yy + 4, ls - 1, 600, WARN)); yy += ls + 5
    return ''.join(out)

def arrow(x1, y1, x2, y2, col=INK, both=False):
    out = [f'<line x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}" stroke="{col}" stroke-width="2.5"/>']
    import math
    def head(xa, ya, xb, yb):
        a = math.atan2(yb - ya, xb - xa); L = 13
        p1 = (xb - L * math.cos(a - 0.45), yb - L * math.sin(a - 0.45)); p2 = (xb - L * math.cos(a + 0.45), yb - L * math.sin(a + 0.45))
        return f'<path fill="{col}" d="M{xb:.1f} {yb:.1f}L{p1[0]:.1f} {p1[1]:.1f}L{p2[0]:.1f} {p2[1]:.1f}Z"/>'
    out.append(head(x1, y1, x2, y2))
    if both: out.append(head(x2, y2, x1, y1))
    return ''.join(out)

def label(s, x, y, anchor='middle', size=16):
    w = width(s, size, 600)
    xx = x - w / 2 if anchor == 'middle' else x
    return f'<rect x="{xx-6:.1f}" y="{y-size-2}" width="{w+12:.1f}" height="{size+10}" rx="5" fill="#FFFFFF"/>' + text(s, xx, y + 1, size, 600, BRAND)

def pipeline():
    W, H = 1000, 1210
    p = [f'<rect x="3" y="3" width="{W-6}" height="{H-6}" rx="24" fill="#FFFFFF" stroke="{INK}" stroke-width="5"/>']
    p.append(text('How VibeMachina runs a product', 40, 60, 30, 700))
    p.append(text('and how I work with it without stopping the agents', 40, 94, 20, 500, INK2))
    # row A: me, dashboard, project memory
    yA, hA = 130, 150
    p.append(box(40, yA, 253, hA, 'Me', ['Choose the idea, the angle and the scope', 'Review what agents bring back'], fill=WARNT, stroke=WARN))
    p.append(box(373, yA, 254, hA, 'Dashboard', ['Every session on one page, live: stage, agents, decisions, deadline']))
    p.append(box(707, yA, 253, hA, '.vibemachina/ files', ['BRIEF, PROJECT, DESIGN, PLAN, STATE, TESTING', 'memory written by agents for agents']))
    p.append(arrow(293, yA + 75, 373, yA + 75))
    p.append(arrow(627, yA + 75, 707, yA + 75, both=True))
    p.append(label('findings', 333, yA + 58, size=14))
    p.append(label('live', 667, yA + 58, size=14))
    # row B: MAIN
    yB, hB = 340, 120
    p.append(box(40, yB, 920, hB, 'MAIN session, one per product', ['Owns the product and the final say. Starts the leads and builders, reads findings from TESTING and gives each one an owner, looks at the result as a stranger.'], fill=TINT, stroke=BRAND))
    p.append(arrow(180, yA + hA, 180, yB))
    p.append(label('brief, decisions', 180, yB - 18))
    p.append(arrow(820, yA + hA, 820, yB, both=True))
    p.append(label('decisions, recovery', 820, yB - 18))
    p.append(label('the dashboard never interrupts MAIN', 500, yB - 18))
    # row C: the pipeline in two rows
    yC = 520
    p.append(text('The pipeline', 40, yC + 4, 22, 700))
    p.append(arrow(500, yB + hB, 500, yC + 26))
    p.append(label('runs', 500, yC - 10))
    w, h, gx = 215, 205, 20
    steps = [
        ('1 Brief', ['Request saved word for word', 'Ask once, only what cannot be decided']),
        ('2 Idea', ['Found in demand that already exists', 'Facts checked against sources']),
        ('3 Leads', ['Design lead: brand, DESIGN.md, the kit', 'Tech lead: contracts, riskiest probe']),
        ('4 Plan', ['Stage files: owner and paths of every part, checked by check-plan']),
        ('5 Builders', ['In parallel, one set of files each, on the kit and the contracts']),
        ('6 Look and fix', ['Real data and screenshots; findings go to the owner; rebuild the weakest part']),
        ('7 Deliver', ['README, film by vibevideo, a checkpoint commit every 15 to 20 minutes']),
    ]
    notes = {3: 'Today: one page of contracts, no stage files, no approval pause'}
    for i, (t, ls_) in enumerate(steps):
        r, c = divmod(i, 4)
        x = 40 + c * (w + gx); y = yC + 30 + r * (h + 40)
        p.append(box(x, y, w, h, t, ls_, note=notes.get(i)))
        if c < 3 and i < 6: p.append(arrow(x + w, y + 60, x + w + gx, y + 60))
    # wrap from 4 to 5
    y1 = yC + 30 + h; y2 = yC + 30 + h + 40
    p.append(f'<path d="M{40+3*(w+gx)+w/2} {y1} V{y1+20} H{40+w/2} V{y2-2}" fill="none" stroke="{INK}" stroke-width="2.5"/>')
    p.append(arrow(40 + w / 2, y2 - 14, 40 + w / 2, y2))
    # the skill box in the free slot
    x = 40 + 3 * (w + gx); y = yC + 30 + h + 40
    p.append(box(x, y, w, h, 'The skill', ['Rules read in full: anti-slop, taste, ux, motion, copy', 'Scripts: init, dashboard, checkpoint, feedback'], fill=SUNK, dash=True))
    # bottom band: headless runs
    yD = yC + 30 + 2 * h + 40 + 36
    p.append(box(40, yD, 920, 136, 'Long tasks run headless', ['Separate Claude Code runs (claude -p) with a task file, the shared CONTEXT.md and a hard spending limit per task (--max-budget-usd), so MAIN keeps its context for decisions. Today: the design rework, the film, the first README draft.'], fill=SURFACE, dash=True))
    save('pipeline.svg', ''.join(p), W, H, 'VibeMachina pipeline: me, the live dashboard and the project memory files above the MAIN session; MAIN runs seven steps: brief, idea, leads, plan, builders, look and fix, deliver; long tasks run headless with a spending limit')

# ---------------- chips ----------------
def chips():
    items = [('Node.js 20+, no database', 'chip-node.svg'), ('Claude Sonnet 5.5', 'chip-claude.svg'), ('HyperFormula 3.5', 'chip-hf.svg'),
             ('SheetJS 0.20.3', 'chip-sheetjs.svg'), ('Saved runs open without a key', 'chip-nokey.svg')]
    for s, fn in items:
        size, padx, hgt = 15, 13, 30
        w = width(s, size, 600) + 2 * padx
        body = f'<rect x="1" y="1" width="{w-2:.1f}" height="{hgt-2}" rx="7" fill="{TINT}" stroke="{BRAND}" stroke-width="1.5"/>' + text(s, padx, hgt / 2 + size * 0.36, size, 600, '#0B5A42')
        save(fn, body, round(w), hgt, s)

# ---------------- screenshots from the real product captures ----------------
def shots():
    from PIL import Image
    F = os.path.join(ROOT, 'video', 'footage')
    crops = [('home.png', (96, 0, 1824, 1080), 'shot-home.jpg'), ('report.png', (300, 64, 1620, 889), 'shot-report.jpg'),
             ('report.png', (330, 1000, 1250, 1800), 'shot-issue.jpg'), ('form4.png', (440, 64, 1490, 977), 'shot-form.jpg'),
             ('versions.png', (330, 90, 1290, 925), 'shot-versions.jpg')]
    for src, box_, dst in crops:
        im = Image.open(os.path.join(F, src)).convert('RGB').crop(box_)
        if im.width > 1100: im = im.resize((1100, round(im.height * 1100 / im.width)), Image.LANCZOS)
        im.save(os.path.join(OUT, dst), quality=84, optimize=True)

if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    banner(); pipeline(); chips(); shots()
    print('written to', OUT)
