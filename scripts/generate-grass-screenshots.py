"""Generate 5 Chrome Web Store screenshots (1280x800, RGB, no alpha) for Aetheron.

Dark obsidian (#060B08) + emerald (#22C55E) Swiss-minimalist identity, rendered with
Pillow at 2x and downsampled to exact 1280x800 for crisp anti-aliased edges.
Compliance: no fake user counts, no "mining" / "$AETH" / bandwidth-selling copy.
"""

import os
from PIL import Image, ImageDraw, ImageFilter
from brand_common import (
    BG, BG_ELEVATED, BG_HIGHER, BORDER, EMERALD, EMERALD_DARK, EMERALD_LIGHT,
    TEXT, MUTED, DIM, RED, font, rrect, text, text_center, drop_shadow,
    squircle_icon, grid_background, paste_center,
)

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "store-assets", "screenshots")
os.makedirs(OUT, exist_ok=True)

W, H = 1280, 800
SS = 2  # supersample factor


def new_canvas():
    return Image.new("RGB", (W * SS, H * SS), BG)


def finish(img, name):
    out = img.resize((W, H), Image.Resampling.LANCZOS).convert("RGB")
    path = os.path.join(OUT, name)
    out.save(path, "PNG")
    print(f"  {name:28s} {out.width}x{out.height}  {os.path.getsize(path)//1024} KB")


def s(v):
    return int(v * SS)


def F(weight, size):
    return font(weight, int(size * SS))


def badge(d, x, y, label, f, fg=EMERALD_LIGHT, bg=(34, 197, 94, 26), border=(74, 222, 128, 90)):
    bb = d.textbbox((0, 0), label, font=f)
    w = bb[2] - bb[0]
    pad = s(10)
    h = (bb[3] - bb[1]) + s(12)
    rrect(d, (x, y, x + w + pad * 2, y + h), radius=h // 2, fill=bg, outline=border, width=max(1, SS))
    d.text((x + pad, y + s(6) - bb[1]), label, font=f, fill=fg)
    return x + w + pad * 2 + s(8)


def browser_frame(img, x, y, w, h, url="app.aetheronnode.com"):
    """Draw a clean browser window; returns (content_x, content_y, cw, ch)."""
    d = ImageDraw.Draw(img)
    shadow = drop_shadow((W * SS, H * SS), (s(x), s(y), s(x + w), s(y + h)), radius=s(14), blur=s(18), alpha=120, offset=(0, s(10)))
    img.paste(shadow, (0, 0), shadow)
    d = ImageDraw.Draw(img)
    rrect(d, (s(x), s(y), s(x + w), s(y + h)), radius=s(14), fill=BG_ELEVATED, outline=BORDER, width=SS)
    # top bar
    bar_h = s(34)
    rrect(d, (s(x), s(y), s(x + w), s(y) + bar_h), radius=s(14), fill=BG_HIGHER)
    d.rectangle((s(x), s(y) + bar_h - s(14), s(x + w), s(y) + bar_h), fill=BG_HIGHER)
    for i, c in enumerate([(255, 95, 86), (255, 189, 46), (39, 201, 63)]):
        d.ellipse((s(x + 14 + i * 16), s(y + 12), s(x + 14 + i * 16) + s(8), s(y + 20) + s(8)), fill=c)
    # url pill
    rrect(d, (s(x + 70), s(y + 8), s(x + w - 14), s(y + 26)), radius=s(9), fill=(10, 15, 12), outline=BORDER, width=SS)
    d.text((s(x + 82), s(y + 12)), url, font=F("reg", 10), fill=MUTED)
    return x + 1, y + 40, w - 2, h - 41


def popup_mockup(img, x, y, scale=1.0):
    """Render the Aetheron extension popup at (x,y). Returns its size."""
    pw, ph = int(300 * scale), int(470 * scale)
    d = ImageDraw.Draw(img)
    shadow = drop_shadow((W * SS, H * SS), (s(x), s(y), s(x + pw), s(y + ph)), radius=s(16), blur=s(22), alpha=140, offset=(0, s(12)))
    img.paste(shadow, (0, 0), shadow)
    d = ImageDraw.Draw(img)
    rrect(d, (s(x), s(y), s(x + pw), s(y + ph)), radius=s(16), fill=BG_ELEVATED, outline=BORDER, width=SS)
    # header
    icon = squircle_icon(int(30 * scale), supersample=6)
    img.paste(icon, (s(x + 16), s(y + 14)), icon)
    d.text((s(x + 54), s(y + 16)), "Aetheron", font=F("bold", 15 * scale), fill=TEXT)
    d.text((s(x + 54), s(y + 16 + 18 * scale)), "Web Reliability Node", font=F("reg", 9 * scale), fill=MUTED)
    # hero points card
    cy = y + 64 * scale
    rrect(d, (s(x + 14), s(cy), s(x + pw - 14), s(cy + 96 * scale)), radius=s(12), fill=(10, 15, 12), outline=BORDER, width=SS)
    d.text((s(x + 28), s(cy + 14)), "Epoch 1 yield", font=F("reg", 10 * scale), fill=MUTED)
    d.text((s(x + pw - 92), s(cy + 14)), "+1.25 / min", font=F("bold", 10 * scale), fill=EMERALD)
    d.text((s(x + 28), s(cy + 34)), "1,284.50", font=F("bold", 30 * scale), fill=TEXT)
    # connected pill
    py = cy + 78 * scale
    rrect(d, (s(x + 28), s(py), s(x + 28) + s(150 * scale), s(py + 22 * scale)), radius=s(11 * scale), fill=(34, 197, 94, 26), outline=(74, 222, 128, 90), width=SS)
    d.ellipse((s(x + 38), s(py + 8 * scale), s(x + 38) + s(6), s(py + 14 * scale)), fill=EMERALD)
    d.text((s(x + 50), s(py + 5 * scale)), "Node Connected", font=F("semi", 9 * scale), fill=EMERALD_LIGHT)
    d.text((s(x + 190 * scale), s(py + 5 * scale)), "103.xx.xx.42", font=F("reg", 9 * scale), fill=DIM)
    # metrics grid
    gy = cy + 112 * scale
    mw = (pw - 14 * 2 - 8 * scale) / (2 * scale)
    cells = [("Residential Quality", "98%", EMERALD), ("Latency", "18 ms", TEXT),
             ("Uptime", "01:02:05", TEXT), ("Network", "Stable", EMERALD)]
    for i, (lab, val, col) in enumerate(cells):
        cxp = x + 14 + (i % 2) * (mw + 8 * scale)
        cyp = gy + (i // 2) * (50 * scale)
        rrect(d, (s(cxp), s(cyp), s(cxp + mw), s(cyp + 44 * scale)), radius=s(10), fill=BG_HIGHER, outline=BORDER, width=SS)
        d.text((s(cxp + 10), s(cyp + 8)), lab, font=F("reg", 8 * scale), fill=MUTED)
        d.text((s(cxp + 10), s(cyp + 22)), val, font=F("bold", 14 * scale), fill=col)
    # connect button
    by = gy + 108 * scale
    rrect(d, (s(x + 14), s(by), s(x + pw - 14), s(by + 36 * scale)), radius=s(11 * scale), fill=(38, 197, 94, 30), outline=(74, 222, 128, 120), width=SS)
    text_center(d, s(x + pw / 2), s(by + 10 * scale), "Pause Node", F("bold", 12 * scale), EMERALD_LIGHT)
    return pw, ph


# ==============================================================================
# 1. HERO — Live extension popup + Genesis node
# ==============================================================================
img = new_canvas()
d = ImageDraw.Draw(img)
# left copy
d.text((s(70), s(150)), "Turn Idle Uptime", font=F("bold", 52), fill=TEXT)
d.text((s(70), s(210)), "Into Epoch 1 Rewards", font=F("bold", 52), fill=EMERALD)
d.text((s(70), s(292)), "Benchmark public-endpoint latency and residential uptime.\nNo proxy routing. No browsing data accessed.", font=F("reg", 18), fill=MUTED)
bx = s(70)
for lab in ["Zero Proxy Routing", "100% Privacy", "2.0x Pioneer Boost"]:
    bx = badge(d, bx / SS, 360, lab, F("semi", 14)) 
# right popup
popup_mockup(img, 870, 150, scale=1.35)
finish(img, "01-hero-node.png")


# ==============================================================================
# 2. DASHBOARD OVERVIEW — real-time web portal
# ==============================================================================
img = new_canvas()
d = ImageDraw.Draw(img)
d.text((s(70), s(70)), "Real-Time Web Portal", font=F("bold", 40), fill=TEXT)
d.text((s(70), s(120)), "Daily harvest, rank progression, and live node status.", font=F("reg", 16), fill=MUTED)
cx, cy, cw, ch = browser_frame(img, 70, 180, 1140, 560)
d = ImageDraw.Draw(img)
# rank + streak row
rrect(d, (s(cx + 24), s(cy + 20), s(cx + cw - 24), s(cy + 92)), radius=s(12), fill=BG_HIGHER, outline=BORDER, width=SS)
d.text((s(cx + 44), s(cy + 34)), "Genesis Tier: Silver Operator", font=F("bold", 18), fill=TEXT)
badge(d, cx + 44, cy + 62, "12-day streak · 1.2x uptime", F("semi", 12))
d.text((s(cx + cw - 220), s(cy + 40)), "Node Connected", font=F("bold", 14), fill=EMERALD)
d.text((s(cx + cw - 220), s(cy + 62)), "103.xx.xx.42 · 98%", font=F("reg", 12), fill=MUTED)
# 30-day bar chart
rrect(d, (s(cx + 24), s(cy + 108), s(cx + cw - 24), s(cy + ch - 24)), radius=s(12), fill=(10, 15, 12), outline=BORDER, width=SS)
d.text((s(cx + 44), s(cy + 124)), "Daily Harvest Statistics (Epoch 1)", font=F("bold", 14), fill=TEXT)
import math
n = 30
chart_x0 = cx + 60
chart_w = cw - 120
chart_base = cy + ch - 70
bar_slot = chart_w / n
for i in range(n):
    val = (0.25 + 0.6 * abs(math.sin(i * 0.5)) + (0.15 if i == n - 1 else 0))
    bh = (ch - 260) * val
    bx = chart_x0 + i * bar_slot
    col = EMERALD if i == n - 1 else (28, 48, 38)
    rrect(d, (s(bx), s(chart_base - bh), s(bx + bar_slot - 3), s(chart_base)), radius=s(3), fill=col)
finish(img, "02-dashboard-overview.png")


# ==============================================================================
# 3. REFERRAL CASCADE — 3-tier 20/10/5 + 100h milestone
# ==============================================================================
img = new_canvas()
d = ImageDraw.Draw(img)
d.text((s(70), s(80)), "3-Tier Referral Network", font=F("bold", 44), fill=TEXT)
d.text((s(70), s(136)), "Non-dilutive commission cascade across your lineage.", font=F("reg", 17), fill=MUTED)
tiers = [("Tier 1", "20%", "Direct invites"), ("Tier 2", "10%", "Sub-network"), ("Tier 3", "5%", "Extended")]
cw = 340
for i, (t, pct, sub) in enumerate(tiers):
    x = 70 + i * (cw + 40)
    y = 230
    rrect(d, (s(x), s(y), s(x + cw), s(y + 250)), radius=s(18), fill=BG_ELEVATED, outline=BORDER, width=SS)
    d.text((s(x + 28), s(y + 28)), t, font=F("semi", 18), fill=MUTED)
    d.text((s(x + 28), s(y + 60)), pct, font=F("bold", 64), fill=EMERALD)
    d.text((s(x + 28), s(y + 170)), sub, font=F("reg", 15), fill=TEXT)
# milestone banner
my = 540
rrect(d, (s(70), s(my), s(70 + 3 * cw + 80), s(my + 150)), radius=s(18), fill=(34, 197, 94, 22), outline=(74, 222, 128, 110), width=SS)
d.text((s(100), s(my + 28)), "100-Hour Uptime Milestone Bonus", font=F("bold", 24), fill=TEXT)
d.text((s(100), s(my + 74)), "+5,000 referee  ·  +2,500 referrer", font=F("bold", 22), fill=EMERALD_LIGHT)
d.text((s(100), s(my + 112)), "Unlocked once a referee reaches 100 cumulative qualifying uptime hours.", font=F("reg", 14), fill=MUTED)
finish(img, "03-referral-cascade.png")


# ==============================================================================
# 4. TELEMETRY BENCHMARK — latency & uptime measurement
# ==============================================================================
img = new_canvas()
d = ImageDraw.Draw(img)
d.text((s(70), s(80)), "Lightweight Latency Benchmarking", font=F("bold", 42), fill=TEXT)
d.text((s(70), s(136)), "Real RTT timing to a fixed public-endpoint allowlist — zero proxy traffic.", font=F("reg", 16), fill=MUTED)
# left: endpoint list with ms
rrect(d, (s(70), s(220), s(620), s(700)), radius=s(18), fill=BG_ELEVATED, outline=BORDER, width=SS)
d.text((s(98), s(244)), "Measured public endpoints", font=F("bold", 16), fill=TEXT)
rows = [("aetheronnode.com/api/health", "18 ms", EMERALD), ("Public DNS resolver", "24 ms", EMERALD),
        ("CDN edge /", "31 ms", TEXT), ("Stability (jitter)", "Low · 96%", EMERALD)]
for i, (name, ms, col) in enumerate(rows):
    ry = 300 + i * 90
    rrect(d, (s(98), s(ry), s(592), s(ry + 70)), radius=s(12), fill=BG_HIGHER, outline=BORDER, width=SS)
    d.text((s(118), s(ry + 14)), name, font=F("semi", 14), fill=TEXT)
    d.text((s(118), s(ry + 38)), "GET · measured round-trip", font=F("reg", 11), fill=DIM)
    d.text((s(500), s(ry + 24)), ms, font=F("bold", 20), fill=col)
# right: privacy callouts
rx = 660
items = [("No browsing history read", "Only fixed allowlist pings."),
         ("No proxy / VPN routing", "Your traffic is never tunneled."),
         ("Residential classification", "Datacenter/VPN accrue 0 pts.")]
for i, (t1, t2) in enumerate(items):
    y = 240 + i * 150
    rrect(d, (s(rx), s(y), s(rx + 550), s(y + 120)), radius=s(16), fill=BG_ELEVATED, outline=BORDER, width=SS)
    d.ellipse((s(rx + 24), s(y + 40), s(rx + 24) + s(14), s(y + 54) + s(14)), fill=EMERALD)
    d.text((s(rx + 56), s(y + 26)), t1, font=F("bold", 18), fill=TEXT)
    d.text((s(rx + 56), s(y + 58)), t2, font=F("reg", 14), fill=MUTED)
finish(img, "04-telemetry-benchmark.png")


# ==============================================================================
# 5. PRIVACY FIRST — zero-knowledge & control
# ==============================================================================
img = new_canvas()
d = ImageDraw.Draw(img)
d.text((s(70), s(80)), "Privacy-First by Design", font=F("bold", 46), fill=TEXT)
d.text((s(70), s(140)), "You stay in full control of your node and your data.", font=F("reg", 17), fill=MUTED)
cards = [
    ("No Browsing History Read", "History, tabs, cookies and page content are never inspected."),
    ("One-Click Pause", "Disconnect the node instantly from the extension popup."),
    ("Encrypted JWT Sync", "Session tokens sync securely between dashboard and extension."),
    ("Minimal Permissions", "Only storage, tabs and alarms — all actively used."),
]
cw2, ch2 = 540, 200
for i, (t1, t2) in enumerate(cards):
    x = 70 + (i % 2) * (cw2 + 40)
    y = 230 + (i // 2) * (ch2 + 40)
    rrect(d, (s(x), s(y), s(x + cw2), s(y + ch2)), radius=s(18), fill=BG_ELEVATED, outline=BORDER, width=SS)
    rrect(d, (s(x + 28), s(y + 28), s(x + 28) + s(44), s(y + 28) + s(44)), radius=s(12), fill=(34, 197, 94, 30), outline=(74, 222, 128, 120), width=SS)
    d.text((s(x + 40), s(y + 34)), "\u2713", font=F("bold", 24), fill=EMERALD_LIGHT)
    d.text((s(x + 92), s(y + 34)), t1, font=F("bold", 22), fill=TEXT)
    # wrap subtitle
    words = t2.split()
    line, lines = "", []
    for wd in words:
        test = (line + " " + wd).strip()
        if d.textbbox((0, 0), test, font=F("reg", 15))[2] > s(cw2 - 120):
            lines.append(line); line = wd
        else:
            line = test
    lines.append(line)
    for j, ln in enumerate(lines):
        d.text((s(x + 92), s(y + 78 + j * 26)), ln, font=F("reg", 15), fill=MUTED)
finish(img, "05-privacy-first.png")

print("SCREENSHOTS GENERATED.")