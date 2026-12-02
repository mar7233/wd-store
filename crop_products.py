"""Crop product thumbnails from the normalized look drawings (900x1500 RGBA)."""
import json
from PIL import Image
cat = json.load(open('src/data/catalog.json'))
sheet = []
for p in cat['products']:
    x, y, h = p['crop']
    im = Image.open(f"public/assets/looks/{p['look']}.webp")
    ch = int(h * 1500); cw = int(ch * 0.8)
    cx, cy = x / 100 * 900, y / 100 * 1500
    l = int(min(max(cx - cw / 2, -cw * 0.1), 900 - cw * 0.9)); t = int(min(max(cy - ch / 2, 0), 1500 - ch))
    tile = Image.new('RGBA', (cw, ch), (0, 0, 0, 0))
    tile.paste(im.crop((l, t, l + cw, t + ch)), (0, 0))
    out = tile.resize((600, 750), Image.LANCZOS)
    out.save(f"public/assets/products/{p['slug']}.webp", quality=82, method=6)
    sheet.append(out)
cols = 8; rows = (len(sheet) + cols - 1) // cols
S = Image.new('RGB', (cols * 150, rows * 188), (236, 230, 220))
for i, s in enumerate(sheet):
    S.paste(s.resize((150, 188)), ((i % cols) * 150, (i // cols) * 188), s.resize((150, 188)))
S.save('/tmp/sheet.png'); print(len(sheet))
