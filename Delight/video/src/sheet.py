"""Contact sheet: python sheet.py <dir> <out.jpg> [cols] [tile_w]"""
import sys, os
from PIL import Image, ImageDraw
d, out = sys.argv[1], sys.argv[2]
cols = int(sys.argv[3]) if len(sys.argv) > 3 else 4
tw = int(sys.argv[4]) if len(sys.argv) > 4 else 480
th = tw * 9 // 16
fs = sorted(f for f in os.listdir(d) if f.endswith('.jpg'))
rows = (len(fs) + cols - 1) // cols
S = Image.new('RGB', (cols * tw, rows * th), (40, 40, 40))
dr = ImageDraw.Draw(S)
for i, f in enumerate(fs):
    im = Image.open(os.path.join(d, f)).convert('RGB').resize((tw, th))
    x, y = (i % cols) * tw, (i // cols) * th
    S.paste(im, (x, y))
    dr.rectangle([x, y, x + 70, y + 16], fill=(0, 0, 0))
    dr.text((x + 3, y + 2), f[2:-4], fill=(255, 255, 0))
S.save(out, quality=85)
