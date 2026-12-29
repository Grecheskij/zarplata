#!/usr/bin/env python3
"""Сборка «Пора»: src/ -> site/. Запуск: python3 build.py  (для иконок нужен Pillow)"""
import base64, hashlib, json, pathlib, re, shutil
from PIL import Image, ImageDraw
R = pathlib.Path(__file__).resolve().parent; S = R / 'src'; O = R.parent / 'pora' if (R.parent / 'pora').is_dir() else R / 'site'; O.mkdir(exist_ok=True)   # в репозитории сайт лежит рядом, в папке pora
rd = lambda p: (S / p).read_text('utf8')
ver = (R / 'VERSION').read_text().strip()
def icon(n):
    k = 4; im = Image.new('RGB', (n * k, n * k), '#ff6a2b'); d = ImageDraw.Draw(im); c = n * k / 2; r = n * k * .29; w = n * k * .095
    d.arc((c - r, c - r, c + r, c + r), 0, 360, fill='#ff9a6d', width=round(w))
    d.arc((c - r, c - r, c + r, c + r), -90, 180, fill='#14171c', width=round(w))
    import math
    for a in (-90, 180):
        x = c + (r - w / 2) * math.cos(math.radians(a)); y = c + (r - w / 2) * math.sin(math.radians(a)); d.ellipse((x - w / 2, y - w / 2, x + w / 2, y + w / 2), fill='#14171c')
    p = [(c - r * .36, c + r * .03), (c - r * .09, c + r * .3), (c + r * .36, c - r * .24)]
    w *= .82
    d.line(p, fill='#14171c', width=round(w), joint='curve')
    for x, y in p: d.ellipse((x - w / 2, y - w / 2, x + w / 2, y + w / 2), fill='#14171c')
    im.resize((n, n), Image.LANCZOS).quantize(64).save(O / f'icon-{n}.png', optimize=True)
icon(180); icon(512)
strip = lambda s: re.sub(r"\nif \(typeof module !== 'undefined'\)[^\n]*\n?", '\n', s)
js = '\n'.join([strip(rd('engine.js')), strip(rd('push.js')), rd('app.js')]).replace('@@VER@@', ver)
assert '</script' not in js.lower()
block = '\n' + js + '\n'                                   # ровно то, что окажется между <script> и </script>
h = "'sha256-" + base64.b64encode(hashlib.sha256(block.encode()).digest()).decode() + "'"
page = rd('page.html').replace('@@CSS@@', rd('style.css').strip()).replace('\n@@JS@@\n', block).replace('@@HASH@@', h)
assert '@@' not in page.replace('@media', '').replace('@keyframes', '')
(O / 'index.html').write_text(page, 'utf8')
sw = rd('sw.js').replace('/*@@ENGINE@@*/', strip(rd('engine.js'))).replace('@@VER@@', ver)
(O / 'sw.js').write_text(sw, 'utf8')
(O / 'manifest.webmanifest').write_text(json.dumps({"name": "Пора", "short_name": "Пора", "description": "Напоминания о делах с повтором", "lang": "ru", "id": "./", "start_url": "./", "scope": "./", "display": "standalone", "background_color": "#eef0f3", "theme_color": "#eef0f3", "icons": [{"src": f"icon-{n}.png", "sizes": f"{n}x{n}", "type": "image/png"} for n in (180, 512)]}, ensure_ascii=False, indent=1), 'utf8')
shutil.copyfile(R / 'sender' / 'budilnik.gs', O / 'budilnik.txt')
print('версия', ver, 'страница', len(page.encode()), 'байт, sw', len(sw.encode()), 'байт')
