"""Generate the Aetheron Æ favicon set for the Next.js App Router (web/src/app/).

File-based icons (favicon.ico, icon.svg, apple-icon.png) are auto-linked by Next.js
and take precedence over the legacy default, so the browser tab shows the Aetheron
Æ mark instead of the Next/Vercel default triangle.
"""

import os
import shutil
from brand_common import squircle_icon

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
APP = os.path.join(ROOT, "web", "src", "app")
os.makedirs(APP, exist_ok=True)

# 1. favicon.ico — multi-resolution from a crisp 256px master.
master = squircle_icon(256, supersample=8)
master.save(
    os.path.join(APP, "favicon.ico"),
    format="ICO",
    sizes=[(16, 16), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)],
)
print("  favicon.ico  16/32/48/64/128/256")

# 2. icon.svg — scalable vector master (modern browsers prefer this).
shutil.copyfile(
    os.path.join(ROOT, "web", "public", "logo.svg"),
    os.path.join(APP, "icon.svg"),
)
print("  icon.svg")

# 3. apple-icon.png — 180x180 for iOS/Safari pinned tabs & bookmarks.
squircle_icon(180, supersample=8).save(os.path.join(APP, "apple-icon.png"), "PNG")
print("  apple-icon.png  180x180")

print("FAVICON SET GENERATED.")