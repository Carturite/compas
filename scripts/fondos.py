"""Draws the two-tone backgrounds and their figures (img/escenas/<id>/fondo.png and figuras.png).

Everything is our own drawing, made by code on a small canvas (320 x 180, like an old handheld console) with
only two colours and the steps between them, then enlarged without smoothing. A new tone is one line in TONES.
After running it, `python scripts/escenas.py` builds the scenes as usual. Needs Pillow.
"""

import math
from pathlib import Path

from PIL import Image, ImageDraw

SRC = Path(__file__).resolve().parent.parent / "img" / "escenas"
W, H, ZOOM = 320, 180, 4

# id: (light, ink)
TONES = {"azul": ((158, 196, 238), (20, 44, 88))}

BAYER = ((0, 8, 2, 10), (12, 4, 14, 6), (3, 11, 1, 9), (15, 7, 13, 5))


def shades(light, ink):
    """t = 0 is the light tone, t = 1 the ink; layers get darker as they come closer."""
    return lambda t: tuple(round(a + (b - a) * t) for a, b in zip(light, ink)) + (255,)


def compass(d, c, cx, cy, r, ring, needle, soft):
    """The logo, big and quiet, as the sun of the landscape. Same geometry as public/icons/brujula.svg."""
    k = r / 46
    d.arc((cx - r - 6 * k, cy - r - 6 * k, cx + r + 6 * k, cy + r + 6 * k), -14, 284, fill=c(ring), width=round(13 * k))
    p = lambda x, y: (cx + (x - 64) * k, cy + (y - 64) * k)
    d.polygon([p(110, 18), p(73.5, 73.5), p(54.5, 54.5)], fill=c(needle))
    d.polygon([p(38, 90), p(54.5, 54.5), p(73.5, 73.5)], fill=c(soft))


def ridge(d, color, points):
    """Mountains: straight slopes between the given points, down to the bottom."""
    d.polygon([(0, H), *points, (W, H)], fill=color)


def hills(d, color, base, waves):
    top = lambda x: base + sum(a * math.sin(x / n + s) for a, n, s in waves)
    for x in range(W):
        d.line((x, round(top(x)), x, H), fill=color)
    return top


def cypress(d, color, x, y, h):
    w = max(2, h // 6)
    d.ellipse((x - w, y - h, x + w, y - h // 5), fill=color)
    d.polygon([(x - w + 1, y - h * 0.6), (x, y - h - 2), (x + w - 1, y - h * 0.6)], fill=color)
    d.line((x, y - h // 4, x, y), fill=color)


def island(d, c, x1, x2, y):
    """A floating ledge: flat on top, crumbling below."""
    mid, w = (x1 + x2) / 2, x2 - x1
    d.polygon([(x1 + 3, y - 5), (x2 - 3, y - 5), (x2, y), (x1, y)], fill=c(0.46))
    d.rectangle((x1, y, x2, y + 3), fill=c(0.62))
    under = [(x1 + 2, y + 4), (x1 + w * 0.22, y + 11), (x1 + w * 0.34, y + 9), (mid, y + 20),
             (x1 + w * 0.68, y + 10), (x1 + w * 0.8, y + 12), (x2 - 2, y + 4)]
    d.polygon(under, fill=c(0.54))


def background(c) -> Image.Image:
    im = Image.new("RGBA", (W, H), c(0))
    px = im.load()
    for y in range(H):  # the sky: one step of tone, blended with a dotted pattern
        for x in range(W):
            if (y - 6) / 70 < BAYER[y % 4][x % 4] / 16:
                px[x, y] = c(0.07)
    d = ImageDraw.Draw(im)
    compass(d, c, 160, 74, 48, 0.15, 0.21, 0.12)
    ridge(d, c(0.24), [(0, 104), (22, 88), (42, 98), (62, 90), (82, 99), (108, 80), (134, 110), (170, 116), (204, 104),
                       (226, 84), (242, 95), (268, 66), (288, 88), (302, 80), (320, 94)])
    far = hills(d, c(0.34), 117, [(5, 23, 0.4), (3, 11, 2)])
    for x, h in ((36, 15), (43, 20), (49, 13), (196, 12), (203, 17), (262, 16), (270, 22), (277, 14)):
        cypress(d, c(0.34), x, far(x) + 2, h)
    near = hills(d, c(0.46), 127, [(4, 31, 2.2), (2, 13, 0.5)])
    for x, h in ((8, 30), (18, 38), (27, 25), (92, 14), (226, 15), (298, 27), (307, 40), (316, 32)):
        cypress(d, c(0.46), x, near(x) + 2, h)
    # The ground where figures stand: a lit edge, then flat tone.
    d.rectangle((0, 131, W, H), fill=c(0.62))
    d.rectangle((0, 131, W, 132), fill=c(0.52))
    for i in range(46):  # a few quiet tufts, never in rows
        x, y = (i * 73 + 11) % W, 137 + (i * 29) % 40
        d.line((x, y, x + 2 + i % 3, y), fill=c(0.68))
    island(d, c, 28, 92, 84)
    island(d, c, 226, 280, 62)
    return im.resize((W * ZOOM, H * ZOOM), Image.Resampling.NEAREST)


# ---- Figures: ink silhouettes with one light detail. Each on its own 48 x 48 square, feet at the bottom. ----

def lighthouse(d, ink, mid, light):
    d.polygon([(18, 47), (20, 17), (28, 17), (30, 47)], fill=ink)
    d.rectangle((16, 15, 32, 17), fill=ink)
    d.rectangle((20, 8, 28, 14), fill=light)
    d.line((24, 8, 24, 14), fill=ink)
    d.polygon([(18, 8), (24, 2), (30, 8)], fill=ink)
    d.polygon([(20, 24), (28, 24), (29, 30), (19, 30)], fill=mid)
    d.polygon([(19, 37), (29, 37), (30, 43), (18, 43)], fill=mid)


def boat(d, ink, mid, light):
    d.line((23, 6, 23, 38), fill=ink, width=2)
    d.polygon([(26, 7), (26, 34), (42, 34)], fill=light)
    d.polygon([(21, 12), (21, 34), (9, 34)], fill=mid)
    d.polygon([(5, 38), (43, 38), (37, 47), (11, 47)], fill=ink)
    d.line((9, 41, 39, 41), fill=mid)


def balloon(d, ink, mid, light):
    d.ellipse((9, 1, 39, 31), fill=ink)
    d.polygon([(12, 25), (36, 25), (28, 37), (20, 37)], fill=ink)
    d.polygon([(24, 1), (18, 7), (16, 16), (18, 26), (22, 37), (26, 37), (30, 26), (32, 16), (30, 7)], fill=mid)
    d.polygon([(24, 1), (22, 9), (22, 24), (23, 37), (25, 37), (26, 24), (26, 9)], fill=light)
    d.line((21, 36, 21, 41), fill=ink)
    d.line((27, 36, 27, 41), fill=ink)
    d.rectangle((19, 40, 29, 47), fill=ink)
    d.line((20, 43, 28, 43), fill=mid)


def tree(d, ink, mid, light):
    d.ellipse((15, 8, 33, 43), fill=ink)
    d.polygon([(16, 20), (24, 1), (32, 20)], fill=ink)
    d.rectangle((22, 42, 26, 47), fill=ink)
    d.arc((19, 12, 40, 40), 140, 210, fill=mid, width=2)


def rose(d, ink, mid, light):
    """A compass rose on a small foot."""
    cx, cy = 24, 21
    for k, long, tone in ((1, 13, mid), (0, 20, ink)):
        for q in range(4):
            a = math.pi / 2 * q + k * math.pi / 4
            tip = (cx + long * math.cos(a), cy + long * math.sin(a))
            side = lambda s: (cx + 5.5 * math.cos(a + s), cy + 5.5 * math.sin(a + s))
            d.polygon([(cx, cy), side(-math.pi / 4), tip], fill=tone)
            d.polygon([(cx, cy), side(math.pi / 4), tip], fill=light if k == 0 else tone)
    d.rectangle((23, 40, 25, 44), fill=ink)
    d.rectangle((16, 44, 32, 47), fill=ink)


def fox(d, ink, mid, light):
    """The traveller: a little fox sitting, with its tail around it."""
    d.ellipse((24, 26, 45, 47), fill=ink)                                   # tail, with its light tip
    d.polygon([(36, 32), (44, 17), (46, 36)], fill=ink)
    d.polygon([(40, 25), (44, 17), (46, 28)], fill=light)
    d.ellipse((10, 22, 32, 52), fill=ink)                                   # body
    d.rectangle((0, 48, 48, 60), fill=(0, 0, 0, 0))
    d.polygon([(16, 27), (26, 27), (21, 39)], fill=mid)                     # chest
    d.line((21, 41, 21, 47), fill=mid)
    d.polygon([(6, 1), (17, 9), (6, 17)], fill=ink)                         # ears
    d.polygon([(36, 1), (25, 9), (36, 17)], fill=ink)
    d.polygon([(8, 5), (13, 9), (8, 13)], fill=mid)
    d.polygon([(34, 5), (29, 9), (34, 13)], fill=mid)
    d.polygon([(6, 13), (13, 8), (29, 8), (36, 13), (22, 29), (20, 29)], fill=ink)  # head
    d.polygon([(7, 15), (17, 20), (20, 28)], fill=light)                    # cheeks
    d.polygon([(35, 15), (25, 20), (22, 28)], fill=light)
    d.rectangle((15, 15, 16, 16), fill=light)                               # eyes
    d.rectangle((26, 15, 27, 16), fill=light)


FIGURES = (lighthouse, boat, balloon, tree, rose, fox)


def figures(c) -> Image.Image:
    cell, gap = 48, 8
    im = Image.new("RGBA", (len(FIGURES) * (cell + gap) + gap, cell + 2 * gap), (0, 0, 0, 0))
    for i, draw in enumerate(FIGURES):
        one = Image.new("RGBA", (cell, cell), (0, 0, 0, 0))
        draw(ImageDraw.Draw(one), c(1), c(0.42), c(0))
        im.alpha_composite(one, (gap + i * (cell + gap), gap))
    return im.resize((im.width * ZOOM, im.height * ZOOM), Image.Resampling.NEAREST)


if __name__ == "__main__":
    for sid, (light, ink) in TONES.items():
        folder = SRC / sid
        folder.mkdir(parents=True, exist_ok=True)
        c = shades(light, ink)
        background(c).convert("RGB").save(folder / "fondo.png", optimize=True)
        figures(c).save(folder / "figuras.png", optimize=True)
        print(f"{sid}: fondo.png y figuras.png")
