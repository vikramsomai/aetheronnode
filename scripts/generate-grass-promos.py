import math, os
from PIL import Image, ImageDraw, ImageFilter

os.makedirs('store-assets', exist_ok=True)

emblem = Image.open('store-assets/master-icon-1024.png').convert('RGBA')

def draw_rounded_rect(draw, bbox, radius, fill, outline=None, width=1):
    draw.rounded_rectangle(bbox, radius=radius, fill=fill, outline=outline, width=width)

# ==============================================================================
# 1. SMALL PROMO TILE (440 x 280) - Clean Grass Style
# ==============================================================================
PW, PH = 440, 280
tile = Image.new('RGB', (PW, PH), (250, 252, 250))
dt = ImageDraw.Draw(tile)

# Subtle emerald contour wave in bottom-left
for r in [120, 160, 200, 240]:
    dt.arc((-50, 100, r, 200 + r // 2), start=280, end=400, fill=(210, 240, 220), width=2)
dt.arc((-60, 90, 180, 300), start=270, end=390, fill=(0, 208, 214, 120), width=1)

# Brand Pill Top Left
pill_w, pill_h = 130, 36
draw_rounded_rect(dt, (25, 22, 25 + pill_w, 22 + pill_h), 18, fill=(18, 26, 21), outline=(0, 208, 214), width=1)
emb_pill = emblem.resize((24, 24), Image.Resampling.LANCZOS)
tile.paste(emb_pill, (34, 28), emb_pill)
dt.text((66, 32), 'aetheron', fill=(255, 255, 255))

# Punchy Headline
dt.text((25, 75), 'Unlimited internet plan?', fill=(12, 18, 14))
dt.text((25, 100), 'Rent what you do not use', fill=(0, 165, 140))

# Floating Mini Earnings Card (Grass style with soft drop shadow)
cx0, cy0, cw, ch = 25, 145, 390, 105

shadow = Image.new('RGBA', (PW, PH), (0, 0, 0, 0))
sd = ImageDraw.Draw(shadow)
sd.rounded_rectangle((cx0 - 6, cy0 - 4, cx0 + cw + 6, cy0 + ch + 10), radius=16, fill=(0, 0, 0, 45))
shadow = shadow.filter(ImageFilter.GaussianBlur(10))
tile.paste(shadow, (0, 0), shadow)

# Card Body
draw_rounded_rect(dt, (cx0, cy0, cx0 + cw, cy0 + ch), 14, fill=(255, 255, 255), outline=(225, 235, 228), width=1)
dt.text((cx0 + 16, cy0 + 14), 'MY EARNINGS', fill=(120, 135, 125))

# Emblem + Points
emb_mini = emblem.resize((32, 32), Image.Resampling.LANCZOS)
tile.paste(emb_mini, (cx0 + 16, cy0 + 36), emb_mini)
dt.text((cx0 + 56, cy0 + 40), '1,482.50 $AETH', fill=(12, 18, 14))

# Status pill inside card
draw_rounded_rect(dt, (cx0 + cw - 120, cy0 + 36, cx0 + cw - 16, cy0 + 68), 8, fill=(200, 255, 220), outline=(0, 208, 214), width=1)
dt.text((cx0 + cw - 105, cy0 + 44), 'CONNECTED', fill=(6, 87, 57))

dt.text((cx0 + 16, cy0 + 78), 'Passive AI Bandwidth Mining • 100% Background', fill=(90, 110, 100))

tile.save('store-assets/promo-tile-small-440x280.png', 'PNG')

# ==============================================================================
# 2. MARQUEE PROMO TILE (1400 x 560) - Luxury Wide Banner
# ==============================================================================
MW, MH = 1400, 560
marquee = Image.new('RGB', (MW, MH), (250, 252, 250))
dm = ImageDraw.Draw(marquee)

# Contour waves in background
for r in [350, 450, 550, 650, 750]:
    dm.arc((-200, 150, r, 550 + r // 2), start=280, end=400, fill=(215, 240, 225), width=2)
for r in [400, 500, 600]:
    dm.arc((-220, 120, r, 600 + r // 2), start=270, end=390, fill=(0, 208, 214, 100), width=1)

# Left Side Content
# Brand Pill
draw_rounded_rect(dm, (80, 65, 240, 113), 24, fill=(18, 26, 21), outline=(0, 208, 214), width=1)
emb_m_pill = emblem.resize((32, 32), Image.Resampling.LANCZOS)
marquee.paste(emb_m_pill, (92, 73), emb_m_pill)
dm.text((134, 79), 'aetheron', fill=(255, 255, 255))

# Large Headlines
dm.text((80, 145), 'Unlimited internet plan?', fill=(12, 18, 14))
dm.text((80, 185), 'Rent what you do not use', fill=(0, 165, 140))
dm.text((80, 245), 'Turn idle bandwidth into daily $AETH tokens for AI training.\n100% zero hardware setup. Runs seamlessly in Chrome.', fill=(110, 130, 120))

# Action Button
draw_rounded_rect(dm, (80, 335, 340, 395), 14, fill=(18, 26, 21), outline=(0, 208, 214), width=1)
dm.text((120, 353), 'Add to Chrome — Free Node', fill=(0, 208, 214))

# Mini Value Chips
chips = ['✓ Verified 1.0x Residential', '✓ 3-Tier Multi-Referral', '✓ Bank-Grade Privacy']
for idx, chip in enumerate(chips):
    dm.text((80 + idx * 190, 425), chip, fill=(70, 95, 80))

# Right Side: Floating Laptop + Earnings Overlay
# Laptop Mockup on Right (lx=720, ly=100, lw=600, lh=400)
lx, ly, lw, lh = 720, 100, 600, 400
sw = lw - 24
sh = lh - 32
sx = lx + 12
sy = ly + 12

# Drop shadow for laptop
m_shadow = Image.new('RGBA', (MW, MH), (0, 0, 0, 0))
msd = ImageDraw.Draw(m_shadow)
msd.ellipse((lx - 30, ly + lh - 15, lx + lw + 30, ly + lh + 35), fill=(0, 0, 0, 50))
m_shadow = m_shadow.filter(ImageFilter.GaussianBlur(16))
marquee.paste(m_shadow, (0, 0), m_shadow)

# Laptop Lid
draw_rounded_rect(dm, (lx, ly, lx + lw, ly + lh), 16, fill=(24, 28, 25), outline=(45, 55, 48), width=2)
dm.ellipse((lx + lw // 2 - 3, ly + 5, lx + lw // 2 + 3, ly + 11), fill=(10, 14, 12))

# Screen
m_screen = Image.new('RGB', (sw, sh), (12, 17, 14))
ms = ImageDraw.Draw(m_screen)

# Screen UI
draw_rounded_rect(ms, (10, 10, sw - 10, 38), 6, fill=(18, 26, 21))
ms.text((20, 18), 'aetheron dashboard', fill=(255, 255, 255))
draw_rounded_rect(ms, (sw - 100, 15, sw - 18, 33), 4, fill=(6, 87, 57))
ms.text((sw - 90, 18), 'Connected', fill=(0, 208, 214))

# Screen stats
draw_rounded_rect(ms, (10, 48, sw // 2 - 5, 110), 6, fill=(16, 23, 19))
ms.text((18, 56), 'EPOCH 1 HARVEST', fill=(120, 140, 130))
ms.text((18, 76), '24,850.50 $AETH', fill=(0, 208, 214))

draw_rounded_rect(ms, (sw // 2 + 5, 48, sw - 10, 110), 6, fill=(16, 23, 19))
ms.text((sw // 2 + 15, 56), 'NETWORK QUALITY', fill=(120, 140, 130))
ms.text((sw // 2 + 15, 76), '98% Residential', fill=(39, 201, 63))

# Bar chart in screen
draw_rounded_rect(ms, (10, 120, sw - 10, 220), 6, fill=(15, 21, 18))
for i in range(7):
    bx = 25 + i * 75
    draw_rounded_rect(ms, (bx, 190 - (i * 8 + 20), bx + 45, 190), 3, fill=(0, 208, 214) if i == 6 else (28, 42, 34))

marquee.paste(m_screen, (sx, sy))

# Laptop base
bx0, by0 = lx - 30, ly + lh - 5
bx1, by1 = lx + lw + 30, ly + lh + 15
draw_rounded_rect(dm, (bx0, by0, bx1, by1), 8, fill=(35, 42, 38), outline=(60, 72, 65), width=1)

# Floating Earnings Card Overlaid on Laptop
mfc_x, mfc_y, mfc_w, mfc_h = 620, 220, 240, 135
card_shadow = Image.new('RGBA', (MW, MH), (0, 0, 0, 0))
csd = ImageDraw.Draw(card_shadow)
csd.rounded_rectangle((mfc_x - 8, mfc_y - 4, mfc_x + mfc_w + 8, mfc_y + mfc_h + 12), radius=18, fill=(0, 0, 0, 45))
card_shadow = card_shadow.filter(ImageFilter.GaussianBlur(12))
marquee.paste(card_shadow, (0, 0), card_shadow)

draw_rounded_rect(dm, (mfc_x, mfc_y, mfc_x + mfc_w, mfc_y + mfc_h), 16, fill=(255, 255, 255), outline=(225, 235, 228), width=1)
dm.text((mfc_x + 18, mfc_y + 16), 'MY EARNINGS', fill=(120, 135, 125))

emb_card = emblem.resize((32, 32), Image.Resampling.LANCZOS)
marquee.paste(emb_card, (mfc_x + 18, mfc_y + 40), emb_card)
dm.text((mfc_x + 60, mfc_y + 44), '1,482.50 $AETH', fill=(12, 18, 14))

dm.text((mfc_x + 18, mfc_y + 86), 'Keep running in the background\nto earn constantly!', fill=(90, 110, 100))

marquee.save('store-assets/promo-marquee-1400x560.png', 'PNG')

print('BOTH PROMO TILES GENERATED SUCCESSFULLY!')
