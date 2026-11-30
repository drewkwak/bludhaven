import sqlite3, struct, json, math, sys
c = sqlite3.connect(sys.argv[1])
def wkb(b, o=0):
    bo = '<' if b[o] == 1 else '>'; o += 1
    t, = struct.unpack_from(bo+'I', b, o); o += 4
    t %= 1000
    if t == 3:
        n, = struct.unpack_from(bo+'I', b, o); o += 4; rings = []
        for _ in range(n):
            m, = struct.unpack_from(bo+'I', b, o); o += 4
            pts = [struct.unpack_from(bo+'dd', b, o + 16*i) for i in range(m)]; o += 16*m
            rings.append(pts)
        return [rings], o
    if t == 6:
        n, = struct.unpack_from(bo+'I', b, o); o += 4; polys = []
        for _ in range(n):
            p, o = wkb(b, o); polys += p
        return polys, o
    raise Exception(t)
def gpkg(b):
    flags = b[3]; env = (flags >> 1) & 7
    off = 8 + {0:0,1:32,2:48,3:48,4:64}[env]
    return wkb(b, off)[0]
rows = list(c.execute("select geo_id, ntaname, boroname, ntatype, geom from nta_2020"))
LAT0 = 40.7; K = math.cos(math.radians(LAT0))
allp = []
feats = []
for gid, name, boro, typ, g in rows:
    polys = gpkg(g); feats.append((gid, name, boro, typ, polys))
    for p in polys:
        for x, y in p[0]: allp.append((x, y))
minx = min(p[0] for p in allp); maxx = max(p[0] for p in allp)
miny = min(p[1] for p in allp); maxy = max(p[1] for p in allp)
W = (maxx-minx)*K; H = maxy-miny; S = 1000/max(W, H)
def proj(x, y): return ((x-minx)*K*S, (maxy-y)*S)
def dp(pts, tol):
    if len(pts) < 3: return pts
    a, b = pts[0], pts[-1]; dx, dy = b[0]-a[0], b[1]-a[1]; L = math.hypot(dx, dy)
    best, bi = -1, 0
    for i in range(1, len(pts)-1):
        p = pts[i]
        d = abs(dy*p[0]-dx*p[1]+b[0]*a[1]-b[1]*a[0])/L if L else math.hypot(p[0]-a[0], p[1]-a[1])
        if d > best: best, bi = d, i
    if best > tol: return dp(pts[:bi+1], tol)[:-1] + dp(pts[bi:], tol)
    return [a, b]
out = []
tot = 0
for gid, name, boro, typ, polys in feats:
    rings = []
    for p in polys:
        ring = [proj(x, y) for x, y in p[0]]
        area = abs(sum(ring[i][0]*ring[i-1][1]-ring[i-1][0]*ring[i][1] for i in range(len(ring))))/2
        if area < 4: continue
        s = dp(ring, 1.1)
        s = [(round(x), round(y)) for x, y in s]
        d = [s[0]] + [q for i, q in enumerate(s[1:]) if q != s[i]]
        if len(d) < 4: continue
        rings.append("M" + "L".join(f"{x} {y}" for x, y in d[:-1]) + "Z"); tot += len(d)
    out.append({"id": gid, "b": boro, "park": typ != "0", "d": "".join(rings)})
json.dump({"w": round(W*S), "h": round(H*S), "bbox": [minx, miny, maxx, maxy], "lat0": LAT0, "nta": out}, open(sys.argv[2], "w"), separators=(",", ":"))
print(len(out), tot, round(W*S), round(H*S), [minx, miny, maxx, maxy])
