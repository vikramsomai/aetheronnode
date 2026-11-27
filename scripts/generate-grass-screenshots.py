import math, os
from PIL import Image, ImageDraw, ImageFilter

os.makedirs('store-assets', exist_ok=True)
W, H = 1280, 800

# Load chosen emblem
emblem = Image.open('store-assets/master-icon-1024.png').convert('RGBA')

def draw_rounded_rect(draw, bbox, radius, fill, outline=None, width=1):
    draw.rounded_rectangle(bbox, radius=radius, fill=fill, outline=outline, width=width)

# Helper to draw a sleek laptop mockup
def draw_laptop_mockup(canvas, lx, ly, lw, lh, screen_draw_fn):
    sw = lw - 30
    sh = lh - 40
    sx = lx + 15
    sy = ly + 15
    
    # 1. Soft drop shadow under laptop base
    shadow = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    sd = ImageDraw.Draw(shadow)
    sd.ellipse((lx - 40, ly + lh - 15, lx + lw + 40, ly + lh + 45), fill=(0, 0, 0, 50))
    shadow = shadow.filter(ImageFilter.GaussianBlur(16))
    canvas.paste(shadow, (0, 0), shadow)
    
    cd = ImageDraw.Draw(canvas)
    
    # 2. Laptop Lid Outer Bezel (Sleek dark matte titanium)
    draw_rounded_rect(cd, (lx, ly, lx + lw, ly + lh), 18, fill=(24, 28, 25), outline=(45, 55, 48), width=2)
    
    # Webcam dot
    cd.ellipse((lx + lw // 2 - 3, ly + 6, lx + lw // 2 + 3, ly + 12), fill=(10, 14, 12))
    
    # 3. Inside Screen
    screen_img = Image.new('RGB', (sw, sh), (12, 17, 14))
    sd_screen = ImageDraw.Draw(screen_img)
    screen_draw_fn(sd_screen, sw, sh)
    
    canvas.paste(screen_img, (sx, sy))
    cd.rectangle((sx, sy, sx + sw, sy + sh), outline=(30, 42, 35), width=1)
    
    # 4. Laptop Base / Keyboard Hinge
    bx0, by0 = lx - 40, ly + lh - 6
    bx1, by1 = lx + lw + 40, ly + lh + 18
    draw_rounded_rect(cd, (bx0, by0, bx1, by1), 8, fill=(35, 42, 38), outline=(60, 72, 65), width=1)
    notch_w = 90
    nx = lx + (lw - notch_w) // 2
    draw_rounded_rect(cd, (nx, by0, nx + notch_w, by0 + 8), 4, fill=(18, 24, 20))

# ==============================================================================
# SCREENSHOT 1: Unlimited internet plan? Rent what you don't use
# ==============================================================================
img1 = Image.new('RGB', (W, H), (250, 252, 250))
d1 = ImageDraw.Draw(img1)

# Subtle ambient contour waves in bottom-left (Grass style)
for r in [280, 360, 440, 520, 600]:
    d1.arc((-150, 250, r, 650 + r // 2), start=280, end=400, fill=(210, 240, 220), width=2)
for r in [320, 420, 520]:
    d1.arc((-180, 220, r, 700 + r // 2), start=270, end=390, fill=(0, 208, 214), width=1)

# Top Left Brand Pill: [Icon + 'aetheron']
pill_w, pill_h = 160, 48
draw_rounded_rect(d1, (80, 55, 80 + pill_w, 55 + pill_h), 24, fill=(18, 26, 21), outline=(0, 208, 214), width=1)
emb_pill = emblem.resize((32, 32), Image.Resampling.LANCZOS)
img1.paste(emb_pill, (92, 63), emb_pill)
d1.text((134, 69), 'aetheron', fill=(255, 255, 255))

# Center-Top Catchy Headline
d1.text((340, 45), 'Unlimited internet plan?', fill=(12, 18, 14))
d1.text((340, 80), 'Rent what you do not use', fill=(0, 165, 140))

def draw_dash_screen1(sd, sw, sh):
    draw_rounded_rect(sd, (15, 12, sw - 15, 48), 8, fill=(18, 26, 21), outline=(28, 40, 32))
    sd.text((30, 22), 'aetheron', fill=(255, 255, 255))
    sd.text((110, 22), 'Dashboard', fill=(0, 208, 214))
    
    draw_rounded_rect(sd, (sw - 230, 18, sw - 130, 42), 6, fill=(25, 38, 30))
    sd.text((sw - 215, 24), 'Epoch 1 Genesis', fill=(255, 255, 255))
    
    draw_rounded_rect(sd, (sw - 120, 18, sw - 25, 42), 6, fill=(6, 87, 57))
    sd.text((sw - 105, 24), 'Connected', fill=(0, 208, 214))

    m_w = (sw - 50) // 3
    draw_rounded_rect(sd, (15, 58, 15 + m_w, 128), 8, fill=(16, 23, 19), outline=(28, 40, 32))
    sd.text((25, 66), 'EPOCH 1 EARNINGS', fill=(120, 140, 130))
    sd.text((25, 84), '1,482.50 $AETH', fill=(0, 208, 214))
    sd.text((25, 108), '+1.25/m uptime rate', fill=(180, 210, 195))

    draw_rounded_rect(sd, (25 + m_w, 58, 25 + 2 * m_w, 128), 8, fill=(16, 23, 19), outline=(28, 40, 32))
    sd.text((35 + m_w, 66), 'NETWORK QUALITY', fill=(120, 140, 130))
    sd.text((35 + m_w, 84), '98% Residential', fill=(39, 201, 63))
    sd.text((35 + m_w, 108), '1.0x Full Multiplier', fill=(180, 210, 195))

    draw_rounded_rect(sd, (35 + 2 * m_w, 58, sw - 15, 128), 8, fill=(16, 23, 19), outline=(28, 40, 32))
    sd.text((45 + 2 * m_w, 66), 'BANDWIDTH SHARED', fill=(120, 140, 130))
    sd.text((45 + 2 * m_w, 84), '4.82 GB', fill=(255, 255, 255))
    sd.text((45 + 2 * m_w, 108), '+1.50 pts/MB verified', fill=(180, 210, 195))

    draw_rounded_rect(sd, (15, 138, sw - 15, 250), 8, fill=(15, 21, 18), outline=(25, 36, 29))
    sd.text((25, 148), 'Daily Harvest Statistics (Epoch 1)', fill=(130, 150, 140))
    
    days_data = [('Day 1', 1200), ('Day 2', 1850), ('Day 3', 2100), ('Day 4', 2400), ('Day 5', 2950), ('Day 6', 3600), ('Day 7 (Live)', 4820)]
    bar_w = 60
    for idx, (d_name, val) in enumerate(days_data):
        bx = 35 + idx * 82
        h_pct = val / 5000
        bar_h = int(60 * h_pct)
        draw_rounded_rect(sd, (bx, 225 - bar_h, bx + bar_w, 225), 4, fill=(0, 208, 214) if idx == 6 else (28, 44, 35))
        sd.text((bx + 4, 230), d_name.split()[0], fill=(120, 140, 130))

    draw_rounded_rect(sd, (15, 260, sw - 15, sh - 15), 8, fill=(15, 21, 18), outline=(25, 36, 29))
    sd.text((25, 270), 'Your Connected Devices & Nodes', fill=(130, 150, 140))
    
    draw_rounded_rect(sd, (25, 295, sw - 25, 340), 6, fill=(19, 28, 23))
    sd.ellipse([35, 310, 47, 322], fill=(0, 208, 214))
    sd.text((55, 308), 'Primary Workstation (Chrome Extension)', fill=(255, 255, 255))
    sd.text((360, 308), 'IP: 192.168.1.166 (Residential)', fill=(130, 150, 140))
    sd.text((540, 308), 'Quality: 98%', fill=(0, 208, 214))
    sd.text((640, 308), 'ONLINE', fill=(39, 201, 63))

draw_laptop_mockup(img1, lx=260, ly=160, lw=760, lh=520, screen_draw_fn=draw_dash_screen1)

# Floating Card 1 (Left): MY EARNINGS
fc1_x, fc1_y, fc1_w, fc1_h = 150, 260, 250, 145
shadow1 = Image.new('RGBA', (W, H), (0, 0, 0, 0))
sd1 = ImageDraw.Draw(shadow1)
sd1.rounded_rectangle((fc1_x - 10, fc1_y - 5, fc1_x + fc1_w + 10, fc1_y + fc1_h + 15), radius=20, fill=(0, 0, 0, 45))
shadow1 = shadow1.filter(ImageFilter.GaussianBlur(14))
img1.paste(shadow1, (0, 0), shadow1)

draw_rounded_rect(d1, (fc1_x, fc1_y, fc1_x + fc1_w, fc1_y + fc1_h), 18, fill=(255, 255, 255), outline=(225, 235, 228), width=1)
d1.text((fc1_x + 20, fc1_y + 18), 'MY EARNINGS', fill=(120, 135, 125))

emb_fc1 = emblem.resize((36, 36), Image.Resampling.LANCZOS)
img1.paste(emb_fc1, (fc1_x + 20, fc1_y + 44), emb_fc1)
d1.text((fc1_x + 65, fc1_y + 48), '1,482.50 $AETH', fill=(12, 18, 14))
d1.text((fc1_x + 20, fc1_y + 92), 'Keep running in the background\nto earn constantly!', fill=(90, 110, 100))

# Floating Callout Badge 2 (Right): Track Your Earnings!
fc2_x, fc2_y, fc2_w, fc2_h = 880, 460, 230, 52
shadow2 = Image.new('RGBA', (W, H), (0, 0, 0, 0))
sd2 = ImageDraw.Draw(shadow2)
sd2.rounded_rectangle((fc2_x - 10, fc2_y - 5, fc2_x + fc2_w + 10, fc2_y + fc2_h + 12), radius=16, fill=(0, 208, 214, 80))
shadow2 = shadow2.filter(ImageFilter.GaussianBlur(12))
img1.paste(shadow2, (0, 0), shadow2)

draw_rounded_rect(d1, (fc2_x, fc2_y, fc2_x + fc2_w, fc2_y + fc2_h), 14, fill=(200, 255, 220), outline=(0, 208, 214), width=1)
d1.text((fc2_x + 35, fc2_y + 18), 'Track Your Earnings!', fill=(6, 87, 57))

img1.save('store-assets/screenshot-1-grass-style.png', 'PNG')
img1.save('store-assets/screenshot-1-node-active-1280x800.png', 'PNG')

# ==============================================================================
# SCREENSHOT 2: Rewards Add Up (Multi-Device Fleet & Passive Rewards)
# ==============================================================================
img2 = Image.new('RGB', (W, H), (250, 252, 250))
d2 = ImageDraw.Draw(img2)

for r in [280, 360, 440, 520, 600]:
    d2.arc((1280 - r // 2, 250, 1280 + 150, 650 + r // 2), start=100, end=260, fill=(210, 240, 220), width=2)

draw_rounded_rect(d2, (80, 55, 80 + pill_w, 55 + pill_h), 24, fill=(18, 26, 21), outline=(0, 208, 214), width=1)
img2.paste(emb_pill, (92, 63), emb_pill)
d2.text((134, 69), 'aetheron', fill=(255, 255, 255))

d2.text((340, 45), 'Rewards Add Up', fill=(12, 18, 14))
d2.text((340, 80), 'Explore & gain unique passive rewards as you browse', fill=(0, 165, 140))

def draw_dash_screen2(sd, sw, sh):
    draw_rounded_rect(sd, (15, 12, sw - 15, 48), 8, fill=(18, 26, 21), outline=(28, 40, 32))
    sd.text((30, 22), 'aetheron', fill=(255, 255, 255))
    sd.text((110, 22), 'Fleet & Referral Network', fill=(0, 208, 214))

    c_w = (sw - 40) // 2
    draw_rounded_rect(sd, (15, 58, 15 + c_w, 135), 8, fill=(16, 23, 19), outline=(28, 40, 32))
    sd.text((25, 68), 'TOTAL NETWORK HARVEST', fill=(120, 140, 130))
    sd.text((25, 90), '24,850.50 $AETH', fill=(0, 208, 214))
    sd.text((25, 115), '3 Devices Online  •  3-Tier Active', fill=(180, 210, 195))

    draw_rounded_rect(sd, (25 + c_w, 58, sw - 15, 135), 8, fill=(16, 23, 19), outline=(28, 40, 32))
    sd.text((35 + c_w, 68), '3-TIER REFERRAL COMMISSION', fill=(120, 140, 130))
    sd.text((35 + c_w, 90), '+9,610.00 pts', fill=(39, 201, 63))
    sd.text((35 + c_w, 115), '20% Tier 1  •  10% Tier 2  •  5% Tier 3', fill=(180, 210, 195))

    sd.text((20, 152), 'Active Multi-Device Nodes', fill=(130, 150, 140))
    fleet = [
        ('Primary Laptop (Chrome Extension)', 'Residential (1.0x)', '98%', '1,482 pts', 'ONLINE'),
        ('Desktop Workstation (Daemon)', 'Residential (1.0x)', '100%', '14,920 pts', 'ONLINE'),
        ('Mobile Node (Ambient Worker)', 'Residential (1.0x)', '94%', '8,448 pts', 'ONLINE')
    ]
    for idx, (f_name, f_ip, f_q, f_pts, f_st) in enumerate(fleet):
        fy = 175 + idx * 56
        draw_rounded_rect(sd, (15, fy, sw - 15, fy + 48), 6, fill=(15, 21, 18), outline=(25, 36, 29))
        sd.ellipse([28, fy + 18, 38, fy + 28], fill=(0, 208, 214))
        sd.text((50, fy + 16), f_name, fill=(255, 255, 255))
        sd.text((360, fy + 16), f_ip, fill=(130, 150, 140))
        sd.text((500, fy + 16), f'Quality: {f_q}', fill=(0, 208, 214))
        sd.text((610, fy + 16), f_pts, fill=(255, 255, 255))

draw_laptop_mockup(img2, lx=260, ly=160, lw=760, lh=520, screen_draw_fn=draw_dash_screen2)

fc3_x, fc3_y, fc3_w, fc3_h = 150, 280, 250, 135
shadow3 = Image.new('RGBA', (W, H), (0, 0, 0, 0))
sd3 = ImageDraw.Draw(shadow3)
sd3.rounded_rectangle((fc3_x - 10, fc3_y - 5, fc3_x + fc3_w + 10, fc3_y + fc3_h + 15), radius=20, fill=(0, 0, 0, 45))
shadow3 = shadow3.filter(ImageFilter.GaussianBlur(14))
img2.paste(shadow3, (0, 0), shadow3)

draw_rounded_rect(d2, (fc3_x, fc3_y, fc3_x + fc3_w, fc3_y + fc3_h), 18, fill=(255, 255, 255), outline=(225, 235, 228), width=1)
d2.text((fc3_x + 20, fc3_y + 18), 'MULTI-DEVICE FLEET', fill=(120, 135, 125))
d2.text((fc3_x + 20, fc3_y + 44), '3 Nodes Active', fill=(12, 18, 14))
d2.text((fc3_x + 20, fc3_y + 76), 'All devices synced seamlessly\nunder your single account.', fill=(90, 110, 100))

fc4_x, fc4_y, fc4_w, fc4_h = 880, 460, 230, 52
shadow4 = Image.new('RGBA', (W, H), (0, 0, 0, 0))
sd4 = ImageDraw.Draw(shadow4)
sd4.rounded_rectangle((fc4_x - 10, fc4_y - 5, fc4_x + fc4_w + 10, fc4_y + fc4_h + 12), radius=16, fill=(0, 208, 214, 80))
shadow4 = shadow4.filter(ImageFilter.GaussianBlur(12))
img2.paste(shadow4, (0, 0), shadow4)

draw_rounded_rect(d2, (fc4_x, fc4_y, fc4_x + fc4_w, fc4_y + fc4_h), 14, fill=(200, 255, 220), outline=(0, 208, 214), width=1)
d2.text((fc4_x + 25, fc4_y + 18), 'Multi-Device Sync!', fill=(6, 87, 57))

img2.save('store-assets/screenshot-2-grass-style.png', 'PNG')
img2.save('store-assets/screenshot-2-fleet-dashboard-1280x800.png', 'PNG')

print('GRASS-STYLE SCREENSHOTS GENERATED!')
