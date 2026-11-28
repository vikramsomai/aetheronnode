"""Generate Chrome Web Store promotional tiles (RGB, no alpha) for Aetheron.

Outputs (to store-assets/promos/):
  small-promo-440x280.png   (440x280)
  marquee-promo-1400x560.png (1400x560)

Dark obsidian (#060B08) + emerald (#22C55E) Swiss-minimalist identity, rendered with
Pillow at 2x and downsampled for crisp edges. Compliance: no fake user counts, no
"mining" / "$AETH" / bandwidth-selling copy anywhere.
"""

import os
from PIL import Image, ImageDraw
from brand_common import (
    BG, BG_ELEVATED, BG_HIGHER, BORDER, EMERALD, EMERALD_DARK, EMERALD_LIGHT,
    TEXT, MUTED, DIM, font, rrect, text_center, drop_shadow, squircle_icon,
    grid_background, paste_center,
)

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "store-assets", "promos")
os.makedirs(OUT, exist_ok=True)

SS = 2  # supersample


def F(weight, size):
    return font(weight, int(size * SS))


def badge(d, x, y, label, f, fg=EMERALD_LIGHT, bg=(34, 197, 94, 26), border=(74, 222, 128, 90)):
    bb = d.textbbox((0, 0), label, font=f)
    w = bb[2] - bb[0]
    pad = int(10 * SS)
    h = (bb[3] - bb[1]) + int(12 * SS)
    rrect(d, (x, y, x + w + pad * 2, y + h), radius=h // 2, fill=bg, outline=border, width=SS)
    d.text((x + pad, y + int(6 * SS) - bb[1]), label, font=f, fill=fg)
    return x + w + pad * 2 + int(8 * SS)


def connected_card(img, x, y, w, h):
    """A clean floating 'connected extension UI' card (RGB canvas)."""
    d = ImageDraw.Draw(img)
    shadow = drop_shadow((w * SS + 80, h * SS + 80), (0, 0, w * SS, h * SS), radius=16 * SS, blur=18 * SS, alpha=130, offset=(0, 10 * SS))
    img.paste(shadow, (int(x * SS) - 40, int(y * SS) - 30), shadow)
    d = ImageDraw.Draw(img)
    rrect(d, (x * SS, y * SS, (x + w) * SS, (y + h) * SS), radius=16 * SS, fill=BG_ELEVATED, outline=BORDER, width=SS)
    # header
    icon = squircle_icon(int(34), supersample=8)
    img.paste(icon, (int(x * SS) + 14 * SS, int(y * SS) + 14 * SS), icon)
    d.text(((x + 58) * SS, (y + 16) * SS), "Aetheron", font=F("bold", 15), fill=TEXT)
    d.text(((x + 58) * SS, (y + 16 + 18) * SS), "Web Reliability Node", font=F("reg", 9), fill=MUTED)
    # points
    rrect(d, ((x + 12) * SS, (y + 58) * SS, (x + w - 12) * SS, (y + 150) * SS), radius=12 * SS, fill=(10, 15, 12), outline=BORDER, width=SS)
    d.text(((x + 26) * SS, (y + 70) * SS), "Epoch 1 yield", font=F("reg", 10), fill=MUTED)
    d.text(((x + w - 92) * SS, (y + 70) * SS), "+1.25 / min", font=F("bold", 10), fill=EMERALD)
    d.text(((x + 26) * SS, (y + 88) * SS), "1,284.50", font=F("bold", 30), fill=TEXT)
    rrect(d, ((x + 26) * SS, (y + 128) * SS, (x + 26 + 132) * SS, (y + 128 + 18) * SS), radius=9 * SS, fill=(34, 197, 94, 26), outline=(74, 222, 128, 90), width=SS)
    d.ellipse(((x + 34) * SS, (y + 133) * SS, (x + 34 + 6) * SS, (y + 133 + 6) * SS), fill=EMERALD)
    d.text(((x + 44) * SS, (y + 131) * SS), "Node Connected", font=F("semi", 9), fill=EMERALD_LIGHT)
    # metrics row
    cells = [("Residential", "98%"), ("Latency", "18 ms")]
    for i, (lab, val) in enumerate(cells):
        cxp = x + 12 + i * ((w - 24) / 2 + 4)
        rrect(d, (cxp * SS, (y + 158) * SS, (cxp + (w - 28) / 2) * SS, (y + 198) * SS), radius=9 * SS, fill=BG_HIGHER, outline=BORDER, width=SS)
        d.text(((cxp + 10) * SS, (y + 164) * SS), lab, font=F("reg", 8), fill=MUTED)
        d.text(((cxp + 10) * SS, (y + 178) * SS), val, font=F("bold", 14), fill=TEXT)


# ==============================================================================
# 1. SMALL PROMO TILE (440 x 280)
# ==============================================================================
PW, PH = 440, 280
tile = grid_background((PW * SS, PH * SS), step=28 * SS).resize((PW, PH), Image.Resampling.LANCZOS)
d = ImageDraw.Draw(tile)
# emerald squircle icon
icon = squircle_icon(72, supersample=10)
tile.paste(icon, (28, 30), icon)
d.text((116, 40), "Aetheron Node", font=F("bold", 30), fill=TEXT)
d.text((116, 82), "Epoch 1 DePIN Web Telemetry", font=F("semi", 15), fill=EMERALD)
# divider
rrect(d, (28, 130, PW - 28, 132), radius=1, fill=BORDER)
# feature chips
bx = 28
for lab in ["Zero Proxy Routing", "100% Privacy"]:
    bx = badge(d, bx, 150, lab, F("semi", 13))
# bottom yield line
d.text((28, 205), "Benchmark public-endpoint uptime & latency.", font=F("reg", 13), fill=MUTED)
d.text((28, 226), "Earn Epoch 1 rewards. No traffic routed.", font=F("reg", 13), fill=MUTED)
tile.save(os.path.join(OUT, "small-promo-440x280.png"), "PNG")
print(f"  small-promo-440x280.png   {tile.width}x{tile.height}  {os.path.getsize(os.path.join(OUT, 'small-promo-440x280.png'))//1024} KB")


# ==============================================================================
# 2. MARQUEE PROMO (1400 x 560)
# ==============================================================================
MW, MH = 1400, 560
marquee = grid_background((MW * SS, MH * SS), step=40 * SS).resize((MW, MH), Image.Resampling.LANCZOS)
d = ImageDraw.Draw(marquee)
# brand mark + name top-left
mark = squircle_icon(56, supersample=10)
marquee.paste(mark, (80, 64), mark)
d.text((150, 72), "Aetheron", font=F("bold", 24), fill=TEXT)
d.text((150, 104), "Web Reliability Protocol", font=F("reg", 13), fill=MUTED)
# hero headline
d.text((80, 180), "Epoch 1 Genesis Open", font=F("bold", 46), fill=TEXT)
d.text((80, 236), "2.0x Pioneer Boost", font=F("bold", 46), fill=EMERALD)
d.text((80, 310), "Connect a node, benchmark public-endpoint latency,", font=F("reg", 16), fill=MUTED)
d.text((80, 334), "and earn rewards — no proxy routing, no browsing data.", font=F("reg", 16), fill=MUTED)
# badges
bx = 80
for lab in ["Zero Proxy Routing", "100% Privacy", "Minimal Permissions"]:
    bx = badge(d, bx, 384, lab, F("semi", 13))
# right: floating connected card
connected_card(marquee, 940, 150, 360, 300)
marquee.save(os.path.join(OUT, "marquee-promo-1400x560.png"), "PNG")
print(f"  marquee-promo-1400x560.png {marquee.width}x{marquee.height}  {os.path.getsize(os.path.join(OUT, 'marquee-promo-1400x560.png'))//1024} KB")

print("PROMO TILES GENERATED.")