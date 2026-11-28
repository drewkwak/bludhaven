"""Spike A poster generator.

Real 2010 NYC tract geometry, SYNTHETIC values (smooth random field that grows
with the year). The point is realistic poster byte sizes, not real data.
Usage: python3 scripts/make_posters.py tracts.geojson public/posters
"""
import json, math, random, sys
from pathlib import Path
from PIL import Image, ImageDraw

src, out = sys.argv[1], Path(sys.argv[2])
out.mkdir(parents=True, exist_ok=True)
fc = json.load(open(src))
LON0, LON1, LAT0, LAT1 = -74.26, -73.69, 40.49, 40.92
K = math.cos(math.radians(40.7))
W_DEG, H_DEG = (LON1 - LON0) * K, LAT1 - LAT0

# PuOr 7-class (ColorBrewer), purple = rent fell, orange = rent rose
PUOR = ["#542788", "#998ec3", "#d8daeb", "#f7f7f7", "#fee0b6", "#f1a340", "#b35806"]
BREAKS = [-0.15, -0.07, -0.02, 0.02, 0.07, 0.15]  # real change since 2010
WATER, LINE = "#dbe4ea", "#ffffff"

rnd = random.Random(7)
bumps = [(rnd.uniform(LON0, LON1), rnd.uniform(LAT0, LAT1), rnd.uniform(-0.3, 0.45), rnd.uniform(0.02, 0.08)) for _ in range(40)]


def centroid(ring):
    xs = [p[0] for p in ring]; ys = [p[1] for p in ring]
    return sum(xs) / len(xs), sum(ys) / len(ys)


def rings(geom):
    if geom["type"] == "Polygon":
        return [geom["coordinates"]]
    return geom["coordinates"]


feats = []
for f in fc["features"]:
    polys = rings(f["geometry"])
    cx, cy = centroid(polys[0][0])
    field = sum(a * math.exp(-((cx - bx) ** 2 + (cy - by) ** 2) / (2 * s * s)) for bx, by, a, s in bumps)
    feats.append((polys, field, rnd.gauss(0, 0.03)))


def klass(v):
    for i, b in enumerate(BREAKS):
        if v < b:
            return i
    return len(BREAKS)


def render(year, size):
    ss = 2
    S = size * ss
    scale = S / max(W_DEG, H_DEG)
    img = Image.new("RGB", (S, S), WATER)
    d = ImageDraw.Draw(img)
    t = (year - 2010) / 14
    for polys, field, noise in feats:
        v = field * t + noise * min(1, t * 3)
        col = PUOR[klass(v)]
        for poly in polys:
            pts = [((x - LON0) * K * scale, (LAT1 - y) * scale) for x, y in poly[0]]
            d.polygon(pts, fill=col, outline=LINE)
    img = img.resize((size, size), Image.LANCZOS)
    p = out / f"{year}-{size}.avif"
    img.save(p, "AVIF", quality=55, speed=4)
    return p.stat().st_size


for year in range(2010, 2025):
    sizes = {s: render(year, s) for s in (720, 1440)}
    print(year, sizes)
