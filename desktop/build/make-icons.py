#!/usr/bin/env python3
"""Draw the spotONgo app icon and the .spoton document icon (PNG, ICNS, ICO).

    python3 build/make-icons.py      (needs Pillow: pip install pillow)
"""
import os
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
BLUE, INK, WHITE, BUST = (10, 108, 255), (28, 28, 30), (255, 255, 255), (26, 29, 35)
S = 1024

def bezier(p0, p1, p2, p3, n=40):
    return [tuple((1-t)**3*a + 3*(1-t)**2*t*b + 3*(1-t)*t*t*c + t**3*e for a, b, c, e in zip(p0, p1, p2, p3))
            for t in (i / n for i in range(n + 1))]

def logo(im, box):
    """The spotONgo mark: a performer in an overhead beam of blue light ending in a pool.
    Same shapes as the app's favicon, drawn on a 100 x 100 grid and scaled into box = (x, y, w, h)."""
    x, y, w, h = box
    k = 4                                                     # draw 4x larger, then shrink, for smooth edges
    W, H = int(w * k), int(h * k)
    P = lambda pts: [(px / 100 * W, py / 100 * H) for px, py in pts]
    beam = Image.new('L', (W, H), 0); d = ImageDraw.Draw(beam)
    d.polygon(P([(41, 4), (59, 4), (92, 84), (8, 84)]), fill=255)
    d.ellipse(P([(8, 72), (92, 96)]), fill=255)
    d.rectangle(P([(0, 0), (100, 84)]), fill=0); d.polygon(P([(41, 4), (59, 4), (92, 84), (8, 84)]), fill=255)
    grad = Image.new('RGBA', (W, H))
    stops = [(0, (188, 217, 255)), (.45, (47, 134, 255)), (1, (10, 92, 224))]
    for row in range(H):
        t = row / (H - 1)
        for (t0, c0), (t1, c1) in zip(stops, stops[1:]):
            if t0 <= t <= t1:
                f = (t - t0) / (t1 - t0); col = tuple(round(a + (b - a) * f) for a, b in zip(c0, c1)); break
        ImageDraw.Draw(grad).line([(0, row), (W, row)], fill=col + (255,))
    mark = Image.new('RGBA', (W, H), (0, 0, 0, 0)); mark.paste(grad, (0, 0), beam)
    bust = Image.new('L', (W, H), 0); b = ImageDraw.Draw(bust)
    b.ellipse(P([(37.5, 32.5), (62.5, 57.5)]), fill=255)
    b.polygon(P(bezier((25, 104), (25, 73), (36, 63), (50, 63)) + bezier((50, 63), (64, 63), (75, 73), (75, 104))), fill=255)
    b.rectangle(P([(0, 82), (100, 100)]), fill=0)
    bust = Image.composite(bust, Image.new('L', (W, H), 0), beam)
    mark.paste(Image.new('RGBA', (W, H), BUST + (255,)), (0, 0), bust)
    mark = mark.resize((round(w), round(h)), Image.LANCZOS)
    im.alpha_composite(mark, (round(x), round(y)))

def app_icon():
    im = Image.new('RGBA', (S, S), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    m = 100; d.rounded_rectangle([m, m, S - m, S - m], radius=185, fill=INK)
    logo(im, (m + 90, m + 90, S - 2 * m - 180, S - 2 * m - 180))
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
    logo(im, (l + 120, t + 150, r - l - 240, r - l - 240))
    d.rounded_rectangle([l + 70, b - 230, r - 70, b - 90], radius=30, fill=BLUE)
    f = font(104); txt = 'SPOTON'; w = d.textlength(txt, font=f)
    d.text(((l + r - w) / 2, b - 160), txt, font=f, fill=WHITE, anchor='lm')
    return im

for name, im in [('icon', app_icon()), ('spoton', doc_icon())]:
    im.save(os.path.join(HERE, name + '.png'))
    im.save(os.path.join(HERE, name + '.icns'))
    im.save(os.path.join(HERE, name + '.ico'), sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
print('icons written to', HERE)
