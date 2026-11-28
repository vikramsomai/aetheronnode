"""Shared Aetheron brand rendering helpers (dark obsidian + emerald, Swiss-minimalist).

All generators (icons, screenshots, promos) import from here so the visual identity
stays identical across every Chrome Web Store asset. Pure Pillow — no network, no
HTML/Playwright needed — so it runs anywhere the repo's Pillow dependency exists.
"""

import os
from PIL import Image, ImageDraw, ImageFont, ImageFilter

# ---------------------------------------------------------------------------
# Brand tokens (exact)
# ---------------------------------------------------------------------------
BG = (6, 11, 8)            # #060B08 obsidian canvas
BG_ELEVATED = (17, 22, 19)  # #111613 card surface
BG_HIGHER = (22, 29, 25)   # #161D19
BORDER = (29, 37, 32)      # #1D2520
BORDER_SOFT = (255, 255, 255, 20)
EMERALD_DARK = (22, 163, 74)   # #16A34A
EMERALD = (34, 197, 94)        # #22C55E
EMERALD_LIGHT = (74, 222, 128) # #4ADE80
INK = (5, 10, 7)               # #050A07 monogram
TEXT = (242, 247, 244)         # #F2F7F4
MUTED = (132, 147, 137)        # #849389
DIM = (95, 111, 102)           # #5F6F66
RED = (248, 81, 73)

# ---------------------------------------------------------------------------
# Font loading (Windows Segoe UI with graceful fallback)
# ---------------------------------------------------------------------------
_FONT_CANDIDATES = {
    "bold": ["C:/Windows/Fonts/segoeuib.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"],
    "semi": ["C:/Windows/Fonts/segoeuisl.ttf", "C:/Windows/Fonts/segoeuib.ttf"],
    "reg": ["C:/Windows/Fonts/segoeui.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"],
}
_cache = {}


def font(weight="reg", size=16):
    key = (weight, size)
    if key in _cache:
        return _cache[key]
    f = None
    for path in _FONT_CANDIDATES.get(weight, []):
        if os.path.exists(path):
            try:
                f = ImageFont.truetype(path, size)
                break
            except Exception:
                f = None
    if f is None:
        f = ImageFont.load_default()
    _cache[key] = f
    return f


# ---------------------------------------------------------------------------
# Geometry / drawing primitives
# ---------------------------------------------------------------------------
def vertical_gradient(size, top, bottom):
    w, h = size
    base = Image.new("RGB", (1, h))
    px = base.load()
    for y in range(h):
        t = y / max(1, h - 1)
        px[0, y] = (
            int(top[0] + (bottom[0] - top[0]) * t),
            int(top[1] + (bottom[1] - top[1]) * t),
            int(top[2] + (bottom[2] - top[2]) * t),
        )
    return base.resize((w, h))


def rounded_mask(size, radius):
    m = Image.new("L", size, 0)
    ImageDraw.Draw(m).rounded_rectangle((0, 0, size[0] - 1, size[1] - 1), radius=radius, fill=255)
    return m


def rrect(draw, bbox, radius, fill=None, outline=None, width=1):
    draw.rounded_rectangle(bbox, radius=radius, fill=fill, outline=outline, width=width)


def text(draw, xy, s, f, fill):
    draw.text(xy, s, font=f, fill=fill)


def text_center(draw, cx, y, s, f, fill):
    bb = draw.textbbox((0, 0), s, font=f)
    w = bb[2] - bb[0]
    draw.text((cx - w / 2, y), s, font=f, fill=fill)


def drop_shadow(size, box, radius, blur=18, alpha=90, offset=(0, 10)):
    """Return an RGBA layer with a soft shadow for a rounded box."""
    layer = Image.new("RGBA", size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    x0, y0, x1, y1 = box
    ox, oy = offset
    d.rounded_rectangle(
        (x0 + ox, y0 + oy, x1 + ox, y1 + oy), radius=radius, fill=(0, 0, 0, alpha)
    )
    return layer.filter(ImageFilter.GaussianBlur(blur))


# ---------------------------------------------------------------------------
# The Network Squircle app icon (vector-style, supersampled for crisp edges)
# ---------------------------------------------------------------------------
def squircle_icon(size, supersample=8, with_margin=False):
    """Render the Aetheron Network squircle at `size` px.

    with_margin=True produces a 128-style canvas where the artwork occupies the
    inner 96px (centered) with a transparent margin, per Chrome icon guidelines.
    """
    if with_margin:
        canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
        art = max(1, int(round(size * 0.75)))  # 96/128 == 0.75
        art_img = squircle_icon(art, supersample=supersample, with_margin=False)
        off = (size - art) // 2
        canvas.paste(art_img, (off, off), art_img)
        return canvas

    S = size * supersample
    radius = int(S * 0.22)
    grad = vertical_gradient((S, S), EMERALD_DARK, EMERALD).convert("RGBA")
    mask = rounded_mask((S, S), radius)
    icon = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    icon.paste(grad, (0, 0), mask)

    # Crisp 1px top highlight (#4ADE80), top arc only.
    inset = max(1, supersample // 2)
    hl = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    ImageDraw.Draw(hl).rounded_rectangle(
        (inset, inset, S - inset, S - inset),
        radius=max(1, radius - inset),
        outline=EMERALD_LIGHT + (200,),
        width=max(1, supersample // 2),
    )
    top = hl.crop((0, 0, S, int(S * 0.42)))
    icon.alpha_composite(top, (0, 0))

    # Network DePIN Emblem (top node, trunk, 2 peer nodes) — ink on emerald.
    d = ImageDraw.Draw(icon)
    scale = (S * 0.58) / 24.0
    ox = (S - 24 * scale) / 2
    oy = (S - 24 * scale) / 2
    sw = max(2, int(round(2.3 * scale)))
    rx = max(1, int(round(1.2 * scale)))

    # 3 node rects:
    top_box = (ox + 9 * scale, oy + 2 * scale, ox + 15 * scale, oy + 8 * scale)
    bl_box = (ox + 2 * scale, oy + 16 * scale, ox + 8 * scale, oy + 22 * scale)
    br_box = (ox + 16 * scale, oy + 16 * scale, ox + 22 * scale, oy + 22 * scale)

    # Connector paths
    d.line([(ox + 12 * scale, oy + 8 * scale), (ox + 12 * scale, oy + 12 * scale)], fill=INK, width=sw)
    d.line([(ox + 5 * scale, oy + 12 * scale), (ox + 19 * scale, oy + 12 * scale)], fill=INK, width=sw)
    d.line([(ox + 5 * scale, oy + 12 * scale), (ox + 5 * scale, oy + 16 * scale)], fill=INK, width=sw)
    d.line([(ox + 19 * scale, oy + 12 * scale), (ox + 19 * scale, oy + 16 * scale)], fill=INK, width=sw)

    # Node boxes (hollow, crisp stroke)
    d.rounded_rectangle(top_box, radius=rx, outline=INK, width=sw)
    d.rounded_rectangle(bl_box, radius=rx, outline=INK, width=sw)
    d.rounded_rectangle(br_box, radius=rx, outline=INK, width=sw)

    return icon.resize((size, size), Image.Resampling.LANCZOS)


def grid_background(size, step=32, line=(255, 255, 255, 8), base=BG):
    """Obsidian canvas with a subtle emerald/neutral grid."""
    img = Image.new("RGB", size, base)
    d = ImageDraw.Draw(img)
    w, h = size
    for x in range(0, w, step):
        d.line((x, 0, x, h), fill=(line[0], line[1], line[2]), width=1)
    for y in range(0, h, step):
        d.line((0, y, w, y), fill=(line[0], line[1], line[2]), width=1)
    return img


def paste_center(canvas, img, cx, cy):
    canvas.paste(img, (int(cx - img.width / 2), int(cy - img.height / 2)), img)