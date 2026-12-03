#!/usr/bin/env python3
"""Draw the spotONgo app icon and the .spoton document icon (PNG, ICNS, ICO).

    python3 build/make-icons.py      (needs Pillow: pip install pillow)
"""
import os
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
BLUE, INK, WHITE = (10, 108, 255), (28, 28, 30), (255, 255, 255)
S = 1024

def logo(d, box, small, big):
    """The spotONgo mark (two lamps) scaled into box = (x, y, w, h); same shapes as the app's header logo."""
    x, y, w, h = box
    P = lambda pts: [(x + px / 26 * w, y + py / 26 * h) for px, py in pts]
    d.polygon(P([(3, 9), (12, 5), (12, 21), (3, 17)]), fill=small)
    d.polygon(P([(13, 7), (24, 2), (24, 24), (13, 19)]), fill=big)

def app_icon():
    im = Image.new('RGBA', (S, S), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    m = 100; d.rounded_rectangle([m, m, S - m, S - m], radius=185, fill=INK)
    logo(d, (m + 70, m + 70, S - 2 * m - 140, S - 2 * m - 140), WHITE, BLUE)
    return im

def font(size):
    for f in ['/System/Library/Fonts/Supplemental/Arial Bold.ttf', 'C:/Windows/Fonts/arialbd.ttf',
              '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf']:
        if os.path.exists(f): return ImageFont.truetype(f, size)
    return ImageFont.load_default(size)

def doc_icon():
    im = Image.new('RGBA', (S, S), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    l, t, r, b, fold = 190, 60, 834, 964, 190
    page = [(l, t), (r - fold, t), (r, t + fold), (r, b), (l, b)]
    d.polygon([(px + 6, py + 10) for px, py in page], fill=(0, 0, 0, 50))          # soft edge shadow
    d.polygon(page, fill=WHITE, outline=(190, 190, 190), width=6)
    d.polygon([(r - fold, t), (r - fold, t + fold), (r, t + fold)], fill=(225, 228, 235), outline=(190, 190, 190), width=6)
    logo(d, (l + 90, t + 190, r - l - 180, r - l - 180), INK, BLUE)
    d.rounded_rectangle([l + 70, b - 230, r - 70, b - 90], radius=30, fill=BLUE)
    f = font(104); txt = 'SPOTON'; w = d.textlength(txt, font=f)
    d.text(((l + r - w) / 2, b - 160), txt, font=f, fill=WHITE, anchor='lm')
    return im

for name, im in [('icon', app_icon()), ('spoton', doc_icon())]:
    im.save(os.path.join(HERE, name + '.png'))
    im.save(os.path.join(HERE, name + '.icns'))
    im.save(os.path.join(HERE, name + '.ico'), sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
print('icons written to', HERE)
