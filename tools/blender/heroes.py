"""The playable heroes' bodies, each piece in its joint's own space (src/world/models.js makeHero: the joints and REST
below are the same). A colour is one of the hero's palette (src/core/colors.js swaps some by their hex) or a material:
"mask" (eyes), "gear" (the Anchor gear), "blade" (the weapon's glow). Where a weapon's tip and grips are stays in
models.js BODIES: move a weapon here and those numbers move too."""
from kit import *
from enemies import bez, plates
from random import Random as rng

ARM_X, ARM_Y, UPPER, FORE = 0.26, 0.43, 0.3, 0.29
REST = {"hips": (0, 0.95, 0), "spine": (0, 1.0, 0), "head": (0, 1.55, 0), "scarf": (0, 1.5, -0.1), "coat": (0, 0.95, 0)}
for _s, _k in ((1, "l"), (-1, "r")):
    REST.update({_k + "Arm": (ARM_X * _s, 1.0 + ARM_Y, 0), _k + "Fore": (ARM_X * _s, 1.0 + ARM_Y - UPPER, 0), _k + "Thigh": (0.11 * _s, 0.92, 0), _k + "Shin": (0.11 * _s, 0.48, 0)})
REST["blade"] = (-ARM_X, REST["rFore"][1] - 0.31, 0)
SIDES = ((1, "l"), (-1, "r"))
MATS = ("mask", "gear", "blade")


class Hero:
    def __init__(s, hard=48):
        s.p, s.hard = [], hard

    def add(s, joint, color, m, ghost=None):
        if ghost is None:  # the afterimage keeps the big pieces only
            size = [max(p[a] for p in m.v) - min(p[a] for p in m.v) for a in range(3)]
            ghost = color not in MATS and sum(sorted(size)[1:]) > (0.2 if joint[-3:] in ("Arm", "ore", "igh", "hin") else 0.3)  # limbs are thin
        s.p.append((joint, color, m, ghost))

    def both(s, joint, color, fn, ghost=None):
        for x, k in SIDES:
            s.add(k + joint, color, fn(x), ghost)


def base(j):
    return j[2:] if j[:2] in ("m_", "b_") else "blade" if j in ("main", "alt") else "spine" if j == "back" else j


def groups(h):
    """-> [(joint, material index (0 plain), positions, normals, palette index, occlusion, wear, ghost, triangles)], palette"""
    world = [m.at(*REST[base(j)]) for j, _, m, _ in h.p]
    form = lambda j: j[:2] if j[:2] in ("m_", "b_") else ""
    baked = [None] * len(h.p)
    for f in {form(j) for j, *_ in h.p}:
        for alt in (False, True):  # the two bodies and the two weapons never shade each other
            ids = [i for i, (j, *_) in enumerate(h.p) if form(j) == f and (j in ("alt", "back")) == alt]
            near = [world[i] for i, (j, *_) in enumerate(h.p) if form(j) in (f, "") and j not in (("main",) if alt else ("alt", "back"))]
            for i, b in zip(ids, bake([world[i] for i in ids], h.hard, 0.6, 0.32, near) if ids else []):
                baked[i] = b
    pal, out = [], {}
    pick = lambda c: pal.index(c) if c in pal else (pal.append(c), len(pal) - 1)[1]
    for (j, c, m, ghost), (src, nor, shade, edge, tri) in zip(h.p, baked):
        g = out.setdefault((j, MATS.index(c) + 1 if c in MATS else 0), [[], [], [], [], [], [], []])
        n = len(g[0])
        g[0] += [m.v[i] for i in src]; g[1] += nor
        g[2] += [0 if c in MATS else pick(m.k[i] if m.k else c) for i in src]
        g[3] += shade; g[4] += edge; g[5] += [int(ghost)] * len(src)
        g[6] += [tuple(i + n for i in t) for t in tri]
    return [(j, mat, *g) for (j, mat), g in out.items()], pal


# ---- Shared pieces
def fist(x, k=1.0, y=-FORE):
    """A hand closed round something that runs front to back (z); x: the side it is on."""
    m = box(0.062 * k, 0.085 * k, 0.09 * k, 0.018 * k, 2).at(0.012 * x * k, y + 0.012 * k, 0)
    for i in range(4):
        z = (i - 1.5) * 0.0225 * k
        m = m + tube([(0.032 * x * k, y - 0.012 * k, z), (0.026 * x * k, y - 0.045 * k, z), (-0.01 * x * k, y - 0.05 * k, z), (-0.026 * x * k, y - 0.026 * k, z)], [0.0135 * k, 0.0135 * k, 0.0125 * k, 0.01 * k], 6)
    return m + tube([(-0.012 * x * k, y + 0.03 * k, 0.04 * k), (-0.036 * x * k, y + 0.002 * k, 0.045 * k), (-0.024 * x * k, y - 0.03 * k, 0.036 * k)], [0.016 * k, 0.015 * k, 0.011 * k], 6)


def boot(k=1.0, h=0.12, top=0.075, toe=0.0):
    """A boot from the shin's middle down: the sole at y = -0.48, heel at z -0.07, toe at 0.15."""
    leg = tube([(0, -0.36 + h, -0.004), (0, -0.33, -0.004), (0, -0.4, -0.012)], [top * k, 0.064 * k, 0.056 * k], 10)
    foot = tube([(0, -0.43, -0.068), (0, -0.425, -0.04), (0, -0.425, 0.03), (0, -0.436, 0.095), (0, -0.446 + toe, 0.148)], [(0.034 * k, 0.036), (0.05 * k, 0.052), (0.053 * k, 0.052), (0.05 * k, 0.038), (0.022 * k, 0.018)], 10)
    return (leg + foot).warp(lambda p: Vector((p.x, max(p.y, -0.478), p.z)))


def sole(k=1.0):
    return tube([(0, -0.468, -0.07), (0, -0.468, -0.045), (0, -0.468, 0.04), (0, -0.468, 0.1), (0, -0.466, 0.152)], [(0.036 * k, 0.012), (0.054 * k, 0.012), (0.056 * k, 0.012), (0.053 * k, 0.012), (0.022 * k, 0.012)], 9)


def sleeve(r0, r1, y0=0.035, y1=-UPPER - 0.01, folds=0.004, n=10):
    y = [y0 + (y1 - y0) * i / 5 for i in range(6)]
    return tube([(0, q, 0) for q in y], [r0 * 0.8, r0] + [r0 + (r1 - r0) * i / 4 + folds * (-1) ** i for i in range(1, 5)], n)


def cuff(r0, r1, y0, y1, lip=0.006, n=11):  # a bracer or band round a limb
    return lathe([(r1 * 0.9, y1), (r1 + lip, y1 + 0.004), (r1 + lip, y1 + 0.016), (r1, y1 + 0.022), (r0, y0 - 0.022), (r0 + lip, y0 - 0.016), (r0 + lip, y0 - 0.004), (r0 * 0.9, y0)], n)


def trousers(h, c, r=(0.088, 0.082, 0.06), folds=0.004):
    h.both("Thigh", c, lambda x: tube([(0, 0.03, 0), (0.004 * x, -0.06, 0.006), (0.004 * x, -0.2, 0.012), (0, -0.34, 0.006), (0, -0.45, 0)], [r[0] * 0.85, r[0], r[1] + folds, r[2] + folds, r[2]], 10))


def chest(prof, n=16, kz=0.72, breast=0.0):
    """A torso over the spine (y 0 the waist, about 0.5 the shoulders). breast: how far the chest swells forward."""
    return lathe(prof, n, kz=kz).warp(lambda p: Vector((p.x, p.y, p.z + breast * max(0, math.sin((p.y - 0.15) / 0.35 * PI)) * max(0, p.z) * 8 if 0.15 < p.y < 0.5 else p.z)))


def skirt(a0, a1, r0, r1, y0, y1, n=14, m=5, folds=0.02, waves=9, thick=0.016, ragged=0.0, kz=0.82, flare=1.0, tail=0.0):
    """Cloth hung from the waist between two angles (0 is the front, turning to the left). tail: how much longer it falls
    in two points behind."""
    def f(u, v):
        a = a0 + (a1 - a0) * u
        r = r0 + (r1 - r0) * v ** flare + folds * v * math.sin(u * waves * PI)
        return (math.sin(a) * r, y0 + (y1 - y0) * v + ragged * abs(math.sin(u * 5.3 * PI + 1)) * (v > 0.95) - tail * v * v * max(0, -math.cos(a)) * abs(math.sin(2.2 * (a - PI))) ** 0.7, math.cos(a) * r * kz - 0.03 * v)
    return sheet(f, n, m, thick)


def jacket(x, a0, r, y1, dr=0.05, n=12, m=7, thick=0.018, kz=0.78, hem=0.0, ragged=0.0):
    """One half of a jacket's body, from angle a0 beside the opening round to the middle of the back: it starts at the
    neck, slopes over the shoulder and hangs to y1. r: its radius at the chest, dr less at the hem."""
    def f(u, v):
        a = a0 + (PI + 0.12 - a0) * u  # the halves overlap down the back
        k = min(1.0, v / 0.28)
        side = math.sin(a) ** 2
        rr = r * (0.5 + 0.5 * math.sin(k * PI / 2)) - dr * max(0, v - 0.28) / 0.72
        y = 0.545 - (0.065 + 0.055 * side) * k ** 1.5 if v <= 0.28 else 0.48 - 0.055 * side + (y1 - 0.48 + 0.055 * side) * (v - 0.28) / 0.72
        return (x * math.sin(a) * rr, y + (hem * (1 - u) * v) + ragged * abs(math.sin(u * 14)) * (v > 0.9), math.cos(a) * rr * kz)
    return sheet(f, n, m, thick)


def cape(w0, w1, y0, y1, z0, z1, folds=0.025, waves=5, ragged=0.0, n=12, m=6, thick=0.014, split=0.0):
    return sheet(lambda u, v: ((u - 0.5) * (w0 + (w1 - w0) * v) + split * v * (1 if u > 0.5 else -1), y0 + (y1 - y0) * v + ragged * abs(math.sin(u * 7.3)) * (v > 0.95) - 0.05 * (1 - v) * (2 * u - 1) ** 2, z0 + (z1 - z0) * v + folds * math.sin(u * waves * 2 * PI) * (0.25 + v) + 0.35 * w0 * (2 * u - 1) ** 2 * (1 - v)), n, m, thick)


def anchor(h, joint, x, y, z, k=0.7):  # the small device that keeps every hero whole in the falling worlds
    k *= 0.075 / 0.075
    g = ring(0.075 * k, 0.017 * k, 14, 6).at(x, y, z, rx=PI / 2)
    for i in range(6):
        a = 2 * PI * i / 6
        g = g + box(0.034 * k, 0.034 * k, 0.03 * k, 0.006 * k).at(x + math.sin(a) * 0.102 * k, y + math.cos(a) * 0.102 * k, z, rz=-a)
    h.add(joint, "gear", g + lathe([(0.03 * k, -0.01 * k), (0.03 * k, 0.012 * k), (0, 0.02 * k)], 8).at(x, y, z, rx=PI / 2))


def face(skin, jaw=1.0, nose=1.0, tris=640, brow=None, extra=()):
    """A bare head round (0, 0.11, 0): skull, cheeks, jaw, nose, brow, ears."""
    b = brow or skin
    parts = [(ball(0.125, 14, 10, 0.95, 1.08, 1.05).at(0, 0.145, -0.005), skin), (ball(0.082, 10, 8, 1.05 * jaw, 0.85, 1).at(0, 0.045, 0.045), skin),
             (tube([(0, 0.14, 0.115), (0, 0.105, 0.148), (0, 0.088, 0.142)], [0.016, 0.021 * nose, 0.014], 8), skin), (tube([(0, -0.07, -0.015), (0, 0.05, -0.005)], [0.06, 0.058], 10), skin), (tube([(-0.03, 0.048, 0.118), (0.03, 0.048, 0.118)], 0.012, 6), skin)]
    for x in (-1, 1):
        parts += [(tube([(0.018 * x, 0.158, 0.118), (0.082 * x, 0.166, 0.088)], 0.014, 6), b), (ball(0.034, 8, 6).at(0.062 * x, 0.082, 0.082), skin), (ball(0.03, 8, 6, 0.45, 1.1, 0.8).at(0.121 * x, 0.12, -0.005), skin)]
    return melt(parts + list(extra), 0.0125, tris, 2, 0.004)


def eyes(h, joint="head", y=0.128, z=0.121, dx=0.048, w=1.0, tilt=0.12, socket="#1b1a22"):
    for x in (-1, 1):
        h.add(joint, socket, ball(0.019 * w, 9, 6, 1.5, 0.85, 0.6).at(dx * x, y, z - 0.004, ry=0.35 * x, rz=tilt * x))
        h.add(joint, "mask", ball(0.014 * w, 8, 6, 1.5, 0.75, 0.6).at(dx * x, y, z + 0.005, ry=0.35 * x, rz=tilt * x))


def grip(r, z0, z1, wraps=6):  # a wrapped handle along z
    n = wraps * 2
    return tube([(0, 0, z0 + (z1 - z0) * i / n) for i in range(n + 1)], [r * (1.0 if i % 2 else 0.86) for i in range(n + 1)], 8)


# ---- The heroes
def wanderer():
    h = Hero()
    COAT, COAT2, TRIM, DARK, LEATHER, METAL, STEEL = "#2e3a4c", "#222a38", "#c9d0da", "#1b1a22", "#4a3426", "#7c8798", "#cfdde4"
    h.add("spine", COAT2, chest([(0.15, 0.0), (0.155, 0.1), (0.185, 0.25), (0.215, 0.38), (0.2, 0.46), (0.11, 0.52)], breast=0.02))
    for x in (-1, 1):  # the coat's fronts, crossed by wide lapels
        h.add("spine", COAT, jacket(x, 0.35, 0.236, -0.01))
        h.add("spine", TRIM, sheet(lambda u, v, x=x: (x * (0.04 + 0.075 * u + 0.055 * (1 - v)), 0.5 - 0.35 * v + 0.05 * u, 0.13 + 0.075 * math.sin(v * 2.4) + 0.012 - 0.05 * u * (1 - v)), 2, 5, 0.014))
    h.add("spine", TRIM, sheet(lambda u, v: (lambda a: (math.sin(a) * (0.12 + 0.045 * v), 0.47 + 0.13 * v, math.cos(a) * (0.11 + 0.04 * v) - 0.01))(0.5 + (2 * PI - 1.0) * u), 14, 2, 0.02))  # a wound scarf for a collar
    h.add("spine", TRIM, ring(0.135, 0.032, 16, 6, 0.9).at(0, 0.49, -0.005, rx=0.12))
    h.add("spine", LEATHER, lathe([(0.17, -0.005), (0.188, 0.01), (0.188, 0.055), (0.17, 0.07)], 16, kz=0.78))
    h.add("spine", METAL, box(0.08, 0.07, 0.025, 0.012).at(0, 0.032, 0.148) + box(0.012, 0.045, 0.02).at(0.01, 0.032, 0.162))
    h.add("spine", LEATHER, box(0.085, 0.1, 0.06, 0.018).at(-0.14, -0.015, 0.1, ry=-0.55) + box(0.09, 0.04, 0.065, 0.014).at(-0.142, 0.025, 0.1, ry=-0.55) + box(0.06, 0.08, 0.05, 0.014).at(0.15, -0.01, 0.08, ry=0.7))
    h.add("spine", LEATHER, tube([(0.19, 0.42, 0.02), (0.1, 0.3, 0.165), (-0.06, 0.13, 0.165), (-0.16, 0.05, 0.08)], [(0.022, 0.008)] * 4, 5))
    anchor(h, "spine", 0, 0.3, 0.186, 1.0)
    hd, rim = hood(0.11, 0.165, 0.2, 0.125, -0.19, 2.3, 0.2, 0.05)
    h.add("head", DARK, hd)
    h.add("head", COAT, rim)
    h.add("head", DARK, ball(0.125, 12, 9, 0.95, 1.12, 1).at(0, 0.11, -0.005))
    h.add("head", "mask", sheet(lambda u, v: (math.sin((u - 0.5) * 2.5) * 0.112 * (math.sin(PI * (0.24 + 0.68 * v)) ** 0.5), 0.215 - 0.23 * v + 0.012 * abs(2 * u - 1), math.cos((u - 0.5) * 2.5) * (0.13 - 0.02 * v * v) + 0.016 * math.sin(PI * u) * math.sin(PI * v)), 12, 9, 0.014))
    for x in (-1, 1):
        h.add("head", DARK, ball(0.024, 9, 6, 1.6, 0.6, 0.6).at(0.048 * x, 0.126, 0.13, ry=0.4 * x, rz=0.38 * x))
    h.add("head", DARK, tube([(0, 0.2, 0.128), (0, 0.17, 0.142)], 0.0045, 4) + tube([(0, 0.075, 0.148), (0, 0.0, 0.128)], 0.004, 4))
    for x in (-1, 1):  # scarf tails
        h.add("scarf", TRIM, sheet(lambda u, v, x=x: (x * (0.045 + 0.04 * v) + (u - 0.5) * (0.085 + 0.03 * v), 0.02 - (0.62 + 0.06 * x) * v, -0.05 - 0.03 * math.sin(v * 5 + x) - 0.02 * v), 2, 7, 0.014))
    h.add("coat", COAT, skirt(0.42, 2 * PI - 0.42, 0.19, 0.37, 0.04, -0.62, 24, 6, 0.016, 12, tail=0.2))
    h.add("coat", COAT2, skirt(0.7, 2 * PI - 0.7, 0.2, 0.29, 0.05, -0.24, 18, 3, 0.012, 9))
    for x, k in SIDES:
        h.add(k + "Arm", METAL, lathe([(0.108, -0.045), (0.118, -0.025), (0.108, 0.03), (0.066, 0.07), (0, 0.082)], 12, kz=1.02).at(0.018 * x, 0.012, 0, rz=-0.4 * x))
        h.add(k + "Arm", TRIM, ring(0.112, 0.008, 14, 4).at(0.032 * x, -0.02, 0, rz=-0.4 * x))
        h.add(k + "Arm", COAT, sleeve(0.074, 0.06))
        h.add(k + "Fore", COAT, tube([(0, 0.02, 0), (0, -0.06, 0), (0, -0.14, 0)], [0.058, 0.06, 0.05], 10))
        h.add(k + "Fore", LEATHER, tube([(0, -0.09, 0), (0, -0.25, 0)], [0.052, 0.043], 10))
        h.add(k + "Fore", METAL, cuff(0.064, 0.055, -0.1, -0.215) + box(0.05, 0.1, 0.014, 0.006).at(0.058 * x, -0.155, 0, ry=PI / 2))
        h.add(k + "Fore", DARK, fist(x))
        h.add(k + "Shin", DARK, tube([(0, 0.03, 0.002), (0, -0.05, -0.004), (0, -0.15, -0.012), (0, -0.3, -0.006)], [0.06, 0.064, 0.062, 0.05], 10))
        h.add(k + "Shin", LEATHER, boot(1.0, 0.14, 0.078) + cuff(0.084, 0.08, -0.2, -0.245))
        h.add(k + "Shin", DARK, sole())
        h.add(k + "Shin", METAL, box(0.03, 0.022, 0.014, 0.004).at(0.05 * x, -0.33, 0.04))
    trousers(h, DARK)
    # The Rift Blade along +z from the right fist, set to BLADE_REST in the hand (turned here, as in models.js)
    rest = Matrix.Rotation(-0.2, 4, "Y") @ Matrix.Rotation(0.6, 4, "X")
    put = lambda c, m, g=None: h.add("blade", c, m.warp(lambda p: rest @ p), g)
    put(LEATHER, grip(0.025, -0.25, 0.05, 7))
    put(METAL, rock(0.038, 1, 0, 1).at(0, 0, -0.275) + lathe([(0.03, 0), (0.036, 0.015), (0.03, 0.03)], 9).at(0, 0, 0.03, rx=PI / 2))
    for x in (-1, 1):
        put(METAL, tube([(0, 0, 0.065), (0.07 * x, 0.0, 0.072), (0.15 * x, 0, 0.1), (0.2 * x, 0, 0.155)], [(0.028, 0.022), (0.024, 0.018), (0.018, 0.014), (0.004, 0.004)], 7), True)
    edge = [(0.07, 0.036), (0.14, 0.05), (0.2, 0.04), (0.72, 0.036), (0.82, 0.045), (0.97, 0.0), (0.82, -0.045), (0.72, -0.036), (0.2, -0.04), (0.14, -0.05), (0.07, -0.036)]
    put(STEEL, blade(edge, 0.03, 0.45).at(rz=PI / 2), True)
    put("blade", box(0.013, 0.034, 0.54, 0.004).at(0, 0, 0.44, rz=PI / 2) + rock(0.021, 2, 0, 1).at(0, 0, 0.145))
    return h


BOW_UP, BOW_HALF = math.cos(PI / 2 - 0.3) * 0.52, math.sin(PI / 2 - 0.3) * 0.52


def archer():
    h = Hero()
    CLOAK, HOOD, CLOTH, LEATHER, DARK, WOOD, FLETCH = "#4d5a4a", "#3a463b", "#7a7d68", "#5a3f2b", "#2a2622", "#6b4a2b", "#e6dcc8"
    h.add("spine", CLOAK, chest([(0.135, 0.0), (0.14, 0.1), (0.17, 0.26), (0.2, 0.39), (0.18, 0.47), (0.1, 0.52)], breast=0.015))
    h.add("spine", LEATHER, chest([(0.148, 0.02), (0.152, 0.1), (0.18, 0.25), (0.196, 0.33)], breast=0.02))  # a laced jerkin
    for i in range(4):
        h.add("spine", FLETCH, tube([(-0.02, 0.09 + 0.055 * i, 0.14 + 0.012 * i), (0.02, 0.115 + 0.055 * i, 0.142 + 0.012 * i)], 0.005, 4))
    h.add("spine", DARK, lathe([(0.15, -0.005), (0.168, 0.01), (0.168, 0.045), (0.15, 0.06)], 15, kz=0.78) + tube([(0.18, 0.44, 0.03), (0.06, 0.32, 0.165), (-0.08, 0.16, 0.15), (-0.155, 0.05, 0.05)], [(0.02, 0.008)] * 4, 5))
    h.add("spine", LEATHER, box(0.07, 0.09, 0.05, 0.016).at(0.13, -0.01, 0.075, ry=0.7) + box(0.05, 0.13, 0.03, 0.01).at(-0.155, -0.04, 0.03, ry=-1.2))
    h.add("spine", LEATHER, lathe([(0.044, 0), (0.054, 0.015), (0.06, 0.4), (0.068, 0.42), (0.068, 0.45), (0.05, 0.45)], 11).at(0.045, 0.1, -0.175, rz=-0.35))  # quiver
    h.add("spine", DARK, lathe([(0.062, 0.1), (0.066, 0.115), (0.062, 0.13)], 11).at(0.045, 0.1, -0.175, rz=-0.35))
    for i in range(5):
        a = i * 1.257
        q = Vector((0.045 + math.sin(0.35) * 0.55 + math.sin(a) * 0.03, 0.1 + math.cos(0.35) * (0.55 + 0.02 * (i % 3)), -0.175 + math.cos(a) * 0.03))
        h.add("spine", WOOD, tube([q - Vector((0.05, 0.14, 0)), q], 0.006, 4))
        h.add("spine", FLETCH, (box(0.045, 0.075, 0.004) + box(0.004, 0.075, 0.045)).at(q.x - 0.01, q.y - 0.02, q.z, rz=-0.35, ry=a))
    h.add("spine", HOOD, lathe([(0.255, 0.33), (0.235, 0.42), (0.17, 0.5), (0.115, 0.56)], 16, kz=0.82).warp(lambda p: Vector((p.x, p.y - 0.05 * abs(math.sin(math.atan2(p.x, p.z) * 4)) * (p.y < 0.35), p.z))))
    hd, rim = hood(0.105, 0.16, 0.19, 0.12, -0.18, 2.3, 0.15, 0.045)
    h.add("head", HOOD, hd)
    h.add("head", CLOAK, rim)
    h.add("head", DARK, ball(0.12, 12, 9, 0.95, 1.12, 1).at(0, 0.115, -0.005))
    h.add("head", "#c99a7a", sheet(lambda u, v: (math.sin((u - 0.5) * 2.4) * 0.11, 0.175 - 0.07 * v, math.cos((u - 0.5) * 2.4) * 0.122), 8, 2, 0.012))
    h.add("head", CLOTH, sheet(lambda u, v: (math.sin((u - 0.5) * 2.6) * (0.118 - 0.02 * v), 0.108 - 0.13 * v, math.cos((u - 0.5) * 2.6) * (0.132 - 0.03 * v) + 0.014 * (1 - v) * math.sin(PI * u)), 9, 4, 0.014))  # the cloth over nose and mouth
    eyes(h, y=0.138, z=0.114, tilt=0.18, socket="#2a2622")
    h.add("scarf", HOOD, cape(0.3, 0.44, 0.02, -0.6, -0.055, -0.1, 0.02, 4, 0.06))
    h.add("coat", CLOAK, skirt(0.5, 2 * PI - 0.5, 0.165, 0.29, 0.03, -0.4, 18, 4, 0.016, 9, ragged=0.03))
    h.add("coat", LEATHER, skirt(-0.42, 0.42, 0.165, 0.2, 0.02, -0.3, 5, 3, 0.0, 1))
    for x, k in SIDES:
        h.add(k + "Arm", CLOAK, sleeve(0.066, 0.05))
        h.add(k + "Arm", LEATHER, lathe([(0.078, -0.07), (0.086, -0.045), (0.08, 0.02), (0.045, 0.05), (0, 0.056)], 10).at(0.012 * x, 0.012, 0, rz=-0.35 * x))
        h.add(k + "Fore", CLOAK, tube([(0, 0.02, 0), (0, -0.05, 0), (0, -0.1, 0)], [0.05, 0.05, 0.044], 9))
        h.add(k + "Fore", LEATHER, cuff(0.054, 0.042, -0.06, -0.225, 0.004) + tube([(0, -0.1, 0), (0, -0.26, 0)], [0.044, 0.036], 9))
        for i in range(3):
            h.add(k + "Fore", DARK, lathe([(0.052 - 0.003 * i, -0.004), (0.056 - 0.003 * i, 0), (0.052 - 0.003 * i, 0.004)], 10).at(0, -0.1 - 0.045 * i, 0))
        h.add(k + "Fore", DARK, fist(x, 0.92))
        h.add(k + "Shin", "#3a3128", tube([(0, 0.03, 0.002), (0, -0.12, -0.01), (0, -0.28, -0.004)], [0.054, 0.056, 0.046], 9))
        h.add(k + "Shin", LEATHER, boot(0.92, 0.17, 0.07) + cuff(0.075, 0.07, -0.16, -0.2))
        h.add(k + "Shin", DARK, sole(0.92))
    trousers(h, "#3a3128", (0.08, 0.072, 0.055))
    anchor(h, "spine", 0, 0.3, 0.176, 0.6)
    # The bow in the left fist: a recurve from tip to tip, its grip wrapped
    pts = [(0, -FORE + BOW_UP * (abs(t) ** 1.5) * 1.12 - (0.02 if abs(t) == 1 else 0), BOW_HALF * t) for t in [-1 + i / 6 for i in range(13)]]
    h.add("lFore", WOOD, tube(pts, [(0.006, 0.008), (0.012, 0.012), (0.017, 0.014), (0.021, 0.016), (0.023, 0.018), (0.024, 0.02), (0.022, 0.022), (0.024, 0.02), (0.023, 0.018), (0.021, 0.016), (0.017, 0.014), (0.012, 0.012), (0.006, 0.008)], 7, up=(1, 0, 0)), True)
    h.add("lFore", DARK, tube([(0, -FORE, -0.07), (0, -FORE, 0.07)], 0.028, 8))
    for t in (-0.62, 0.62):
        h.add("lFore", FLETCH, tube([(0, -FORE + BOW_UP * abs(t) ** 1.5 * 1.12, BOW_HALF * (t - 0.03)), (0, -FORE + BOW_UP * abs(t) ** 1.5 * 1.12, BOW_HALF * (t + 0.03))], 0.021, 7))
    return h


def rogue():
    h = Hero()
    PLUM, DEEP, LEATHER, DARK, STEEL = "#4a2c4f", "#2e1d33", "#3d2a2a", "#1b1a22", "#cfd3e0"
    h.add("spine", PLUM, chest([(0.125, 0.0), (0.13, 0.08), (0.155, 0.24), (0.185, 0.37), (0.17, 0.45), (0.1, 0.5)], breast=0.015))
    for i in range(5):  # wraps wound across the chest
        y = 0.08 + 0.075 * i
        r = 0.135 + 0.013 * i
        h.add("spine", DEEP, tube([(math.sin(a) * r * 1.06, y + 0.035 * math.sin(a + i * 1.4), math.cos(a) * r * 0.8 + 0.004) for a in [2 * PI * q / 14 for q in range(15)]], [(0.019, 0.007)] * 15, 5, up=(0, 1, 0)))
    h.add("spine", LEATHER, lathe([(0.145, -0.01), (0.16, 0.005), (0.16, 0.04), (0.145, 0.055)], 15, kz=0.8) + tube([(-0.17, 0.4, 0.04), (-0.05, 0.3, 0.155), (0.08, 0.14, 0.145), (0.145, 0.04, 0.05)], [(0.022, 0.008)] * 4, 5))
    for i in range(4):  # throwing knives on the strap
        t = 0.2 + 0.2 * i
        p = Vector((-0.17 + 0.315 * t, 0.4 - 0.36 * t, 0.07 + 0.1 * math.sin(PI * t)))
        h.add("spine", STEEL, blade([(0, 0.012), (0.06, 0.009), (0.085, 0), (0.06, -0.009), (0, -0.012)], 0.008).at(p.x, p.y, p.z + 0.012, rx=PI / 2, ry=0.0, rz=0.7))
    h.add("spine", LEATHER, box(0.07, 0.08, 0.05, 0.016).at(-0.125, -0.015, 0.07, ry=-0.7) + box(0.07, 0.08, 0.05, 0.016).at(0.13, -0.015, 0.05, ry=0.9))
    for i, (w, l, x) in enumerate(((0.17, 0.42, -0.11), (0.17, 0.36, 0.11), (0.18, 0.5, 0.0))):  # a torn cape in strips
        h.add("scarf", DEEP if i < 2 else PLUM, sheet(lambda u, v, w=w, l=l, x=x, i=i: (x * (1 + 0.5 * v) + (u - 0.5) * w * (1 - 0.55 * v ** 2), 0.03 - l * v + 0.05 * math.sin(u * 9) * v ** 3, -0.045 - 0.05 * v + 0.012 * math.sin(v * 6 + i) - 0.012 * (i == 2)), 4, 6, 0.012))
    h.add("spine", DEEP, ring(0.12, 0.04, 16, 7, 0.9).at(0, 0.47, 0.0, rx=0.15) + ring(0.105, 0.032, 14, 6, 0.95).at(0, 0.515, 0.01, rx=-0.1))
    hd, rim = hood(0.1, 0.152, 0.18, 0.115, -0.17, 2.3, 0.1, 0.06)
    h.add("head", DEEP, hd)
    h.add("head", PLUM, rim)
    h.add("head", DARK, ball(0.118, 12, 9, 0.95, 1.12, 1).at(0, 0.105, -0.005))
    h.add("head", "mask", sheet(lambda u, v: (math.sin((u - 0.5) * 2.5) * (0.108 - 0.02 * v), 0.185 - 0.1 * v + 0.025 * abs(2 * u - 1) * v, math.cos((u - 0.5) * 2.5) * 0.12 + 0.02 * math.sin(PI * u) ** 4 * v), 12, 4, 0.013))  # a bone half mask
    h.add("head", PLUM, sheet(lambda u, v: (math.sin((u - 0.5) * 2.6) * (0.112 - 0.025 * v), 0.085 - 0.11 * v, math.cos((u - 0.5) * 2.6) * (0.125 - 0.03 * v)), 8, 3, 0.013))
    for x in (-1, 1):
        h.add("head", DARK, ball(0.024, 9, 6, 1.5, 0.55, 0.6).at(0.046 * x, 0.132, 0.12, ry=0.4 * x, rz=0.4 * x))
    h.add("coat", PLUM, skirt(0.55, 2 * PI - 0.55, 0.155, 0.235, 0.02, -0.28, 16, 3, 0.012, 9, ragged=0.05))
    h.add("coat", DEEP, skirt(-0.5, 0.5, 0.15, 0.17, 0.01, -0.22, 4, 2, 0, 1) )
    for x, k in SIDES:
        h.add(k + "Arm", PLUM, sleeve(0.062, 0.047))
        h.add(k + "Arm", LEATHER, lathe([(0.07, -0.06), (0.078, -0.04), (0.07, 0.02), (0.04, 0.045), (0, 0.05)], 10).at(0.01 * x, 0.012, 0, rz=-0.35 * x))
        h.add(k + "Fore", DEEP, tube([(0, 0.02, 0), (0, -0.08, 0), (0, -0.25, 0)], [0.047, 0.047, 0.036], 9))
        for i in range(4):
            h.add(k + "Fore", LEATHER, lathe([(0.044 - 0.002 * i, -0.012), (0.051 - 0.002 * i, 0), (0.044 - 0.002 * i, 0.012)], 10).at(0, -0.07 - 0.042 * i, 0, rx=0.2 * (-1) ** i))
        h.add(k + "Fore", DARK, fist(x, 0.88))
        h.add(k + "Shin", DEEP, tube([(0, 0.03, 0.002), (0, -0.12, -0.012), (0, -0.3, -0.004)], [0.052, 0.054, 0.042], 9))
        h.add(k + "Shin", LEATHER, boot(0.9, 0.1, 0.06) + lathe([(0.05, -0.03), (0.055, 0), (0.035, 0.035), (0, 0.042)], 8).at(0, 0.0, 0.03, rx=1.1))
        for i in range(3):
            h.add(k + "Shin", LEATHER, lathe([(0.052, -0.01), (0.059, 0), (0.052, 0.01)], 10).at(0, -0.13 - 0.05 * i, -0.008, rx=0.2 * (-1) ** i))
        h.add(k + "Shin", DARK, sole(0.9))
    trousers(h, DEEP, (0.078, 0.07, 0.052))
    anchor(h, "spine", 0, 0.03, 0.15, 0.55)
    for j, y in (("blade", 0.0), ("lFore", -FORE)):  # hooked daggers, point down past the knuckles
        h.add(j, LEATHER, tube([(0, y + 0.05, 0), (0, y - 0.05, 0)], 0.017, 7))
        h.add(j, STEEL, box(0.03, 0.018, 0.09, 0.006).at(0, y - 0.062, 0) + rock(0.02, 1, 0, 1).at(0, y + 0.062, 0))
        h.add(j, STEEL, blade([(-0.026, -0.07), (-0.022, -0.2), (0.012, -0.36), (0.026, -0.2), (0.022, -0.07)], 0.018, 0.4).at(0, y, 0), True)
        h.add(j, "blade", tube([(0, y - 0.075, 0.026), (0, y - 0.2, 0.029), (0, y - 0.34, 0.016)], [0.005, 0.006, 0.002], 5))
    return h


def spear():
    h = Hero()
    STEEL, STEEL2, DARK, RED, WOOD, LEATHER, GOLD = "#8d97a8", "#6b7486", "#2c2f3a", "#9b2d34", "#5a3d26", "#4a3426", "#d0a548"
    h.add("spine", DARK, chest([(0.15, 0.0), (0.155, 0.1), (0.2, 0.3), (0.21, 0.42), (0.11, 0.53)]))
    h.add("spine", STEEL, chest([(0.172, 0.09), (0.18, 0.13), (0.222, 0.29), (0.23, 0.39), (0.195, 0.47), (0.115, 0.525)], 18, 0.78, 0.02).warp(lambda p: Vector((p.x, p.y, p.z + (0.022 * max(0, 1 - abs(p.x) / 0.07) if p.z > 0.08 else 0)))))
    for i in range(3):  # lames over the belly
        h.add("spine", STEEL2, lathe([(0.168 - 0.004 * i, 0), (0.182 - 0.004 * i, 0.012), (0.178 - 0.004 * i, 0.05)], 16, kz=0.78).at(0, 0.09 - 0.036 * i, 0))
    h.add("spine", GOLD, tube([(-0.2, 0.44, 0.06), (-0.1, 0.4, 0.17), (0, 0.375, 0.21), (0.1, 0.4, 0.17), (0.2, 0.44, 0.06)], 0.011, 5))
    h.add("spine", RED, sheet(lambda u, v: ((u - 0.5) * (0.17 - 0.02 * math.sin(PI * v)), 0.36 - 0.36 * v, 0.215 - 0.045 * v - 0.1 * (u - 0.5) ** 2), 4, 6, 0.012))
    h.add("spine", LEATHER, lathe([(0.175, -0.02), (0.195, -0.005), (0.195, 0.035), (0.175, 0.05)], 16, kz=0.8))
    h.add("spine", GOLD, lathe([(0.045, 0), (0.042, 0.014), (0, 0.022)], 9).at(0, 0.015, 0.15, rx=PI / 2))
    h.add("spine", STEEL2, lathe([(0.15, 0.48), (0.14, 0.53), (0.12, 0.575)], 14, kz=0.9))
    # A barbute: T of a face, cheeks, a tall brush of a crest
    h.add("head", STEEL, lathe([(0.135, -0.07), (0.15, -0.02), (0.158, 0.1), (0.15, 0.19), (0.1, 0.26), (0, 0.285)], 16, kz=1.06).warp(lambda p: Vector((p.x, p.y, p.z + (0.03 * max(0, 1 - abs(p.x) / 0.08) if p.z > 0.05 else 0)))))
    h.add("head", DARK, box(0.215, 0.052, 0.05, 0.02).at(0, 0.125, 0.152) + box(0.042, 0.19, 0.04, 0.012, bot=(0.7, 1)).at(0, 0.03, 0.172))
    h.add("head", GOLD, tube([(-0.115, 0.162, 0.12), (-0.05, 0.17, 0.178), (0, 0.178, 0.196), (0.05, 0.17, 0.178), (0.115, 0.162, 0.12)], 0.009, 5) + box(0.02, 0.1, 0.03, 0.006, bot=(0.5, 1)).at(0, 0.14, 0.195) + lathe([(0.152, -0.075), (0.162, -0.065), (0.152, -0.05)], 16, kz=1.06))
    for x in (-1, 1):
        h.add("head", "mask", box(0.056, 0.017, 0.02, 0.005).at(0.053 * x, 0.128, 0.174, ry=0.35 * x, rz=0.12 * x))
        for i in range(3):
            h.add("head", STEEL2, ball(0.008, 6, 4).at(0.155 * x, 0.02 + 0.06 * i, 0.03))
    h.add("head", STEEL2, sheet(lambda u, v: ((v - 0.5) * 0.03, 0.17 + 0.135 * math.sin(u * PI * 0.92 + 0.35) , 0.13 - 0.3 * u), 9, 1, 0.02))
    for i in range(13):  # the crest, hair by hair
        a = -0.75 + 2.55 * i / 12
        d = Vector((0, math.cos(a), -math.sin(a)))
        c = Vector((0, 0.14, -0.015))
        h.add("head", RED, tube([c + d * 0.12, c + d * 0.2, c + d * (0.27 + 0.03 * math.sin(i * 0.5)) + Vector((0, -0.01 * i * 0.3, -0.012 * i * 0.4))], [(0.016, 0.022), (0.022, 0.03), (0.012, 0.018)], 6), i % 3 == 0)
    h.add("scarf", RED, cape(0.34, 0.5, 0.02, -0.66, -0.075, -0.13, 0.024, 4, 0.05))
    h.add("coat", STEEL2, skirt(0.5, 2 * PI - 0.5, 0.185, 0.3, 0.02, -0.34, 16, 4, 0.006, 11, 0.018))
    for x in (-1, 1):  # tassets
        for i in range(3):
            h.add("coat", STEEL if i % 2 == 0 else STEEL2, sheet(lambda u, v, x=x, i=i: (x * math.sin(0.35 + 0.95 * u) * (0.225 + 0.022 * i + 0.02 * v), -0.01 - 0.1 * i - 0.13 * v, math.cos(0.35 + 0.95 * u) * (0.2 + 0.024 * i + 0.02 * v)), 5, 2, 0.016))
    h.add("coat", RED, sheet(lambda u, v: ((u - 0.5) * (0.16 + 0.04 * v), 0.0 - 0.46 * v + 0.05 * abs(2 * u - 1) * v, 0.175 + 0.075 * v), 4, 5, 0.013))
    h.add("coat", GOLD, tube([(-0.098, -0.41, 0.258), (0, -0.462, 0.262), (0.098, -0.41, 0.258)], 0.009, 4))
    for x, k in SIDES:
        for i, (r, dy) in enumerate(((0.15, 0.0), (0.138, -0.05), (0.124, -0.095))):
            h.add(k + "Arm", STEEL if i != 1 else STEEL2, lathe([(r, -0.045), (r * 1.04, -0.02), (r * 0.88, 0.055), (r * 0.5, 0.1), (0, 0.112)], 13).at(0.03 * x, 0.02 + dy, 0, rz=-0.42 * x))
        h.add(k + "Arm", GOLD, ring(0.152, 0.008, 15, 4).at(0.05 * x, -0.0, 0, rz=-0.42 * x))
        h.add(k + "Arm", DARK, sleeve(0.082, 0.066))
        h.add(k + "Fore", STEEL, ball(0.07, 10, 7).at(0, 0.0, -0.008) + horn([(0.0, 0, -0.05), (0.02 * x, 0.0, -0.105), (0.03 * x, 0.025, -0.13)], 0.028, 5))
        h.add(k + "Fore", STEEL2, tube([(0, -0.02, 0), (0, -0.12, 0), (0, -0.24, 0)], [0.066, 0.068, 0.052], 11))
        h.add(k + "Fore", STEEL, cuff(0.07, 0.074, -0.19, -0.245, 0.005))
        h.add(k + "Fore", DARK, fist(x, 1.15))
        h.add(k + "Fore", STEEL, box(0.03, 0.07, 0.1, 0.012).at(0.046 * x, -0.29, 0))
        h.add(k + "Thigh", STEEL2, sheet(lambda u, v, x=x: (math.sin((u - 0.5) * 3.4) * (0.105 - 0.02 * v), -0.06 - 0.28 * v, 0.008 + math.cos((u - 0.5) * 3.4) * (0.108 - 0.02 * v)), 8, 4, 0.016))
        h.add(k + "Shin", STEEL, lathe([(0.06, -0.06), (0.078, -0.03), (0.076, 0.03), (0.05, 0.065), (0, 0.075)], 10).at(0, 0.0, 0.025, rx=0.9))
        h.add(k + "Shin", STEEL, tube([(0, -0.03, 0.0), (0, -0.14, -0.006), (0, -0.34, 0.0)], [0.068, 0.08, 0.06], 12).warp(lambda p: Vector((p.x, p.y, p.z + (0.014 * max(0, 1 - abs(p.x) / 0.03) if p.z > 0.03 else 0)))))
        h.add(k + "Shin", DARK, boot(1.08, 0.02, 0.06))
        for i in range(3):
            h.add(k + "Shin", STEEL2, box(0.1 - 0.018 * i, 0.05 - 0.008 * i, 0.08, 0.014, top=(0.75, 0.8)).at(0, -0.415 - 0.009 * i, 0.02 + 0.045 * i))
        h.add(k + "Shin", STEEL2, sole(1.08))
    trousers(h, DARK, (0.096, 0.088, 0.066))
    anchor(h, "spine", 0, 0.32, 0.225, 0.7)
    put = lambda c, m, g=None: h.add("main", c, m, g)
    put(WOOD, tube([(0, 0, z) for z in (-0.9, -0.4, 0.2, 0.8, 1.26)], [0.02, 0.023, 0.023, 0.022, 0.02], 8), True)
    put(LEATHER, grip(0.0265, -0.1, 0.12, 5) + grip(0.0265, 0.3, 0.46, 4))
    put(STEEL2, horn([(0, 0, -0.88), (0, 0, -0.95), (0, 0, -1.04)], 0.03, 7) + lathe([(0.026, 0), (0.036, 0.015), (0.036, 0.045), (0.026, 0.06)], 9).at(0, 0, 1.24, rx=PI / 2))
    put(GOLD, lathe([(0.03, 0), (0.042, 0.012), (0.03, 0.024)], 9).at(0, 0, 1.215, rx=PI / 2) + lathe([(0.03, 0), (0.04, 0.012), (0.03, 0.024)], 9).at(0, 0, 1.3, rx=PI / 2))
    put(STEEL, blade([(1.3, 0.02), (1.34, 0.055), (1.4, 0.075), (1.47, 0.052), (1.64, 0.0), (1.47, -0.052), (1.4, -0.075), (1.34, -0.055), (1.3, -0.02)], 0.036, 0.42), True)
    for y in (-1, 1):
        put(STEEL, horn([(0, 0.02 * y, 1.3), (0, 0.09 * y, 1.3), (0, 0.125 * y, 1.36)], 0.02, 5))
    put("blade", box(0.04, 0.012, 0.2, 0.003).at(0, 0, 1.46))
    put(RED, sheet(lambda u, v: (0.012 * math.sin(u * 7) * v, -0.02 - 0.27 * v - 0.03 * math.sin(u * 5), 0.9 + 0.3 * u - 0.05 * v * (1 - u)), 6, 5, 0.01))  # the banner
    return h


def monk():
    h = Hero(60)
    SKIN, VEST, PANTS, WRAP, SASH, HAIR = "#c08a62", "#3b3346", "#4a4258", "#e8dcc4", "#2f7a5a", "#1b1a22"
    torso = [(tube([(0, 0.0, 0), (0, 0.12, 0.004), (0, 0.24, 0.0)], [(0.145, 0.105), (0.15, 0.108), (0.19, 0.13)], 14), SKIN), (ball(0.2, 14, 10, 1.08, 0.82, 0.72).at(0, 0.34, -0.012), SKIN), (tube([(0, 0.42, -0.02), (0, 0.6, -0.005)], [0.085, 0.066], 10), SKIN)]
    for x in (-1, 1):
        torso += [(ball(0.092, 10, 8, 1.1, 0.78, 0.6).at(0.082 * x, 0.355, 0.115), SKIN), (tube([(0.05 * x, 0.52, -0.02), (0.2 * x, 0.45, -0.01)], [0.07, 0.075], 9), SKIN), (ball(0.085, 9, 7, 0.9, 1.3, 0.65).at(0.112 * x, 0.28, -0.055), SKIN)]
        torso += [(ball(0.036, 8, 6, 1.1, 0.75, 0.5).at(0.04 * x, 0.07 + 0.062 * i, 0.116 + 0.002 * i), SKIN) for i in range(3)]
    h.add("spine", SKIN, melt(torso, 0.018, 1250, 2, 0.004))
    for x in (-1, 1):  # an open vest
        h.add("spine", VEST, jacket(x, 0.62, 0.25, 0.03, 0.06, kz=0.82))
        h.add("spine", SASH, tube([(x * math.sin(0.62) * r, y, math.cos(0.62) * r * 0.8 + 0.008) for r, y in ((0.165, 0.525), (0.24, 0.47), (0.254, 0.4), (0.225, 0.2), (0.195, 0.04))], 0.011, 5))
    for i in range(12):  # prayer beads
        a = -2.0 + 4.0 * i / 11
        h.add("spine", WRAP if i % 4 else SASH, ball(0.02, 7, 5).at(math.sin(a) * 0.125, 0.5 - 0.085 * max(0, math.cos(a)), 0.02 + math.cos(a) * 0.155))
    h.add("spine", SASH, lathe([(0.165, -0.02), (0.19, 0.0), (0.192, 0.05), (0.17, 0.075)], 16, kz=0.8) + tube([(-0.18, 0.0, 0.05), (0, 0.045, 0.158), (0.18, 0.01, 0.05)], [(0.022, 0.01)] * 3, 6))
    h.add("coat", SASH, sheet(lambda u, v: (0.1 + (u - 0.5) * 0.07 + 0.02 * v, 0.03 - 0.42 * v, 0.165 + 0.05 * v + 0.012 * math.sin(v * 6)), 2, 6, 0.012) + sheet(lambda u, v: (0.05 + (u - 0.5) * 0.06, 0.03 - 0.3 * v, 0.175 + 0.045 * v), 2, 5, 0.012) + ball(0.035, 9, 6).at(0.08, 0.04, 0.165))
    h.add("coat", PANTS, lathe([(0.205, -0.17), (0.23, -0.1), (0.2, 0.0), (0.175, 0.04)], 14, kz=0.86))
    h.add("head", SKIN, face(SKIN, 0.96, 1.05, 720))
    h.add("head", HAIR, melt([(ball(0.13, 14, 10, 0.98, 1.08, 1.06).at(0, 0.165, -0.018), HAIR), (ball(0.05, 9, 7).at(0, 0.315, -0.045), HAIR), (tube([(0, 0.27, -0.03), (0, 0.3, -0.04)], 0.026, 8), HAIR)], 0.016, 420, 1).warp(lambda p: Vector((p.x, max(p.y, 0.15 + 0.03 * (p.z > 0.05) - 0.09 * (p.z < -0.03)), p.z))))
    h.add("head", SASH, lathe([(0.133, 0.155), (0.142, 0.16), (0.142, 0.192), (0.133, 0.197)], 18, kz=1.08) + ball(0.022, 8, 6).at(0, 0.175, -0.155))
    for x in (-1, 1):
        h.add("head", SASH, sheet(lambda u, v, x=x: (x * (0.015 + 0.05 * v) + (u - 0.5) * 0.034, 0.175 - 0.24 * v, -0.155 - 0.05 * v - 0.012 * math.sin(v * 6)), 1, 5, 0.008))
        h.add("head", HAIR, tube([(0.02 * x, 0.15, 0.137), (0.05 * x, 0.158, 0.13), (0.08 * x, 0.152, 0.105)], [0.007, 0.009, 0.004], 5))
    h.add("head", HAIR, horn([(0, 0.0, 0.115), (0, -0.035, 0.13), (0, -0.065, 0.125)], 0.017, 6))
    eyes(h, y=0.126, z=0.122, w=0.85)
    for x, k in SIDES:
        h.add(k + "Arm", SKIN, melt([(ball(0.092, 11, 8, 1, 0.95, 1).at(0.0, -0.01, 0), SKIN), (tube([(0, -0.02, 0), (0.006 * x, -0.14, 0.012), (0, -0.31, 0)], [0.072, 0.078, 0.052], 11), SKIN), (ball(0.06, 9, 7, 0.9, 1.4, 0.9).at(0, -0.13, 0.03), SKIN)], 0.016, 420, 2, 0.004))
        h.add(k + "Fore", SKIN, tube([(0, 0.03, 0), (0.006 * x, -0.05, 0), (0, -0.12, 0)], [0.054, 0.066, 0.058], 11))
        for i in range(7):
            h.add(k + "Fore", WRAP, lathe([(0.052 - 0.0022 * i, -0.017), (0.064 - 0.0022 * i, -0.004), (0.062 - 0.0022 * i, 0.008), (0.05 - 0.0022 * i, 0.017)], 11).at(0, -0.075 - 0.026 * i, 0, rx=0.22 * (-1) ** i, rz=0.12 * (-1) ** i), True)
        h.add(k + "Fore", WRAP, fist(x, 1.22) + tube([(0.03 * x, -0.265, -0.045), (0.052 * x, -0.29, 0), (0.03 * x, -0.265, 0.045)], [(0.016, 0.03)] * 3, 6))
        h.add(k + "Thigh", PANTS, tube([(0, 0.03, 0), (0.012 * x, -0.08, 0.008), (0.018 * x, -0.24, 0.016), (0.01 * x, -0.38, 0.006), (0, -0.46, 0)], [0.1, 0.122, 0.13, 0.115, 0.07], 13).warp(lambda p: p + Vector((0, 0, 0)) + Vector((p.x, 0, p.z)) * 0.06 * math.sin(math.atan2(p.x, p.z) * 6)))
        h.add(k + "Shin", PANTS, tube([(0, 0.05, 0.0), (0, -0.01, 0.004), (0, -0.06, 0)], [0.075, 0.098, 0.062], 12))
        for i in range(8):
            h.add(k + "Shin", WRAP, lathe([(0.052 - 0.0012 * i, -0.02), (0.064 - 0.0015 * i, -0.004), (0.062 - 0.0015 * i, 0.009), (0.05, 0.02)], 11).at(0, -0.085 - 0.037 * i, -0.006, rx=0.2 * (-1) ** i, rz=0.1 * (-1) ** i), True)
        h.add(k + "Shin", SKIN, tube([(0, -0.44, 0.03), (0, -0.452, 0.09), (0, -0.462, 0.135)], [(0.046, 0.03), (0.046, 0.024), (0.03, 0.016)], 9).warp(lambda p: Vector((p.x, max(p.y, -0.478), p.z))))
        h.add(k + "Shin", WRAP, tube([(0, -0.43, -0.066), (0, -0.428, -0.03), (0, -0.436, 0.04)], [(0.034, 0.038), (0.048, 0.05), (0.05, 0.042)], 9).warp(lambda p: Vector((p.x, max(p.y, -0.478), p.z))))
    anchor(h, "spine", 0, 0.03, 0.17, 0.6)
    return h


def marksman():
    h = Hero()
    COAT, COAT2, DARK, LEATHER, METAL, HAT, WOOD, BRASS, SKIN = "#5a4632", "#463627", "#2a2420", "#3d2c1f", "#5c6470", "#2e2620", "#6b4a2b", "#c9a25a", "#c99a7a"
    h.add("spine", DARK, chest([(0.14, 0.0), (0.145, 0.1), (0.175, 0.26), (0.2, 0.39), (0.18, 0.47), (0.1, 0.53)], breast=0.02))
    h.add("spine", COAT2, tube([(0, 0.44, 0.122), (0, 0.3, 0.158), (0, 0.06, 0.12)], [(0.012, 0.006)] * 3, 4))
    for i in range(4):
        h.add("spine", BRASS, ball(0.011, 7, 5).at(0.026, 0.1 + 0.08 * i, 0.128 + 0.012 * math.sin(i)))
    for x in (-1, 1):
        h.add("spine", COAT, jacket(x, 0.42, 0.234, 0.0, 0.045, thick=0.02))
        h.add("spine", COAT2, sheet(lambda u, v, x=x: (x * (0.085 + 0.07 * u * (1 - 0.6 * v)), 0.51 - 0.4 * v + 0.03 * u, 0.155 + 0.05 * math.sin(v * 2.6) - 0.045 * u), 2, 5, 0.016))
    h.add("spine", COAT2, sheet(lambda u, v: (lambda a: (math.sin(a) * (0.125 + 0.045 * v), 0.46 + 0.155 * v, math.cos(a) * (0.12 + 0.045 * v) - 0.01))(0.62 + (2 * PI - 1.24) * u), 14, 2, 0.02))
    h.add("spine", LEATHER, tube([(0.19, 0.42, 0.02), (0.11, 0.33, 0.175), (-0.06, 0.13, 0.18), (-0.16, 0.03, 0.08)], [(0.026, 0.009)] * 4, 5) + lathe([(0.15, -0.01), (0.172, 0.005), (0.172, 0.05), (0.15, 0.065)], 15, kz=0.78))
    for i in range(7):
        t = i / 6
        p = Vector((0.14 - 0.24 * t, 0.36 - 0.28 * t, 0.165 + 0.035 * math.sin(PI * t)))
        h.add("spine", BRASS, tube([p, p + Vector((0.026, 0.036, 0.0))], [0.01, 0.0085], 7) + horn([p + Vector((0.026, 0.036, 0)), p + Vector((0.034, 0.05, 0))], 0.0085, 6))
    h.add("spine", BRASS, box(0.07, 0.055, 0.02, 0.01).at(0, 0.027, 0.14))
    h.add("spine", LEATHER, box(0.075, 0.14, 0.045, 0.014, bot=(0.7, 0.8)).at(-0.185, -0.06, 0.02, ry=-1.4) + box(0.08, 0.085, 0.05, 0.016).at(0.15, -0.015, 0.07, ry=0.8))
    h.add("coat", COAT, skirt(0.55, 2 * PI - 0.55, 0.18, 0.39, 0.03, -0.82, 20, 7, 0.024, 9, 0.018, 0.02))
    for x in (-1, 1):
        h.add("coat", COAT2, sheet(lambda u, v, x=x: (x * math.sin(0.55 + 0.3 * u) * (0.19 + 0.21 * v), 0.02 - 0.8 * v, math.cos(0.55 + 0.3 * u) * (0.19 + 0.21 * v) * 0.82 - 0.02 * v), 2, 6, 0.014))
    h.add("head", SKIN, face(SKIN, 1.05, 1.15, 620))
    h.add("head", LEATHER, sheet(lambda u, v: (math.sin((u - 0.5) * 3.0) * (0.118 - 0.02 * v), 0.075 - 0.13 * v, math.cos((u - 0.5) * 3.0) * (0.132 - 0.03 * v)), 9, 3, 0.018))  # a kerchief
    h.add("head", HAT, melt([(ball(0.13, 12, 9, 1, 1.05, 1.06).at(0, 0.165, -0.03), HAT)], 0.02, 160, 1).warp(lambda p: Vector((p.x, max(p.y, 0.07), min(p.z, 0.07)))))
    h.add("head", LEATHER, lathe([(0.128, 0.11), (0.137, 0.115), (0.137, 0.142), (0.128, 0.147)], 16, kz=1.03))
    h.add("head", METAL, lathe([(0.03, 0), (0.042, 0.004), (0.044, 0.03), (0.034, 0.036), (0.03, 0.024)], 12).at(-0.052, 0.13, 0.118, rx=PI / 2, ry=0) + box(0.03, 0.014, 0.02).at(0, 0.13, 0.135))
    h.add("head", DARK, lathe([(0.032, 0), (0, 0.004)], 12).at(-0.052, 0.13, 0.142, rx=PI / 2))
    h.add("head", METAL, lathe([(0.034, 0), (0.048, 0.004), (0.05, 0.034), (0.04, 0.05), (0.036, 0.03)], 12).at(0.054, 0.13, 0.118, rx=PI / 2))
    h.add("head", "mask", lathe([(0.037, 0), (0.03, 0.014), (0, 0.02)], 12).at(0.054, 0.13, 0.148, rx=PI / 2))
    brim = lambda u, v: (lambda a, r: (math.sin(a) * r, 0.222 + 0.05 * (abs(math.sin(a)) ** 3) * v * v - 0.035 * max(0, math.cos(a)) * v, math.cos(a) * r * 1.04 - 0.01))(2 * PI * u, 0.13 + 0.185 * v)
    h.add("head", HAT, sheet(brim, 24, 4, 0.016))
    h.add("head", HAT, lathe([(0.158, 0.22), (0.152, 0.28), (0.13, 0.37), (0.1, 0.395), (0, 0.375)], 16, kz=1.06).warp(lambda p: Vector((p.x * (1 - 0.22 * max(0, (p.y - 0.3) / 0.1) * (p.z > 0.0)), p.y - 0.03 * max(0, 1 - abs(p.x) / 0.05) * (p.y > 0.34), p.z))))
    h.add("head", LEATHER, lathe([(0.158, 0.225), (0.165, 0.23), (0.163, 0.262), (0.154, 0.267)], 16, kz=1.06))
    for x, k in SIDES:
        h.add(k + "Arm", COAT, sleeve(0.074, 0.06))
        h.add(k + "Arm", COAT2, sheet(lambda u, v, x=x: (math.sin((u - 0.5) * 4) * (0.085 + 0.03 * v) + 0.02 * x, 0.055 - 0.13 * v, math.cos((u - 0.5) * 4) * (0.085 + 0.03 * v)) if x > 0 else (math.sin((u - 0.5) * 4 + 0.0) * (0.085 + 0.03 * v) - 0.02, 0.055 - 0.13 * v, math.cos((u - 0.5) * 4) * (0.085 + 0.03 * v)), 9, 3, 0.016))  # a duster's shoulder cape
        h.add(k + "Fore", COAT, tube([(0, 0.02, 0), (0, -0.08, 0), (0, -0.2, 0)], [0.06, 0.06, 0.058], 10))
        h.add(k + "Fore", COAT2, cuff(0.066, 0.07, -0.15, -0.215, 0.004))
        h.add(k + "Fore", DARK, fist(x) + tube([(0, -0.2, 0), (0, -0.27, 0)], [0.045, 0.036], 9))
        h.add(k + "Shin", DARK, tube([(0, 0.03, 0.002), (0, -0.12, -0.01), (0, -0.28, -0.004)], [0.06, 0.06, 0.052], 10))
        h.add(k + "Shin", LEATHER, boot(1.0, 0.18, 0.08))
        h.add(k + "Shin", BRASS, lathe([(0.03, -0.006), (0.034, 0), (0.03, 0.006)], 8).at(0, -0.42, -0.085, rz=PI / 2) + box(0.012, 0.02, 0.07).at(0.05 * x, -0.42, -0.04))
        h.add(k + "Shin", DARK, sole())
    trousers(h, DARK)
    anchor(h, "head", 0, 0.27, 0.178, 0.42)
    put = lambda c, m, g=None: h.add("blade", c, m, g)
    put(WOOD, blade([(-0.42, 0.03), (-0.42, -0.11), (-0.36, -0.115), (-0.14, -0.05), (-0.06, -0.075), (-0.02, -0.07), (0.0, -0.02), (0.02, 0.02), (-0.12, 0.028)], 0.05, 0.14), True)
    put(METAL, box(0.052, 0.09, 0.3, 0.012).at(0, 0.004, 0.13) + tube([(0, 0.022, 0.26), (0, 0.022, 0.86)], [0.021, 0.019], 9), True)
    put(WOOD, box(0.05, 0.05, 0.3, 0.014, bot=(0.7, 1)).at(0, -0.012, 0.4))
    put(DARK, tube([(0, 0.082, 0.02), (0, 0.082, 0.07), (0, 0.082, 0.22), (0, 0.082, 0.28)], [0.026, 0.02, 0.02, 0.03], 9) + box(0.014, 0.03, 0.03).at(0, 0.058, 0.08) + box(0.014, 0.03, 0.03).at(0, 0.058, 0.2) + box(0.04, 0.11, 0.06, 0.012).at(0, -0.075, 0.15, rx=0.12) + tube([(0, -0.04, 0.0), (0, -0.075, 0.03), (0, -0.045, 0.075)], 0.006, 5))
    put(METAL, lathe([(0.026, 0), (0.034, 0.01), (0.034, 0.07), (0.024, 0.08)], 9).at(0, 0.022, 0.84, rx=PI / 2) + tube([(0.026, 0.02, 0.1), (0.075, 0.035, 0.09)], 0.008, 6) + ball(0.014, 7, 5).at(0.08, 0.036, 0.09))
    for z in (0.58, 0.65, 0.72):
        put("blade", ring(0.031, 0.009, 12, 5).at(0, 0.022, z, rx=PI / 2))
    return h


def samurai():
    h = Hero()
    ROBE, LACQ, LACQ2, GOLD, DARK, CREAM, STEEL = "#2c3560", "#a3262f", "#7a1b26", "#d9a94a", "#1d1a24", "#e6dcc8", "#dfe6ee"
    h.add("spine", ROBE, chest([(0.15, 0.0), (0.158, 0.1), (0.19, 0.28), (0.21, 0.4), (0.19, 0.47), (0.1, 0.53)]))
    for i, (y, r) in enumerate(((0.12, 0.185), (0.19, 0.198), (0.26, 0.21), (0.33, 0.219), (0.4, 0.222))):  # lacquered lames laced in gold
        h.add("spine", LACQ if i % 2 == 0 else LACQ2, lathe([(r - 0.012, -0.045), (r + 0.004, -0.04), (r, 0.03), (r - 0.014, 0.036)], 18, kz=0.8).at(0, y, 0.004))
        if i < 4:
            for q in range(9):
                a = (q - 4) * 0.34
                h.add("spine", GOLD, box(0.008, 0.02, 0.006).at(math.sin(a) * (r + 0.004), y + 0.03, 0.004 + math.cos(a) * (r + 0.004) * 0.8, ry=a))
    for x in (-1, 1):
        h.add("spine", CREAM, sheet(lambda u, v, x=x: (x * (0.012 + 0.09 * (1 - v)) + (u - 0.5) * 0.04, 0.53 - 0.13 * v, 0.07 + 0.105 * v + 0.004 * x), 1, 4, 0.012))
        h.add("spine", DARK, tube([(0.13 * x, 0.42, 0.165), (0.15 * x, 0.5, 0.08), (0.15 * x, 0.5, -0.06)], [(0.024, 0.008)] * 3, 6))
    h.add("spine", CREAM, lathe([(0.165, 0.0), (0.19, 0.012), (0.19, 0.075), (0.165, 0.088)], 18, kz=0.8) + tube([(-0.06, 0.04, 0.155), (0, 0.055, 0.168), (0.06, 0.04, 0.155)], [(0.012, 0.02), (0.022, 0.026), (0.012, 0.02)], 7))
    h.add("spine", DARK, tube([(0, 0.48, -0.005), (0, 0.6, 0)], [0.066, 0.058], 10))
    # Helmet: ridged bowl, flared neck lames, the crescent; a snarling half mask
    h.add("head", DARK, ball(0.124, 12, 9, 0.96, 1.1, 1.02).at(0, 0.115, 0))
    h.add("head", LACQ2, melt([(sheet(lambda u, v: (math.sin((u - 0.5) * 2.7) * (0.12 - 0.035 * v), 0.098 - 0.13 * v, math.cos((u - 0.5) * 2.7) * (0.134 - 0.02 * v)), 9, 4, 0.02), LACQ2), (tube([(0, 0.1, 0.13), (0, 0.07, 0.165), (0, 0.055, 0.15)], [0.014, 0.02, 0.012], 7), LACQ2), (tube([(-0.05, 0.02, 0.13), (0, 0.035, 0.15), (0.05, 0.02, 0.13)], 0.013, 6), LACQ2), (ball(0.035, 8, 6).at(0, -0.02, 0.125), LACQ2)], 0.0125, 460, 1, 0.004))
    h.add("head", CREAM, box(0.075, 0.016, 0.014, 0.003).at(0, 0.018, 0.146) + horn([(-0.03, 0.01, 0.148), (-0.034, 0.04, 0.156)], 0.007, 5) + horn([(0.03, 0.01, 0.148), (0.034, 0.04, 0.156)], 0.007, 5))
    for x in (-1, 1):
        h.add("head", CREAM, horn([(0.012 * x, 0.052, 0.16), (0.05 * x, 0.045, 0.152), (0.09 * x, 0.012, 0.13)], 0.009, 5))
        h.add("head", "mask", ball(0.016, 8, 6, 1.7, 0.65, 0.6).at(0.047 * x, 0.128, 0.122, ry=0.38 * x, rz=0.28 * x))
    h.add("head", LACQ, lathe([(0.168, 0.15), (0.17, 0.175), (0.155, 0.25), (0.11, 0.305), (0.03, 0.328), (0, 0.33)], 16, kz=1.08))
    for i in range(8):
        a = PI * i / 8
        h.add("head", LACQ2, tube([(math.sin(a) * r, y, math.cos(a) * r * 1.08) for r, y in ((0.172, 0.16), (0.158, 0.25), (0.112, 0.307), (0.0, 0.333), (-0.112, 0.307), (-0.158, 0.25), (-0.172, 0.16))], 0.006, 4))
    h.add("head", GOLD, ball(0.022, 8, 6, 1, 0.6, 1).at(0, 0.336, 0) + lathe([(0.168, 0.143), (0.178, 0.148), (0.176, 0.166), (0.166, 0.17)], 18, kz=1.08))
    for i in range(4):
        h.add("head", LACQ2 if i % 2 else LACQ, sheet(lambda u, v, i=i: (lambda a, r: (math.sin(a) * r, 0.15 - 0.042 * i - 0.05 * v, math.cos(a) * r * 1.0 - 0.012 * i))(0.95 + (2 * PI - 1.9) * u, 0.172 + 0.026 * i + 0.022 * v), 14, 1, 0.013))
    for x in (-1, 1):
        h.add("head", LACQ, sheet(lambda u, v, x=x: (x * (0.16 + 0.05 * v), 0.17 - 0.075 * u, 0.09 + 0.03 * v - 0.03 * u), 2, 2, 0.013))
        moon = [Vector((0.0, 0.175, 0.182)), Vector((0.075 * x, 0.2, 0.175)), Vector((0.13 * x, 0.275, 0.168)), Vector((0.145 * x, 0.37, 0.165)), Vector((0.12 * x, 0.455, 0.165))]
        h.add("head", GOLD, tube(moon, [(0.026, 0.008), (0.026, 0.008), (0.022, 0.007), (0.015, 0.006), (0.003, 0.003)], 6, up=(0, 0, 1)))
    h.add("head", GOLD, lathe([(0.028, 0), (0.024, 0.01), (0, 0.014)], 10).at(0, 0.19, 0.183, rx=PI / 2))
    h.add("coat", ROBE, skirt(0, 2 * PI, 0.17, 0.27, 0.03, -0.34, 24, 4, 0.012, 16))
    for a, w in ((0.6, 0.2), (-0.6, 0.2), (1.75, 0.19), (-1.75, 0.19), (2.85, 0.19), (-2.85, 0.19)):  # hip lames
        for i in range(3):
            h.add("coat", LACQ if i % 2 == 0 else LACQ2, sheet(lambda u, v, a=a, w=w, i=i: (math.sin(a) * (0.215 + 0.024 * i + 0.012 * v) + math.cos(a) * (u - 0.5) * w, 0.0 - 0.085 * i - 0.1 * v, math.cos(a) * (0.2 + 0.024 * i + 0.012 * v) - math.sin(a) * (u - 0.5) * w), 2, 1, 0.014))
    for x, k in SIDES:
        for i in range(4):  # the great square shoulder guard
            h.add(k + "Arm", LACQ if i % 2 == 0 else LACQ2, sheet(lambda u, v, x=x, i=i: (x * (0.085 + 0.018 * i + 0.014 * v - 0.12 * (u - 0.5) ** 2), 0.055 - 0.062 * i - 0.075 * v, (u - 0.5) * 0.25), 5, 1, 0.014), i == 1)
            h.add(k + "Arm", GOLD, box(0.008, 0.014, 0.16).at(x * (0.1 + 0.018 * i), -0.012 - 0.062 * i, 0))
        h.add(k + "Arm", ROBE, sleeve(0.082, 0.07))
        h.add(k + "Fore", ROBE, tube([(0, 0.02, 0), (0, -0.05, 0), (0, -0.09, 0)], [0.068, 0.072, 0.056], 10))
        h.add(k + "Fore", DARK, tube([(0, -0.06, 0), (0, -0.25, 0)], [0.054, 0.043], 10))
        for i in range(4):
            a = (i - 1.5) * 0.65 + (PI / 2) * x
            h.add(k + "Fore", LACQ, box(0.022, 0.15, 0.012, 0.004).at(math.sin(a) * 0.056, -0.155, math.cos(a) * 0.056, ry=a))
        h.add(k + "Fore", LACQ, sheet(lambda u, v, x=x: (x * (0.055 + 0.004 * math.sin(PI * u)), -0.25 - 0.075 * v, (u - 0.5) * 0.085), 3, 2, 0.012))
        h.add(k + "Fore", DARK, fist(x, 1.02))
        h.add(k + "Thigh", ROBE, tube([(0, 0.03, 0), (0.008 * x, -0.1, 0.006), (0.012 * x, -0.26, 0.012), (0.008 * x, -0.4, 0.004), (0, -0.48, 0)], [0.095, 0.112, 0.12, 0.11, 0.075], 14).warp(lambda p: p + Vector((p.x, 0, p.z)) * 0.07 * math.sin(math.atan2(p.x, p.z) * 7)))
        h.add(k + "Shin", ROBE, tube([(0, 0.05, 0), (0, -0.02, 0.0), (0, -0.09, 0)], [0.08, 0.1, 0.066], 13))
        h.add(k + "Shin", DARK, tube([(0, -0.06, 0), (0, -0.2, -0.008), (0, -0.4, -0.004)], [0.06, 0.066, 0.05], 10))
        for i in range(5):
            a = (i - 2) * 0.5
            h.add(k + "Shin", LACQ if i % 2 == 0 else LACQ2, box(0.03, 0.22, 0.012, 0.005).at(math.sin(a) * 0.068, -0.22, math.cos(a) * 0.068 - 0.004, ry=a))
        h.add(k + "Shin", CREAM, lathe([(0.066, -0.008), (0.073, 0), (0.066, 0.008)], 11).at(0, -0.125, -0.004) + lathe([(0.062, -0.008), (0.07, 0), (0.062, 0.008)], 11).at(0, -0.315, -0.004))
        h.add(k + "Shin", CREAM, boot(0.96, -0.02, 0.05))
        h.add(k + "Shin", DARK, sole(1.02) + tube([(0, -0.44, 0.1), (0.03 * x, -0.43, 0.02), (0.045 * x, -0.45, -0.03)], 0.007, 5) + tube([(0, -0.44, 0.1), (-0.03 * x, -0.43, 0.02), (-0.045 * x, -0.45, -0.03)], 0.007, 5))
    anchor(h, "spine", 0, 0.29, 0.2, 0.6)
    # The katana along +z from the fist (main: the blade itself, which goes into the scabbard)
    h.add("blade", DARK, tube([(0, -0.004, -0.27), (0, 0, -0.1), (0, 0, 0.06)], [(0.02, 0.026)] * 3, 9))
    for i in range(7):
        h.add("blade", CREAM, box(0.042, 0.016, 0.022, 0.005).at(0, 0, -0.245 + 0.045 * i, rz=PI / 4))
    h.add("blade", GOLD, lathe([(0.03, 0), (0.07, 0.003), (0.074, 0.009), (0.07, 0.015), (0.03, 0.018)], 14).at(0, 0, 0.066, rx=PI / 2) + tube([(0, 0, 0.085), (0, 0, 0.115)], [(0.016, 0.026)] * 2, 8) + tube([(0, -0.004, -0.29), (0, -0.004, -0.262)], [(0.021, 0.028)] * 2, 9))
    curve = lambda z: 0.055 * max(0, (z - 0.1) / 0.92) ** 2
    zs = [0.1 + 0.88 * i / 10 for i in range(11)]
    out = [(z, curve(z) + 0.02) for z in zs] + [(1.03, curve(1.03) + 0.012)] + [(z, curve(z) - 0.022) for z in zs[::-1]]
    h.add("main", STEEL, blade(out, 0.016, 0.3), True)
    h.add("main", "blade", tube([(0, curve(z) - 0.021, z) for z in zs[:-1]] + [(0, curve(1.0) + 0.0, 1.0)], [(0.0045, 0.006)] * 11, 5))
    hip = lambda m: m.at(0.145, 0.074, 0.283, 2.75, 0.62, -2.95)
    h.add("spine", DARK, hip(tube([(0, curve(z), z) for z in (0.09, 0.3, 0.5, 0.7, 0.9, 1.0)], [(0.024, 0.036)] * 5 + [(0.016, 0.026)], 10)), True)
    h.add("spine", GOLD, hip(tube([(0, 0, 0.088), (0, 0, 0.13)], [(0.028, 0.04)] * 2, 10) + tube([(0, curve(0.96), 0.95), (0, curve(1.01), 1.01)], [(0.027, 0.039), (0.014, 0.02)], 10)))
    h.add("spine", LACQ, hip(tube([(0, curve(0.36), 0.36), (0, curve(0.46), 0.46)], [(0.028, 0.041)] * 2, 10)))
    return h


def mage():
    h = Hero()
    ROBE, ROBE2, TRIM, SKIN, BEARD, WOOD, DARK = "#2b2f6b", "#1f2150", "#d8b860", "#d9a988", "#d5d9e4", "#6b4c33", "#1c1a2a"
    h.add("spine", ROBE, chest([(0.15, 0.0), (0.155, 0.1), (0.185, 0.28), (0.205, 0.4), (0.18, 0.47), (0.1, 0.53)]))
    h.add("spine", ROBE2, sheet(lambda u, v: (lambda a, r: (math.sin(a) * r, 0.52 - 0.25 * v ** 1.3 - 0.03 * abs(math.sin(u * 8 * PI)) * (v > 0.9), math.cos(a) * r * 0.8 - 0.008))(0.18 + (2 * PI - 0.36) * u, 0.115 + 0.195 * v ** 0.75 + 0.008 * math.sin(u * 16 * PI) * v), 32, 5, 0.018))  # a mantle
    h.add("spine", TRIM, tube([(math.sin(a) * 0.313, 0.272 - 0.03 * abs(math.sin(q / 32 * 8 * PI)), math.cos(a) * 0.313 * 0.8 - 0.008) for q, a in enumerate([0.18 + (2 * PI - 0.36) * i / 32 for i in range(33)])], 0.009, 4))
    h.add("spine", TRIM, lathe([(0.16, 0.0), (0.178, 0.012), (0.178, 0.05), (0.16, 0.062)], 16, kz=0.8) + ball(0.024, 9, 6).at(0, 0.485, 0.105))
    h.add("spine", WOOD, box(0.1, 0.13, 0.045, 0.012).at(0.165, -0.04, 0.07, ry=0.95) + box(0.06, 0.075, 0.05, 0.016).at(-0.15, -0.01, 0.07, ry=-0.8))
    h.add("spine", BEARD, box(0.09, 0.115, 0.03, 0.004).at(0.17, -0.04, 0.075, ry=0.95))
    for i in range(3):  # little flasks on the belt
        h.add("spine", "mask", ball(0.02, 8, 6).at(-0.07 + 0.045 * i, -0.012, 0.15))
        h.add("spine", WOOD, tube([(-0.07 + 0.045 * i, 0.005, 0.15), (-0.07 + 0.045 * i, 0.022, 0.15)], 0.009, 6))
    h.add("head", SKIN, face(SKIN, 0.95, 1.3, 560))
    beard = [(tube([(0, 0.03, 0.09), (0, -0.09, 0.125), (0, -0.22, 0.12), (0.015, -0.31, 0.105)], [(0.082, 0.05), (0.078, 0.045), (0.045, 0.03), (0.01, 0.01)], 10), BEARD), (tube([(0, -0.02, -0.06), (0, 0.13, -0.07)], [(0.1, 0.05), (0.115, 0.06)], 10), BEARD)]
    for x in (-1, 1):
        beard += [(tube([(0.012 * x, 0.068, 0.145), (0.055 * x, 0.052, 0.135), (0.088 * x, -0.01, 0.105)], [0.014, 0.018, 0.006], 7), BEARD), (tube([(0.105 * x, 0.13, 0.02), (0.1 * x, 0.02, 0.05), (0.07 * x, -0.08, 0.08)], [0.03, 0.038, 0.03], 8), BEARD), (tube([(0.05 * x, -0.06, 0.12), (0.055 * x, -0.15, 0.125), (0.03 * x, -0.23, 0.115)], [0.032, 0.026, 0.006], 7), BEARD)]
        h.add("head", BEARD, horn([(0.022 * x, 0.156, 0.133), (0.06 * x, 0.17, 0.124), (0.108 * x, 0.158, 0.09)], 0.0135, 6))
    h.add("head", BEARD, melt(beard, 0.0135, 700, 1, 0.004))
    eyes(h, y=0.126, z=0.118, w=0.9, tilt=0.1)
    brim = lambda u, v: (lambda a, r: (math.sin(a) * r, 0.205 + 0.028 * math.sin(a * 2 + 0.6) * v - 0.055 * v * v * max(0, math.cos(a)), math.cos(a) * r - 0.012))(2 * PI * u, 0.13 + 0.215 * v)
    h.add("head", ROBE2, sheet(brim, 26, 4, 0.018))
    h.add("head", TRIM, tube([brim(i / 26, 1.0) for i in range(27)], 0.009, 4))
    hat = [(0, 0.2, -0.012), (0, 0.3, -0.03), (0.008, 0.4, -0.062), (0.018, 0.5, -0.11), (0.03, 0.57, -0.185), (0.045, 0.59, -0.275), (0.06, 0.56, -0.35)]
    h.add("head", ROBE, tube(hat, [0.162, 0.138, 0.118, 0.087, 0.066, 0.042, 0.012], 14).warp(lambda p: p + Vector((0, 0.007 * math.sin(p.y * 70), 0))))
    h.add("head", TRIM, tube([(0, 0.208, -0.013), (0, 0.262, -0.022)], [0.17, 0.155], 16) + ball(0.024, 8, 6).at(0.062, 0.54, -0.36))
    h.add("head", "mask", rock(0.026, 1, 0, 1).at(0, 0.24, 0.142))
    for i, (x, y, z, r) in enumerate(((0.1, 0.33, 0.055, 0.016), (-0.09, 0.38, 0.0, 0.013), (0.02, 0.42, 0.045, 0.012), (-0.03, 0.31, 0.11, 0.011))):
        h.add("head", TRIM, rock(r, i, 0, 1).at(x, y, z))
    h.add("coat", ROBE, skirt(0.32, 2 * PI - 0.32, 0.17, 0.36, 0.04, -0.8, 26, 7, 0.022, 13, 0.018, flare=1.15))
    h.add("coat", TRIM, tube([(math.sin(a) * r, -0.775, math.cos(a) * r * 0.82 - 0.03) for a, r in [(0.32 + (2 * PI - 0.64) * i / 26, 0.366 + 0.022 * math.sin(i / 26 * 13 * PI)) for i in range(27)]], 0.014, 5))
    h.add("coat", ROBE2, sheet(lambda u, v: ((u - 0.5) * (0.17 + 0.1 * v), 0.03 - 0.8 * v, 0.135 + 0.15 * v - 0.12 * (u - 0.5) ** 2), 4, 6, 0.014))
    for i in range(3):
        h.add("coat", TRIM, rock(0.021 - 0.003 * i, i, 0, 1, 1, 1, 0.5).at(0.03 * (-1) ** i, -0.2 - 0.18 * i, 0.188 + 0.033 * i))
    h.add("scarf", ROBE2, cape(0.3, 0.46, 0.0, -0.72, -0.06, -0.12, 0.022, 4))
    h.add("scarf", TRIM, tube([((u - 0.5) * 0.46, -0.71, -0.12 + 0.025 * math.sin(u * 8 * PI) * 1.2) for u in [i / 12 for i in range(13)]], 0.009, 4))
    for x, k in SIDES:
        h.add(k + "Arm", ROBE, sleeve(0.074, 0.07))
        bell = lambda u, v: (lambda a, r: (math.sin(a) * r, 0.02 - 0.27 * v - 0.055 * v * max(0, -math.cos(a)), math.cos(a) * r - 0.03 * v * (1 - math.cos(a)) * 0.5))(2 * PI * u, 0.066 + 0.056 * v ** 1.4)
        h.add(k + "Fore", ROBE, sheet(bell, 14, 5, 0.014))
        h.add(k + "Fore", TRIM, tube([bell(i / 14, 1.0) for i in range(15)], 0.0095, 4))
        h.add(k + "Fore", ROBE2, tube([(0, -0.1, 0), (0, -0.24, 0)], [0.048, 0.04], 9))
        h.add(k + "Fore", SKIN, fist(x, 0.95) + tube([(0, -0.2, 0), (0, -0.27, 0)], [0.034, 0.032], 8))
        h.add(k + "Shin", DARK, tube([(0, 0.03, 0.002), (0, -0.12, -0.01), (0, -0.3, -0.004)], [0.056, 0.057, 0.046], 9))
        h.add(k + "Shin", WOOD, boot(0.94, 0.06, 0.06, 0.03))
        h.add(k + "Shin", DARK, sole(0.94))
    trousers(h, DARK, (0.082, 0.074, 0.056))
    anchor(h, "spine", 0, 0.06, 0.155, 0.6)
    # The staff along z: a knotted branch, its head grown round a floating crystal
    st = [(0.004, 0, -0.74), (-0.008, 0.004, -0.4), (0.0, 0, 0.0), (0.008, -0.005, 0.35), (0, 0, 0.74)]
    h.add("blade", WOOD, tube(st, [0.02, 0.025, 0.022, 0.025, 0.03], 9), True)
    h.add("blade", TRIM, lathe([(0.03, 0), (0.038, 0.01), (0.038, 0.035), (0.03, 0.045)], 10).at(0, 0, 0.7, rx=PI / 2) + lathe([(0.02, 0), (0.028, 0.01), (0.02, 0.05)], 9).at(0.004, 0, -0.76, rx=PI / 2) + grip(0.0265, -0.06, 0.06, 4))
    for i in range(4):
        a = i * PI / 2 + 0.4
        s, c = math.sin(a), math.cos(a)
        h.add("blade", WOOD, horn(bez((0.02 * s, 0.02 * c, 0.73), (0.2 * s, 0.2 * c, 0.86), (0.035 * s, 0.035 * c, 1.1), 6), 0.022, 6))
    h.add("blade", "blade", lathe([(0, -0.1), (0.05, -0.045), (0.058, 0.0), (0.05, 0.045), (0, 0.1)], 6).at(0, 0, 0.93, rx=PI / 2), True)
    return h


def cyborg():
    h = Hero()
    JACKET, JACKET2, TRIM, CHROME, CHROME2, DARK, STEEL, SKIN = "#c92e76", "#8a1f55", "#2fb6d8", "#aab4c2", "#6d7787", "#1f222b", "#e2e9f0", "#c99a80"
    h.add("spine", DARK, chest([(0.13, 0.0), (0.132, 0.08), (0.165, 0.26), (0.19, 0.38), (0.17, 0.46), (0.09, 0.53)], breast=0.02))
    for i in range(3):  # plated stomach
        for x in (-1, 1):
            h.add("spine", CHROME2, box(0.062, 0.046, 0.026, 0.01).at(0.036 * x, 0.065 + 0.056 * i, 0.112 + 0.009 * i, ry=0.3 * x))
    for x in (-1, 1):
        h.add("spine", CHROME2, box(0.105, 0.1, 0.035, 0.022, 2).at(0.062 * x, 0.345, 0.147, ry=0.3 * x, rz=-0.08 * x))
        h.add("spine", JACKET, jacket(x, 0.5, 0.254, 0.17, 0.02, thick=0.024, kz=0.8, hem=-0.03))
        h.add("spine", TRIM, tube([(x * math.sin(0.5 + 2.65 * u) * 0.232, 0.17 - 0.03 * (1 - u), math.cos(0.5 + 2.65 * u) * 0.232 * 0.8) for u in [i / 11 for i in range(12)]], 0.012, 5))
        h.add("spine", "blade", tube([(x * math.sin(0.5) * r, y, math.cos(0.5) * r * 0.8 + 0.004) for r, y in ((0.18, 0.525), (0.25, 0.465), (0.262, 0.34), (0.24, 0.145))], 0.0075, 5))
    h.add("spine", JACKET2, sheet(lambda u, v: (lambda a: (math.sin(a) * (0.13 + 0.045 * v), 0.46 + 0.16 * v, math.cos(a) * (0.12 + 0.05 * v) - 0.015))(0.7 + (2 * PI - 1.4) * u), 14, 2, 0.022))
    h.add("spine", "blade", tube([(math.sin(a) * 0.176, 0.622, math.cos(a) * 0.171 - 0.015) for a in [0.9 + (2 * PI - 1.8) * i / 12 for i in range(13)]], 0.007, 4))
    h.add("spine", CHROME2, lathe([(0.145, -0.01), (0.165, 0.005), (0.165, 0.045), (0.145, 0.06)], 16, kz=0.8))
    for i in range(6):  # a steel spine
        h.add("spine", CHROME, box(0.06, 0.044, 0.05, 0.012).at(0, 0.03 + 0.07 * i, -0.135 - 0.05 * math.sin(i * 0.55)) + box(0.018, 0.03, 0.045, 0.006).at(0, 0.03 + 0.07 * i, -0.175 - 0.05 * math.sin(i * 0.55)))
    h.add("spine", DARK, tube([(0, 0.47, -0.005), (0, 0.6, 0.0)], [0.062, 0.055], 10) + tube([(0.05, 0.5, -0.05), (0.06, 0.58, -0.055)], 0.012, 6) + tube([(-0.05, 0.5, -0.05), (-0.06, 0.58, -0.055)], 0.012, 6))
    h.add("head", SKIN, face(SKIN, 0.98, 0.9, 560))
    h.add("head", CHROME2, sheet(lambda u, v: (math.sin((u - 0.5) * 3.2) * (0.108 - 0.03 * v), 0.058 - 0.085 * v, 0.012 + math.cos((u - 0.5) * 3.2) * (0.122 - 0.02 * v)), 9, 3, 0.02) + box(0.05, 0.016, 0.02, 0.005).at(0, 0.018, 0.135))
    h.add("head", CHROME, sheet(lambda u, v: (-math.sin(0.75 + 1.5 * u) * 0.128 * (0.62 + 0.38 * math.sin(min(1, v * 2) * PI / 2)), 0.245 - 0.21 * v, math.cos(0.75 + 1.5 * u) * 0.133 * (0.62 + 0.38 * math.sin(min(1, v * 2) * PI / 2)) - 0.005), 6, 6, 0.016) + lathe([(0.034, 0), (0.036, 0.014), (0.022, 0.02), (0, 0.02)], 10).at(-0.128, 0.115, -0.01, rz=PI / 2))
    h.add("head", DARK, sheet(lambda u, v: (math.sin((u - 0.5) * 3.0) * 0.13, 0.165 - 0.07 * v, 0.004 + math.cos((u - 0.5) * 3.0) * 0.14), 11, 2, 0.022))
    h.add("head", "mask", sheet(lambda u, v: (math.sin((u - 0.5) * 2.4) * 0.139, 0.145 - 0.032 * v, 0.006 + math.cos((u - 0.5) * 2.4) * 0.149), 10, 1, 0.012))
    h.add("head", DARK, melt([(ball(0.127, 12, 9, 0.97, 1.06, 1.05).at(0, 0.16, -0.022), DARK)], 0.02, 200, 1).warp(lambda p: Vector((p.x, max(p.y, 0.17 - 0.1 * (p.z < -0.02)), p.z))))
    for i in range(7):  # a swept crest of hair
        t = i / 6
        a = 0.62 - 2.1 * t
        c = Vector((0, 0.145, -0.015))
        d = Vector((0, math.cos(a), math.sin(a)))
        h.add("head", JACKET, horn([c + d * 0.1, c + d * 0.2 + Vector((0.01, 0.01, -0.03)), c + d * (0.27 - 0.04 * t) + Vector((0.025, 0.0, -0.1)), c + d * (0.29 - 0.05 * t) + Vector((0.03, -0.01, -0.17))], 0.045, 6, 0.6), i in (1, 3, 5))
    h.add("coat", DARK, lathe([(0.175, -0.15), (0.19, -0.1), (0.172, 0.0), (0.145, 0.03)], 14, kz=0.85))
    for x in (-1, 1):
        h.add("coat", CHROME2, box(0.035, 0.17, 0.15, 0.02).at(0.182 * x, -0.09, 0, rz=0.14 * x) + lathe([(0.04, 0), (0.042, 0.014), (0.026, 0.02), (0, 0.02)], 10).at(0.2 * x, -0.06, 0, rz=-PI / 2 * x))
        h.add("coat", JACKET2, sheet(lambda u, v, x=x: (x * (0.05 + 0.13 * u), 0.0 - 0.3 * v + 0.08 * u * v, -0.15 - 0.07 * v + 0.07 * u * u), 3, 4, 0.014))
    for x, k in SIDES:
        h.add(k + "Arm", JACKET, lathe([(0.112, -0.05), (0.122, -0.03), (0.108, 0.04), (0.06, 0.085), (0, 0.095)], 12).at(0.016 * x, 0.012, 0, rz=-0.38 * x))
        h.add(k + "Arm", TRIM, ring(0.117, 0.009, 14, 5).at(0.032 * x, -0.028, 0, rz=-0.38 * x))
        h.add(k + "Arm", DARK, tube([(0, 0.0, 0), (0, -0.12, 0), (0, -0.31, 0)], [0.06, 0.05, 0.044], 10))
        h.add(k + "Arm", CHROME2, tube([(0.006 * x, -0.07, 0.0), (0.008 * x, -0.14, 0.004), (0.004 * x, -0.255, 0)], [(0.066, 0.068), (0.074, 0.076), (0.056, 0.058)], 9))
        h.add(k + "Arm", "blade", lathe([(0.07, -0.006), (0.077, 0), (0.07, 0.006)], 12).at(0.006 * x, -0.2, 0))
        h.add(k + "Fore", CHROME, lathe([(0.04, -0.05), (0.052, -0.044), (0.052, 0.044), (0.04, 0.05)], 11).at(0, 0, 0, rz=PI / 2))
        h.add(k + "Fore", DARK, tube([(0, 0, 0), (0, -0.26, 0)], [0.044, 0.034], 9))
        h.add(k + "Fore", CHROME, tube([(0, -0.045, 0), (0, -0.09, 0), (0, -0.2, 0), (0, -0.235, 0)], [(0.05, 0.055), (0.062, 0.068), (0.052, 0.058), (0.042, 0.046)], 9))
        h.add(k + "Fore", DARK, fist(x, 1.02))
        h.add(k + "Fore", CHROME2, box(0.028, 0.05, 0.08, 0.01).at(0.044 * x, -0.29, 0))
        h.add(k + "Thigh", CHROME2, sheet(lambda u, v, x=x: (math.sin((u - 0.5) * 3 + 0.5 * x) * (0.1 - 0.018 * v), -0.05 - 0.28 * v, 0.006 + math.cos((u - 0.5) * 3 + 0.5 * x) * (0.1 - 0.018 * v)), 7, 3, 0.018))
        h.add(k + "Thigh", "blade", tube([(0.085 * x, -0.09, 0.055), (0.077 * x, -0.29, 0.05)], 0.006, 4))
        h.add(k + "Shin", CHROME2, lathe([(0.046, -0.058), (0.062, -0.05), (0.062, 0.05), (0.046, 0.058)], 11).at(0, 0, 0.004, rz=PI / 2))
        h.add(k + "Shin", CHROME, tube([(0, -0.03, 0.012), (0, -0.1, 0.006), (0, -0.22, 0.0), (0, -0.36, 0.0)], [(0.058, 0.062), (0.07, 0.076), (0.06, 0.066), (0.044, 0.048)], 9))
        h.add(k + "Shin", DARK, tube([(0, -0.05, -0.05), (0, -0.2, -0.066), (0, -0.36, -0.045)], 0.018, 7))
        h.add(k + "Shin", "blade", tube([(0, -0.09, 0.083), (0, -0.2, 0.07), (0, -0.3, 0.06)], 0.0075, 5))
        h.add(k + "Shin", DARK, boot(1.0, -0.01, 0.055))
        h.add(k + "Shin", CHROME2, box(0.095, 0.04, 0.09, 0.016, top=(0.7, 0.7)).at(0, -0.42, 0.055) + sole())
    trousers(h, DARK, (0.086, 0.078, 0.056))
    anchor(h, "spine", 0, 0.34, 0.178, 0.6)
    for j, y in (("main", 0.0), ("lFore", -0.31)):  # sickle blades out of steel housings
        h.add(j, CHROME2, box(0.05, 0.21, 0.048, 0.012, bot=(0.8, 0.8)).at(0, y + 0.13, 0.066) + box(0.056, 0.03, 0.055, 0.008).at(0, y + 0.05, 0.068))
        h.add(j, STEEL, blade([(0.045, y + 0.06), (0.042, y - 0.2), (0.075, y - 0.42), (0.13, y - 0.6), (0.132, y - 0.42), (0.12, y - 0.2), (0.105, y + 0.05)], 0.02, 0.35), True)
        h.add(j, "blade", tube([(0, y + 0.03, 0.106), (0, y - 0.2, 0.121), (0, y - 0.42, 0.133), (0, y - 0.58, 0.131)], [0.0065, 0.0065, 0.006, 0.002], 5))
    # The Arm Cannon (alt): the forearm split open round a wide barrel
    put = lambda c, m: h.add("alt", c, m, False)
    put(DARK, lathe([(0.05, -0.17), (0.068, -0.17), (0.075, -0.05), (0.09, 0.14), (0.07, 0.2), (0.03, 0.22)], 14))
    put(CHROME, lathe([(0.075, -0.2), (0.1, -0.21), (0.106, -0.17), (0.095, -0.12), (0.08, -0.11)], 14))
    put("blade", lathe([(0, -0.165), (0.07, -0.175)], 14) + lathe([(0.082, -0.045), (0.094, -0.035), (0.084, -0.02)], 14) + lathe([(0.09, 0.045), (0.101, 0.055), (0.092, 0.07)], 14))
    for i in range(3):
        a = i * 2.094 + 0.5
        put(CHROME, box(0.06, 0.26, 0.02, 0.008, bot=(0.6, 1)).at(math.sin(a) * 0.128, 0.05, math.cos(a) * 0.128, ry=a) + tube([(math.sin(a) * 0.07, 0.15, math.cos(a) * 0.07), (math.sin(a) * 0.125, 0.12, math.cos(a) * 0.125)], 0.012, 6))
    return h


def claws(h, put, r, l, bone):  # three on each hand, a lit edge on each
    for k in ("l", "r"):
        for q in (-1, 0, 1):
            x = q * r * 0.75
            y0 = -FORE - r * 0.75
            put(k + "Fore", bone, horn([(x, y0, 0.02 + r * 0.2), (x * 1.15, y0 - l * 0.5, 0.045 + r * 0.45), (x * 1.2, y0 - l * 0.95, 0.03 + r * 0.3)], 0.013 + r * 0.12, 6), q == 0)
            put(k + "Fore", "blade", tube([(x, y0 - l * 0.15, 0.042 + r * 0.42), (x * 1.15, y0 - l * 0.5, 0.058 + r * 0.55), (x * 1.18, y0 - l * 0.8, 0.045 + r * 0.42)], [0.004, 0.005, 0.0015], 4))


def wolf():
    h = Hero(60)
    FUR, FUR2, PALE, CLOTH, SKIN, PANTS, DARK, BONE = "#6a6462", "#4b4645", "#8f8783", "#5b2f2a", "#c08d6c", "#3b3a42", "#191820", "#efe6d2"
    m = lambda j, c, q, g=None: h.add("m_" + j, c, q, g)
    b = lambda j, c, q, g=None: h.add("b_" + j, c, q, g)
    tuft = lambda p, d, l, r, bend=(0, -0.03, 0), flat=0.55: horn([p, Vector(p) + Vector(d) * l * 0.55, Vector(p) + Vector(d) * l + Vector(bend)], r, 5, flat)
    # ---- The man
    torso = [(tube([(0, 0.0, 0), (0, 0.12, 0.002), (0, 0.25, 0)], [(0.13, 0.095), (0.133, 0.098), (0.17, 0.118)], 13), SKIN), (ball(0.18, 13, 10, 1.08, 0.82, 0.7).at(0, 0.345, -0.01), SKIN), (tube([(0, 0.42, -0.015), (0, 0.6, 0)], [0.074, 0.058], 10), SKIN)]
    for x in (-1, 1):
        torso += [(ball(0.08, 9, 7, 1.1, 0.75, 0.55).at(0.072 * x, 0.36, 0.105), SKIN), (tube([(0.04 * x, 0.51, -0.015), (0.18 * x, 0.45, -0.01)], [0.056, 0.064], 8), SKIN)] + [(ball(0.031, 7, 6, 1.1, 0.75, 0.5).at(0.035 * x, 0.07 + 0.058 * i, 0.102 + 0.003 * i), SKIN) for i in range(3)]
    m("spine", SKIN, melt(torso, 0.018, 1000, 2, 0.004))
    for x in (-1, 1):
        m("spine", CLOTH, jacket(x, 0.8, 0.23, 0.02, 0.05, thick=0.016, kz=0.8, ragged=0.05))
        for i, y in enumerate((0.13, 0.17, 0.21)):  # old scars
            if x > 0:
                m("spine", "#8a5a44", tube([(0.05 + 0.012 * i, y + 0.05, 0.13), (0.095 + 0.012 * i, y, 0.112)], [0.004, 0.005], 4))
    for i in range(16):  # a ruff of fur
        a = 0.55 + (2 * PI - 1.1) * i / 15
        s, c = math.sin(a), math.cos(a)
        m("spine", FUR2 if i % 2 else FUR, tuft((s * 0.1, 0.52, c * 0.085 - 0.01), (s * 0.95, -0.15 - 0.2 * (i % 3) * 0.5, c * 0.85), 0.19 + 0.03 * (i % 3), 0.05, (0, -0.045, 0)), i in (5, 8, 11))
    m("spine", DARK, lathe([(0.14, -0.012), (0.158, 0.0), (0.158, 0.04), (0.14, 0.052)], 14, kz=0.8))
    m("head", SKIN, face(SKIN, 1.05, 0.95, 640))
    m("head", FUR2, melt([(ball(0.128, 13, 10, 1, 1.08, 1.05).at(0, 0.165, -0.022), FUR2)], 0.018, 220, 1).warp(lambda p: Vector((p.x, max(p.y, 0.19 - 0.15 * (p.z < -0.01)), p.z))))
    for i in range(40):  # wild hair, falling back and out from the crown
        t = (i + 0.5) / 40
        a = i * 2.4  # round the head, never two alike
        up = 1 - 1.25 * t  # from the crown down
        s, c = math.sin(a) * math.sqrt(max(0, 1 - up * up)), math.cos(a) * math.sqrt(max(0, 1 - up * up))
        if c > 0.45 and up < 0.62:  # not over the face
            continue
        p = Vector((s * 0.12, 0.165 + up * 0.13, c * 0.125 - 0.022))
        m("head", FUR2 if i % 3 else FUR, tube([p, p + Vector((s * 0.05, 0.035 * up, c * 0.05 - 0.035)), p + Vector((s * 0.075, -0.05 - 0.05 * t, c * 0.05 - 0.085 - 0.05 * t)), p + Vector((s * 0.085, -0.13 - 0.12 * t, c * 0.05 - 0.1 - 0.05 * t))], [(0.03, 0.022), (0.03, 0.02), (0.02, 0.013), (0.003, 0.002)], 5), i % 6 == 0)
    for x in (-1, 1):
        ear = lambda w, l, z, x=x: sheet(lambda u, v: (x * (0.085 + 0.035 * v) + (u - 0.5) * w * (1 - v) ** 0.8, 0.255 + l * v, z - 0.025 * math.sin(PI * u) * (1 - v) - 0.02 * v), 4, 4, 0.014)
        m("head", FUR, ear(0.095, 0.16, -0.015), True)
        m("head", PALE, ear(0.055, 0.115, 0.004))
        m("head", DARK, tube([(0.018 * x, 0.15, 0.135), (0.05 * x, 0.166, 0.13), (0.088 * x, 0.168, 0.102)], [0.007, 0.0105, 0.005], 5))
        m("head", BONE, horn([(0.02 * x, 0.052, 0.13), (0.021 * x, 0.028, 0.134)], 0.006, 4))
    eyes(h, "m_head", 0.127, 0.121, w=0.9, tilt=0.25)
    m("coat", PANTS, lathe([(0.185, -0.2), (0.195, -0.12), (0.17, 0.0), (0.15, 0.04)], 14, kz=0.86))
    m("coat", CLOTH, sheet(lambda u, v: (0.09 + (u - 0.5) * 0.2 * (1 - 0.3 * v), 0.02 - 0.34 * v + 0.06 * abs(math.sin(u * 8)) * (v > 0.9), 0.155 + 0.06 * v - 0.25 * (u - 0.35) ** 2), 5, 5, 0.012) + ball(0.032, 8, 6).at(0.16, 0.02, 0.09))
    for x, k in SIDES:
        m(k + "Arm", SKIN, melt([(ball(0.078, 10, 8).at(0, -0.01, 0), SKIN), (tube([(0, -0.02, 0), (0.005 * x, -0.14, 0.01), (0, -0.31, 0)], [0.06, 0.064, 0.044], 10), SKIN)], 0.016, 280, 2, 0.004))
        m(k + "Fore", SKIN, tube([(0, 0.03, 0), (0.004 * x, -0.05, 0), (0, -0.2, 0)], [0.045, 0.054, 0.04], 10))
        for i in range(3):
            m(k + "Fore", DARK, lathe([(0.046, -0.014), (0.054, 0), (0.046, 0.014)], 10).at(0, -0.12 - 0.034 * i, 0, rx=0.2 * (-1) ** i))
        m(k + "Fore", FUR2, fist(x, 1.05) + tuft((0.03 * x, -0.2, -0.02), (0.6 * x, -0.4, -0.6), 0.09, 0.028) + tuft((0, -0.19, 0.035), (0.1 * x, -0.6, 0.75), 0.08, 0.026))
        m(k + "Shin", PANTS, tube([(0, 0.03, 0.002), (0, -0.1, -0.008), (0, -0.25, 0)], [0.06, 0.064, 0.07], 11).warp(lambda p: Vector((p.x, p.y + (0.03 * math.sin(math.atan2(p.x, p.z) * 5) if p.y < -0.24 else 0), p.z))))
        m(k + "Shin", FUR2, tube([(0, -0.22, 0), (0, -0.36, -0.004), (0, -0.42, 0)], [0.05, 0.044, 0.046], 10) + boot(0.98, -0.03, 0.05))
        for q in (-1, 0, 1):
            m(k + "Shin", BONE, horn([(0.028 * q, -0.455, 0.125), (0.032 * q, -0.45, 0.148), (0.033 * q, -0.468, 0.16)], 0.011, 5))
        m(k + "Thigh", PANTS, tube([(0, 0.03, 0), (0.004 * x, -0.06, 0.006), (0.004 * x, -0.2, 0.012), (0, -0.34, 0.006), (0, -0.45, 0)], [0.078, 0.094, 0.088, 0.07, 0.062], 11))
    # ---- The beast
    body = [(tube([(0, 0.0, 0), (0, 0.14, 0.005), (0, 0.27, 0.0)], [(0.15, 0.12), (0.155, 0.125), (0.22, 0.17)], 13), FUR), (ball(0.25, 14, 10, 1.12, 0.8, 0.82).at(0, 0.37, -0.015), FUR), (tube([(0, 0.42, -0.04), (0, 0.6, 0.02)], [0.16, 0.115], 11), FUR), (tube([(0, 0.02, 0.09), (0, 0.2, 0.125), (0, 0.42, 0.15)], [(0.075, 0.04), (0.085, 0.045), (0.14, 0.06)], 10), PALE)]
    for x in (-1, 1):
        body += [(ball(0.105, 9, 7, 1.15, 0.78, 0.6).at(0.092 * x, 0.37, 0.15), PALE), (tube([(0.08 * x, 0.52, -0.03), (0.25 * x, 0.46, -0.01)], [0.095, 0.105], 9), FUR)]
    b("spine", FUR, melt(body, 0.024, 1300, 2, 0.012))
    for i in range(34):  # mane, in two rows
        row = i % 2
        a = 2 * PI * i / 34
        s, c = math.sin(a), math.cos(a)
        b("spine", (FUR2, FUR)[(i // 2) % 2], tuft((s * (0.15 + 0.05 * row), 0.56 - 0.08 * row, c * (0.13 + 0.03 * row) - 0.01), (s, -0.25 - 0.25 * row, c), 0.24 + 0.05 * (i % 3), 0.075, (0, -0.07, 0)), i % 5 == 0)
    for i in range(7):  # hackles down the back
        b("spine", FUR2, tuft((0.02 * (-1) ** i, 0.5 - 0.07 * i, -0.17 + 0.012 * i), (0.1 * (-1) ** i, 0.15, -1), 0.22 - 0.014 * i, 0.058, (0, -0.05, -0.02)), i % 2 == 0)
    skull = [(ball(0.15, 13, 10, 1, 0.95, 1.08).at(0, 0.135, 0.02), FUR), (tube([(0, 0.13, 0.1), (0, 0.1, 0.22), (0, 0.085, 0.36)], [(0.1, 0.085), (0.068, 0.055), (0.048, 0.04)], 11), FUR), (tube([(0, 0.03, 0.08), (0, 0.012, 0.2), (0, 0.022, 0.32)], [(0.075, 0.035), (0.05, 0.024), (0.032, 0.016)], 9), PALE), (tube([(0, -0.06, 0.0), (0, 0.06, 0.02)], 0.1, 10), FUR)]
    for x in (-1, 1):
        skull += [(tube([(0.02 * x, 0.2, 0.15), (0.1 * x, 0.215, 0.115)], 0.024, 6), FUR2), (ball(0.06, 8, 6).at(0.085 * x, 0.09, 0.09), PALE)]
    b("head", FUR, melt(skull, 0.0165, 1150, 1, 0.008))
    b("head", DARK, ball(0.03, 9, 7, 1.15, 0.8, 0.9).at(0, 0.115, 0.392) + sheet(lambda u, v: ((u - 0.5) * 0.085 * (1 - 0.35 * v), 0.052 - 0.008 * math.sin(PI * u), 0.15 + 0.2 * v), 3, 3, 0.012))
    b("head", "#a03648", sheet(lambda u, v: ((u - 0.5) * 0.05, 0.045 + 0.006 * math.sin(PI * v), 0.17 + 0.17 * v), 2, 4, 0.01))
    for x in (-1, 1):
        big = lambda w, l, z, x=x: sheet(lambda u, v: (x * (0.1 + 0.075 * v) + (u - 0.5) * w * (1 - v) ** 0.8, 0.235 + l * v, z - 0.035 * math.sin(PI * u) * (1 - v) - 0.09 * v), 4, 4, 0.018)
        b("head", FUR2, big(0.125, 0.25, -0.03), True)
        b("head", PALE, big(0.07, 0.18, -0.004))
        b("head", DARK, ball(0.026, 9, 6, 1.6, 0.75, 0.6).at(0.07 * x, 0.168, 0.148, ry=0.55 * x, rz=0.4 * x))
        b("head", "blade", ball(0.0205, 8, 6, 1.6, 0.7, 0.6).at(0.071 * x, 0.169, 0.156, ry=0.55 * x, rz=0.4 * x))
        for z, l, up in ((0.335, 0.055, 0), (0.29, 0.032, 0), (0.24, 0.036, 0), (0.315, 0.045, 1), (0.265, 0.028, 1)):
            w = (0.036 + 0.075 * (0.34 - z)) * x
            b("head", BONE, horn([(w, 0.072 if not up else 0.028, z), (w * 1.05, (0.072 - l) if not up else 0.028 + l, z + 0.004)], 0.0095, 5))
        for i in range(4):
            b("head", FUR if i % 2 else PALE, tuft((0.1 * x, 0.1 - 0.035 * i, 0.03 - 0.02 * i), (0.75 * x, -0.45, -0.35), 0.17, 0.045, (0, -0.03, -0.02)))
    b("coat", CLOTH, lathe([(0.2, -0.16), (0.215, -0.1), (0.185, 0.0), (0.155, 0.04)], 14, kz=0.88))
    for i in range(10):  # the rags left of his trousers
        a = 2 * PI * i / 10
        b("coat", CLOTH, sheet(lambda u, v, a=a, i=i: (math.sin(a + (u - 0.5) * 0.6 * (1 - 0.7 * v)) * (0.205 + 0.03 * v), -0.12 - (0.16 + 0.05 * (i % 3)) * v, math.cos(a + (u - 0.5) * 0.6 * (1 - 0.7 * v)) * (0.205 + 0.03 * v) * 0.9), 2, 3, 0.012))
    for x, k in SIDES:
        b(k + "Arm", FUR, melt([(ball(0.13, 11, 8).at(0.015 * x, -0.01, 0), FUR), (tube([(0, -0.03, 0), (0.008 * x, -0.15, 0.012), (0, -0.31, 0)], [0.105, 0.108, 0.074], 11), FUR)], 0.022, 340, 2, 0.004))
        for i in range(5):
            b(k + "Arm", FUR2 if i % 2 else FUR, tuft((0.06 * x, 0.04 - 0.06 * i, -0.055), (0.55 * x, -0.25, -0.85), 0.2 - 0.012 * i, 0.06, (0, -0.05, 0)), i == 1)
        b(k + "Fore", FUR, tube([(0, 0.04, 0), (0.006 * x, -0.06, 0), (0, -0.16, 0), (0, -0.26, 0)], [0.076, 0.098, 0.084, 0.07], 11))
        for i in range(4):
            b(k + "Fore", FUR2, tuft((0.02 * x, -0.03 - 0.055 * i, -0.065), (0.15 * x, -0.45, -0.9), 0.17, 0.05, (0, -0.04, 0)), i == 1)
        b(k + "Fore", FUR2, fist(x, 1.75))
        b(k + "Thigh", FUR, tube([(0, 0.04, 0), (0.012 * x, -0.07, 0.014), (0.012 * x, -0.2, 0.028), (0, -0.36, 0.012), (0, -0.46, 0)], [0.11, 0.148, 0.144, 0.095, 0.078], 12))
        for i in range(3):
            b(k + "Thigh", FUR2, tuft((0.09 * x, -0.08 - 0.09 * i, -0.07), (0.5 * x, -0.6, -0.7), 0.17, 0.052, (0, -0.03, 0)))
        b(k + "Shin", FUR, tube([(0, 0.03, 0.002), (0, -0.08, -0.022), (0, -0.22, -0.018), (0, -0.4, 0)], [0.08, 0.092, 0.064, 0.056], 11))
        for i in range(3):
            b(k + "Shin", FUR2, tuft((0.0, -0.03 - 0.08 * i, -0.08), (0.1 * x, -0.4, -1), 0.15, 0.046, (0, -0.04, 0)))
        b(k + "Shin", FUR2, tube([(0, -0.425, -0.066), (0, -0.42, -0.02), (0, -0.425, 0.06), (0, -0.44, 0.13)], [(0.04, 0.045), (0.066, 0.06), (0.074, 0.052), (0.06, 0.034)], 10).warp(lambda p: Vector((p.x, max(p.y, -0.478), p.z))))
        for q in (-1, 0, 1):
            b(k + "Shin", BONE, horn([(0.045 * q, -0.448, 0.12), (0.05 * q, -0.442, 0.16), (0.051 * q, -0.47, 0.185)], 0.017, 5))
    claws(h, m, 0.045, 0.13, BONE)
    claws(h, b, 0.075, 0.24, BONE)
    for put, w, l, n in ((m, 0.055, 0.5, 9), (b, 0.085, 0.72, 13)):  # a bushy tail
        spine = bez((0, -0.03, -0.13), (0, -0.05, -0.13 - l * 0.55), (0, -0.05 - l * 0.8, -0.13 - l * 0.62), 7)
        put("coat", FUR, tube(spine, [w * 0.55, w * 0.95, w * 1.3, w * 1.45, w * 1.4, w * 1.15, w * 0.8, w * 0.2], 10), True)
        for i in range(n):
            p = spine[1 + i % 6]
            a = i * 2.4
            put("coat", FUR2 if i % 2 else FUR, tuft(p + Vector((math.cos(a) * w * 0.7, math.sin(a) * w * 0.7, 0)), (math.cos(a) * 0.55, -0.55 + 0.3 * math.sin(a), -0.6), w * 2.6, w * 0.7, (0, -0.03, 0)))
    anchor(h, "m_spine", 0, 0.29, 0.168, 0.55)  # an amulet, over the beast's mane too
    anchor(h, "b_spine", 0, 0.27, 0.285, 0.75)
    m("spine", DARK, tube([(-0.1, 0.52, 0.03), (-0.045, 0.4, 0.15), (0, 0.33, 0.165), (0.045, 0.4, 0.15), (0.1, 0.52, 0.03)], 0.006, 4))
    return h


def parasite():
    h = Hero(56)
    JACKET, SHIRT, FLESH, MEAT, SKIN, HAIR, PANTS, SHOE, BONE = "#2b2d36", "#3d404c", "#b8454a", "#7d2430", "#dcb49c", "#1c1a20", "#24252d", "#d9d9de", "#e6d8cc"
    h.add("spine", SHIRT, chest([(0.13, 0.0), (0.133, 0.1), (0.16, 0.26), (0.182, 0.39), (0.16, 0.47), (0.085, 0.53)], breast=0.012))
    h.add("spine", SKIN, tube([(0, 0.45, -0.005), (0, 0.62, 0.0)], [0.062, 0.054], 10))
    for x in (-1, 1):
        h.add("spine", JACKET, jacket(x, 0.42, 0.236, -0.06, 0.03, thick=0.022, kz=0.8, hem=0.02))
        h.add("spine", BONE, tube([(x * math.sin(0.42) * r, y, math.cos(0.42) * r * 0.8 + 0.01) for r, y in ((0.17, 0.52), (0.236, 0.46), (0.244, 0.3), (0.215, -0.03))], 0.0055, 4))
        h.add("spine", BONE, tube([(0.045 * x, 0.5, 0.15), (0.055 * x, 0.4, 0.2), (0.05 * x, 0.3, 0.205)], 0.0065, 5))  # the hood's strings
        h.add("spine", SHIRT, box(0.09, 0.11, 0.02, 0.012).at(0.115 * x, 0.06, 0.165, ry=0.5 * x))
    h.add("spine", JACKET, melt([(tube([(-0.17, 0.5, 0.03), (-0.13, 0.55, -0.08), (0, 0.55, -0.15), (0.13, 0.55, -0.08), (0.17, 0.5, 0.03)], [0.035, 0.055, 0.075, 0.055, 0.035], 9), JACKET), (ball(0.12, 10, 8, 1.1, 0.8, 0.6).at(0, 0.44, -0.17), JACKET)], 0.02, 420, 2))  # the hood, down
    # veins of the thing climbing out of the right shoulder over the neck to the cheek
    for a, b, c, w in (((-0.2, 0.44, 0.12), (-0.12, 0.52, 0.1), (-0.055, 0.6, 0.055), 0.016), ((-0.23, 0.4, 0.05), (-0.15, 0.53, 0.02), (-0.06, 0.63, 0.0), 0.014), ((-0.18, 0.36, 0.17), (-0.1, 0.44, 0.17), (-0.05, 0.53, 0.09), 0.011)):
        h.add("spine", FLESH, tube(bez(a, b, c, 6), [w, w * 1.1, w, w * 0.9, w * 0.8, w * 0.6, w * 0.4], 6))
    h.add("head", SKIN, face(SKIN, 0.92, 0.85, 620))
    for a, b, c in (((-0.05, -0.02, 0.05), (-0.09, 0.05, 0.09), (-0.06, 0.1, 0.122)), ((-0.07, -0.02, 0.0), (-0.12, 0.06, 0.05), (-0.105, 0.14, 0.085)), ((-0.1, 0.1, 0.085), (-0.09, 0.17, 0.11), (-0.05, 0.21, 0.12))):
        h.add("head", FLESH, tube(bez(a, b, c, 5), [0.011, 0.011, 0.01, 0.008, 0.006, 0.003], 5))
    h.add("head", "#15131a", ball(0.026, 9, 7, 1.25, 0.8, 0.5).at(-0.049, 0.126, 0.119, ry=-0.3) + ball(0.02, 8, 6, 1.25, 0.6, 0.5).at(0.049, 0.126, 0.121, ry=0.3))
    h.add("head", "mask", ball(0.019, 9, 7, 1.1, 0.95, 0.6).at(-0.049, 0.126, 0.13, ry=-0.3))  # one eye is no longer his
    h.add("head", "#e9e4dc", ball(0.009, 7, 5, 1, 0.9, 0.6).at(0.047, 0.125, 0.13, ry=0.3))
    h.add("head", HAIR, melt([(ball(0.133, 14, 10, 0.98, 1.05, 1.06).at(0, 0.165, -0.02), HAIR)], 0.018, 300, 1).warp(lambda p: Vector((p.x, max(p.y, 0.175 - 0.15 * (p.z < 0.01)), p.z))))
    r = rng(41)
    for i in range(26):  # an uncombed mop, falling over the brow
        a = i * 2.4
        up = 0.12 + 0.88 * ((i * 0.618) % 1)
        d = Vector((math.sin(a) * math.sqrt(1 - up * up), up, math.cos(a) * math.sqrt(1 - up * up)))
        c = Vector((0, 0.17, -0.015)) + d * 0.118
        tip = c + d * 0.05 + Vector((d.x * 0.07, (-0.03 if d.z > 0.35 else -0.075) - 0.03 * r.random(), d.z * 0.05))
        h.add("head", HAIR, horn([c, c + d * 0.05 + Vector((0, 0.005, 0)), tip], 0.032, 5, 0.6), i % 9 == 0)
    h.add("coat", PANTS, lathe([(0.17, -0.15), (0.188, -0.09), (0.168, 0.0), (0.142, 0.03)], 14, kz=0.85))
    h.add("coat", JACKET, lathe([(0.2, -0.09), (0.212, -0.075), (0.208, -0.03), (0.19, 0.02)], 16, kz=0.82))
    trousers(h, PANTS, (0.084, 0.076, 0.058), 0.006)
    for x, k in SIDES:
        h.add(k + "Arm", JACKET, sleeve(0.074, 0.058, folds=0.006))
        h.add(k + "Shin", PANTS, tube([(0, 0.03, 0.002), (0, -0.12, -0.008), (0, -0.3, -0.004), (0, -0.37, 0)], [0.06, 0.06, 0.055, 0.062], 10))
        h.add(k + "Shin", SHOE, boot(0.96, 0.02, 0.05))
        h.add(k + "Shin", HAIR, box(0.055, 0.02, 0.05, 0.008).at(0, -0.392, 0.045, rx=0.3) + sole(0.97))
    h.add("lFore", JACKET, tube([(0, 0.02, 0), (0, -0.1, 0), (0, -0.21, 0)], [0.058, 0.055, 0.052], 10))
    h.add("lFore", SHIRT, cuff(0.054, 0.056, -0.19, -0.23, 0.003))
    h.add("lFore", SKIN, fist(1, 0.95) + tube([(0, -0.21, 0), (0, -0.27, 0)], [0.036, 0.031], 9))
    # The living arm: the sleeve burst at the elbow, cords of muscle, an eye, and three blades on it
    r = rng(7)
    for i in range(7):
        a = i * 0.9
        h.add("rArm", JACKET, horn([(math.sin(a) * 0.05, -0.24, math.cos(a) * 0.05), (math.sin(a) * 0.08, -0.31 - 0.02 * r.random(), math.cos(a) * 0.08), (math.sin(a) * 0.1, -0.35, math.cos(a) * 0.1)], 0.026, 4, 0.4), False)
    parts = [(tube([(0, 0.05, 0), (0, -0.08, 0.004), (0, -0.2, 0.0), (0, -0.33, 0.006)], [0.052, 0.082, 0.078, 0.062], 12), FLESH)]
    for i in range(6):
        a = i * 1.047
        parts.append((tube([(math.sin(a + t * 1.7) * (0.066 + 0.014 * math.sin(t * PI)), 0.04 - 0.38 * t, math.cos(a + t * 1.7) * (0.066 + 0.014 * math.sin(t * PI))) for t in [j / 6 for j in range(7)]], [0.014, 0.022, 0.026, 0.026, 0.024, 0.02, 0.012], 6), FLESH if i % 2 else MEAT))
    h.add("rFore", FLESH, melt(parts, 0.013, 900, 1, 0.01), True)
    h.add("rFore", MEAT, lathe([(0.03, -0.012), (0.046, -0.002), (0.04, 0.014), (0.026, 0.012)], 12).at(-0.02, -0.12, 0.085, rx=PI / 2 - 0.15, ry=-0.2))
    h.add("rFore", "#f3eadf", ball(0.034, 11, 8).at(-0.018, -0.12, 0.078))
    h.add("rFore", "mask", ball(0.0165, 8, 6, 1, 1, 0.5).at(-0.022, -0.12, 0.11))
    h.add("rFore", "#15131a", ball(0.007, 6, 5, 0.6, 1.6, 0.5).at(-0.024, -0.12, 0.119))
    big = [(0.075, -0.26), (0.095, -0.44), (0.12, -0.66), (0.1, -0.86), (0.045, -1.04), (0.035, -0.9), (0.02, -0.72), (-0.012, -0.64), (-0.004, -0.56), (-0.038, -0.5), (-0.028, -0.42), (-0.05, -0.33), (-0.03, -0.25)]
    h.add("rFore", BONE, blade(big, 0.034, 0.3), True)
    h.add("rFore", MEAT, tube([(0, -0.24, 0.03), (0, -0.4, 0.035), (0, -0.56, 0.052), (0, -0.7, 0.066)], [(0.03, 0.05), (0.024, 0.042), (0.021, 0.03), (0.008, 0.012)], 8))
    h.add("rFore", "blade", tube([(0, -0.28, 0.083), (0, -0.44, 0.102), (0, -0.66, 0.126), (0, -0.86, 0.106), (0, -1.02, 0.05)], [0.007, 0.008, 0.008, 0.007, 0.002], 5))
    for x, l, z in ((-1, 0.34, 0.03), (1, 0.28, -0.03)):  # the two lesser blades, each on a cord of its own
        cord = bez((0.045 * x, -0.2, z), (0.14 * x, -0.28, z - 0.02), (0.11 * x, -0.42, z + 0.02), 7)
        h.add("rFore", FLESH, tube(cord, [0.024, 0.024, 0.022, 0.02, 0.019, 0.018, 0.02, 0.022], 7), True)
        e = cord[-1]
        h.add("rFore", BONE, blade([(-0.018, 0.02), (0.03, -0.0), (0.05, -l * 0.5), (0.02, -l), (0.012, -l * 0.55), (-0.02, -l * 0.25)], 0.024, 0.3).at(e.x, e.y, e.z, rz=-0.12 * x), True)
        h.add("rFore", "blade", tube([(e.x, e.y - 0.02, e.z + 0.034), (e.x - 0.035 * x * 0.5, e.y - l * 0.5, e.z + 0.054), (e.x - 0.07 * x * 0.5, e.y - l * 0.92, e.z + 0.026)], [0.005, 0.006, 0.002], 4))
    # Unfold: four tendrils out of the small of the back, arched over the shoulders and round the sides
    for i, (x, up, out, fw) in enumerate(((-1, 1.02, 0.5, 0.42), (1, 1.1, 0.46, 0.36), (-1, 0.3, 0.86, 0.5), (1, 0.24, 0.9, 0.44))):
        pts = bez((0.07 * x, 0.26, -0.11), (x * out * 1.15, 0.35 + up * 0.75, -0.62), (x * out, 0.2 + up * 0.62, fw), 12)
        rad = [0.05, 0.056, 0.055, 0.052, 0.049, 0.046, 0.043, 0.04, 0.037, 0.034, 0.03, 0.026, 0.02]
        h.add("back", FLESH if i % 2 else MEAT, tube(pts, [q * (1.12 if j % 2 else 0.95) for j, q in enumerate(rad)], 9), False)
        h.add("back", "blade", tube([q + Vector((0, 0.045 - 0.0022 * j, 0.012)) for j, q in enumerate(pts)][1:], [0.009] * 9 + [0.007, 0.005, 0.003], 5))
        e, d = pts[-1], (pts[-1] - pts[-2]).normalized()
        n = Vector((0, 1, 0)).cross(d).normalized()
        h.add("back", BONE, horn([e - d * 0.03, e + d * 0.12 + n * 0.01, e + d * 0.24 - Vector((0, 0.04, 0)), e + d * 0.33 - Vector((0, 0.11, 0))], 0.042, 6, 0.5), False)
        for j in (3, 5, 7):
            q = pts[j]
            h.add("back", BONE, horn([q, q + Vector((0.03 * x, 0.07, -0.03)), q + Vector((0.035 * x, 0.12, -0.075))], 0.017, 5), False)
    anchor(h, "spine", 0, 0.3, 0.182, 0.55)
    return h


def arsonist():
    h = Hero()
    COAT, COAT2, TANK, DARK, METAL, RUBBER, BRASS = "#8a4a22", "#5d3218", "#d9a441", "#26231f", "#7b828e", "#33302c", "#c9a25a"
    h.add("spine", DARK, chest([(0.15, 0.0), (0.155, 0.1), (0.182, 0.26), (0.205, 0.39), (0.185, 0.47), (0.1, 0.54)], breast=0.02))
    h.add("spine", COAT, lathe([(0.176, -0.03), (0.186, 0.04), (0.208, 0.2), (0.232, 0.36), (0.216, 0.45), (0.15, 0.53)], 18, kz=0.8))
    h.add("spine", COAT2, box(0.075, 0.46, 0.02, 0.008).at(0.03, 0.23, 0.178, rx=-0.06))
    for i in range(4):
        h.add("spine", BRASS, box(0.052, 0.017, 0.012, 0.005).at(0.03, 0.08 + 0.1 * i, 0.176 + 0.011 * min(i, 2)))
    h.add("spine", COAT2, lathe([(0.17, 0.44), (0.2, 0.46), (0.175, 0.55), (0.155, 0.6), (0.145, 0.59), (0.15, 0.5)], 18, kz=0.88))  # a stand-up collar
    for x in (-1, 1):  # harness, and the two tanks on it
        h.add("spine", DARK, tube([(0.1 * x, 0.52, -0.09), (0.125 * x, 0.51, 0.05), (0.135 * x, 0.38, 0.178), (0.13 * x, 0.18, 0.175), (0.17 * x, 0.06, 0.06)], [(0.024, 0.009)] * 5, 5))
        h.add("spine", BRASS, box(0.05, 0.035, 0.014, 0.006).at(0.134 * x, 0.3, 0.19))
        h.add("spine", TANK, lathe([(0, -0.02), (0.06, 0.0), (0.086, 0.035), (0.088, 0.36), (0.066, 0.41), (0.03, 0.43), (0, 0.432)], 14).at(0.1 * x, 0.06, -0.25), True)
        for y in (0.13, 0.36):
            h.add("spine", DARK, lathe([(0.087, -0.014), (0.095, -0.01), (0.095, 0.01), (0.087, 0.014)], 14).at(0.1 * x, y, -0.25))
        h.add("spine", METAL, lathe([(0.018, 0), (0.018, 0.04), (0.036, 0.045), (0.036, 0.06), (0, 0.065)], 9).at(0.1 * x, 0.48, -0.25))
        h.add("spine", "blade", tube([(0.1 * x, 0.16, -0.341), (0.1 * x, 0.34, -0.341)], 0.007, 5))
    h.add("spine", METAL, tube([(-0.1, 0.51, -0.25), (-0.05, 0.55, -0.25), (0.05, 0.55, -0.25), (0.1, 0.51, -0.25)], 0.015, 7) + box(0.2, 0.26, 0.04, 0.012).at(0, 0.25, -0.17))
    h.add("spine", RUBBER, tube(bez((-0.1, 0.09, -0.27), (-0.34, -0.12, -0.22), (-0.25, -0.02, 0.1), 9), [0.021 + 0.004 * (i % 2) for i in range(10)], 8))  # the hose
    h.add("spine", DARK, lathe([(0.182, -0.035), (0.2, -0.02), (0.2, 0.025), (0.182, 0.04)], 18, kz=0.8))
    h.add("spine", COAT2, box(0.075, 0.1, 0.05, 0.014).at(0.15, -0.03, 0.1, ry=0.9) + box(0.075, 0.1, 0.05, 0.014).at(-0.15, -0.03, 0.1, ry=-0.9))
    h.add("coat", COAT, skirt(0.3, 2 * PI - 0.3, 0.19, 0.33, 0.02, -0.55, 20, 6, 0.018, 8, 0.02, 0.015))
    h.add("coat", COAT2, lathe([(0.205, -0.17), (0.215, -0.1), (0.19, 0.0), (0.165, 0.03)], 14, kz=0.86))
    # the hood of the coat and the gas mask in it
    hd, rim = hood(0.12, 0.163, 0.19, 0.075, -0.14, 2.35, 0.03, 0.02, 0.024)
    h.add("head", COAT, hd)
    h.add("head", COAT2, rim)
    h.add("head", RUBBER, melt([(ball(0.127, 12, 9, 0.95, 1.1, 0.98).at(0, 0.11, 0.0), RUBBER), (ball(0.07, 10, 8, 1.0, 0.95, 0.9).at(0, 0.05, 0.085), RUBBER), (tube([(0, -0.09, -0.02), (0, 0.03, -0.01)], [0.066, 0.064], 10), RUBBER)], 0.017, 520, 2))
    for x in (-1, 1):
        h.add("head", METAL, lathe([(0.032, 0), (0.05, 0.002), (0.052, 0.03), (0.042, 0.038), (0.036, 0.026)], 14).at(0.055 * x, 0.135, 0.098, rx=PI / 2, ry=0.28 * x))
        h.add("head", "mask", lathe([(0.038, 0.0), (0.03, 0.012), (0, 0.018)], 13).at(0.0615 * x, 0.135, 0.122, rx=PI / 2, ry=0.28 * x))
        h.add("head", METAL, lathe([(0.03, 0), (0.045, 0.003), (0.045, 0.045), (0.036, 0.052), (0, 0.05)], 12).at(0.05 * x, 0.022, 0.112, rx=PI / 2 + 0.35, ry=0.75 * x))
        for i in range(3):
            h.add("head", DARK, box(0.05, 0.006, 0.006).at(0.05 * x + 0.034 * x, 0.008 + 0.014 * i, 0.152, ry=0.75 * x))
    h.add("head", DARK, box(0.03, 0.022, 0.03, 0.007).at(0, 0.135, 0.13) + box(0.045, 0.05, 0.04, 0.012).at(0, 0.03, 0.145))
    for x, k in SIDES:
        h.add(k + "Arm", COAT, sleeve(0.09, 0.07, folds=0.006))
        h.add(k + "Arm", COAT2, sheet(lambda u, v, x=x: (math.sin((u - 0.5) * 4.4) * (0.094 + 0.024 * v) + 0.012 * x, 0.07 - 0.12 * v, math.cos((u - 0.5) * 4.4) * (0.094 + 0.024 * v) - 0.01), 10, 3, 0.018))
        h.add(k + "Arm", BRASS, ring(0.075, 0.009, 14, 5).at(0, -0.23, 0))
        h.add(k + "Fore", COAT, tube([(0, 0.03, 0), (0, -0.06, 0), (0, -0.16, 0)], [0.07, 0.068, 0.064], 11))
        h.add(k + "Fore", RUBBER, lathe([(0.044, -0.25), (0.06, -0.2), (0.078, -0.1), (0.084, -0.095), (0.084, -0.08), (0.07, -0.085)], 12) + fist(x, 1.1))  # long gauntlets
        h.add(k + "Fore", BRASS, ring(0.079, 0.008, 14, 5).at(0, -0.105, 0))
        h.add(k + "Shin", DARK, tube([(0, 0.03, 0.002), (0, -0.14, -0.008), (0, -0.28, -0.004)], [0.068, 0.068, 0.06], 10))
        h.add(k + "Shin", RUBBER, boot(1.1, 0.16, 0.09))
        h.add(k + "Shin", METAL, box(0.1, 0.05, 0.075, 0.018, top=(0.75, 0.8)).at(0, -0.428, 0.09))
        for y in (-0.24, -0.31):
            h.add(k + "Shin", COAT2, cuff(0.082, 0.08, y + 0.02, y - 0.02, 0.005))
        h.add(k + "Shin", DARK, sole(1.1))
    trousers(h, DARK, (0.096, 0.088, 0.066))
    anchor(h, "spine", 0, 0.08, 0.2, 0.55)
    put = lambda c, m, g=None: h.add("blade", c, m, g)
    put(METAL, tube([(0, 0.03, -0.24), (0, 0.03, 0.62)], [0.032, 0.03], 11), True)
    put(DARK, box(0.05, 0.1, 0.13, 0.014).at(0, 0.0, -0.02) + box(0.044, 0.12, 0.05, 0.014).at(0, -0.07, -0.0, rx=0.2) + box(0.046, 0.06, 0.16, 0.016).at(0, -0.01, 0.22) + box(0.05, 0.075, 0.12, 0.018).at(0, 0.02, -0.28))
    put(TANK, lathe([(0, 0), (0.04, 0.012), (0.046, 0.04), (0.046, 0.22), (0.03, 0.25), (0, 0.255)], 11).at(0, -0.075, 0.1, rx=PI / 2))
    put(DARK, ring(0.047, 0.007, 12, 5).at(0, -0.075, 0.17, rx=PI / 2) + ring(0.047, 0.007, 12, 5).at(0, -0.075, 0.28, rx=PI / 2))
    for z in (0.4, 0.45, 0.5):
        put(DARK, lathe([(0.03, -0.012), (0.046, -0.01), (0.046, 0.01), (0.03, 0.012)], 12).at(0, 0.03, z, rx=PI / 2))
    put(METAL, lathe([(0.03, 0), (0.048, 0.03), (0.058, 0.12), (0.078, 0.18), (0.07, 0.185), (0.05, 0.12), (0.024, 0.09)], 14).at(0, 0.03, 0.58, rx=PI / 2), True)
    put(BRASS, tube([(0.03, 0.03, 0.36), (0.06, 0.075, 0.42), (0.055, 0.1, 0.62), (0.03, 0.105, 0.76)], 0.009, 6))
    put("blade", horn([(0.03, 0.105, 0.75), (0.028, 0.11, 0.8), (0.02, 0.135, 0.86)], 0.02, 7) + lathe([(0, 0), (0.04, 0.004), (0.036, 0.012), (0, 0.014)], 12).at(0, 0.03, 0.69, rx=PI / 2))  # the pilot light, and the glow in the nozzle
    put(RUBBER, tube(bez((0, -0.0, -0.32), (-0.05, -0.1, -0.44), (-0.02, -0.22, -0.4), 5), 0.022, 8))
    return h


def bomber():
    h = Hero()
    VEST, VEST2, SHIRT, LEATHER, LEATHER2, SKIN, PANTS, DARK, STICK, BRASS = "#b3372c", "#7a231d", "#8c9fa8", "#6b4527", "#47301d", "#d8a27e", "#5a5648", "#25252c", "#c8402f", "#c9a25a"
    h.add("spine", SHIRT, chest([(0.165, 0.0), (0.178, 0.1), (0.19, 0.26), (0.198, 0.39), (0.178, 0.47), (0.095, 0.53)], breast=0.025))
    for x in (-1, 1):
        h.add("spine", VEST, jacket(x, 0.5, 0.25, -0.02, 0.018, thick=0.03, kz=0.86))
        for i in range(4):  # quilted
            y = 0.06 + 0.1 * i
            h.add("spine", VEST2, tube([(x * math.sin(a) * (0.242 + 0.004 * i), y, math.cos(a) * (0.242 + 0.004 * i) * 0.86 + 0.004) for a in [0.55 + 2.4 * j / 8 for j in range(9)]], 0.006, 4))
        h.add("spine", VEST2, tube([(x * math.sin(0.5) * r, y, math.cos(0.5) * r * 0.86 + 0.006) for r, y in ((0.18, 0.525), (0.25, 0.465), (0.258, 0.36), (0.24, 0.0))], 0.013, 6))
    h.add("spine", LEATHER2, tube([(0.2, 0.44, 0.02), (0.13, 0.36, 0.2), (-0.05, 0.16, 0.225), (-0.19, 0.04, 0.09)], [(0.032, 0.01)] * 4, 6))
    for i in range(5):  # sticks of dynamite on the bandolier
        t = i / 4
        p = Vector((0.135 - 0.25 * t, 0.36 - 0.24 * t, 0.205 + 0.032 * math.sin(PI * t)))
        d = Vector((0.55, 0.83, 0.05))
        h.add("spine", STICK, tube([p - d * 0.055, p + d * 0.06], 0.02, 9))
        h.add("spine", SHIRT, tube([p - d * 0.012, p + d * 0.014], 0.0215, 9))
        h.add("spine", DARK, tube([p + d * 0.06, p + d * 0.085 + Vector((0.006, 0, 0.004)), p + d * 0.1 + Vector((0.016, -0.004, 0.006))], 0.0045, 4))
    h.add("spine", LEATHER, lathe([(0.185, -0.03), (0.205, -0.015), (0.205, 0.035), (0.185, 0.05)], 18, kz=0.86))
    h.add("spine", BRASS, box(0.07, 0.055, 0.02, 0.01).at(0, 0.01, 0.178))
    # the pack: a leather sack of round bombs
    h.add("spine", LEATHER, melt([(ball(0.17, 12, 9, 1.05, 1.0, 0.72).at(0, 0.2, -0.27), LEATHER), (box(0.27, 0.22, 0.17, 0.05, 2).at(0, 0.12, -0.26), LEATHER)], 0.024, 460, 2), True)
    h.add("spine", LEATHER2, tube([(math.sin(a) * 0.155, 0.31, -0.27 + math.cos(a) * 0.11) for a in [2 * PI * i / 14 for i in range(15)]], 0.018, 6) + box(0.075, 0.12, 0.03, 0.01).at(0, 0.18, -0.4))
    for bx, by, bz, br in ((-0.075, 0.36, -0.25, 0.082), (0.08, 0.365, -0.28, 0.085), (0.0, 0.41, -0.3, 0.078)):
        h.add("spine", DARK, ball(br, 12, 9).at(bx, by, bz))
        h.add("spine", BRASS, lathe([(0.026, 0), (0.03, 0.004), (0.03, 0.026), (0, 0.028)], 9).at(bx, by + br - 0.006, bz))
        h.add("spine", SHIRT, tube([(bx, by + br + 0.018, bz), (bx + 0.012, by + br + 0.05, bz - 0.006), (bx + 0.04, by + br + 0.062, bz - 0.012)], 0.0065, 5))
    for x in (-1, 1):
        h.add("spine", LEATHER2, tube([(0.115 * x, 0.5, -0.14), (0.14 * x, 0.51, 0.02), (0.165 * x, 0.38, 0.185), (0.19 * x, 0.14, 0.1), (0.16 * x, 0.06, -0.14)], [(0.02, 0.008)] * 5, 5))
    h.add("coat", PANTS, lathe([(0.21, -0.18), (0.236, -0.1), (0.215, 0.0), (0.19, 0.04)], 16, kz=0.88))
    h.add("coat", LEATHER, box(0.09, 0.12, 0.055, 0.016).at(0.215, -0.08, 0.03, ry=1.35) + box(0.09, 0.12, 0.055, 0.016).at(-0.215, -0.08, 0.03, ry=-1.35))
    # head: a flier's cap with ear flaps, goggles pushed up, soot and a broad grin
    h.add("head", SKIN, face(SKIN, 1.12, 1.35, 640))
    h.add("head", DARK, tube([(-0.052, 0.052, 0.118), (0, 0.034, 0.135), (0.052, 0.052, 0.118)], [(0.006, 0.006), (0.013, 0.006), (0.006, 0.006)], 6))
    h.add("head", "#f3eee2", tube([(-0.04, 0.05, 0.126), (0, 0.037, 0.141), (0.04, 0.05, 0.126)], [(0.003, 0.004), (0.008, 0.004), (0.003, 0.004)], 5))
    h.add("head", LEATHER2, tube([(-0.075, 0.068, 0.105), (-0.03, 0.076, 0.141), (0, 0.07, 0.148), (0.03, 0.076, 0.141), (0.075, 0.068, 0.105)], [0.004, 0.017, 0.012, 0.017, 0.004], 7))  # a moustache
    eyes(h, y=0.128, z=0.12, w=0.95)
    h.add("head", LEATHER, melt([(ball(0.14, 14, 10, 1.0, 1.02, 1.05).at(0, 0.16, -0.022), LEATHER)], 0.018, 300, 1).warp(lambda p: Vector((p.x, max(p.y, 0.178 - 0.12 * (p.z < 0.03)), p.z))))
    for x in (-1, 1):
        h.add("head", LEATHER, sheet(lambda u, v, x=x: (x * (0.133 + 0.018 * v), 0.16 - 0.2 * v, -0.045 + (u - 0.5) * (0.115 - 0.05 * v) + 0.03 * v), 3, 4, 0.022))
        h.add("head", SHIRT, tube([(0.137 * x, 0.15, 0.024), (0.15 * x, 0.05, 0.035), (0.152 * x, -0.035, 0.01)], 0.013, 6))
        h.add("head", BRASS, lathe([(0.034, 0), (0.05, 0.003), (0.052, 0.034), (0.041, 0.042), (0.037, 0.028)], 14).at(0.054 * x, 0.226, 0.092, rx=PI / 2 - 0.5, ry=0.24 * x))
        h.add("head", "mask", lathe([(0.039, 0), (0.03, 0.012), (0, 0.017)], 13).at(0.06 * x, 0.238, 0.115, rx=PI / 2 - 0.5, ry=0.24 * x))
    h.add("head", LEATHER2, lathe([(0.142, 0.196), (0.149, 0.2), (0.149, 0.226), (0.142, 0.23)], 18, kz=1.05) + box(0.026, 0.016, 0.02, 0.004).at(0, 0.238, 0.122))
    for x, k in SIDES:
        h.add(k + "Arm", SHIRT, sleeve(0.086, 0.072, folds=0.007))
        h.add(k + "Arm", VEST, lathe([(0.106, -0.045), (0.112, -0.03), (0.1, 0.035), (0.055, 0.075), (0, 0.082)], 13).at(0.01 * x, 0.012, 0, rz=-0.3 * x))
        h.add(k + "Fore", SHIRT, tube([(0, 0.03, 0), (0, -0.05, 0), (0, -0.1, 0)], [0.072, 0.072, 0.06], 11))
        h.add(k + "Fore", SKIN, tube([(0, -0.08, 0), (0, -0.2, 0)], [0.054, 0.045], 10))
        h.add(k + "Fore", LEATHER, lathe([(0.05, -0.255), (0.062, -0.24), (0.068, -0.17), (0.06, -0.165)], 12) + fist(x, 1.2))
        h.add(k + "Shin", PANTS, tube([(0, 0.05, 0), (0, -0.04, 0.004), (0, -0.14, 0.004), (0, -0.2, 0)], [0.086, 0.104, 0.1, 0.076], 12))
        h.add(k + "Shin", LEATHER2, boot(1.14, 0.1, 0.086))
        h.add(k + "Shin", LEATHER, cuff(0.09, 0.09, -0.225, -0.275, 0.005))
        h.add(k + "Shin", DARK, sole(1.14))
    trousers(h, PANTS, (0.112, 0.108, 0.084), 0.008)
    anchor(h, "spine", 0, 0.3, 0.222, 0.5)
    # the bomb in his right hand ("alt", empty, once it is thrown)
    h.add("main", DARK, ball(0.115, 14, 10).at(0, -0.1, 0.02), True)
    h.add("main", STICK, lathe([(0.113, -0.012), (0.12, -0.009), (0.12, 0.009), (0.113, 0.012)], 16).at(0, -0.1, 0.02, rx=PI / 2))
    h.add("main", BRASS, lathe([(0.036, 0), (0.042, 0.004), (0.042, 0.032), (0, 0.034)], 10).at(0, -0.1, 0.13, rx=PI / 2))
    h.add("main", SHIRT, tube([(0, -0.1, 0.155), (0.008, -0.09, 0.19), (0.03, -0.07, 0.21)], 0.008, 5))
    h.add("main", "blade", ball(0.021, 7, 5).at(0.036, -0.064, 0.216) + horn([(0.036, -0.064, 0.216), (0.05, -0.04, 0.24), (0.052, -0.01, 0.25)], 0.013, 5))
    return h


HEROES = {"wanderer": wanderer, "archer": archer, "rogue": rogue, "spear": spear, "monk": monk, "marksman": marksman, "samurai": samurai, "mage": mage, "cyborg": cyborg, "wolf": wolf, "parasite": parasite, "arsonist": arsonist, "bomber": bomber}
