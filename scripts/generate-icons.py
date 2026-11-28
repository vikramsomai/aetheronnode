"""Generate crisp Aetheron Æ extension icons + SVG master, and wire manifest paths.

Outputs (to extension/icons/):
  icon-16.png, icon-32.png, icon-48.png, icon-128.png (128 has a 16px margin)
SVG master (to web/public/logo.svg and store-assets/logo.svg).
Also updates extension/manifest.json icons + action.default_icon to the new paths.
"""

import json
import os
from brand_common import squircle_icon

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ICON_DIR = os.path.join(ROOT, "extension", "icons")
os.makedirs(ICON_DIR, exist_ok=True)
os.makedirs(os.path.join(ROOT, "store-assets"), exist_ok=True)
os.makedirs(os.path.join(ROOT, "web", "public"), exist_ok=True)

# Raster icons
specs = [
    ("icon-16.png", 16, False),
    ("icon-32.png", 32, False),
    ("icon-48.png", 48, False),
    ("icon-128.png", 128, True),  # 96px artwork + 16px transparent margin
]
for name, size, margin in specs:
    img = squircle_icon(size, supersample=12 if size <= 48 else 8, with_margin=margin)
    img.save(os.path.join(ICON_DIR, name), "PNG")
    print(f"  icon {name:14s} {size}x{size}")

# SVG master (clean scalable vector)
svg = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#16A34A"/>
      <stop offset="1" stop-color="#22C55E"/>
    </linearGradient>
    <clipPath id="c"><rect x="4" y="4" width="120" height="120" rx="26" ry="26"/></clipPath>
  </defs>
  <rect x="4" y="4" width="120" height="120" rx="26" ry="26" fill="url(#g)"/>
  <g clip-path="url(#c)">
    <rect x="5" y="5" width="118" height="118" rx="25" ry="25" fill="none" stroke="#4ADE80" stroke-opacity="0.85" stroke-width="1.5"/>
  </g>
  <text x="64" y="64" text-anchor="middle" dominant-baseline="central"
        font-family="'Segoe UI', Arial, Helvetica, sans-serif" font-weight="800"
        font-size="84" fill="#050A07">Æ</text>
</svg>
"""
for svg_path in [
    os.path.join(ROOT, "web", "public", "logo.svg"),
    os.path.join(ROOT, "store-assets", "logo.svg"),
]:
    with open(svg_path, "w", encoding="utf-8") as fh:
        fh.write(svg)
    print(f"  svg   {os.path.relpath(svg_path, ROOT)}")

# Wire manifest icon paths
manifest_path = os.path.join(ROOT, "extension", "manifest.json")
with open(manifest_path, "r", encoding="utf-8") as fh:
    manifest = json.load(fh)

icons = {
    "16": "icons/icon-16.png",
    "32": "icons/icon-32.png",
    "48": "icons/icon-48.png",
    "128": "icons/icon-128.png",
}
manifest["icons"] = icons
manifest.setdefault("action", {})["default_icon"] = icons
with open(manifest_path, "w", encoding="utf-8") as fh:
    json.dump(manifest, fh, indent=2, ensure_ascii=False)
    fh.write("\n")
print("  manifest.json icons -> icons/icon-{16,32,48,128}.png")
print("ICONS GENERATED.")