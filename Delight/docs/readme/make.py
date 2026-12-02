# Draws the README pictures: banner.svg, pipeline.svg and the stack chips. Every letter is converted
# to outlines from the product's own fonts (GitHub shows SVG through <img>, where web fonts never load).
# usage (from Delight/): python docs/readme/make.py      needs fonttools and brotli
import os, math
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from fontTools.pens.svgPathPen import SVGPathPen

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'docs', 'readme')
SANS = os.path.join(ROOT, 'web', 'fonts', 'schibsted-grotesk', 'schibsted-grotesk-latin-wght-normal.woff2')
SERIF_I = os.path.join(ROOT, 'web', 'fonts', 'source-serif-4', 'source-serif-4-latin-opsz-italic.woff2')

# light theme tokens from .vibemachina/DESIGN.md
PAPER, SHEET, INSET, INK, INK2, INK3 = '#f6f2ea', '#fdfbf6', '#ece6da', '#18202c', '#454e5c', '#5f6774'
RULE, RULE2, GRID, PINK, LIVE, WASH = '#d9d1c2', '#bfb5a3', '#e6dfd1', '#2a2f38', '#0b6e80', '#d7ebeb'
PART, PARTW = '#8a5600', '#f3e3c4'

_faces = {}
def face(fam, wght):
    key = (fam, wght)
    if key not in _faces:
        f = TTFont(SANS if fam == 'G' else SERIF_I)
        axes = {a.axisTag for a in f['fvar'].axes}
        loc = {'wght': wght}
        if 'opsz' in axes: loc['opsz'] = 20
        _faces[key] = instantiateVariableFont(f, loc)
    return _faces[key]

def width(s, size, wght=500, fam='G'):
    f = face(fam, wght); cmap = f.getBestCmap(); hm = f['hmtx']; upm = f['head'].unitsPerEm
    return sum(hm[cmap.get(ord(c), cmap[ord('?')])][0] for c in s) * size / upm

GLYPHS = {}
def glyph(fam, wght, g):
    key = (fam, wght, g)
    if key not in GLYPHS:
        f = face(fam, wght); pen = SVGPathPen(f.getGlyphSet(), ntos=lambda v: str(round(v)))
        f.getGlyphSet()[g].draw(pen)
        GLYPHS[key] = (f'g{len(GLYPHS)}', pen.getCommands())
    return GLYPHS[key]

def text(s, x, y, size, wght=500, fill=INK, anchor='start', fam='G'):
    """outlined text; y is the baseline"""
    f = face(fam, wght); cmap = f.getBestCmap(); hm = f['hmtx']; k = size / f['head'].unitsPerEm
    if anchor == 'middle': x -= width(s, size, wght, fam) / 2
    if anchor == 'end': x -= width(s, size, wght, fam)
    uses, adv = [], 0
    for c in s:
        g = cmap.get(ord(c), cmap[ord('?')])
        gid, d = glyph(fam, wght, g)
        if d: uses.append(f'<use href="#{gid}" x="{adv}"/>')
        adv += hm[g][0]
    return f'<g fill="{fill}" transform="translate({x:.1f} {y:.1f}) scale({k:.5f} {-k:.5f})">{"".join(uses)}</g>'

def wrap(s, maxw, size, wght=500, fam='G'):
    out, cur = [], ''
    for w in s.split(' '):
        t = (cur + ' ' + w).strip()
        if width(t, size, wght, fam) > maxw and cur: out.append(cur); cur = w
        else: cur = t
    if cur: out.append(cur)
    return out

def para(s, x, y, maxw, size, lh, wght=450, fill=INK2, fam='G'):
    lines = wrap(s, maxw, size, wght, fam)
    return ''.join(text(l, x, y + i * lh, size, wght, fill, fam=fam) for i, l in enumerate(lines)), len(lines)

def save(name, body, w, h, alt):
    defs = ''.join(f'<path id="{i}" d="{d}"/>' for i, d in GLYPHS.values() if d)
    GLYPHS.clear()
    open(os.path.join(OUT, name), 'w', encoding='utf8').write(
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}" role="img" aria-label="{alt}"><defs>{defs}</defs>{body}</svg>\n')

def mark(x, y, s):
    """the Thaw mark (web/js/brand/marks.js), 32-unit box scaled by s"""
    return (f'<g transform="translate({x} {y}) scale({s})" fill="none" stroke-linecap="round">'
            f'<circle cx="4.5" cy="24" r="2.1" stroke="{INK}" stroke-width="1.6"/>'
            f'<circle cx="10.5" cy="15.5" r="2.1" stroke="{INK}" stroke-width="1.6"/>'
            f'<path d="M12.4 13.2C15.2 9 18 6.6 21 7.4c3.4 1 4.4 6.5 6.6 12.6" stroke="{LIVE}" stroke-width="3.2"/>'
            f'<path d="M27.6 20c.6 1.7 1.3 3.2 2 4.4" stroke="{LIVE}" stroke-width="3.2" opacity=".55"/></g>')

# ---------------- banner ----------------
def banner():
    W, H = 1200, 320
    b = [f'<rect x="4" y="4" width="{W-8}" height="{H-8}" rx="28" fill="#ffffff" stroke="{INK}" stroke-width="6"/>']
    b.append(mark(58, 52, 4.6))
    b.append(text('Thaw', 220, 168, 112, 800))
    b.append(text('arXiv figures you can move,', 64, 236, 30, 500, INK2))
    b.append(text('checked against the printed ones', 64, 274, 30, 500, INK2))
    # the product's object: printed points, a live curve through them, and a slider that moved it off the paper
    x0, y0, w, h = 700, 48, 440, 196
    b.append(f'<rect x="{x0}" y="{y0}" width="{w}" height="{h}" rx="6" fill="{SHEET}" stroke="{RULE}" stroke-width="2"/>')
    for i in range(1, 4):
        yy = y0 + h * i / 4; b.append(f'<path d="M{x0+20} {yy:.1f}H{x0+w-20}" stroke="{GRID}" stroke-width="1.5"/>')
    b.append(f'<path d="M{x0+20} {y0+20}V{y0+h-20}H{x0+w-20}" stroke="{INK3}" stroke-width="2" fill="none"/>')
    def curve(beta, n=60):
        pts = []
        for i in range(n + 1):
            t = i / n; v = math.exp(-((t - .38) / (.15 / beta)) ** 2)
            pts.append((x0 + 24 + t * (w - 48), y0 + h - 24 - v * (h - 60)))
        return pts
    paper = curve(1.0); moved = curve(1.55)
    d = lambda pts: 'M' + ' L'.join(f'{px:.1f} {py:.1f}' for px, py in pts)
    b.append(f'<path d="{d(paper)}" stroke="{LIVE}" stroke-width="2" opacity=".28" fill="none"/>')
    b.append(f'<path d="{d(moved)}" stroke="{LIVE}" stroke-width="4" stroke-linecap="round" fill="none"/>')
    for i in range(2, 60, 5):
        px, py = paper[i]; b.append(f'<circle cx="{px:.1f}" cy="{py:.1f}" r="5" fill="{SHEET}" stroke="{PINK}" stroke-width="2.2"/>')
    sx, sy, sw = x0 + 30, y0 + h + 40, w - 60
    b.append(f'<rect x="{sx}" y="{sy-4}" width="{sw}" height="8" rx="4" fill="{INSET}"/>')
    b.append(f'<rect x="{sx}" y="{sy-4}" width="{sw*.62:.0f}" height="8" rx="4" fill="{LIVE}"/>')
    b.append(f'<path d="M{sx+sw*.4:.1f} {sy+10}v10" stroke="{PINK}" stroke-width="2.4"/>')
    b.append(f'<circle cx="{sx+sw*.62:.1f}" cy="{sy}" r="14" fill="#ffffff" stroke="{LIVE}" stroke-width="4"/>')
    save('banner.svg', ''.join(b), W, H, 'Thaw: arXiv figures you can move, checked against the printed ones. Beside the name, a figure: open circles read off the printed figure, a faint curve through them, and a strong teal curve that a slider has moved away from the paper.')

# ---------------- chips ----------------
def chips():
    items = [('chip-node.svg', 'Node.js 22.9+, no build step'), ('chip-models.svg', 'Claude Sonnet 5.5 and Haiku 5.5'),
             ('chip-pdfjs.svg', 'PDF.js 6.5'), ('chip-nokey.svg', 'Saved articles open without a key'), ('chip-sandbox.svg', 'Model code runs in a sandbox')]
    for f, s in items:
        size, hh, px = 15, 30, 14
        w = width(s, size, 600) + px * 2
        body = (f'<rect x="1" y="1" width="{w-2:.1f}" height="{hh-2}" rx="{(hh-2)/2}" fill="{SHEET}" stroke="{RULE2}" stroke-width="1.5"/>'
                + text(s, px, 20, size, 600, INK))
        save(f, body, round(w), hh, s)

# ---------------- pipeline ----------------
def box(x, y, w, h, title, body, *, fill=SHEET, stroke=INK, dash=False, num=None, tsize=22, bsize=17, accent=None):
    dasharr = ' stroke-dasharray="8 6"' if dash else ''
    s = [f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="14" fill="{fill}" stroke="{stroke}" stroke-width="2.5"{dasharr}/>']
    tx = x + 20
    if num is not None:
        s.append(f'<circle cx="{x+30}" cy="{y+32}" r="15" fill="{accent or LIVE}"/>')
        s.append(text(str(num), x + 30, y + 38.5, 17, 700, '#ffffff', 'middle'))
        tx = x + 54
    tl = wrap(title, w - (tx - x) - 16, tsize, 700)
    for i, l in enumerate(tl): s.append(text(l, tx, y + 39 + i * (tsize + 4), tsize, 700, INK))
    p, _ = para(body, x + 20, y + 39 + len(tl) * (tsize + 4) + 12, w - 40, bsize, bsize + 6)
    s.append(p)
    return ''.join(s)

def arrow(x1, y1, x2, y2, color=INK3, label=None, lx=None, ly=None, anchor='start'):
    ang = math.atan2(y2 - y1, x2 - x1); a = 11
    hx1, hy1 = x2 - a * math.cos(ang - .45), y2 - a * math.sin(ang - .45)
    hx2, hy2 = x2 - a * math.cos(ang + .45), y2 - a * math.sin(ang + .45)
    s = f'<path d="M{x1} {y1}L{x2} {y2}" stroke="{color}" stroke-width="2.5"/><path d="M{hx1:.1f} {hy1:.1f}L{x2} {y2}L{hx2:.1f} {hy2:.1f}" stroke="{color}" stroke-width="2.5" fill="none" stroke-linejoin="round"/>'
    if label: s += text(label, lx, ly, 15, 600, INK3, anchor)
    return s

def pipeline():
    W = 1000
    s = []
    s.append(text('VibeMachina: how one product is made', 40, 62, 28, 800))
    s.append(text('A skill for Claude Code: written rules, small scripts and a project memory', 40, 94, 18, 500, INK2))
    # row A: me, dashboard, memory
    ya, ha = 124, 186
    s.append(box(40, ya, 256, ha, 'Me', 'I give the case and the deadline, decide the product, the angle and what to cut, and test what comes back.', fill=PAPER))
    s.append(box(372, ya, 256, ha, 'Live dashboard', 'Every session of the repository on one page: what it does now, next steps, agents, stages, deadline.', fill=WASH, stroke=LIVE))
    s.append(box(704, ya, 256, ha, 'Project memory', '.vibemachina/ in the repo: BRIEF, PROJECT, DESIGN, PLAN, STATE, TESTING. Written by agents for agents.', fill=PAPER, dash=True))
    s.append(arrow(300, ya + 80, 368, ya + 80, LIVE))
    s.append(text('findings', 334, ya + 68, 14, 600, LIVE, 'middle'))
    s.append(arrow(700, ya + 80, 632, ya + 80, INK3))
    s.append(text('reads live', 666, ya + 68, 14, 600, INK3, 'middle'))
    # row B: MAIN
    yb, hb = 370, 150
    s.append(box(150, yb, 700, hb, 'MAIN session, one per product folder', 'Owns the idea and the final say, starts the leads and builders, looks at the result as a stranger, commits every 15 to 20 minutes. Never interrupted: my findings reach builders through TESTING.'))
    s.append(arrow(178, ya + ha, 260, yb - 2, INK3))
    s.append(text('the case, approval', 120, yb - 22, 14, 600, INK3))
    s.append(arrow(820, ya + ha, 760, yb - 2, INK3))
    s.append(text('reads and writes', 800, yb - 22, 14, 600, INK3))
    # row C: the seven steps
    yc, hc, bw, gap = 578, 196, 215, 20
    xs = [40 + i * (bw + gap) for i in range(4)]
    steps1 = [('Brief', 'My request saved word for word; my decisions edited in place.'),
              ('Idea', 'Found in demand that already exists. Sources opened and quoted, not recalled.'),
              ('Leads, in parallel', 'Design lead: brand, system, kit. Tech lead: contracts, riskiest probe.'),
              ('Plan', 'What must exist, the contracts, who owns which files. One approval.')]
    for i, (t, b) in enumerate(steps1):
        s.append(box(xs[i], yc, bw, hc, t, b, num=i + 1, tsize=20, bsize=16))
        if i < 3: s.append(arrow(xs[i] + bw, yc + 32, xs[i + 1] - 2, yc + 32, INK))
    s.append(arrow(W / 2, yb + hb, W / 2, yc - 4, INK))
    yd = yc + hc + 46
    steps2 = [('Builders, in parallel', 'Each owns one set of files and builds on the kit and the contracts. No Git.'),
              ('Look and fix', 'Real inputs, real screens, one check per thing. A failure goes back to its owner.'),
              ('Deliver', 'README, the film with vibevideo, a deck with vibepreza on request.')]
    for i, (t, b) in enumerate(steps2):
        s.append(box(xs[i], yd, bw, hc, t, b, num=i + 5, tsize=20, bsize=16))
        if i < 2: s.append(arrow(xs[i] + bw, yd + 32, xs[i + 1] - 2, yd + 32, INK))
    # connector from step 4 down-left to step 5
    s.append(f'<path d="M{xs[3]+bw/2} {yc+hc}V{yc+hc+22}H{xs[0]+bw/2}V{yd-4}" stroke="{INK}" stroke-width="2.5" fill="none"/>')
    s.append(arrow(xs[0] + bw / 2, yd - 14, xs[0] + bw / 2, yd - 2, INK))
    s.append(box(xs[3], yd, bw, hc, 'Simplified today', 'One-day event: no task file per plan stage, no approval pause. The plan was one page of contracts.', fill=PARTW, stroke=PART, tsize=20, bsize=16))
    # row D: what every step relies on
    ye, he = yd + hc + 40, 150
    s.append(box(40, ye, 450, he, 'Rules the skill carries', 'Product: idea, concept, journeys. Design: anti-slop, taste, craft, UX, motion, copy, art. Flow: plan, build, checks. Delivery: this README.', dash=True))
    s.append(box(510, ye, 450, he, 'Scripts', 'init, dashboard, checkpoint, check-plan (no two parts own a file), feedback (findings), textlint, style-audit.', dash=True))
    s.append(f'<rect x="40" y="{ye+he+20}" width="920" height="54" rx="12" fill="{WASH}" stroke="{LIVE}" stroke-width="2" stroke-dasharray="8 6"/>')
    s.append(text('Long tasks run as headless Claude Code (claude -p) with their own brief and a spending cap', 500, ye + he + 54, 17, 600, INK, 'middle'))
    H = ye + he + 20 + 54 + 34
    s.insert(0, f'<rect x="3" y="3" width="{W-6}" height="{H-6}" rx="26" fill="#ffffff" stroke="{INK}" stroke-width="5"/>')
    save('pipeline.svg', ''.join(s), W, H, 'VibeMachina pipeline. Top: me, the live dashboard and the project memory files. My findings go through the dashboard; the dashboard reads the memory. Middle: the MAIN session, one per product folder. Bottom: seven steps: brief, idea, leads in parallel, plan, builders in parallel, look and fix, deliver; an amber note says what was simplified today. Below: the rules and scripts every step relies on, and a band for long tasks run as headless Claude Code with a spending cap.')

if __name__ == '__main__':
    banner(); chips(); pipeline()
    print('ok')
