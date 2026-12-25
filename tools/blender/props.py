"""The worlds' building pieces: walls, floors, cover, trees, furniture. Each is a Model (kit.py) in metres, standing on
y = 0, its front to +z. src/world/room.js put() and the world files place them; what stops a hero is decided there, so a
piece must keep to the size its world file gives it. Floors stay at or under y = 0.012: warnings are drawn above that.
Wall pieces are W wide, their back at z = -0.3 and their face near z = 0.3 (room.js wallRun stretches them to fit)."""
from kit import *
from enemies import bez

H = 6.0  # the walls' height


def rng(seed):
    return random.Random(seed)


def tile(w, h, d, b=0.03):  # the front of a block set in a wall: no back
    v = [(x * w / 2, y * h / 2, 0) for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))] + [(x * (w / 2 - b), y * (h / 2 - b), d) for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    return M(v, [(4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)])


def courses(k, w, y0, y1, z, cols, r, row=0.6, depth=0.1, gap=0.035, skip=None, x0=0.0):
    """Rows of blocks from y0 to y1 on a wall's face at z. skip(x, y) leaves a hole."""
    n = max(1, round((y1 - y0) / row))
    h = (y1 - y0) / n
    for i in range(n):
        c = max(2, round(w / (h * 1.45)))
        cut = [0] + [(j + (0.5 if i % 2 else 0.0) * 0.6 + r.uniform(-0.14, 0.14)) / (c + (0.3 if i % 2 else 0)) for j in range(1, c + (i % 2 > 0))] + [1]
        for a, b in zip(cut[:-1], cut[1:]):
            x, bw, y = x0 + ((a + b) / 2 - 0.5) * w, (b - a) * w - gap, y0 + (i + 0.5) * h
            if bw < 0.08 or (skip and skip(x, y)):
                continue
            k.add(r.choice(cols), tile(bw, h - gap, depth * r.uniform(0.6, 1.25), 0.035).at(x, y, z))


def prism(pts, y1, y0=-0.05, inset=0.03):  # a flat stone from its outline [(x, z)]
    n = len(pts)
    area = sum(pts[i][1] * pts[(i + 1) % n][0] - pts[(i + 1) % n][1] * pts[i][0] for i in range(n))
    pts = pts if area > 0 else pts[::-1]
    cx, cz = sum(p[0] for p in pts) / n, sum(p[1] for p in pts) / n
    top = []
    for x, z in pts:
        d = math.hypot(x - cx, z - cz)
        s = max(0.2, 1 - inset * 1.3 / max(d, 1e-3))
        top.append((cx + (x - cx) * s, y1, cz + (z - cz) * s))
    v = [(x, y0, z) for x, z in pts] + top
    return M(v, [tuple(range(n, 2 * n))] + [(i, (i + 1) % n, (i + 1) % n + n, i + n) for i in range(n)])


def facet(m, fn):  # split a mesh by colour, face by face: fn(centre, normal) -> colour
    out = {}
    for q in m.f:
        a, b, c = (m.v[q[i]] for i in (0, 1, 2))
        out.setdefault(fn(sum((m.v[i] for i in q), Vector((0, 0, 0))) / len(q), (b - a).cross(c - a).normalized()), []).append(q)
    res = []
    for col, f in out.items():
        ids = sorted({i for q in f for i in q})
        at = {i: j for j, i in enumerate(ids)}
        res.append((col, M([m.v[i] for i in ids], [[at[i] for i in q] for q in f])))
    return res


def paint(k, m, fn, part=0):
    for col, q in facet(m, fn):
        k.add(col, q, part)


def stone(w, h, d, seed=0, b=0.05, j=0.09):  # a hewn block, its corners a little off
    return box(w, h, d, b).warp(lambda p: p * (1 + j * noise.noise(p * 2.3 + Vector((seed * 5.1, seed, 0)))))


def gem(r, h, n=6, t=0.28):  # a crystal
    return lathe([(r * 0.75, -0.04), (r, h * 0.16), (r * 0.86, h * (1 - t)), (0, h)], n)


def tone(cols, scale=0.7, seed=0):  # patches of tones over a rock
    return lambda c, n: cols[min(len(cols) - 1, max(0, int((noise.noise(c * scale + Vector((seed * 3.7, seed, 0))) * 0.9 + 0.5 + 0.22 * n.y) * len(cols))))]


# ---- The Ashen Keep
WALL, MORTAR, STONE, WOODS, IRON, GOLD = ["#b59f92", "#b59f92", "#a8918a", "#c4b0a0"], "#8a766e", ["#cdbfa8", "#c2b39c", "#d6cab5"], ["#7c5636", "#6d4a2e", "#8b6440"], "#3e3a42", "#d0a548"
SOOT = ["#6b5a58", "#5a4a4b", "#7c6a66"]


def keep_wall(kind):
    k, r = Model(20), rng(kind + 3)
    k.add(MORTAR, box(2.4, H, 0.5).at(0, H / 2, -0.05))
    k.add(STONE[0], tile(2.4, 0.5, 0.2, 0.05).at(0, 0.25, 0.2))
    k.add(STONE[1], tile(2.4, 0.14, 0.16, 0.05).at(0, 0.58, 0.2))
    slit = (lambda x, y: abs(x) < 0.52 and 2.3 < y < 4.4) if kind == 1 else None
    hole = [(0.55, 3.4), (-0.5, 1.6)]
    sk = slit or ((lambda x, y: any(math.hypot(x - a, y - b) < 0.3 for a, b in hole)) if kind == 2 else None)
    courses(k, 2.4, 0.66, 4.86, 0.2, WALL if kind != 2 else WALL + SOOT[:1], r, 0.6, 0.09, skip=sk)
    k.add(STONE[1], tile(2.4, 0.16, 0.2, 0.05).at(0, 4.95, 0.2))
    courses(k, 2.4, 5.04, 5.6, 0.2, WALL if kind != 2 else SOOT, r, 0.56, 0.09)
    k.add(STONE[0], box(2.4, 0.3, 0.72, 0.05).at(0, 5.78, 0))
    for x in (-0.6, 0.6):  # battlements, seen from above
        k.add(STONE[2], box(0.62, 0.5, 0.62, 0.05).at(x, 6.15, 0))
    if kind == 1:  # an arrow slit in a splayed frame
        k.add("#1d1722", tile(0.5, 1.7, 0.02, 0.01).at(0, 3.32, 0.2))
        k.add("#8fa0c8", tile(0.12, 1.3, 0.02, 0.01).at(0, 3.35, 0.225))
        for x in (-1, 1):
            for i in range(3):
                k.add(STONE[i % 3], stone(0.26 + 0.05 * (i % 2), 0.56, 0.22, i + x, 0.03, 0.03).at(0.36 * x, 2.72 + 0.6 * i, 0.26))
        k.add(STONE[0], stone(1.1, 0.24, 0.32, 3, 0.04, 0.03).at(0, 2.32, 0.3) + stone(0.95, 0.3, 0.26, 4, 0.04, 0.03).at(0, 4.36, 0.28))
    return k


def keep_corner():
    k = Model(20)
    k.add(MORTAR, box(1.96, H, 1.96).at(0, H / 2, 0))
    for s in range(4):
        q, r = Model(20), rng(s + 11)
        courses(q, 2.0, 0.66, 5.6, 0.0, WALL, r, 0.6, 0.09)
        for m, c, _, _ in q.p:
            k.p.append((m.at(0, 0, 0.98).at(ry=s * PI / 2), c, 0, False))
    k.add(STONE[0], box(2.26, 0.5, 2.26, 0.06).at(0, 0.25, 0) + box(2.3, 0.3, 2.3, 0.06).at(0, 5.78, 0))
    for x in (-1, 1):
        for z in (-1, 1):
            for i in range(9):  # long and short quoins
                k.add(STONE[i % 3], box(0.34 if i % 2 else 0.5, 0.5, 0.5 if i % 2 else 0.34).at((0.93 if i % 2 else 0.85) * x, 0.82 + 0.555 * i, (0.85 if i % 2 else 0.93) * z))
            k.add(STONE[2], box(0.6, 0.5, 0.6, 0.05).at(0.8 * x, 6.15, 0.8 * z))
    return k


def arch_half(x):  # one side of a doorway, 2.4 m wide and 2.6 m high to the crown: the jamb, half the arch, the wall above
    k, r = Model(20), rng(21)
    s = lambda c, m: k.add(c, m if x > 0 else m.at(kx=-1))
    s(MORTAR, box(1.3, H - 2.62, 0.6).at(0.65, (H + 2.62) / 2, 0))
    q = Model(20)
    courses(q, 1.3, 3.2, 5.6, 0.3, WALL, r, 0.6, 0.07, x0=0.65)
    for m, c, _, _ in q.p:
        k.p.append((m if x > 0 else m.at(kx=-1), c, 0, False))
    s(STONE[0], box(1.3, 0.3, 0.8, 0.05).at(0.65, 5.78, 0))
    for i in range(5):  # jamb blocks
        s(STONE[i % 3], stone(0.4 if i % 2 else 0.52, 0.4, 0.86, i, 0.04, 0.02).at(1.42 if i % 2 else 1.47, 0.21 + 0.41 * i, 0))
    for i in range(5):  # the arch, block by block; the keystone's half closes it
        a = (i + 0.5) / 5 * PI / 2
        cx, cy = 1.36 * math.cos(a), 2.02 + 0.78 * math.sin(a)
        s(STONE[(i + 1) % 3], stone(0.36, 0.44, 0.86, i + 7, 0.04, 0.02).at(cx, cy, 0, rz=a * 0.92))
    s(STONE[2], box(0.17, 0.62, 0.94, 0.04).at(0.08, 2.92, 0))
    s(IRON, tube([(1.24, 0.1, 0.36), (1.24, 2.0, 0.36)], 0.012, 4))
    return k


def keep_pillar():
    k = Model(38)
    k.add(STONE[0], box(0.9, 0.34, 0.9, 0.06).at(0, 0.17, 0) + box(0.78, 0.14, 0.78, 0.05).at(0, 0.4, 0))
    k.add(STONE[1], lathe([(0.3, 0.44), (0.36, 0.5), (0.36, 0.56), (0.29, 0.62)], 12))
    k.add(STONE[0], tube([(0, 0.6, 0), (0, 3.0, 0), (0, 5.3, 0)], [0.24, 0.23, 0.23], 10))
    for i in range(4):  # shafts clustered round it
        a = i * PI / 2 + PI / 4
        k.add(STONE[2 if i % 2 else 1], tube([(math.sin(a) * 0.23, 0.58, math.cos(a) * 0.23), (math.sin(a) * 0.22, 5.3, math.cos(a) * 0.22)], 0.085, 7))
    k.add(GOLD, lathe([(0.3, 2.94), (0.335, 2.97), (0.335, 3.04), (0.3, 3.07)], 12))
    k.add(STONE[1], lathe([(0.28, 5.2), (0.33, 5.24), (0.31, 5.3), (0.36, 5.42), (0.46, 5.58), (0.46, 5.64)], 12))
    for i in range(8):
        a = i * PI / 4
        k.add(STONE[2], horn([(math.sin(a) * 0.3, 5.3, math.cos(a) * 0.3), (math.sin(a) * 0.38, 5.46, math.cos(a) * 0.38), (math.sin(a) * 0.47, 5.5, math.cos(a) * 0.47)], 0.06, 5))
    k.add(STONE[0], box(0.96, 0.36, 0.96, 0.06).at(0, 5.82, 0))
    return k


def keep_banner():  # the cloth's red is painted over by the room; hung from y = 0 down
    k = Model(50)
    cloth, dark = "#8e2f3a", "#5f1f2a"
    f = lambda u, v: ((u - 0.5) * (0.95 + 0.03 * math.sin(v * 5)), -0.06 - 2.85 * v + 0.42 * abs(2 * u - 1) * max(0, v - 0.86) / 0.14 * -1 + 0.0, 0.07 + 0.035 * math.sin(u * 11) * (0.3 + v))
    k.add(cloth, sheet(f, 7, 6, 0.02))
    for x in (0.03, 0.97):
        k.add(GOLD, tube([Vector(f(x, v / 9)) + Vector((0, 0, 0.012)) for v in range(0, 10, 3)], 0.018, 3))
    k.add(GOLD, tube([Vector(f(u / 9, 1.0)) + Vector((0, 0, 0.005)) for u in range(10)], 0.022, 3))
    k.add(IRON, tube([(-0.62, 0.0, 0.07), (0.62, 0.0, 0.07)], 0.03, 7))
    for x in (-1, 1):
        k.add(GOLD, ball(0.06, 8, 6).at(0.64 * x, 0, 0.07) + tube([(0.4 * x, 0, 0.07), (0.4 * x, 0.02, -0.02)], 0.02, 5))
    # The keep's sign: a crown over a sword
    k.add(GOLD, blade([(0.0, 0.05), (0.62, 0.045), (0.74, 0), (0.62, -0.045), (0.0, -0.05)], 0.03).at(ry=0).at(0, -1.15, 0.13, rx=PI / 2, ry=0) + box(0.34, 0.06, 0.03, 0.01).at(0, -1.12, 0.13) + box(0.05, 0.22, 0.03, 0.01).at(0, -1.0, 0.13))
    k.add(GOLD, box(0.4, 0.09, 0.03, 0.01).at(0, -0.72, 0.13))
    for x in (-0.16, 0, 0.16):
        k.add(GOLD, box(0.1, 0.2, 0.03, 0.005, top=(0.1, 1)).at(x, -0.58, 0.13))
    return k


def keep_floor(kind):  # 2 x 2 m of flagstones
    k, r = Model(20), rng(kind + 40)
    cols = ["#8e6c56", "#8e6c56", "#846350", "#98765f"]
    g = 0.03
    cuts = [[(-1, 1, -1, 1)], [(-1, 0.1, -1, 1), (0.1, 1, -1, -0.1), (0.1, 1, -0.1, 1)], [(-1, 0, -1, 0), (0, 1, -1, 0), (-1, -0.2, 0, 1), (-0.2, 1, 0, 1)], [(-1, 1, -1, 0.2), (-1, 0.3, 0.2, 1), (0.3, 1, 0.2, 1)]][kind]
    for a, b, c, d in cuts:
        k.add(r.choice(cols), prism([(a + g, c + g), (b - g, c + g), (b - g, d - g), (a + g, d - g)], 0.01 - r.uniform(0, 0.004), inset=0.035))
    if kind == 0:  # cracked across
        k.add("#553530", tube([(-0.6, 0.004, -0.95), (-0.25, 0.004, -0.3), (0.12, 0.004, -0.05), (0.3, 0.004, 0.5), (0.72, 0.004, 0.95)], [(0.016, 0.007), (0.02, 0.007), (0.026, 0.007), (0.018, 0.007), (0.01, 0.006)], 4, up=(0, 1, 0)))
        k.add("#553530", tube([(0.12, 0.004, -0.05), (0.6, 0.004, -0.2), (0.95, 0.004, -0.6)], [(0.018, 0.007), (0.012, 0.007), (0.006, 0.006)], 4, up=(0, 1, 0)))
    return k


def keep_brazier():
    k = Model(40)
    for i in range(3):
        a = i * 2.094
        s, c = math.sin(a), math.cos(a)
        k.add(IRON, tube(bez((s * 0.34, 0.03, c * 0.34), (s * 0.05, 0.5, c * 0.05), (s * 0.26, 0.96, c * 0.26), 5), [0.03, 0.026, 0.026, 0.026, 0.028, 0.03], 6))
        k.add(IRON, ball(0.05, 7, 5, 1, 0.7, 1.4).at(s * 0.36, 0.03, c * 0.36, ry=a))
    k.add(IRON, ring(0.15, 0.018, 12, 5).at(0, 0.42, 0) + lathe([(0, 0.86), (0.16, 0.88), (0.32, 0.98), (0.42, 1.14), (0.44, 1.2), (0.4, 1.2), (0.36, 1.1), (0, 1.06)], 14))
    k.add(GOLD, ring(0.43, 0.022, 16, 5).at(0, 1.19, 0))
    for i in range(9):
        a = i * 2.4
        q = 0.07 + 0.026 * i
        k.add("#ff6a2a" if i % 3 else "#3a2622", rock(0.075, i, 0.3, 1).at(math.sin(a) * q, 1.13, math.cos(a) * q), 0, bool(i % 3))
    return k


def crate(s, seed):
    k = Model(30)
    r = rng(seed)
    k.add(WOODS[1], box(s * 0.9, s * 0.9, s * 0.9).at(0, s / 2, 0))
    b, e = s * 0.12, s / 2 - 0.012
    for a in range(4):  # boards and a brace on each side
        for i in range(4):
            k.add(r.choice(WOODS), box(s * 0.21, s * 0.8, 0.03).at((i - 1.5) * s * 0.225, s / 2, s * 0.45).at(ry=a * PI / 2))
        k.add(WOODS[2], box(s * 1.02, b * 0.8, 0.03).at(0, 0, 0, rz=0.72 * (-1) ** a).at(0, s / 2, e - 0.012).at(ry=a * PI / 2))
        for y in (b / 2, s - b / 2):
            k.add(WOODS[0], box(s, b, b).at(0, y, e - b / 2 + 0.012).at(ry=a * PI / 2))
        k.add(WOODS[0], box(b, s, b).at(e - b / 2 + 0.012, s / 2, e - b / 2 + 0.012).at(ry=a * PI / 2))
        k.add(IRON, box(b * 1.15, b * 1.15, b * 1.15).at(e - b / 2 + 0.012, s - b / 2, e - b / 2 + 0.012).at(ry=a * PI / 2))
    for i in range(4):
        k.add(r.choice(WOODS), box(s * 0.21, 0.03, s * 0.84).at((i - 1.5) * s * 0.225, s - 0.03, 0))
    return k


def barrel():
    k = Model(45)
    prof = [(0.36, 0.0), (0.4, 0.12), (0.445, 0.45), (0.4, 0.78), (0.36, 0.9)]
    for i in range(14):
        k.add(WOODS[(i * 5) % 3], lathe(prof, 1, a0=i * 2 * PI / 14 + 0.012, arc=2 * PI / 14 - 0.024))
    k.add(WOODS[1], lathe([(0.35, 0.86), (0, 0.86)], 14) + lathe([(0.36, 0.05), (0.42, 0.45), (0.36, 0.85)], 14))
    for y, r in ((0.09, 0.4), (0.27, 0.438), (0.63, 0.438), (0.81, 0.4)):
        k.add(IRON, lathe([(r - 0.01, y - 0.03), (r + 0.014, y - 0.026), (r + 0.014, y + 0.026), (r - 0.01, y + 0.03)], 14))
    return k


def keep_block():  # 1.2 x 1.1 x 1.2: a plinth its statue has left
    k = Model(24)
    k.add(STONE[1], stone(1.2, 0.26, 1.2, 1, 0.05, 0.02).at(0, 0.13, 0))
    k.add(STONE[0], box(0.98, 0.6, 0.98, 0.04).at(0, 0.53, 0))
    k.add(STONE[2], stone(1.18, 0.24, 1.18, 3, 0.06, 0.02).at(0, 0.98, 0))
    for a in range(4):
        k.add(STONE[1], tile(0.66, 0.36, 0.03, 0.03).at(0, 0.53, 0.49).at(ry=a * PI / 2))
        k.add(GOLD, box(0.2, 0.2, 0.02, 0.01).at(0, 0, 0, rz=PI / 4).at(0, 0.53, 0.525).at(ry=a * PI / 2))
    k.add(STONE[1], rock(0.13, 5, 0.4, 1).at(0.3, 1.1, 0.24) + rock(0.09, 6, 0.4, 1).at(0.12, 1.1, 0.38))
    return k


def keep_lowwall():  # 0.5 x 1 x 3
    k, r = Model(24), rng(5)
    for y, h in ((0.0, 0.34), (0.34, 0.32), (0.66, 0.24)):
        cut = [-1.5, -0.62 + r.uniform(-0.2, 0.2), 0.45 + r.uniform(-0.2, 0.2), 1.5] if y != 0.34 else [-1.5, -1.0, 0.0, 0.95, 1.5]
        for a, b in zip(cut[:-1], cut[1:]):
            k.add(r.choice(STONE), stone(0.44, h - 0.015, b - a - 0.02, a, 0.035, 0.03).at(0, y + h / 2, (a + b) / 2))
    k.add(STONE[2], stone(0.52, 0.11, 1.9, 2, 0.03, 0.02).at(0, 0.945, 0.52) + stone(0.52, 0.11, 0.95, 4, 0.03, 0.02).at(0, 0.945, -1.0))
    return k


def chest(wood=("#7c5636", "#6d4a2e", "#8b6440"), metal=GOLD):  # 1 x 0.75 x 0.7, open, its front to +z
    k = Model(35)
    for i in range(3):
        k.add(wood[i], box(0.94, 0.15, 0.62, 0.012).at(0, 0.1 + 0.15 * i, 0))
    for x in (-0.42, 0, 0.42):
        k.add(metal, box(0.07, 0.48, 0.66, 0.012).at(x, 0.25, 0))
    k.add(metal, box(0.99, 0.05, 0.67, 0.012).at(0, 0.045, 0) + box(0.99, 0.05, 0.67, 0.012).at(0, 0.485, 0) + box(0.16, 0.18, 0.04, 0.02).at(0, 0.42, 0.335))
    lid = lathe([(0.32, -0.47), (0.32, 0.47)], 7, a0=0, arc=PI) + lathe([(0, 0.47), (0.32, 0.47)][::-1], 7, a0=0, arc=PI) + lathe([(0, -0.47), (0.32, -0.47)], 7, a0=0, arc=PI)
    turn = lambda m: m.at(rz=PI / 2).at(0, 0, 0.32).at(rx=-1.25).at(0, 0.5, -0.32)
    k.add(wood[0], turn(lid))
    for x in (-0.42, 0, 0.42):
        k.add(metal, turn(lathe([(0.335, x - 0.035), (0.335, x + 0.035)], 7, a0=0, arc=PI) + lathe([(0.3, x - 0.035), (0.335, x - 0.035)][::-1], 7, a0=0, arc=PI) + lathe([(0.3, x + 0.035), (0.335, x + 0.035)][::-1], 7, a0=0, arc=PI)))
    r = rng(2)
    k.add("#ffcf5a", box(0.84, 0.05, 0.54).at(0, 0.49, 0), 0, True)
    for i in range(16):
        k.add("#ffd66b" if i % 3 else "#fff0b0", lathe([(0.055, 0), (0.055, 0.016), (0, 0.018)], 7).at(r.uniform(-0.36, 0.36), 0.52 + r.uniform(0, 0.04), r.uniform(-0.2, 0.2), r.uniform(-0.6, 0.6), 0, r.uniform(-0.6, 0.6)), 0, True)
    return k


def keep_altar():  # 2.4 x 1.05 x 1
    k = Model(28)
    k.add(STONE[1], stone(2.4, 0.2, 1.0, 2, 0.04, 0.01).at(0, 0.1, 0))
    k.add(STONE[0], box(2.1, 0.68, 0.8, 0.04).at(0, 0.52, 0))
    k.add(STONE[2], box(2.46, 0.16, 1.06, 0.05).at(0, 0.93, 0))
    for x in (-0.9, 0.9):
        k.add(STONE[2], tube([(x, 0.2, 0.42), (x, 0.86, 0.42)], [0.09, 0.075], 8))
    k.add("#8e2f3a", sheet(lambda u, v: ((u - 0.5) * 0.9, 1.025 - 0.62 * max(0, v - 0.55) / 0.45, -0.5 + 1.06 * min(1, v / 0.55) + 0.012 * math.sin(u * 12) * (v > 0.55)), 6, 8, 0.015))
    k.add(GOLD, tube([(-0.45, 0.41, 0.575), (0.45, 0.41, 0.575)], 0.022, 5))
    k.add(GOLD, lathe([(0.12, 1.02), (0.05, 1.06), (0.04, 1.14), (0.16, 1.22), (0.22, 1.3), (0.19, 1.3), (0, 1.24)], 12))
    k.add("#d8364a", lathe([(0.185, 1.285), (0, 1.29)], 12), 0, True)
    for x, h in ((-1.05, 0.26), (-0.86, 0.16), (1.03, 0.2), (0.84, 0.3)):
        k.add("#efe6d2", tube([(x, 1.0, 0.12), (x, 1.0 + h, 0.12)], [0.05, 0.042], 8))
    return k


def rune_ring(c1, c2, seed=1):  # drawn on the floor where a run begins, 1.6 m across the middle
    k = Model(20)
    r = rng(seed)
    flat = lambda a, b, n: M([(math.sin(2 * PI * i / n) * q, 0.018, math.cos(2 * PI * i / n) * q) for q in (a, b) for i in range(n)], [(i, i + n, (i + 1) % n + n, (i + 1) % n) for i in range(n)])
    k.add(c1, flat(1.5, 1.6, 36) + flat(1.14, 1.18, 36), 0, True)
    for i in range(12):
        a = i * PI / 6
        put = lambda m: k.add(c2, m.at(0, 0, 1.34).at(ry=a), 0, True)
        put(box(0.03, 0.004, 0.2).at(0, 0.018, 0))
        for _ in range(2):
            put(box(0.03, 0.004, r.uniform(0.08, 0.14)).at(r.uniform(-0.07, 0.07), 0.018, r.uniform(-0.06, 0.06), ry=r.choice((0.8, -0.8, 1.57))))
        k.add(c1, box(0.06, 0.004, 0.06).at(0, 0.018, 1.7, ry=PI / 4).at(ry=a), 0, True)
    return k


def keep_truss():  # a roof beam along z, 13.2 m, its top at y = 0, on corbels where it meets the walls
    k = Model(30)
    k.add(WOODS[1], box(0.36, 0.4, 13.2, 0.03).at(0, -0.2, 0))
    for z in (-1, 1):
        k.add(STONE[0], box(0.56, 0.34, 0.56, 0.05).at(0, -0.56, 5.85 * z) + box(0.44, 0.2, 0.4, 0.04).at(0, -0.8, 5.92 * z))  # no lower: the camera passes under
        k.add(IRON, box(0.4, 0.46, 0.14, 0.01).at(0, -0.2, 2.2 * z))
    return k


def keep_gate():  # the portcullis: one colour, the room's
    k = Model(30)
    for i in range(7):
        x = -1.05 + 0.35 * i
        k.add(IRON, box(0.09, 2.35, 0.09).at(x, 1.33, 0) + horn([(x, 0.2, 0), (x, 0.08, 0), (x, 0.0, 0)], 0.06, 4))
    for i in range(5):
        k.add(IRON, box(2.36, 0.08, 0.13).at(0, 0.45 + 0.48 * i, 0))
        for j in range(7):
            k.add(IRON, box(0.05, 0.05, 0.05).at(-1.05 + 0.35 * j, 0.45 + 0.48 * i, 0.07, rz=PI / 4))
    return k


# ---- The Hollow Deep
ROCK, DEEP = ["#3c3848", "#4a4558", "#55506a", "#625c78"], ["#26232f", "#2f2b3a", "#3a3646"]
CRYSTAL, VIOLET = "#6fd6ff", "#9d7bff"


def cliff(k, w, y0, y1, seed, nx=8, ny=14, deep=0.34, x0=0.0, z0=0.16):
    """A rough rock face w wide. Its left and right edges are the same for every seed, so faces join."""
    g = lambda p, s: noise.noise(p + Vector((s * 7.1, s * 3.3, s)))
    def at(i, j):
        u, y = i / nx, y0 + (y1 - y0) * j / ny
        edge = min(1.0, min(u, 1 - u) * nx)
        x = (u - 0.5) * w
        z = lambda s: 0.5 + 0.9 * g(Vector((x * 0.9, y * 0.55, 0)), s) + 0.45 * g(Vector((x * 2.2, y * 1.7, 2)), s)
        rim = 0.45 + 0.5 * g(Vector((0, y * 0.6, 5)), 1)
        q = rim * (1 - edge) + z(seed) * edge
        jx = edge * 0.16 * g(Vector((x * 3, y * 3, 7)), seed) if 0 < i < nx else 0
        jy = 0.16 * g(Vector((x * 3, y * 3, 9)), seed) * edge if 0 < j < ny else 0
        foot = 0.22 * max(0, 1 - (y - y0) / 0.7) if y0 < 0.1 else 0
        return Vector((x0 + x + jx, y + jy, z0 + deep * max(0, min(1.25, q)) + foot * edge))
    v = [at(i, j) for j in range(ny + 1) for i in range(nx + 1)]
    f = []
    for j in range(ny):
        for i in range(nx):
            a, b, c, d = j * (nx + 1) + i, j * (nx + 1) + i + 1, (j + 1) * (nx + 1) + i + 1, (j + 1) * (nx + 1) + i
            f += [(a, b, c), (a, c, d)] if (i + j) % 2 else [(a, b, d), (b, c, d)]
    paint(k, M(v, f), tone(ROCK, 0.8, seed))


def cave_wall(kind):
    k = Model(12)
    k.add(ROCK[0], box(2.4, H, 0.46).at(0, H / 2, -0.07))
    cliff(k, 2.4, 0, H, kind + 1)
    if kind == 1:  # a ledge with glowing caps
        paint(k, rock(0.42, 4, 0.35, 2, 1.5, 0.45, 0.8).at(0.2, 2.2, 0.42), tone(ROCK, 1.2, 3))
        for x, z, s in ((0.0, 0.52, 0.9), (0.32, 0.58, 0.65), (0.5, 0.46, 1.1)):
            mushroom(k, x, 2.36, z, s)
    if kind == 2:  # a crystal seam running up the rock
        for i in range(7):
            k.add(CRYSTAL if i % 2 else VIOLET, gem(0.075, 0.34 + 0.12 * (i % 3), 5).at(-0.35 + 0.13 * i, 1.5 + 0.46 * i, 0.38, 1.15 + 0.2 * (i % 2), 0, 0.5 - 0.22 * i))
    return k


def mushroom(k, x, y, z, s=1.0, c="#7ff0d8"):
    k.add("#8a84a0", tube([(x, y - 0.03, z), (x + 0.01 * s, y + 0.1 * s, z), (x, y + 0.2 * s, z)], [0.03 * s, 0.022 * s, 0.024 * s], 5))
    k.add(c, lathe([(0.02 * s, 0.0), (0.11 * s, 0.01 * s), (0.095 * s, 0.05 * s), (0.05 * s, 0.09 * s), (0, 0.1 * s)], 8).at(x, y + 0.18 * s, z), 0, True)


def cave_corner():
    k = Model(12)
    m = lathe([(1.5, 0), (1.32, 0.5), (1.18, 1.6), (1.1, 3.0), (1.16, 4.4), (1.3, 5.5), (1.45, H + 0.2), (0, H + 0.4)], 12)
    m = m.warp(lambda p: Vector((max(-1.35, min(1.35, p.x * (1 + 0.24 * noise.noise(p * 0.9 + Vector((3, 1, 2)))))), p.y + 0.15 * noise.noise(p * 1.7) * (0.1 < p.y < 5.9), max(-1.35, min(1.35, p.z * (1 + 0.24 * noise.noise(p * 0.9 + Vector((8, 4, 1)))))))))
    paint(k, m, tone(ROCK, 0.7, 5))
    return k


def cave_arch(x):
    k = Model(12)
    k.add(ROCK[0], box(1.3, H - 2.75, 0.55).at(0.65 * x, (H + 2.75) / 2, 0))
    q = Model(12)
    cliff(q, 1.36, 2.6, H, 3, 4, 7, 0.26, 0.66, 0.2)
    pts = bez((1.52, -0.1, 0), (1.5, 2.55, 0), (-0.02, 2.86, 0), 8)
    t = tube(pts, [(0.5, 0.42), (0.42, 0.36), (0.36, 0.33), (0.34, 0.32), (0.34, 0.32), (0.33, 0.32), (0.32, 0.32), (0.32, 0.32), (0.32, 0.32)], 8, up=(0, 0, 1))
    t = t.warp(lambda p: p + Vector((0.09 * noise.noise(p * 2.1) * (p.x > 0.1), 0.09 * noise.noise(p * 2.3 + Vector((4, 0, 0))), 0.1 * noise.noise(p * 2 + Vector((0, 5, 0))) * (p.x > 0.1))))
    paint(q, t, tone(ROCK, 1.0, 2))
    for i in range(3):  # teeth of stone round the opening
        q.add(ROCK[i], horn([(1.12 - 0.42 * i, 2.45 + 0.12 * i, 0.1), (1.08 - 0.42 * i, 2.26 + 0.12 * i, 0.12), (1.06 - 0.42 * i, 2.05 + 0.16 * i, 0.12)], 0.09, 5))
    for m, c, _, _ in q.p:
        k.p.append((m if x > 0 else m.at(kx=-1), c, 0, False))
    return k


def cave_slab(kind):  # an uneven flat stone, about 1.2 m from its middle to its rim
    k, r = Model(20), rng(kind + 60)
    n = 7 + kind % 3
    pts = [(math.sin(a) * q, math.cos(a) * q) for a, q in [(2 * PI * (i + r.uniform(-0.25, 0.25)) / n, r.uniform(0.95, 1.25)) for i in range(n)]]
    k.add(["#3a3646", "#423d50", "#35313f", "#3a3646"][kind], prism(pts, 0.01, inset=0.06))
    if kind == 1:
        k.add("#1c1a24", tube([(-0.9, 0.004, 0.2), (-0.2, 0.004, 0.05), (0.2, 0.004, -0.3), (0.8, 0.004, -0.35)], [(0.012, 0.007), (0.024, 0.007), (0.02, 0.007), (0.008, 0.006)], 4, up=(0, 1, 0)))
    return k


def pebbles(cols, seed=0, tall=0.6):  # tall: 0.2 where fights happen, so that no warning is hidden
    k, r = Model(15), rng(seed)
    for i in range(7):
        a, q = r.uniform(0, 6.28), r.uniform(0.05, 0.42)
        k.add(r.choice(cols), rock(r.uniform(0.04, 0.11), i, 0.4, 1, 1.2, tall, 1).at(math.sin(a) * q, 0.02 * tall / 0.6, math.cos(a) * q))
    return k


def cave_boulder(kind, cols=ROCK):  # about 1 m in radius, its top flattened at y = 1 to stand on
    k = Model(14)
    m = rock(1.0, kind + 2, 0.5, 2, 1.0, 1.0, 1.0).warp(lambda p: Vector((p.x, max(-0.05, min(1.0, 0.45 + p.y * 0.8)), p.z)))
    paint(k, m, tone(cols, 1.0, kind))
    if kind == 1 and cols is ROCK:
        for x, z, s in ((0.62, 0.7, 1.3), (0.8, 0.45, 0.9), (0.4, 0.9, 1.0)):
            mushroom(k, x, 0.0, z + 0.12, s)
    return k


def stalagmite(kind):  # 3 m tall
    k, r = Model(14), rng(kind)
    for x, z, R, h in ((0, 0, 0.5, 3.0), (0.42, 0.22, 0.27, 1.7), (-0.3, 0.3, 0.2, 1.0))[:3 - kind % 2]:
        prof = [(R * (1 - i / 9) ** 0.8 * (1.12 if i % 2 else 0.95) + 0.015, h * (i / 9) ** 1.05) for i in range(9)] + [(0, h)]
        m = lathe(prof, 9).warp(lambda p, x=x: p + Vector((0.05 * p.y * noise.noise(Vector((p.y * 0.8, x, kind))), 0, 0.05 * p.y * noise.noise(Vector((p.y * 0.8, x, kind + 5))))))
        paint(k, m.at(x, -0.03, z), tone(ROCK, 1.1, kind + x))
    k.add(ROCK[1], rock(0.3, 1, 0.4, 1, 1.4, 0.5, 1).at(-0.35, 0.05, -0.2) + rock(0.22, 2, 0.4, 1, 1.4, 0.5, 1).at(0.3, 0.04, -0.35))
    return k


def stalactite():  # hangs from y = 0, 1 m long
    k = Model(14)
    for x, z, R, h in ((0, 0, 0.24, 1.0), (0.24, 0.1, 0.14, 0.6), (-0.16, 0.16, 0.11, 0.42)):
        prof = [(0, -h)] + [(R * (1 - i / 6) ** 0.85 * (1.1 if i % 2 else 0.94) + 0.012, -h * i / 6) for i in range(5, -1, -1)]
        paint(k, lathe(prof, 7).at(x, 0.04, z), tone(DEEP, 2, x))
    return k


def crystal_cluster():
    k, r = Model(18), rng(4)
    paint(k, rock(0.55, 3, 0.4, 2, 1.15, 0.42, 1.1).at(0, 0.08, 0), tone(ROCK, 1.5, 2))
    for i in range(9):
        a, q = i * 2.4, 0.05 + 0.045 * i
        h = 1.75 - 0.15 * i + r.uniform(-0.1, 0.1)
        k.add(CRYSTAL if i % 3 else VIOLET, gem(0.17 - 0.008 * i, h, 6).at(math.sin(a) * q, 0.05, math.cos(a) * q, math.cos(a) * (0.1 + 0.07 * i), 0, -math.sin(a) * (0.1 + 0.07 * i)), 0, True)
    return k


def cave_torch():
    k = Model(16)
    paint(k, rock(0.5, 7, 0.4, 2, 1.1, 0.6, 1.0).at(0, 0.15, 0), tone(ROCK, 1.5, 6))
    k.add("#5a4438", tube([(0.03, 0.2, 0), (-0.01, 0.8, 0.02), (0.02, 1.36, 0)], [0.055, 0.045, 0.055], 7))
    k.add("#2c2a34", lathe([(0.05, 1.22), (0.09, 1.27), (0.13, 1.42), (0.1, 1.42), (0.03, 1.32)], 8).at(0.02, 0, 0))
    k.add("#8a7a64", ring(0.06, 0.018, 9, 5).at(0.01, 1.1, 0.01, rx=0.2) + ring(0.06, 0.018, 9, 5).at(0.01, 1.05, 0.01, rx=-0.15))
    return k


def cave_vein():  # crystals out of a wall, growing to +z
    k = Model(16)
    paint(k, rock(0.42, 9, 0.4, 2, 1.25, 1.0, 0.45), tone(ROCK, 1.5, 9))
    for i in range(6):
        a, q = i * 1.05, 0.0 if not i else 0.2
        k.add(CRYSTAL if i % 2 else VIOLET, gem(0.105 - 0.008 * i, 0.72 - 0.07 * i, 6).at(math.sin(a) * q, math.cos(a) * q, 0.05, PI / 2 - 0.45 * math.cos(a) * bool(i), 0, -0.45 * math.sin(a) * bool(i)))
    return k


def geode():  # a flat rock (0.6 high) split open over its crystals
    k, r = Model(16), rng(8)
    m = rock(0.92, 12, 0.35, 2, 1.0, 0.62, 1.0).warp(lambda p: Vector((p.x, max(-0.05, 0.18 + p.y), p.z)))
    paint(k, m.warp(lambda p: p if math.hypot(p.x, p.z) > 0.5 or p.y < 0.3 else Vector((p.x, 0.42, p.z))), tone(ROCK, 1.3, 1))
    for i in range(15):
        a, q = i * 2.4, 0.035 * i
        k.add((CRYSTAL, VIOLET, "#d8f6ff")[i % 3], gem(0.075, 0.5 - 0.014 * i, 6).at(math.sin(a) * q, 0.4, math.cos(a) * q, math.cos(a) * q, 0, -math.sin(a) * q), 0, True)
    return k


def cave_altar():  # 2.4 x 1 x 1
    k = Model(16)
    paint(k, stone(2.4, 0.34, 1.02, 3, 0.09, 0.08).at(0, 0.84, 0), tone(DEEP + ROCK[:2], 1.2, 2))
    for x in (-0.82, 0.78):
        paint(k, rock(0.42, 3 + x, 0.35, 2, 0.9, 1.0, 1.05).at(x, 0.33, 0), tone(DEEP + ROCK[:1], 1.4, x))
    k.add("#d8364a", box(0.05, 0.012, 0.7).at(-0.55, 1.01, 0.05, ry=0.5) + box(0.05, 0.012, 0.6).at(0.6, 1.01, 0.05, ry=-0.4), 0, True)
    for i in range(5):
        a = i * 1.4
        k.add("#e8455a" if i else "#ff6a7a", gem(0.12 - 0.012 * i, 0.95 - 0.13 * i, 6).at(math.sin(a) * 0.055 * i, 0.98, math.cos(a) * 0.05 * i, math.cos(a) * 0.12 * i, 0, -math.sin(a) * 0.12 * i), 0, True)
    for x in (-0.95, 0.95):
        skull(k, x, 1.0, 0.15, 0.8, 0.5 * -x)
    return k


def skull(k, x, y, z, s=1.0, ry=0.0):
    p = lambda m: m.at(k=s).at(x, y, z, ry=ry)
    k.add("#cfc6b4", p(ball(0.13, 9, 7, 0.95, 0.9, 1.1).at(0, 0.14, 0) + box(0.15, 0.09, 0.12, 0.02).at(0, 0.05, 0.08)))
    k.add("#1c1a24", p(ball(0.036, 6, 4, 1, 1, 0.5).at(-0.05, 0.13, 0.125) + ball(0.036, 6, 4, 1, 1, 0.5).at(0.05, 0.13, 0.125) + box(0.1, 0.025, 0.02).at(0, 0.035, 0.14)))


def cave_bones():  # an old ribcage half in the ground
    k = Model(40)
    c = "#b8ae9c"
    k.add(c, tube(bez((0, 0.05, -0.75), (0, 0.3, 0), (0, 0.08, 0.7), 6), 0.05, 6))
    for i in range(5):
        z, h = -0.5 + 0.25 * i, 0.62 - 0.07 * abs(i - 2)
        for x in (-1, 1):
            k.add(c, horn(bez((0, 0.17, z), (0.6 * x, h * 1.25, z), (0.42 * x, -0.02, z + 0.04), 6), 0.036, 5))
    skull(k, 0.08, 0.0, 0.95, 1.4, 0.4)
    return k


def cave_mushrooms():
    k = Model(40)
    for i in range(6):
        a = i * 2.4
        mushroom(k, math.sin(a) * 0.075 * i, 0, math.cos(a) * 0.075 * i, 1.9 - 0.22 * i, "#7ff0d8" if i % 3 else "#b79bff")
    return k


def pool_rim():  # stones round still water, 1 m in radius
    k = Model(16)
    for i in range(17):
        a = 2 * PI * i / 17
        q = 1.0 + 0.09 * math.sin(i * 2.7)
        k.add(ROCK[i % 3], rock(0.13 + 0.05 * (i % 3), i, 0.35, 1, 1.3, 0.12, 0.9).at(math.sin(a) * q, 0.0, math.cos(a) * q, ry=a))
    return k


def cave_gate():  # stone teeth, shut: one colour, the room's
    k = Model(16)
    for i in range(6):
        x = -1.0 + 0.4 * i
        k.add(ROCK[0], horn([(x, -0.05, 0), (x + 0.05, 0.9, 0.03), (x - 0.02, 1.85 - 0.2 * (i % 2), 0)], 0.19, 6) + horn([(x + 0.2, 2.75, 0), (x + 0.16, 1.9, 0.02), (x + 0.2, 0.85 + 0.25 * (i % 2), 0)], 0.17, 6))
    return k


# ---- The Verdant Ruin
R_STONE, R_DARK = ["#6f6a78", "#5f5a68", "#7c7684"], ["#4a4552", "#3a3642", "#544e5c"]
LEAF, BARK, CREEP = "#d8482e", "#e6dce4", ["#b5413a", "#8f2440", "#c9542f"]


def leaf(p, a, s, tilt=0.5):  # one fallen or hanging leaf
    return M([(0, 0, -s), (s * 0.55, 0, 0), (0, 0.01, s), (-s * 0.55, 0, 0)], [(0, 3, 2, 1), (0, 1, 2, 3)]).at(rx=tilt).at(*p, ry=a)


def creeper(k, spots, r, hang=None, cols=None, stem="#5a3d36"):  # leaves over old stone, some hanging down its front: red ones, or cols
    cols = cols or CREEP
    for x, y, z, w, d in spots:
        k.add(r.choice(cols), rock(0.5, r.randint(0, 99), 0.5, 1, w, 0.16, d).at(x, y, z))
        for _ in range(3):
            k.add(r.choice(cols), leaf((x + r.uniform(-0.45, 0.45) * w, y + 0.05, z + r.uniform(-0.45, 0.45) * d), r.uniform(0, 6), r.uniform(0.07, 0.12), r.uniform(-0.5, 0.5)))
    for x, y0, y1, z in hang or []:
        k.add(stem, tube([(x, y0, z), (x + 0.03, (y0 + y1) / 2, z + 0.02), (x - 0.02, y1, z)], [0.016, 0.013, 0.006], 3))
        for i in range(max(2, int((y0 - y1) / 0.13))):
            k.add(cols[i % 3], leaf((x + 0.05 * (-1) ** i, y0 - 0.13 * i, z + 0.03), i * 2.0, 0.085, 1.1))


def ruin_wall(kind):  # 1.2 m of what is left of the wall: low, half high, or a tall stump
    k, r = Model(22), rng(kind + 70)
    rows = [2, 3, 6][kind]
    for i in range(rows):
        n = 2 if i % 2 == 0 else 1
        if i == rows - 1:
            cut = [-0.58, r.uniform(-0.1, 0.3)] if kind else [-0.5, 0.1, 0.56]
        else:
            cut = [-0.59, r.uniform(-0.15, 0.15), 0.59] if n == 2 else [-0.59, -0.3, 0.32, 0.59]
        for a, b in zip(cut[:-1], cut[1:]):
            k.add(r.choice(R_STONE), stone(b - a - 0.02, 0.36, 0.6 * r.uniform(0.9, 1.06), i * 3 + a, 0.04, 0.07).at((a + b) / 2, 0.17 + 0.355 * i, r.uniform(-0.02, 0.02)))
    top = 0.355 * rows
    creeper(k, [(-0.2, top - 0.01, 0, 0.9, 0.62)] + ([(0.42, top - 0.36, 0.05, 0.5, 0.6)] if kind else []), r, [(-0.35, top, top - 0.5, 0.32), (0.1, top, max(0.1, top - 0.8), 0.33)][:1 + (kind > 0)])
    k.add(r.choice(R_DARK), rock(0.15, 3, 0.4, 1, 1.3, 0.7, 1).at(0.38, 0.05, 0.42) + rock(0.1, 4, 0.4, 1, 1.3, 0.7, 1).at(0.16, 0.03, 0.46))
    return k


def fluted(R, h, y0=0.0, n=14, broken=0.0, seed=0):  # a column's drum
    m = lathe([(R, y0), (R, y0 + h * 0.5), (R * 0.97, y0 + h), (0, y0 + h)], n * 2)
    return m.warp(lambda p: Vector((p.x * (1 - 0.07 * (0.5 + 0.5 * math.cos(math.atan2(p.x, p.z) * n))), p.y - (broken * (0.5 + 0.5 * noise.noise(Vector((p.x * 2.4, p.z * 2.4, seed)))) + broken * p.x / R * 0.5 if p.y > y0 + h * 0.9 else 0), p.z * (1 - 0.07 * (0.5 + 0.5 * math.cos(math.atan2(p.x, p.z) * n))))))


def ruin_pillar(h, R=0.42, seed=1):  # a broken column on its base
    k, r = Model(26), rng(seed + 80)
    k.add(R_STONE[1], stone(R * 2.6, 0.24, R * 2.6, seed, 0.05, 0.04).at(0, 0.12, 0))
    k.add(R_STONE[2], lathe([(R * 1.05, 0.22), (R * 1.22, 0.29), (R * 1.18, 0.36), (R, 0.42)], 14))
    y = 0.4
    while y < h - 0.1:
        d = min(0.75, h - y)
        k.add(r.choice(R_STONE), fluted(R, d - 0.02, y, 10, 0.3 if y + d >= h - 0.1 else 0, seed).at(r.uniform(-0.02, 0.02), 0, r.uniform(-0.02, 0.02)))
        y += d
    creeper(k, [(0.05, h - 0.12, 0.0, R * 1.7, R * 1.6)], r, [(R * 0.5, h - 0.1, h - 1.0, R * 0.92), (-R * 0.6, h - 0.15, h - 0.7, R * 0.85)])
    return k


def ruin_corner():
    k = ruin_pillar(3.0, 0.62, 4)
    r = rng(9)
    k.add(R_STONE[0], fluted(0.5, 0.6, 0, 10).at(0, 0, 0, rz=PI / 2).at(1.0, 0.45, 0.72, ry=0.6))
    k.add(R_STONE[2], stone(0.8, 0.5, 0.6, 4, 0.05, 0.1).at(-0.75, 0.22, 0.7, ry=0.5))
    creeper(k, [(0.7, 0.92, 0.75, 0.7, 0.7), (-0.75, 0.47, 0.7, 0.7, 0.5)], r)
    return k


def ruin_arch():  # over a doorway: 3.9 m wide, 2.4 m between the jambs
    k, r = Model(22), rng(31)
    for x in (-1, 1):
        k.add(R_STONE[1], stone(0.9, 0.34, 0.9, x, 0.05, 0.04).at(1.62 * x, 0.17, 0))
        for i in range(5):
            k.add(R_STONE[i % 3], stone(0.7 if i % 2 else 0.62, 0.56, 0.7 if i % 2 else 0.64, i + x, 0.045, 0.05).at(1.6 * x, 0.62 + 0.56 * i, 0))
        k.add(R_STONE[2], stone(0.95, 0.22, 0.88, 5 + x, 0.05, 0.04).at(1.56 * x, 3.22, 0))
        for z in (-1, 1):  # a spiral cut in each jamb
            k.add(R_DARK[0], tube([(1.6 * x + math.cos(t) * 0.03 * t, 1.75 + math.sin(t) * 0.03 * t, (0.345 + 0.012) * z) for t in [i * 0.8 for i in range(9)]], 0.014, 3))
    for i in range(5):  # the lintel, cracked and sagging to one side
        k.add(R_STONE[(i + 1) % 3], stone(0.78, 0.52 + 0.14 * (i == 2), 0.72, i + 9, 0.05, 0.04).at(-1.52 + 0.76 * i, 3.56 - 0.05 * abs(i - 1) - 0.03 * i, 0, rz=0.03 * (i - 1)))
    k.add("#ffb070", rock(0.1, 2, 0, 1).at(0, 3.52, 0.4) + rock(0.1, 2, 0, 1).at(0, 3.52, -0.4), 0, True)
    creeper(k, [(-1.2, 3.82, 0, 1.4, 0.8), (0.3, 3.8, 0, 1.2, 0.8), (1.5, 3.62, 0, 0.9, 0.8)], r, [(-1.75, 3.7, 2.2, 0.4), (-0.7, 3.4, 2.7, 0.38), (0.6, 3.35, 2.85, 0.38), (1.85, 3.5, 1.7, 0.4), (1.4, 3.5, 2.6, -0.4), (-1.3, 3.5, 2.3, -0.4)])
    return k


def ruin_column():  # fallen, along x, 2.2 m long, 0.7 m high
    k, r = Model(26), rng(12)
    for i, (x, l, y) in enumerate(((-0.72, 0.72, 0), (0.05, 0.76, 0.015), (0.78, 0.62, -0.02))):
        k.add(R_STONE[i], fluted(0.35, l - 0.03, -l / 2, 10, 0.12 if i == 2 else 0, 3).at(rz=-PI / 2).at(x, 0.34 + y, 0.02 * (-1) ** i, ry=0.03 * (i - 1)))
    creeper(k, [(-0.45, 0.68, 0, 0.9, 0.45), (0.5, 0.67, 0, 0.7, 0.45)], r, [(-0.6, 0.66, 0.2, 0.3), (0.35, 0.64, 0.15, 0.31)])
    k.add(R_DARK[1], rock(0.2, 5, 0.4, 1, 1.3, 0.7, 1).at(1.0, 0.06, 0.38) + rock(0.14, 6, 0.4, 1, 1.3, 0.7, 1).at(-0.9, 0.05, -0.4))
    return k


def stump():  # 0.85 m high
    k, r = Model(30), rng(3)
    bark = lambda p: Vector((p.x * (1 + 0.09 * math.sin(math.atan2(p.x, p.z) * 7)), p.y + (0.05 * math.sin(math.atan2(p.x, p.z) * 5) if p.y > 0.7 else 0), p.z * (1 + 0.09 * math.sin(math.atan2(p.x, p.z) * 7))))
    k.add("#6a4a44", lathe([(0.62, -0.02), (0.5, 0.14), (0.44, 0.45), (0.45, 0.8)], 16).warp(bark))
    k.add("#c9a07e", lathe([(0.44, 0.78), (0.4, 0.82), (0, 0.82)], 16).warp(bark))
    k.add("#94694f", ring(0.28, 0.012, 14, 3).at(0, 0.825, 0) + ring(0.16, 0.012, 12, 3).at(0.01, 0.825, 0) + ring(0.06, 0.012, 8, 3).at(0, 0.825, 0.01))
    for i in range(6):
        a = i * 1.05 + 0.3
        s, c = math.sin(a), math.cos(a)
        k.add("#5a3d38", horn(bez((s * 0.42, 0.24, c * 0.42), (s * 0.68, 0.14, c * 0.68), (s * (0.85 + 0.12 * (i % 2)), -0.05, c * (0.85 + 0.12 * (i % 2))), 3), 0.12, 5))
    for i, (a, y, w) in enumerate(((0.4, 0.34, 0.17), (0.72, 0.48, 0.13), (0.15, 0.56, 0.11), (3.5, 0.4, 0.15))):  # shelf mushrooms
        k.add("#f0c49a" if i % 2 else "#e8a878", lathe([(0, 0), (w, 0.01), (w * 0.8, 0.05), (0, 0.075)], 8).at(math.sin(a) * 0.48, y, math.cos(a) * 0.48))
    creeper(k, [(-0.22, 0.82, -0.15, 0.55, 0.5)], r)
    return k


def birch(kind, near):  # -> (trunk, crown): 7.5 m tall; near ones, among which one fights, have finer crowns
    t, c, r = Model(45), Model(25), rng(kind + 100)
    lean = r.uniform(-0.35, 0.35)
    spine = bez((0, -0.05, 0), (lean * 0.2, 3.6, r.uniform(-0.2, 0.2)), (lean, 7.4, r.uniform(-0.3, 0.3)), 6)
    R = 0.2
    t.add(BARK, tube(spine, [R * 1.45, R * 1.02, R * 0.92, R * 0.8, R * 0.64, R * 0.46, R * 0.2], 8 if near else 5, cap=False))
    at = lambda u: spine[min(5, int(u * 6))].lerp(spine[min(6, int(u * 6) + 1)], u * 6 - int(u * 6))
    for i in range(9 if near else 5):  # scars
        u, a = r.uniform(0.02, 0.62), r.uniform(0, 6.28)
        p, q = at(u), R * (1.12 - 0.72 * u) + 0.012
        t.add("#3a2c38", lathe([(q, -0.03), (q * 1.02, 0), (q, 0.03 + r.uniform(0, 0.03))], 3, a0=a, arc=r.uniform(0.9, 2.0)).at(*p))
    if near:
        for i in range(4):
            a = i * 1.6 + 0.4
            t.add("#cbb9c8", horn([(math.sin(a) * 0.2, 0.2, math.cos(a) * 0.2), (math.sin(a) * 0.36, 0.05, math.cos(a) * 0.36), (math.sin(a) * 0.55, -0.06, math.cos(a) * 0.55)], 0.09, 5))
    ends = [spine[-1] + Vector((0, 0.1, 0))]
    n = 6 if near else 4
    for i in range(n):
        a, u, out = i * 6.28 / n + r.uniform(0, 0.6), 0.5 + 0.38 * i / n, r.uniform(1.1, 2.0)
        p = at(u)
        e = p + Vector((math.sin(a) * out, r.uniform(1.0, 1.9), math.cos(a) * out))
        t.add("#b9a6ba", horn(bez(p, p + Vector((math.sin(a) * out * 0.7, 0.3, math.cos(a) * out * 0.7)), e, 3), 0.075, 4 if near else 3))
        ends.append(e)
    for i, e in enumerate(ends):
        w = r.uniform(0.95, 1.35) * (1.1 if not i else 1)
        c.add(LEAF, rock(1.0, i + kind * 9, 0.75, 2 if near else 1, w, w * 0.42, w).at(*e))
        for q in range(9 if near else 3):  # single leaves break up its outline
            a = r.uniform(0, 6.28)
            c.add("#f0923a" if q % 3 == 0 else LEAF, leaf(e + Vector((math.sin(a) * w * r.uniform(0.85, 1.15), r.uniform(-0.45, 0.2), math.cos(a) * w * r.uniform(0.85, 1.15))), a, r.uniform(0.13, 0.22) * (1 if near else 1.5), r.uniform(-1, 1)))
    return t, c


def fern():
    k, r = Model(50), rng(6)
    for i in range(6):
        a, l = i * 1.05 + r.uniform(-0.2, 0.2), r.uniform(0.45, 0.72)
        s, c = math.sin(a), math.cos(a)
        k.add(LEAF, tube([(s * 0.03, 0, c * 0.03), (s * l * 0.45, l * 0.62, c * l * 0.45), (s * l, l * 0.42, c * l)], [(0.02, 0.012), (0.075, 0.014), (0.006, 0.004)], 3, up=(0, 1, 0), cap=False))
    return k


def standing_stone():  # 1.5 m, a rune alight on it
    k, r = Model(20), rng(7)
    k.add(R_STONE[0], stone(0.46, 1.55, 0.32, 5, 0.07, 0.14).at(0, 0.74, 0).warp(lambda p: Vector((p.x * (1 - 0.16 * max(0, p.y - 0.6)), p.y + 0.14 * p.x * (p.y > 1), p.z))))
    k.add("#ffc08a", box(0.035, 0.42, 0.02).at(0, 0.95, 0.165) + box(0.035, 0.2, 0.02).at(0.06, 1.05, 0.165, rz=-0.9) + box(0.035, 0.2, 0.02).at(-0.06, 0.9, 0.165, rz=-0.9), 0, True)
    creeper(k, [(0, 0.06, 0.1, 0.7, 0.6)], r)
    return k


def statue():  # on a plinth 1.6 x 0.6 x 1: a hooded figure holding a bowl of light
    k, r = Model(40), rng(8)
    k.add(R_STONE[1], stone(1.6, 0.22, 1.0, 2, 0.05, 0.03).at(0, 0.11, 0) + stone(1.36, 0.2, 0.84, 3, 0.05, 0.03).at(0, 0.31, 0) + stone(1.5, 0.18, 0.94, 4, 0.05, 0.03).at(0, 0.51, 0))
    fold = lambda p: Vector((p.x * (1 + 0.07 * math.sin(math.atan2(p.x, p.z) * 9)), p.y, p.z * (1 + 0.07 * math.sin(math.atan2(p.x, p.z) * 9))))
    k.add(R_STONE[2], lathe([(0.42, 0.6), (0.36, 0.9), (0.26, 1.5), (0.27, 1.75), (0.14, 1.95), (0, 2.0)], 20, kz=0.8).warp(fold))
    k.add(R_STONE[2], ball(0.13, 9, 7, 1, 1.15, 1).at(0, 2.06, 0.03))
    k.add(R_STONE[0], sheet(lambda u, v: (lambda a, q: (math.sin(a) * q, 2.33 - 0.5 * v, math.cos(a) * q - 0.03))(0.75 + (2 * PI - 1.5) * u, 0.02 + 0.22 * min(1, v * 1.7) ** 0.7), 12, 5, 0.03))
    for x in (-1, 1):
        k.add(R_STONE[2], tube([(0.27 * x, 1.7, 0.0), (0.33 * x, 1.42, 0.14), (0.12 * x, 1.4, 0.36)], [0.1, 0.09, 0.05], 7))
    k.add(R_STONE[1], lathe([(0.04, 1.38), (0.15, 1.42), (0.19, 1.5), (0.16, 1.5), (0, 1.45)], 10).at(0, 0, 0.42))
    k.add("#ffcf9a", rock(0.11, 1, 0.1, 1).at(0, 1.54, 0.42), 0, True)
    creeper(k, [(0.4, 0.62, 0.2, 0.7, 0.5), (-0.5, 0.62, -0.1, 0.6, 0.6), (0.2, 1.86, -0.12, 0.35, 0.3)], r, [(0.24, 1.84, 1.2, 0.17), (-0.3, 1.0, 0.65, 0.3)])
    return k


def wisp_stump():  # what the fireflies circle, 0.5 m high
    k = stump()
    k.p = [(m.at(ky=0.62), c, a, g) for m, c, a, g in k.p]
    for i in range(6):
        k.add("#ffcf8a", ball(0.035, 6, 4).at(math.cos(i * 1.3) * (0.3 + 0.06 * i), 0.8 + (i % 3) * 0.25, math.sin(i * 1.3) * (0.3 + 0.06 * i)), 0, True)
    return k


def sun_stone():  # a mossy stone in the shaft of sun, flowers round it
    k, r = Model(20), rng(4)
    paint(k, rock(0.62, 3, 0.35, 2, 1.0, 0.62, 0.9).at(0, 0.14, 0), tone(R_STONE, 1.4, 1))
    creeper(k, [(0.05, 0.46, 0, 0.8, 0.7)], r)
    flowers(k, r, 8, 0.75)
    return k


def flowers(k, r, n, R):
    for i in range(n):
        a = 2 * PI * i / n + r.uniform(-0.1, 0.1)
        x, z, h = math.sin(a) * R, math.cos(a) * R, r.uniform(0.1, 0.2)
        k.add("#7a4a48", tube([(x, 0, z), (x, h, z)], 0.008, 3))
        for q in range(5):
            b = q * 1.257
            k.add("#f6f0dc", M([(0, 0, 0), (0.05, 0.02, -0.02), (0.075, 0.025, 0), (0.05, 0.02, 0.02)], [(0, 1, 2, 3), (3, 2, 1, 0)]).at(x, h, z, ry=b), 0, True)
        k.add("#ffc860", ball(0.018, 5, 3).at(x, h + 0.01, z), 0, True)


def flower_ring():
    k = Model(50)
    flowers(k, rng(2), 16, 1.5)
    return k


def ruin_flag(kind):  # broken paving under the leaves, 1.5 m
    k, r = Model(20), rng(kind + 5)
    for pts in ([[(-0.75, -0.7), (0.1, -0.74), (0.02, 0.1), (-0.72, 0.05)], [(0.16, -0.74), (0.74, -0.7), (0.7, 0.3), (0.08, 0.12)], [(-0.7, 0.12), (0.0, 0.16), (0.2, 0.72), (-0.66, 0.7)]] if kind else [[(-0.7, -0.72), (0.72, -0.7), (0.7, -0.05), (-0.72, -0.1)], [(-0.7, -0.02), (0.1, 0.02), (0.3, 0.72), (-0.5, 0.74)]]):
        k.add(r.choice(["#6e6472", "#7a7080", "#625866"]), prism(pts, 0.012, inset=0.04))
    return k


def ruin_gate():  # roots grown across the doorway: one colour, the room's
    k, r = Model(40), rng(14)
    for i in range(8):
        x = -1.12 + 0.32 * i
        k.add(BARK, tube([(x, -0.05, 0), (x + r.uniform(-0.2, 0.2), 0.8, 0.07 * (-1) ** i), (x + r.uniform(-0.2, 0.2), 1.7, -0.07 * (-1) ** i), (x + r.uniform(-0.1, 0.1), 2.75, 0)], [0.09, 0.06, 0.055, 0.075], 6))
    for y in (0.55, 1.35, 2.1):
        k.add(BARK, tube([(-1.25, y, 0), (-0.4, y + r.uniform(-0.2, 0.2), 0.1), (0.4, y + r.uniform(-0.2, 0.2), -0.1), (1.25, y + 0.1, 0)], 0.05, 5))
    for i in range(14):
        p = Vector((r.uniform(-1.1, 1.1), r.uniform(0.3, 2.4), 0.05))
        k.add(BARK, horn([p, p + Vector((0.03, 0.05, 0.08)), p + Vector((0.05, 0.08, 0.17))], 0.024, 4))  # thorns
    return k


# ---- The Neon Sprawl
N_WALL, N_STONE, N_DARK, N_STEEL = "#4a4a62", "#6a6a86", "#1f1e2e", "#7c8098"
PINK, CYAN, YELLOW, NVIOLET, STRIPE = "#ff2f8e", "#2fe0ff", "#ffd83a", "#a04bff", "#c9a227"


def bar(profile, w):  # a profile [(z, y)] drawn out along x, w long
    n = len(profile)
    area = sum(profile[i][0] * profile[(i + 1) % n][1] - profile[(i + 1) % n][0] * profile[i][1] for i in range(n))
    p = profile if area > 0 else profile[::-1]
    v = [(x, y, z) for x in (-w / 2, w / 2) for z, y in p]
    m = M(v, [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))] + [(i, i + n, (i + 1) % n + n, (i + 1) % n) for i in range(n)])
    vol = sum(m.v[q[0]].cross(m.v[q[i]]).dot(m.v[q[i + 1]]) for q in m.f for i in range(1, len(q) - 1))
    return m if vol > 0 else M(m.v, [q[::-1] for q in m.f])


def neon_wall(kind):  # a road barrier 2.2 m long with a rail on it
    k, r = Model(25), rng(kind)
    k.add(N_STONE, bar([(-0.3, 0), (-0.3, 0.12), (-0.16, 0.34), (-0.11, 0.86), (0.11, 0.86), (0.16, 0.34), (0.3, 0.12), (0.3, 0)], 2.14))
    k.add(N_WALL, box(2.16, 0.07, 0.28, 0.02).at(0, 0.88, 0))
    for i in range(6):  # hazard stripes
        k.add(STRIPE if i % 2 else N_DARK, M([(-0.9 + 0.3 * i, 0.42, 0.158), (-0.6 + 0.3 * i, 0.42, 0.158), (-0.48 + 0.3 * i, 0.66, 0.137), (-0.78 + 0.3 * i, 0.66, 0.137)], [(0, 1, 2, 3)]))
    for x in (-0.95, 0.95):
        k.add(N_DARK, box(0.07, 0.46, 0.07).at(x, 1.12, 0) + box(0.16, 0.05, 0.16).at(x, 0.93, 0))
        k.add(N_STEEL, box(0.05, 0.3, 0.02).at(x, 0.5, 0.16))
    k.add(N_DARK, tube([(-1.1, 1.32, 0), (1.1, 1.32, 0)], 0.036, 6) + tube([(-1.1, 1.12, 0), (1.1, 1.12, 0)], 0.018, 4))
    if kind == 1:  # a junction box and its cable
        k.add(N_WALL, box(0.34, 0.42, 0.18, 0.02).at(0.3, 0.52, 0.24) + box(0.28, 0.04, 0.2).at(0.3, 0.76, 0.24))
        k.add(N_DARK, tube(bez((0.3, 0.3, 0.3), (0.0, 0.1, 0.5), (-0.7, 0.03, 0.36), 6), 0.022, 5))
        k.add(PINK, box(0.05, 0.05, 0.02).at(0.22, 0.62, 0.34), 0, True)
        k.add(CYAN, box(0.05, 0.05, 0.02).at(0.3, 0.62, 0.34), 0, True)
    if kind == 2:  # posters
        for i, c in enumerate(("#8a2350", "#2a5c86", "#77702c")):
            k.add(c, box(0.3, 0.36, 0.012).at(-0.5 + 0.36 * i, 0.52, 0.16, rx=-0.08, rz=0.05 * (-1) ** i))
            k.add("#d8d4e8", box(0.2, 0.05, 0.012).at(-0.5 + 0.36 * i, 0.6, 0.167, rx=-0.08, rz=0.05 * (-1) ** i))
    return k


def neon_corner():
    k = Model(25)
    k.add(N_STONE, box(2.1, 0.4, 2.1, 0.06).at(0, 0.2, 0))
    k.add(N_WALL, box(1.7, 2.3, 1.7, 0.16).at(0, 1.5, 0))
    k.add(N_DARK, box(1.9, 0.24, 1.9, 0.05).at(0, 2.72, 0) + tube([(0.4, 2.8, 0.3), (0.4, 4.4, 0.3)], [0.03, 0.012], 5) + tube([(0.25, 2.8, 0.42), (0.25, 3.7, 0.42)], [0.024, 0.01], 5))
    k.add(N_STEEL, lathe([(0.34, 0), (0.36, 0.1), (0.1, 0.2), (0, 0.2)], 12).at(-0.35, 2.84, -0.2))
    for a in range(4):
        q = lambda m: m.at(ry=a * PI / 2)
        k.add(N_DARK, q(box(1.0, 0.9, 0.05, 0.02).at(0, 1.75, 0.85)))
        for i in range(5):
            k.add(N_STEEL, q(box(0.86, 0.05, 0.05).at(0, 1.44 + 0.15 * i, 0.89, rx=0.5)))
        k.add(STRIPE, q(box(1.5, 0.14, 0.03).at(0, 0.66, 0.86)))
        k.add(PINK if a % 2 else CYAN, q(box(1.2, 0.05, 0.03).at(0, 2.42, 0.86)), 0, True)
    k.add("#ff3048", ball(0.06, 7, 5).at(0.4, 4.42, 0.3), 0, True)
    return k


def neon_gate():  # the frame over a doorway
    k = Model(25)
    for x in (-1, 1):
        k.add(N_WALL, box(0.62, 3.3, 0.6, 0.07).at(1.62 * x, 1.65, 0))
        k.add(N_DARK, box(0.78, 0.36, 0.78, 0.05).at(1.62 * x, 0.18, 0))
        for z in (-1, 1):
            k.add(N_DARK, box(0.34, 2.3, 0.04, 0.015).at(1.64 * x, 1.75, 0.3 * z))
            k.add(CYAN, box(0.05, 3.0, 0.04).at(1.36 * x, 1.7, 0.29 * z) + box(0.2, 0.05, 0.03).at(1.64 * x, 1.2, 0.33 * z) + box(0.2, 0.05, 0.03).at(1.64 * x, 1.35, 0.33 * z), 0, True)
        k.add(N_STEEL, tube([(1.98 * x, 0.1, 0.12), (1.98 * x, 3.0, 0.12), (1.86 * x, 3.3, 0.12)], 0.04, 6))
    k.add(N_DARK, box(3.9, 0.56, 0.56, 0.08).at(0, 3.46, 0))
    k.add(N_WALL, box(2.2, 0.3, 0.72, 0.05).at(0, 3.5, 0) + box(1.1, 0.34, 0.5, 0.05).at(0, 3.86, 0))
    for z in (-1, 1):
        k.add(YELLOW, box(3.0, 0.06, 0.03).at(0, 3.27, 0.28 * z), 0, True)
        for i in range(5):
            k.add(YELLOW if i % 2 else "#3a3010", box(0.2, 0.12, 0.03).at(-0.6 + 0.3 * i, 3.5, 0.37 * z), 0, True)
    return k


def hover_car(kind):  # along x, 2.5 x 0.84 x 1.16: low and flat over two lit skids; the body's red is painted over
    k = Model(32)
    body, dark = "#8a2350", "#15141f"
    top = [(-1.24, 0.5), (-1.18, 0.62), (-0.7, 0.66), (0.6, 0.6), (1.1, 0.5), (1.25, 0.4)] if not kind else [(-1.24, 0.6), (-1.2, 0.8), (-0.7, 0.84), (0.5, 0.84), (0.95, 0.56), (1.25, 0.46)]
    under = [(1.22, 0.26), (0.9, 0.2), (-1.0, 0.2), (-1.24, 0.3)]
    hull = bar([(-x, y) for x, y in top + under], 1.1).at(ry=PI / 2)
    k.add(body, hull.warp(lambda p: Vector((p.x, p.y, p.z * (1 - 0.14 * max(0, abs(p.x) - 0.7) / 0.5)))))
    if not kind:  # a coupe: glass cabin, fins
        cab = lambda s, y1: M([(-0.85 * s, 0.62, -0.46 * s), (0.62 * s, 0.6, -0.46 * s), (0.62 * s, 0.6, 0.46 * s), (-0.85 * s, 0.62, 0.46 * s), (-0.55 * s, y1, -0.34 * s), (0.12 * s, y1, -0.34 * s), (0.12 * s, y1, 0.34 * s), (-0.55 * s, y1, 0.34 * s)], [(3, 2, 6, 7), (2, 1, 5, 6), (1, 0, 4, 5), (0, 3, 7, 4), (7, 6, 5, 4)])
        k.add(dark, cab(1.0, 0.85))
        k.add(body, box(0.62, 0.035, 0.6, 0.012).at(-0.22, 0.865, 0))
        for z in (-1, 1):
            k.add(body, M([(-0.85, 0.63, 0.46 * z), (-1.2, 0.62, 0.46 * z), (-1.26, 0.82, 0.48 * z), (-0.85, 0.63, 0.5 * z), (-1.2, 0.62, 0.5 * z), (-1.26, 0.82, 0.52 * z)], [(0, 1, 2), (5, 4, 3), (0, 3, 4, 1), (1, 4, 5, 2), (2, 5, 3, 0)] if z < 0 else [(2, 1, 0), (3, 4, 5), (1, 4, 3, 0), (2, 5, 4, 1), (0, 3, 5, 2)]))
    else:  # a van: windscreen, rack
        k.add(dark, box(0.03, 0.4, 0.88, 0.01).at(0.735, 0.71, 0, rz=1.01) + box(0.03, 0.17, 0.8, 0.01).at(-1.215, 0.7, 0, rz=0.1))
        k.add('#c9a27a', box(0.5, 0.16, 0.42, 0.02).at(-0.55, 0.94, -0.08) + box(0.3, 0.12, 0.3, 0.02).at(-0.02, 0.92, 0.12))
        k.add('#5a4a3a', box(0.52, 0.02, 0.06).at(-0.55, 1.02, -0.08) + box(0.06, 0.165, 0.43).at(-0.55, 0.945, -0.08))
        for z in (-1, 1):
            k.add(dark, bar([(-0.62, 0.59), (-0.55, 0.61), (-0.38, 0.79), (0.98, 0.79), (0.98, 0.59)], 0.02).at(ry=PI / 2).at(0.02, 0, 0.553 * z))
            k.add(body, box(0.05, 0.22, 0.03).at(0.05, 0.69, 0.56 * z) + box(0.05, 0.22, 0.03).at(-0.5, 0.69, 0.56 * z) + box(0.7, 0.1, 0.06, 0.02).at(0.72, 0.42, 0.53 * z) + box(0.7, 0.1, 0.06, 0.02).at(-0.74, 0.42, 0.53 * z))
            k.add(N_STEEL, tube([(-1.0, 0.85, 0.4 * z), (-0.95, 0.9, 0.4 * z), (0.25, 0.9, 0.4 * z), (0.3, 0.85, 0.4 * z)], 0.018, 4))
    for z in (-1, 1):
        k.add(dark, box(0.52, 0.16, 0.1, 0.03).at(0.72, 0.3, 0.52 * z) + box(0.52, 0.16, 0.1, 0.03).at(-0.74, 0.3, 0.52 * z))
        k.add(N_STEEL, box(2.0, 0.05, 0.03).at(0, 0.4, 0.557 * z) + box(0.1, 0.05, 0.12, 0.01).at(0.5, 0.64 if not kind else 0.66, 0.6 * z))
        k.add(NVIOLET, box(2.0, 0.05, 0.1).at(0, 0.13, 0.4 * z), 0, True)
        k.add("#ffe9c0", box(0.05, 0.06, 0.26).at(1.235, 0.42, 0.33 * z), 0, True)
        k.add("#ff2040", box(0.04, 0.06, 0.34).at(-1.24, 0.5, 0.3 * z), 0, True)
    k.add(dark, box(0.05, 0.1, 0.5).at(1.23, 0.32, 0) + box(1.9, 0.08, 0.86, 0.02).at(0, 0.18, 0))
    return k


def tech_crate(c="#4b4a66", lit=CYAN):  # 1.1 x 0.8 x 1
    k = Model(25)
    k.add(c, box(1.06, 0.72, 0.96, 0.05).at(0, 0.4, 0))
    k.add(N_DARK, box(0.8, 0.08, 0.7, 0.02).at(0, 0.77, 0))
    for x in (-1, 1):
        for z in (-1, 1):
            k.add(N_STEEL, box(0.14, 0.82, 0.14, 0.03).at(0.485 * x, 0.41, 0.435 * z))
    for a, (w, d) in enumerate(((0.7, 0.485), (0.6, 0.535)) * 2):
        q = lambda m: m.at(ry=a * PI / 2)
        k.add(N_DARK, q(box(w, 0.34, 0.02, 0.01).at(0, 0.36, d)))
        k.add(lit, q(box(w, 0.045, 0.02).at(0, 0.62, d + 0.002)), 0, True)
        for i in range(3):
            k.add(N_STEEL, q(box(w * 0.8, 0.04, 0.02).at(0, 0.27 + 0.09 * i, d + 0.012)))
    k.add(lit, box(0.12, 0.012, 0.12).at(0.24, 0.815, 0.2), 0, True)
    return k


def vending():  # 1 x 1.95 x 0.7, its window to +z
    k = Model(25)
    k.add("#343a5c", box(1.0, 1.85, 0.66, 0.05).at(0, 0.98, -0.01))
    k.add(N_DARK, box(1.04, 0.12, 0.7, 0.02).at(0, 0.06, 0) + box(0.66, 1.05, 0.04, 0.02).at(-0.1, 1.2, 0.315) + box(0.56, 0.2, 0.05, 0.02).at(-0.1, 0.4, 0.315) + box(0.15, 0.75, 0.04, 0.01).at(0.37, 1.2, 0.32))
    k.add(PINK, box(0.94, 0.17, 0.05).at(0, 1.83, 0.31) + box(0.03, 1.5, 0.03).at(-0.485, 1.0, 0.315) + box(0.03, 1.5, 0.03).at(0.485, 1.0, 0.315), 0, True)
    cols = (CYAN, YELLOW, PINK, "#7dff8a", NVIOLET)
    for y in range(3):
        k.add("#59607e", box(0.6, 0.025, 0.03).at(-0.1, 0.86 + 0.32 * y, 0.345))
        for x in range(4):
            k.add(cols[(x + y * 2) % 5], tube([(-0.32 + 0.147 * x, 0.88 + 0.32 * y, 0.345), (-0.32 + 0.147 * x, 1.05 + 0.32 * y, 0.345)], 0.042, 6), 0, True)
    for i in range(6):
        k.add("#d8d4e8" if i else "#7dff8a", box(0.035, 0.035, 0.02).at(0.345 + 0.05 * (i % 2), 1.4 - 0.07 * (i // 2), 0.345), 0, True)
    return k


def street_lamp():  # its arm reaches out along +x
    k = Model(35)
    k.add(N_DARK, box(0.56, 0.42, 0.56, 0.08).at(0, 0.21, 0) + lathe([(0.17, 0.42), (0.13, 0.5), (0.1, 0.8), (0.08, 0.84)], 9))
    k.add(N_STEEL, tube(bez((0, 0.6, 0), (-0.04, 3.3, 0), (0.75, 3.24, 0), 8), [0.075, 0.07, 0.065, 0.06, 0.056, 0.052, 0.05, 0.048, 0.045], 7))
    k.add(N_DARK, box(0.78, 0.09, 0.24, 0.03).at(0.72, 3.22, 0))
    k.add(CYAN, box(0.68, 0.05, 0.14).at(0.72, 3.155, 0) + box(0.18, 0.03, 0.02).at(0, 0.3, 0.285), 0, True)
    k.add("#8a2350", box(0.34, 0.5, 0.012).at(0, 1.5, 0.09, rz=0.03))
    k.add(YELLOW, box(0.24, 0.05, 0.012).at(0, 1.6, 0.099, rz=0.03), 0, True)
    return k


def holo_base():
    k = Model(30)
    k.add(N_DARK, lathe([(0.64, 0), (0.64, 0.1), (0.54, 0.16), (0.5, 0.34), (0.42, 0.4), (0, 0.4)], 12))
    for i in range(6):
        k.add(N_STEEL, box(0.09, 0.3, 0.12, 0.02).at(0, 0.2, 0.53, rx=-0.25).at(ry=i * PI / 3))
    k.add(PINK, ring(0.36, 0.03, 18, 5).at(0, 0.41, 0) + lathe([(0.12, 0.42), (0.08, 0.46), (0, 0.46)], 9), 0, True)
    return k


def food_stall():  # 1.6 wide: a counter, stools, a striped awning, steam baskets
    k = Model(30)
    k.add("#3a2f4a", box(1.5, 0.85, 0.6, 0.03).at(0, 0.43, 0))
    k.add("#6b4a3a", box(1.64, 0.06, 0.78, 0.015).at(0, 0.89, 0.04))
    for x in (-0.74, 0.74):
        k.add(N_STEEL, tube([(x, 0.9, -0.22), (x, 2.1, -0.22)], 0.028, 5) + tube([(x, 0.9, 0.3), (x, 1.92, 0.42)], 0.022, 5))
    for i in range(6):
        k.add("#c9304f" if i % 2 else "#e8dcd0", sheet(lambda u, v, i=i: (-0.84 + 0.28 * (i + u), 2.18 - 0.3 * v - 0.05 * math.sin(PI * v), -0.36 + 1.0 * v), 1, 3, 0.02))
    k.add(YELLOW, box(1.5, 0.035, 0.03).at(0, 1.86, 0.55) + box(0.5, 0.2, 0.02).at(-0.35, 0.5, 0.31), 0, True)
    for i in range(3):
        k.add("#c9a27a", lathe([(0.12, 0), (0.13, 0.02), (0.13, 0.08), (0.12, 0.09), (0, 0.1)], 9).at(-0.42, 0.92 + 0.09 * i, -0.05))
        k.add("#ff6a3a" if i else PINK, ball(0.07, 7, 6, 1, 1.25, 1).at(-0.5 + 0.5 * i, 1.72, 0.38), 0, True)
    k.add(N_DARK, lathe([(0.1, 0), (0.17, 0.08), (0.18, 0.2), (0.15, 0.2), (0, 0.12)], 9).at(0.35, 0.92, -0.02))
    for x in (-0.45, 0.35):
        k.add(N_STEEL, tube([(x, 0, 0.72), (x, 0.5, 0.72)], 0.025, 5) + lathe([(0.13, 0), (0.11, 0.03), (0, 0.03)], 8).at(x, 0, 0.72))
        k.add("#8a2350", lathe([(0.15, 0), (0.16, 0.03), (0.13, 0.07), (0, 0.07)], 9).at(x, 0.5, 0.72))
    return k


def trash():
    k = Model(35)
    k.add(N_STEEL, lathe([(0.25, 0), (0.29, 0.06), (0.3, 0.7), (0.32, 0.74), (0.3, 0.78)], 11))
    k.add(N_DARK, lathe([(0.32, 0.76), (0.28, 0.86), (0.1, 0.92), (0, 0.92)], 11) + rock(0.26, 3, 0.5, 2, 1.1, 0.8, 1).at(0.46, 0.16, 0.1) + rock(0.2, 5, 0.5, 2, 1.1, 0.8, 1).at(0.38, 0.12, -0.3))
    k.add("#77702c", box(0.3, 0.02, 0.22).at(-0.38, 0.02, 0.24, ry=0.5))
    return k


def bollard():
    k = Model(40)
    k.add(N_DARK, lathe([(0.13, 0), (0.13, 0.08), (0.095, 0.12), (0.09, 0.62)], 9) + lathe([(0.1, 0.72), (0.1, 0.78), (0.05, 0.84), (0, 0.84)], 9))
    k.add(YELLOW, lathe([(0.085, 0.62), (0.085, 0.72)], 9), 0, True)
    return k


def vault():  # 1.1 x 0.7 x 0.8, open on its light
    k = tech_crate("#3b4068", YELLOW)
    k.p = [(m.at(kx=0.98, ky=0.84, kz=0.78), c, a, g) for m, c, a, g in k.p]
    k.add(YELLOW, box(0.62, 0.02, 0.42).at(0, 0.69, 0), 0, True)
    for x in (-1, 1):
        k.add(N_STEEL, box(0.34, 0.04, 0.5, 0.015).at(0.42 * x, 0.76, 0, rz=0.75 * x))
    for i in range(3):
        k.add("#fff0b0", rock(0.075, i, 0, 1).at(-0.18 + 0.18 * i, 0.82 + 0.05 * (i % 2), 0), 0, True)
    return k


def data_post():  # 1.45 m
    k = Model(30)
    k.add(N_DARK, box(0.42, 0.14, 0.42, 0.03).at(0, 0.07, 0) + box(0.28, 1.2, 0.28, 0.05).at(0, 0.72, 0) + box(0.34, 0.12, 0.34, 0.03).at(0, 1.38, 0))
    for a in range(4):
        k.add(CYAN, (box(0.06, 0.8, 0.02).at(0, 0.72, 0.14) + box(0.18, 0.03, 0.02).at(0, 1.18, 0.142)).at(ry=a * PI / 2), 0, True)
    return k


def beacon():  # a landing lamp, 1.7 m
    k = Model(35)
    k.add(N_DARK, lathe([(0.5, 0), (0.5, 0.12), (0.38, 0.2), (0.3, 1.3), (0.36, 1.38), (0.36, 1.46), (0.24, 1.5)], 10) + lathe([(0.26, 1.7), (0.2, 1.8), (0, 1.84)], 10))
    k.add("#ff3048", lathe([(0.2, 1.5), (0.22, 1.6), (0.2, 1.7)], 10), 0, True)
    for i in range(4):
        k.add(N_STEEL, box(0.04, 0.24, 0.04).at(0, 1.6, 0.25).at(ry=i * PI / 2))
        k.add(STRIPE, box(0.16, 0.5, 0.03).at(0, 0.75, 0.34, rx=-0.07).at(ry=i * PI / 2))
    return k


def street_shrine():  # on a crate 1.8 x 0.6 x 1: a little roof over a screen
    k = Model(30)
    k.add("#4b4a66", box(1.8, 0.56, 1.0, 0.05).at(0, 0.3, 0))
    k.add(N_DARK, box(1.9, 0.08, 1.08, 0.02).at(0, 0.6, 0) + box(1.0, 1.05, 0.66, 0.05).at(0, 1.15, -0.05))
    k.add("#8a2350", sheet(lambda u, v: ((u - 0.5) * 1.75, 1.98 - 0.42 * (2 * v - 1) ** 2 + 0.16 * (2 * u - 1) ** 4, (v - 0.5) * 1.25), 8, 6, 0.06))
    k.add(YELLOW, tube([((u / 8 - 0.5) * 1.8, 2.03 + 0.16 * (u / 4 - 1) ** 4, 0) for u in range(9)], 0.03, 5), 0, True)
    for x in (-1, 1):
        k.add("#8a2350", tube([(0.62 * x, 0.62, 0.36), (0.62 * x, 1.72, 0.36)], 0.045, 7))
        k.add(YELLOW, lathe([(0.05, 0), (0.09, 0.05), (0.09, 0.14), (0.05, 0.19)], 8).at(0.72 * x, 0.68, 0.38), 0, True)
    k.add(CYAN, ring(0.25, 0.03, 18, 5).at(0, 1.2, 0.3, rx=PI / 2) + ball(0.025, 6, 4).at(-0.09, 1.25, 0.3) + ball(0.025, 6, 4).at(0.09, 1.25, 0.3) + tube([(-0.09, 1.13, 0.3), (0, 1.1, 0.3), (0.09, 1.13, 0.3)], 0.014, 4), 0, True)
    k.add(PINK, rock(0.09, 2, 0, 1).at(0, 0.74, 0.36), 0, True)
    return k


def shop_front(kind):  # 3 m wide, its back to a tower at z = 0
    k, r = Model(28), rng(kind + 50)
    glow = (PINK, CYAN)[kind]
    k.add(N_DARK, box(3.0, 2.5, 0.16, 0.02).at(0, 1.25, 0.06))
    k.add("#5a3a62" if kind else "#633048", box(1.7, 1.2, 0.04).at(-0.45, 1.15, 0.15), 0, True)
    for i in range(4):
        k.add(N_STEEL, box(0.05, 1.24, 0.06).at(-1.3 + 0.567 * i, 1.15, 0.18))
    k.add("#2b2140", box(0.72, 1.7, 0.05).at(0.92, 0.88, 0.15))
    k.add(glow, box(0.05, 1.8, 0.04).at(0.5, 0.95, 0.17) + box(0.05, 1.8, 0.04).at(1.34, 0.95, 0.17) + box(0.88, 0.05, 0.04).at(0.92, 1.86, 0.17) + box(2.9, 0.06, 0.04).at(0, 2.06, 0.92), 0, True)
    for i in range(8):
        k.add(("#8a2350", "#d8d4e8") [i % 2] if not kind else ("#2a5c86", "#d8d4e8")[i % 2], sheet(lambda u, v, i=i: (-1.45 + 0.3625 * (i + u), 2.42 - 0.34 * v - 0.04 * math.sin(PI * v), 0.12 + 0.82 * v), 1, 2, 0.02))
    for i in range(6):
        k.add(r.choice([CYAN, YELLOW, PINK, "#7dff8a"]), box(0.16, r.uniform(0.15, 0.4), 0.05).at(-1.15 + 0.28 * i, 0.72, 0.19), 0, True)
    k.add(N_STEEL, box(0.7, 0.5, 0.36, 0.03).at(-0.9, 4.2, 0.2) + lathe([(0.18, 0), (0.18, 0.02), (0, 0.02)], 9).at(-0.98, 4.2, 0.38, rx=PI / 2) + tube([(1.42, 0, 0.2), (1.42, 5.0, 0.2)], 0.05, 6) + tube([(-0.55, 4.2, 0.2), (0.6, 4.25, 0.16), (1.42, 4.5, 0.2)], 0.03, 5))
    return k


def rooftop():  # what stands on a tower, about 3 m wide
    k = Model(28)
    k.add("#2a2740", box(1.0, 0.7, 0.8, 0.03).at(-0.7, 0.35, 0.3) + box(0.7, 0.45, 0.7, 0.03).at(0.6, 0.22, -0.4))
    k.add("#3a3654", lathe([(0.45, 0.7), (0.5, 0.75), (0.5, 1.7), (0.1, 2.0), (0, 2.0)], 10).at(0.55, 0, 0.45))
    for i in range(4):
        a = i * PI / 2 + 0.78
        k.add("#2a2740", tube([(0.55 + math.sin(a) * 0.4, 0, 0.45 + math.cos(a) * 0.4), (0.55 + math.sin(a) * 0.36, 0.75, 0.45 + math.cos(a) * 0.36)], 0.035, 4))
    k.add("#2a2740", tube([(-0.6, 0.7, -0.5), (-0.6, 3.6, -0.5)], [0.05, 0.015], 5) + tube([(-0.95, 2.3, -0.5), (-0.25, 2.3, -0.5)], 0.02, 4) + tube([(-0.8, 2.8, -0.5), (-0.4, 2.8, -0.5)], 0.016, 4))
    k.add("#ff3048", ball(0.09, 6, 4).at(-0.6, 3.62, -0.5), 0, True)
    return k


# ---- Apocalypse: a street given back to the plants
IVY, CONC, RUST = ["#6f9a4a", "#527d3a", "#8db35c"], ["#a3a89c", "#8f958a", "#b3b8aa"], "#8d5b3e"
OCHRE, SPORES = ["#e8a85a", "#d8743c", "#f0cf98"], "#ffb24a"


def ivy(k, spots, r, hang=None):
    creeper(k, spots, r, hang, IVY, "#5a5a38")


def shroom(r, h=0.35):  # a shelf of fungus, flat side down
    return lathe([(0, 0), (r * 0.7, -r * 0.08), (r, r * 0.05), (r * 0.82, r * h * 0.7), (r * 0.4, r * h), (0, r * h * 1.05)], 8)


def grass(k, r, n, w, d, x0=0.0, z0=0.0, h=0.3):
    for i in range(n):
        x, z, a = x0 + r.uniform(-w, w), z0 + r.uniform(-d, d), r.uniform(0, 6.28)
        k.add(IVY[i % 3], horn([(x, 0, z), (x + math.sin(a) * 0.04, h * 0.6, z + math.cos(a) * 0.04), (x + math.sin(a) * 0.14, h * r.uniform(0.7, 1.1), z + math.cos(a) * 0.14)], 0.024, 3))


def apo_wall(kind):  # 2.2 m of the old cordon: barriers, a fence on them, or sandbags and boards
    k, r = Model(25), rng(kind + 90)
    if kind < 2:
        k.add(CONC[kind], bar([(-0.3, 0), (-0.3, 0.12), (-0.16, 0.34), (-0.11, 0.86), (0.11, 0.86), (0.16, 0.34), (0.3, 0.12), (0.3, 0)], 2.12))
        k.add("#d8b23a", box(0.9, 0.12, 0.012).at(-0.3, 0.62, 0.14, rx=-0.09))
        ivy(k, [(0.55, 0.86, 0, 0.8, 0.34), (-0.8, 0.86, 0.02, 0.5, 0.3)], r, [(0.35, 0.85, 0.2, 0.17), (0.75, 0.85, 0.35, 0.17), (-0.85, 0.85, 0.4, 0.17)])
    if kind == 1:
        for x in (-1.0, 1.0):
            k.add("#6d7468", tube([(x, 0.8, 0), (x, 2.3, 0)], 0.035, 6))
        k.add("#6d7468", tube([(-1.1, 2.28, 0), (1.1, 2.28, 0)], 0.026, 5))
        for i in range(-4, 11):
            for s in (-1, 1):
                a, b = max(-1.05, -1.05 + 0.21 * i), min(1.05, -1.05 + 0.21 * i + 1.4)
                y0 = 0.88 + (a - (-1.05 + 0.21 * i))
                if b > a:
                    k.add("#858c80", tube([(a * s, y0, 0), (b * s, y0 + b - a, 0)], 0.007, 3, cap=False))
        ivy(k, [(-0.5, 2.28, 0, 1.0, 0.2), (0.7, 1.7, 0.02, 0.5, 0.16)], r, [(-0.8, 2.25, 1.0, 0.05), (-0.45, 2.25, 1.3, 0.05), (-0.1, 2.25, 1.6, 0.05), (0.7, 1.7, 0.9, 0.05)])
    if kind == 2:
        for i in range(4):
            n = 4 if i % 2 == 0 else 3
            for j in range(n):
                k.add(("#b5a57e", "#a3946e", "#c2b28b")[(i + j) % 3], box(0.54, 0.22, 0.42, 0.08).at((j - (n - 1) / 2) * 0.55 + r.uniform(-0.02, 0.02), 0.11 + 0.2 * i, r.uniform(-0.03, 0.03), ry=r.uniform(-0.06, 0.06)))
        for j in range(3):
            k.add(("#8a6a48", "#9a7a56")[j % 2], box(0.22, 1.5 - 0.2 * j, 0.04, 0.008).at(0.4 + 0.26 * j, 0.8 - 0.1 * j, -0.24, rz=0.05 * (j - 1)))
        ivy(k, [(-0.6, 0.86, 0, 0.7, 0.4)], r, [(-0.8, 0.85, 0.3, 0.24)])
    grass(k, r, 7, 1.0, 0.06, 0, 0.36, 0.26)
    return k


def apo_corner():  # a concrete post with a lookout's rail, ivy to the top
    k, r = Model(25), rng(95)
    k.add(CONC[1], stone(1.9, 0.5, 1.9, 2, 0.06, 0.03).at(0, 0.25, 0))
    k.add(CONC[0], stone(1.6, 1.9, 1.6, 3, 0.06, 0.02).at(0, 1.4, 0))
    k.add(CONC[2], box(1.8, 0.18, 1.8, 0.04).at(0, 2.4, 0))
    for a in range(4):
        q = lambda m: m.at(ry=a * PI / 2)
        k.add("#d8b23a", q(box(1.3, 0.16, 0.02).at(0, 0.72, 0.81)))
        k.add("#6d7468", q(tube([(-0.8, 2.5, 0.8), (-0.8, 3.3, 0.8)], 0.03, 5) + tube([(-0.8, 3.25, 0.8), (0.8, 3.25 - 0.3 * (a == 1), 0.8)], 0.024, 5)))
        ivy(k, [], r, [])
    ivy(k, [(0.4, 2.5, 0.4, 1.1, 1.0), (-0.5, 2.5, -0.4, 0.8, 0.9)], r, [(0.5, 2.45, 0.9, 0.92), (0.1, 2.45, 1.4, 0.92), (-0.4, 2.45, 1.2, 0.92), (0.92, 2.4, 1.0, 0.3)])
    grass(k, r, 12, 0.95, 0.1, 0, 1.02)
    return k


def apo_arch():  # the checkpoint over a doorway: 3.9 m wide, 2.4 m between the posts
    k, r = Model(25), rng(96)
    for x in (-1, 1):
        k.add(CONC[1], stone(0.72, 0.5, 0.72, x, 0.05, 0.03).at(1.62 * x, 0.25, 0))
        k.add("#74806c", box(0.34, 2.9, 0.34, 0.03).at(1.62 * x, 1.9, 0))
        for i in range(3):
            k.add("#d8b23a", box(0.36, 0.16, 0.36, 0.01).at(1.62 * x, 0.75 + 0.34 * i, 0))
        k.add("#6d7468", tube([(1.62 * x, 3.3, 0), (1.62 * x, 3.95, 0), (1.25 * x, 4.1, 0.22)], 0.035, 6))
    k.add("#74806c", box(3.9, 0.3, 0.32, 0.04).at(0, 3.25, 0) + box(3.6, 0.08, 0.2).at(0, 3.62, 0))
    for z in (-1, 1):
        k.add("#e6dfc4", box(1.9, 0.5, 0.03, 0.01).at(0.1, 3.0, 0.2 * z, rz=-0.05))
        k.add("#4f8a4a", (box(0.09, 0.3, 0.012) + box(0.3, 0.09, 0.012)).at(-0.6, 3.03, 0.222 * z, rz=-0.05))
        for i in range(2):
            k.add("#4a4a40", box(0.95, 0.055, 0.012).at(0.25, 3.1 - 0.15 * i, 0.222 * z, rz=-0.05))
    ivy(k, [(-1.3, 3.45, 0, 1.3, 0.5), (0.2, 3.68, 0, 1.1, 0.4), (1.5, 3.45, 0, 0.8, 0.5)], r, [(-1.75, 3.3, 1.5, 0.2), (-1.4, 3.2, 2.2, 0.2), (0.6, 3.6, 2.75, 0.22), (1.8, 3.3, 1.9, 0.2), (1.45, 3.2, 2.3, -0.2), (-1.0, 3.1, 2.5, -0.2)])
    return k


def apo_gate():  # chain-link across the doorway: one colour, the room's
    k = Model(40)
    for x in (-1.15, 1.15):
        k.add(BARK, tube([(x, 0, 0), (x, 2.6, 0)], 0.05, 6))
    for y in (0.1, 1.3, 2.55):
        k.add(BARK, tube([(-1.15, y, 0), (1.15, y, 0)], 0.036, 5))
    for i in range(-10, 10):
        for s in (-1, 1):
            c = 0.24 * i
            a, b = max(-1.12, 0.1 - c - 1.12), min(1.12, 2.55 - c - 1.12)
            if b > a + 0.05:
                k.add(BARK, tube([(a * s, a + 1.12 + c, 0), (b * s, b + 1.12 + c, 0)], 0.013, 3, cap=False))
    return k


def wreck(kind):  # a car nobody came back for, along x: 2.5 x 0.84 x 1.16; its "#8a5a4a" is painted over
    k, r = Model(32), rng(kind + 97)
    body, dark = "#8a5a4a", "#23241f"
    top = [(-1.24, 0.46), (-1.2, 0.58), (-0.78, 0.6), (-0.6, 0.82), (0.12, 0.83), (0.46, 0.57), (1.1, 0.52), (1.25, 0.4)] if not kind else [(-1.24, 0.5), (-1.2, 0.8), (0.32, 0.83), (0.62, 0.58), (1.12, 0.54), (1.25, 0.42)]
    hull = bar([(-x, y) for x, y in top + [(1.22, 0.2), (-1.22, 0.2)]], 1.08).at(ry=PI / 2)
    k.add(body, hull.warp(lambda p: Vector((p.x, p.y + 0.012 * noise.noise(p * 3), p.z * (1 - 0.12 * max(0, abs(p.x) - 0.8) / 0.45 - 0.14 * max(0, p.y - 0.58) / 0.25)))))
    for z in (-1, 1):
        side = [(-0.56, 0.6), (-0.46, 0.77), (0.08, 0.78), (0.3, 0.6)] if not kind else [(-0.35, 0.58), (-0.35, 0.76), (0.26, 0.77), (0.46, 0.59)]
        k.add(dark, bar([(-x, y) for x, y in side], 0.03).at(ry=PI / 2).at(0, 0, 0.485 * z))
        for x in (-0.78, 0.76):
            k.add(dark, lathe([(0.0, -0.08), (0.17, -0.08), (0.2, -0.04), (0.2, 0.04), (0.17, 0.08), (0, 0.08)], 11).at(rx=PI / 2).at(x, 0.17 + 0.0, 0.5 * z).warp(lambda p: Vector((p.x, max(0.0, p.y), p.z))))
            k.add(RUST, lathe([(0.09, 0), (0.07, 0.02), (0, 0.02)], 8).at(rx=PI / 2 * z).at(x, 0.18, 0.58 * z))
        k.add("#d8d2b0", ball(0.07, 7, 5, 0.4, 1, 1).at(1.22, 0.43, 0.36 * z))
        k.add(RUST, rock(0.16, 3 + z, 0.4, 1, 1.4, 0.5, 0.12).at(0.55 - 0.9 * (z > 0), 0.4, 0.535 * z))
    k.add(dark, box(0.03, 0.34, 0.8, 0.01).at(0.3 if not kind else 0.48, 0.705, 0, rz=0.93 if not kind else 0.86) + box(0.05, 0.1, 0.7).at(1.23, 0.3, 0))
    k.add("#6d7468", box(0.06, 0.08, 1.06, 0.02).at(1.25, 0.24, 0) + box(0.06, 0.08, 1.06, 0.02).at(-1.24, 0.26, 0))
    ivy(k, [(-0.25, 0.8, 0.1, 0.55, 0.5), (0.85, 0.53, -0.15, 0.6, 0.6)] if not kind else [(-0.7, 0.79, 0, 0.9, 0.8), (0.9, 0.55, 0.2, 0.4, 0.5)], r, [(-0.3, 0.78, 0.3, 0.5), (-0.62, 0.7, 0.2, 0.54), (0.7, 0.52, 0.15, 0.55)])
    grass(k, r, 10, 1.1, 0.08, 0, 0.6, 0.24)
    grass(k, r, 8, 1.1, 0.08, 0, -0.6, 0.24)
    return k


def supply_crate():  # 1.1 x 0.8 x 1
    k, r = Model(25), rng(99)
    k.add("#6e7d55", box(1.06, 0.7, 0.96, 0.03).at(0, 0.38, 0))
    k.add("#5b6946", box(1.1, 0.1, 1.0, 0.02).at(0, 0.75, 0))
    for x in (-0.36, 0.36):
        k.add("#4a5538", box(0.09, 0.82, 1.02, 0.015).at(x, 0.4, 0))
    for z in (-1, 1):
        k.add("#e6dfc4", box(0.34, 0.34, 0.012).at(0, 0.4, 0.485 * z))
        k.add("#4f8a4a", (box(0.08, 0.26, 0.012) + box(0.26, 0.08, 0.012)).at(0, 0.4, 0.492 * z))
        k.add("#3c4030", tube([(0.55 * z, 0.5, -0.15), (0.6 * z, 0.5, 0), (0.55 * z, 0.5, 0.15)], 0.02, 5))
    ivy(k, [(-0.3, 0.8, 0.25, 0.5, 0.4)], r, [(-0.4, 0.78, 0.3, 0.52)])
    return k


def oil_drum():  # 0.95 m high, a fire burns in it (the room lights that)
    k = Model(40)
    k.add(RUST, lathe([(0.29, 0), (0.3, 0.02), (0.3, 0.3), (0.32, 0.32), (0.3, 0.34), (0.3, 0.6), (0.32, 0.62), (0.3, 0.64), (0.3, 0.93), (0.27, 0.93), (0.26, 0.8), (0, 0.78)], 14))
    k.add("#3a2622", rock(0.09, 1, 0.3, 1).at(0.08, 0.84, 0.05) + rock(0.08, 2, 0.3, 1).at(-0.1, 0.84, -0.04))
    for i in range(3):
        k.add("#6a4a32", tube([(0.12 * math.sin(i * 2.1), 0.78, 0.12 * math.cos(i * 2.1)), (0.24 * math.sin(i * 2.1 + 0.4), 1.08, 0.24 * math.cos(i * 2.1 + 0.4))], 0.026, 5))
    for i in range(5):
        a = i * 1.257
        k.add("#ff8a2e", box(0.05, 0.07, 0.02).at(0, 0.16, 0.296).at(ry=a), 0, True)
    return k


def growth():  # fungus up through the street, alight from inside: 1.3 m
    k, r = Model(40), rng(101)
    k.add("#b59a72", tube([(0, -0.05, 0), (0.05, 0.4, 0.02), (-0.04, 0.85, 0)], [0.2, 0.13, 0.09], 9) + tube([(0.15, 0, 0.1), (0.32, 0.3, 0.16), (0.36, 0.5, 0.18)], [0.1, 0.07, 0.05], 7) + tube([(-0.15, 0, -0.05), (-0.33, 0.35, 0.02), (-0.36, 0.62, 0.02)], [0.1, 0.07, 0.05], 7))
    k.add(OCHRE[1], shroom(0.44, 0.55).at(-0.04, 0.86, 0))
    k.add(OCHRE[0], shroom(0.24, 0.55).at(0.37, 0.5, 0.18, rz=-0.2) + shroom(0.27, 0.55).at(-0.37, 0.62, 0.02, rz=0.15))
    k.add(OCHRE[2], shroom(0.2).at(0.12, 0.3, 0.14, rx=0.4) + shroom(0.16).at(-0.1, 0.45, 0.12, rx=0.5) + shroom(0.18).at(0.0, 0.2, -0.17, rx=-0.5))
    for i in range(16):
        a = i * 0.7854
        k.add(SPORES, box(0.012, 0.03, 0.2).at(0, 0.845, 0.3).at(ry=a).at(-0.04, 0, 0), 0, True) if i < 8 else k.add(SPORES, ball(r.uniform(0.02, 0.045), 6, 4).at(math.sin(a * 1.3) * r.uniform(0.25, 0.6), r.uniform(0.03, 0.1), math.cos(a * 1.3) * r.uniform(0.25, 0.6)), 0, True)
    k.add(SPORES, ball(0.07, 7, 5, 1, 0.6, 1).at(0.1, 1.08, 0.08) + ball(0.05, 7, 5, 1, 0.6, 1).at(-0.2, 1.03, 0.1) + ball(0.045, 6, 4, 1, 0.6, 1).at(-0.1, 1.08, -0.18), 0, True)
    return k


def spore_tree():  # 2.8 m, at the edges of the First Host's street
    k = Model(40)
    k.add("#9a8262", tube([(0, -0.05, 0), (0.08, 0.9, 0.05), (-0.06, 1.8, -0.04), (0.02, 2.5, 0)], [0.32, 0.2, 0.17, 0.12], 10))
    for i in range(5):
        a = i * 1.257
        k.add("#9a8262", horn([(math.sin(a) * 0.2, 0.2, math.cos(a) * 0.2), (math.sin(a) * 0.45, 0.08, math.cos(a) * 0.45), (math.sin(a) * 0.75, -0.04, math.cos(a) * 0.75)], 0.11, 5))
    k.add(OCHRE[1], shroom(0.75, 0.5).at(0.02, 2.45, 0))
    for i, (y, a, q) in enumerate(((0.7, 0.4, 0.26), (1.05, 2.6, 0.3), (1.4, 4.4, 0.27), (1.75, 1.2, 0.24), (2.0, 3.6, 0.2))):
        k.add(OCHRE[i % 3], shroom(q).at(math.sin(a) * 0.2, y, math.cos(a) * 0.2))
        k.add(SPORES, ball(0.045, 6, 4).at(math.sin(a) * 0.3, y - 0.04, math.cos(a) * 0.3), 0, True)
    for i in range(8):
        k.add(SPORES, box(0.02, 0.03, 0.36).at(0, 2.42, 0.42).at(ry=i * 0.7854), 0, True)
    return k


def cache():  # an open case of what matters: 1.1 x 0.7 x 0.8
    k = Model(25)
    k.add("#c9772e", box(1.02, 0.46, 0.72, 0.05).at(0, 0.25, 0) + box(1.02, 0.12, 0.7, 0.05).at(0, 0.78, -0.42, rx=-1.2))
    k.add("#e6dfc4", box(0.9, 0.03, 0.6).at(0, 0.47, 0) + box(0.36, 0.36, 0.02).at(0, 0.26, 0.365))
    k.add("#4f8a4a", (box(0.08, 0.26, 0.02) + box(0.26, 0.08, 0.02)).at(0, 0.26, 0.375))
    for i in range(4):
        k.add("#ffd27a", lathe([(0.06, 0), (0.06, 0.15), (0.03, 0.18), (0.03, 0.21), (0, 0.21)], 8).at(-0.33 + 0.22 * i, 0.48, 0.05 * (-1) ** i), 0, True)
    k.add("#5a5f50", box(0.12, 0.06, 0.04, 0.01).at(-0.3, 0.46, 0.37) + box(0.12, 0.06, 0.04, 0.01).at(0.3, 0.46, 0.37))
    return k


def lantern():  # a camp lantern on a stack of books and a box, 1.1 m
    k = Model(30)
    k.add("#8a6a48", box(0.42, 0.55, 0.42, 0.02).at(0, 0.275, 0))
    k.add("#7d4a3c", box(0.3, 0.06, 0.22).at(0.02, 0.58, 0, ry=0.3))
    k.add("#54637a", box(0.28, 0.06, 0.2).at(-0.01, 0.64, 0.01, ry=-0.2))
    k.add("#4a4f44", lathe([(0.11, 0.67), (0.11, 0.73), (0.08, 0.75)], 10) + lathe([(0.08, 0.95), (0.1, 0.97), (0.05, 1.04), (0, 1.05)], 10) + ring(0.09, 0.008, 12, 4).at(rx=PI / 2).at(0, 1.08, 0))
    k.add("#ffd27a", lathe([(0.07, 0.75), (0.08, 0.85), (0.07, 0.95)], 10), 0, True)
    return k


def memorial():  # on a low table 1.8 x 0.6 x 1: photographs, flowers, candles, and a board of names
    k, r = Model(28), rng(104)
    k.add("#8a6a48", box(1.84, 0.08, 1.0, 0.02).at(0, 0.56, 0))
    for x in (-0.82, 0.82):
        for z in (-0.4, 0.4):
            k.add("#6d5236", box(0.09, 0.54, 0.09).at(x, 0.27, z))
    k.add("#8a6a48", box(2.0, 1.2, 0.07, 0.015).at(0, 1.3, -0.42))
    k.add("#6d5236", box(0.09, 2.0, 0.09).at(-0.98, 1.0, -0.42) + box(0.09, 2.0, 0.09).at(0.98, 1.0, -0.42) + box(2.15, 0.09, 0.12).at(0, 1.95, -0.42))
    for i in range(14):
        x, y = -0.8 + 0.265 * (i % 7) + r.uniform(-0.04, 0.04), 1.05 + 0.44 * (i // 7) + r.uniform(-0.06, 0.06)
        k.add(("#e6dfc4", "#d8cba2", "#c9d6d8")[i % 3], box(0.19, 0.24, 0.012).at(x, y, -0.378, rz=r.uniform(-0.15, 0.15)))
        if i % 2:
            k.add(("#7d8a86", "#a07a66")[i % 4 // 2], box(0.14, 0.13, 0.012).at(x, y + 0.025, -0.372, rz=0.03))
    for i, (x, z) in enumerate(((-0.62, 0.15), (-0.2, 0.3), (0.25, 0.22), (0.66, 0.12))):
        k.add("#efe6d2", tube([(x, 0.6, z), (x, 0.7 + 0.05 * (i % 2), z)], [0.05, 0.044], 7))
    for i in range(9):
        x, z = -0.45 + 0.1 * i, 0.02 - 0.12 * (i % 2)
        k.add(IVY[i % 3], tube([(x, 0.6, z), (x + 0.02, 0.78, z)], 0.008, 3))
        k.add(("#f0c44a", "#e07a5a", "#f0ead8")[i % 3], rock(0.05, i, 0.2, 1, 1, 0.6, 1).at(x + 0.02, 0.8, z))
    ivy(k, [(-0.7, 2.0, -0.42, 0.7, 0.24)], r, [(-0.95, 1.95, 1.2, -0.33)])
    return k


def tuft():
    k = Model(50)
    grass(k, rng(105), 9, 0.14, 0.14, 0, 0, 0.42)
    return k


def slab_heap():  # what fell off the buildings: 0.35 m
    k, r = Model(20), rng(106)
    for i in range(4):
        k.add(CONC[i % 3], stone(r.uniform(0.3, 0.6), 0.14, r.uniform(0.25, 0.45), i, 0.02, 0.08).at(r.uniform(-0.3, 0.3), 0.08 + 0.06 * i, r.uniform(-0.2, 0.2), rx=r.uniform(-0.4, 0.4), ry=r.uniform(0, 3), rz=r.uniform(-0.3, 0.3)))
    k.add(RUST, tube([(0.1, 0.15, 0), (0.3, 0.42, 0.06), (0.36, 0.6, 0.02)], 0.012, 4) + tube([(0.0, 0.15, 0.05), (-0.2, 0.45, 0.1)], 0.012, 4))
    grass(k, r, 5, 0.35, 0.3)
    return k


def facade(kind):  # 3 m of a dead shop and the floor over it, its back at z = 0, 5.4 m high
    k, r = Model(25), rng(kind + 107)
    wall, trim = (("#dcb08c", "#eadcb8"), ("#b7c8c2", "#dfe3d3"))[kind]
    k.add(wall, box(3.0, 5.4, 0.2).at(0, 2.7, 0.0))
    k.add(trim, box(3.06, 0.2, 0.36, 0.03).at(0, 2.75, 0.1) + box(3.06, 0.26, 0.4, 0.04).at(0, 5.35, 0.1))
    k.add("#2b2e29", box(1.75, 1.45, 0.04).at(-0.45, 1.2, 0.1) + box(0.75, 2.0, 0.04).at(0.98, 1.0, 0.1))
    k.add(trim, box(1.9, 0.1, 0.16).at(-0.45, 0.44, 0.12) + box(0.07, 1.5, 0.1).at(-0.45, 1.2, 0.12))
    k.add("#9fb3ae", M([(-1.3, 0.5, 0.13), (-0.9, 0.5, 0.13), (-1.05, 0.95, 0.13), (-1.3, 1.5, 0.13)], [(0, 1, 2, 3)]) + M([(0.4, 1.9, 0.13), (0.4, 1.2, 0.13), (0.05, 1.9, 0.13)], [(0, 2, 1)]))
    k.add("#8a6a48", box(1.0, 0.16, 0.05).at(0.98, 1.3, 0.14, rz=0.2) + box(1.0, 0.16, 0.05).at(0.98, 0.8, 0.14, rz=-0.12))
    for i in range(3):
        x = -0.95 + 0.95 * i
        k.add(trim, box(0.74, 1.3, 0.1, 0.02).at(x, 3.95, 0.09))
        k.add("#2b2e29", box(0.56, 1.1, 0.05).at(x, 3.95, 0.13))
        if (i + kind) % 3:
            k.add("#9fb3ae", box(0.26, 1.1, 0.03).at(x + 0.14, 3.95, 0.145))
    k.add(("#a5483a", "#4f7a78")[kind], sheet(lambda u, v: (-1.4 + 1.9 * u, 2.5 - (0.35 + 0.35 * u) * v - 0.06 * math.sin(PI * v) * (1 + math.sin(u * 9)), 0.14 + 0.75 * v), 7, 3, 0.02))
    k.add("#e6dfc4", box(1.2, 0.36, 0.05, 0.01).at(0.65, 2.52, 0.24, rz=(-0.12, 0.05)[kind]))
    ivy(k, [(-1.1, 5.45, 0.1, 1.2, 0.5), (0.9, 5.45, 0.1, 1.0, 0.5), (1.2, 2.88, 0.2, 0.8, 0.4)], r, [(-1.4, 5.3, 3.0, 0.32), (-1.1, 5.3, 3.6, 0.32), (-0.45, 5.3, 4.3, 0.32), (0.5, 5.3, 4.0, 0.32), (1.3, 5.3, 3.3, 0.32), (1.4, 2.8, 1.6, 0.3), (1.05, 2.8, 2.0, 0.3)])
    grass(k, r, 9, 1.4, 0.12, 0, 0.3, 0.4)
    return k


# ---- The Drift, where runs begin
def isle():  # the island: its top at y = 0, 4.7 m in radius
    k, r = Model(16), rng(1)
    prof = [(0, -4.9), (0.5, -4.2), (1.2, -3.3), (2.0, -2.5), (3.1, -1.6), (4.1, -0.9), (4.6, -0.42), (4.75, -0.16)]
    n = 26
    m = lathe(prof, n).warp(lambda p: Vector((p.x * (1 + 0.3 * noise.noise(p * 0.55)), p.y + 0.3 * noise.noise(p * 0.9 + Vector((9, 0, 0))) * (p.y < -0.6), p.z * (1 + 0.3 * noise.noise(p * 0.55)))))
    paint(k, m, tone(["#463850", "#5a4a5e", "#6d5b70", "#7d6a7c"], 0.7, 2))
    edge = lambda a, q: Vector((math.sin(a) * q, 0, math.cos(a) * q))
    rim = [(2 * PI * i / 52, (4.75 + 0.1 * math.sin(i * 2.3) + 0.12 * math.sin(i * 0.9)) * (1 + 0.3 * noise.noise(edge(2 * PI * i / 52, 4.75) * 0.55))) for i in range(52)]
    v = [(0, 0, 0)] + [edge(a, q * f) + Vector((0, y, 0)) for q0, (f, y) in enumerate(((0.5, 0.0), (0.93, 0.0), (1.0, -0.07))) for a, q in rim] + [edge(a, q * 0.985) + Vector((0, -0.22 - 0.2 * (0.5 + 0.5 * math.sin(i * 1.7)) * (i % 3 > 0), 0)) for i, (a, q) in enumerate(rim)]
    f = [(0, 1 + i, 1 + (i + 1) % 52) for i in range(52)] + [(1 + 52 * j + i, 1 + 52 * (j + 1) + i, 1 + 52 * (j + 1) + (i + 1) % 52, 1 + 52 * j + (i + 1) % 52) for j in range(3) for i in range(52)]
    paint(k, M(v, f), lambda c, n: "#4f8a5a" if n.y > 0.5 and noise.noise(c * 0.8) < 0.18 else "#5d9a63" if n.y > 0.5 else "#3f7049")
    for i in range(46):  # tufts of grass
        a, q = r.uniform(0, 6.28), 4.4 * math.sqrt(r.uniform(0.12, 1))
        p = edge(a, q)
        for t in range(3):
            b = r.uniform(0, 6.28)
            k.add(("#6fb072", "#4f8a5a", "#86c47e")[t], horn([p, p + Vector((math.sin(b) * 0.04, 0.12, math.cos(b) * 0.04)), p + Vector((math.sin(b) * 0.12, r.uniform(0.18, 0.28), math.cos(b) * 0.12))], 0.024, 3))
    for i in range(12):  # flowers that glow a little
        a, q = r.uniform(0, 6.28), r.uniform(1.6, 4.2)
        p = edge(a, q)
        k.add("#3f7049", tube([p, p + Vector((0, 0.17, 0))], 0.01, 3))
        k.add(("#8ff4ff", "#d8b8ff", "#fff0b8")[i % 3], rock(0.05, i, 0.2, 1).at(p.x, 0.19, p.z), 0, True)
    for x, z, s in ((-1.2, 1.6, 0.22), (1.5, 2.2, 0.3), (3.4, 1.2, 0.3), (-3.6, 0.6, 0.4), (0.6, -3.2, 0.3), (-4.0, -1.6, 0.34)):
        paint(k, rock(s, int(x * 10), 0.4, 2, 1.2, 0.75, 1).at(x, s * 0.25, z), tone(["#6d5f72", "#7d6f82", "#8f8092"], 2.5, x))
    for i in range(9):  # stepping stones to the portal and the shrine
        t = (i % 5 + 1) / 6
        gx, gz = (-2.7, -1.6) if i < 5 else (2.6, -1.2)
        c = (gx * t + 0.12 * math.sin(i * 3), gz * t + 0.3 * t * (1 - t))
        pts = [(c[0] + math.sin(b) * q, c[1] + math.cos(b) * q) for b, q in [(j * 1.047 + 0.2 * math.sin(i + j), 0.24 + 0.05 * math.sin(i * j + 1)) for j in range(6)]]
        k.add(("#9a8b98", "#8a7c8a")[i % 2], prism(pts, 0.025, -0.05, 0.035))
    for i in range(8):  # roots and rubble hanging below
        a = r.uniform(0, 6.28)
        p = edge(a, r.uniform(1.5, 3.4)) + Vector((0, -1.6, 0))
        k.add("#4a3a48", horn([p, p + Vector((0.1, -0.7, 0.05)), p + Vector((0.0, r.uniform(-1.6, -1.1), 0.12))], 0.06, 4))
    return k


def portal_frame():  # a broken stone ring round the rift: its middle at (0, 0), its face to +z
    k, r = Model(22), rng(5)
    c = ["#8f8092", "#7d6f82", "#a092a2"]
    for i in range(14):
        a = 2 * PI * (i + 0.5) / 14
        if i in (0, 13):  # open at the top, where two stones float
            continue
        k.add(c[i % 3], stone(0.58, 0.32, 0.42, i, 0.05, 0.05).at(math.sin(a) * 1.33, math.cos(a) * 1.33, 0, rz=-a))
        if i % 2:
            k.add("#8ff4ff", box(0.12, 0.05, 0.02).at(0, 0, 0.215).at(math.sin(a) * 1.33, math.cos(a) * 1.33, 0, rz=-a), 0, True)
    for x in (-1, 1):
        k.add(c[1], stone(0.42, 0.3, 0.36, 20 + x, 0.05, 0.08).at(0.3 * x, 1.52 + 0.1 * x, 0.02, rz=0.35 * x))
        k.add(c[0], stone(0.7, 0.5, 0.8, 9 + x, 0.06, 0.06).at(0.85 * x, -1.28, 0))
        paint(k, rock(0.24, 4 + x, 0.4, 2, 1.2, 0.7, 1).at(1.4 * x, -1.38, 0.25), tone(["#6d5f72", "#7d6f82"], 2))
    k.add(c[2], stone(1.9, 0.22, 1.0, 3, 0.05, 0.03).at(0, -1.4, 0.12))
    return k


def keeper_shrine():  # a plinth for the hovering shard, 1.56 m
    k = Model(26)
    c = ["#b9ab98", "#a89a88", "#cbbda8"]
    k.add(c[1], stone(1.3, 0.18, 1.3, 1, 0.05, 0.03).at(0, 0.09, 0) + stone(1.05, 0.16, 1.05, 2, 0.05, 0.03).at(0, 0.25, 0))
    k.add(c[0], fluted(0.3, 0.9, 0.34, 8))
    k.add(c[2], lathe([(0.3, 1.2), (0.36, 1.25), (0.34, 1.3), (0.5, 1.42), (0.54, 1.5), (0.5, 1.56), (0, 1.52)], 14))
    k.add("#f0c060", ring(0.33, 0.022, 14, 5).at(0, 0.42, 0) + ring(0.53, 0.02, 18, 5).at(0, 1.5, 0))
    for a in range(4):
        k.add("#ffd88a", box(0.1, 0.1, 0.02).at(0, 0.8, 0.31, rz=PI / 4).at(ry=a * PI / 2), 0, True)
        k.add("#f0c060", horn(bez((0, 1.52, 0.46), (0, 1.75, 0.62), (0, 1.95, 0.4), 4), 0.045, 5).at(ry=a * PI / 2 + PI / 4))
    for x, z, h in ((0.52, 0.5, 0.16), (-0.5, 0.52, 0.22), (-0.54, -0.4, 0.13)):
        k.add("#efe6d2", tube([(x, 0.16, z), (x, 0.18 + h, z)], [0.05, 0.042], 7))
    return k


def drift_rock(kind):  # an islet adrift, 1 m in radius
    k = Model(16)
    m = lathe([(0, -1.5), (0.3, -1.05), (0.75, -0.45), (1.0, 0)], 11).warp(lambda p: p * (1 + 0.45 * noise.noise(p * 1.3 + Vector((kind * 5, 0, 1)))))
    paint(k, m, tone(["#3f3448", "#4a3d52", "#5a4a5e"], 1.2, kind))
    k.add("#4f8a5a" if kind else "#5a4a5e", lathe([(1.03, -0.12), (1.0, 0.05), (0, 0.09)], 11).warp(lambda p: Vector((p.x * (1 + 0.45 * noise.noise(Vector((p.x, 0, p.z)) * 1.3 + Vector((kind * 5, 0, 1)))), p.y, p.z * (1 + 0.45 * noise.noise(Vector((p.x, 0, p.z)) * 1.3 + Vector((kind * 5, 0, 1))))))))
    if kind:
        k.add("#8ff4ff", gem(0.12, 0.62, 6).at(0.2, 0.05, 0.1, 0.2, 0, -0.2) + gem(0.08, 0.4, 6).at(0.4, 0.05, 0.2, 0.4, 0, -0.5), 0, True)
    else:
        k.add("#7d6f82", fluted(0.2, 0.9, 0.05, 8, 0.25).at(-0.2, 0, 0.1, rz=0.1))
    return k


PROPS = {
    **{f"keep_wall_{i}": (lambda i=i: keep_wall(i)) for i in range(3)}, "keep_corner": keep_corner, "keep_arch_l": lambda: arch_half(-1), "keep_arch_r": lambda: arch_half(1),
    "keep_pillar": keep_pillar, "keep_banner": keep_banner, **{f"keep_floor_{i}": (lambda i=i: keep_floor(i)) for i in range(4)}, "keep_brazier": keep_brazier,
    "crate": lambda: crate(0.9, 1), "crate_small": lambda: crate(0.6, 2), "barrel": barrel, "keep_block": keep_block, "keep_lowwall": keep_lowwall, "chest": chest, "keep_altar": keep_altar,
    "keep_ring": lambda: rune_ring("#ffd27a", "#f0b45a"), "keep_truss": keep_truss, "keep_gate": keep_gate, "keep_rubble": lambda: pebbles(STONE + WALL[:1], 3),
    **{f"cave_wall_{i}": (lambda i=i: cave_wall(i)) for i in range(4)}, "cave_corner": cave_corner, "cave_arch_l": lambda: cave_arch(-1), "cave_arch_r": lambda: cave_arch(1),
    **{f"cave_slab_{i}": (lambda i=i: cave_slab(i)) for i in range(4)}, "cave_pebbles": lambda: pebbles(ROCK, 1, 0.2), **{f"cave_boulder_{i}": (lambda i=i: cave_boulder(i)) for i in range(3)},
    "stalagmite_0": lambda: stalagmite(0), "stalagmite_1": lambda: stalagmite(1), "stalactite": stalactite, "crystal_cluster": crystal_cluster, "cave_torch": cave_torch, "cave_vein": cave_vein,
    "geode": geode, "cave_altar": cave_altar, "cave_bones": cave_bones, "cave_mushrooms": cave_mushrooms, "pool_rim": pool_rim, "cave_gate": cave_gate, "cave_ring": lambda: rune_ring("#6fd6ff", "#9d7bff", 2),
    **{f"ruin_wall_{i}": (lambda i=i: ruin_wall(i)) for i in range(3)}, "ruin_corner": ruin_corner, "ruin_arch": ruin_arch, "ruin_gate": ruin_gate, "ruin_column": ruin_column, "stump": stump, "wisp_stump": wisp_stump,
    "ruin_pillar": lambda: ruin_pillar(2.4), **{f"birch_{i}_{w}": (lambda i=i, w=w: birch(i, True)[w == "crown"]) for i in range(2) for w in ("trunk", "crown")}, **{f"birch_{i + 2}_{w}": (lambda i=i, w=w: birch(i + 2, False)[w == "crown"]) for i in range(3) for w in ("trunk", "crown")},
    "fern": fern, "ruin_boulder": lambda: cave_boulder(4, R_DARK), "standing_stone": standing_stone, "statue": statue, "sun_stone": sun_stone, "flower_ring": flower_ring, **{f"ruin_flag_{i}": (lambda i=i: ruin_flag(i)) for i in range(2)},
    **{f"neon_wall_{i}": (lambda i=i: neon_wall(i)) for i in range(3)}, "neon_corner": neon_corner, "neon_gate": neon_gate, "car_0": lambda: hover_car(0), "car_1": lambda: hover_car(1), "tech_crate": tech_crate, "vending": vending,
    "street_lamp": street_lamp, "holo_base": holo_base, "food_stall": food_stall, "trash": trash, "bollard": bollard, "vault": vault, "data_post": data_post, "beacon": beacon, "street_shrine": street_shrine,
    "shop_0": lambda: shop_front(0), "shop_1": lambda: shop_front(1), "rooftop": rooftop, "neon_ring": lambda: rune_ring("#2fe0ff", "#ff2f8e", 3),
    **{f"apo_wall_{i}": (lambda i=i: apo_wall(i)) for i in range(3)}, "apo_corner": apo_corner, "apo_arch": apo_arch, "apo_gate": apo_gate, "wreck_0": lambda: wreck(0), "wreck_1": lambda: wreck(1), "supply_crate": supply_crate,
    "oil_drum": oil_drum, "growth": growth, "spore_tree": spore_tree, "cache": cache, "lantern": lantern, "memorial": memorial, "tuft": tuft, "slab_heap": slab_heap, "facade_0": lambda: facade(0), "facade_1": lambda: facade(1), "apo_ring": lambda: rune_ring("#ffd24a", "#fff0c0", 5),
    "isle": isle, "portal_frame": portal_frame, "keeper_shrine": keeper_shrine, "drift_rock_0": lambda: drift_rock(0), "drift_rock_1": lambda: drift_rock(1),
}
FLAT = ("floor", "slab", "ring", "flag", "pebbles", "pool", "crown", "isle", "portal", "drift", "rooftop")  # lie on the ground: nothing under them to shade them
