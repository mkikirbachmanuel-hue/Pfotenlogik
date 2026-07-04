"""Erzeugt die PWA-Icons für PfotenLogik (eigene Zeichnung, keine fremden Assets)."""
from PIL import Image, ImageDraw

PAPER = (243, 236, 221, 255)
TERRACOTTA = (193, 101, 44, 255)
INK = (43, 42, 40, 255)


def draw_paw(draw, cx, cy, scale, fill):
    draw.ellipse([cx - 26 * scale, cy - 0 * scale, cx + 26 * scale, cy + 44 * scale], fill=fill)
    toe_positions = [
        (cx - 30 * scale, cy - 24 * scale, 13 * scale, 16 * scale),
        (cx - 12.5 * scale, cy - 40 * scale, 12.5 * scale, 16 * scale),
        (cx + 12.5 * scale, cy - 40 * scale, 12.5 * scale, 16 * scale),
        (cx + 30 * scale, cy - 22 * scale, 12.5 * scale, 15.5 * scale),
    ]
    for tx, ty, rx, ry in toe_positions:
        draw.ellipse([tx - rx, ty - ry, tx + rx, ty + ry], fill=fill)


def make_icon(size, path, maskable=False, bg=PAPER, fg=TERRACOTTA):
    radius = int(size * 0.18) if not maskable else 0
    if radius:
        mask = Image.new('L', (size, size), 0)
        mdraw = ImageDraw.Draw(mask)
        mdraw.rounded_rectangle([0, 0, size, size], radius=radius, fill=255)
        bg_layer = Image.new('RGBA', (size, size), bg)
        img = Image.composite(bg_layer, Image.new('RGBA', (size, size), (0, 0, 0, 0)), mask)
    else:
        img = Image.new('RGBA', (size, size), bg)
    draw = ImageDraw.Draw(img)

    scale = (size / 100) * (0.62 if not maskable else 0.40)
    cx, cy = size / 2, size / 2 + 6 * scale
    draw_paw(draw, cx, cy, scale, fg)
    img.save(path)
    print('geschrieben:', path, img.size)


if __name__ == '__main__':
    import os
    out = '/home/claude/pfotenlogik/assets'
    os.makedirs(out, exist_ok=True)
    make_icon(192, f'{out}/icon-192.png')
    make_icon(512, f'{out}/icon-512.png')
    make_icon(512, f'{out}/icon-maskable-512.png', maskable=True)
