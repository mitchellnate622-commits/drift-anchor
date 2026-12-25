"""The enemies' bodies. Joints (part ids) and proportions follow src/world/models.js ENEMY_PIVOTS and the rigs in
src/render/actorShader.js: move a limb here and its pivot has to move there."""
from kit import *

DARK, STEEL = "#1c1a22", "#a3abc8"


def bez(a, b, c, n=5):  # a bent line of n + 1 points
    a, b, c = Vector(a), Vector(b), Vector(c)
    return [a * (1 - t) ** 2 + b * 2 * t * (1 - t) + c * t * t for t in [i / n for i in range(n + 1)]]


def gauntlet(x, y, z, k=1.0):  # a closed armoured fist
    m = box(0.13 * k, 0.12 * k, 0.12 * k, 0.03 * k).at(x, y, z)
    for i in range(4):
        m = m + box(0.03 * k, 0.05 * k, 0.07 * k, 0.012 * k).at(x + (i - 1.5) * 0.033 * k, y - 0.02 * k, z + 0.075 * k)
    return m


def plates(pts, radii, n=10, lip=0.012):  # overlapping bands of armour down a limb
    m = M([], [])
    for (a, b), (ra, rb) in zip(zip(pts[:-1], pts[1:]), zip(radii[:-1], radii[1:])):
        a, b = Vector(a), Vector(b)
        d = (b - a) * 0.16
        m = m + tube([a - d, a, b, b + d * 0.2], [ra + lip * 0.3, ra + lip, rb + lip, rb], n)
    return m


# ---- The Keep
def knight():
    k = Model()
    red, dark = "#8e2f3a", "#2b2730"
    for x in (-1, 1):
        leg, arm = (1 if x < 0 else 2), (3 if x > 0 else 4)
        k.add(STEEL, plates([(0.12 * x, 0.74, 0), (0.125 * x, 0.42, 0.015)], [0.1, 0.075]), leg)
        k.add(STEEL, ball(0.078, 9, 6, 1, 0.9, 1.1).at(0.125 * x, 0.4, 0.035), leg)
        k.add(STEEL, plates([(0.125 * x, 0.37, 0.01), (0.125 * x, 0.1, -0.005)], [0.07, 0.056]), leg)
        k.add(dark, lathe([(0.066, 0.34), (0.074, 0.36), (0.066, 0.38)], 10).at(0.125 * x, 0, 0.012), leg)
        k.add(STEEL, box(0.13, 0.1, 0.27, 0.035, top=(0.8, 0.7)).at(0.125 * x, 0.05, 0.045), leg)
        # Three-lame pauldron, arm, elbow cop, gauntlet
        for i, (r, dy) in enumerate([(0.17, 0), (0.155, -0.055), (0.14, -0.105)]):
            k.add(STEEL if i != 1 else "#8b93b2", lathe([(r, -0.05), (r * 1.03, -0.02), (r * 0.86, 0.075), (r * 0.45, 0.13), (0, 0.145)], 10).at(0.375 * x, 1.45 + dy, 0, rz=-0.42 * x), arm)
        k.add(dark, tube([(0.38 * x, 1.42, 0), (0.39 * x, 1.14, 0.0)], [0.066, 0.06], 8), arm)
        k.add(STEEL, ball(0.07, 9, 6).at(0.39 * x, 1.13, -0.01), arm)
        k.add(STEEL, plates([(0.39 * x, 1.1, 0.0), (0.4 * x, 0.92, 0.05)], [0.062, 0.05]), arm)
        k.add(STEEL, gauntlet(0.41 * x, 0.85, 0.07, 0.85), arm)
        k.add(red, sheet(lambda u, v, x=x: (x * (0.03 + 0.24 * u), 0.98 - 0.36 * v - 0.03 * math.sin(u * 9) * v, 0.22 - 0.09 * u + 0.04 * v), 3, 3, 0.015))  # tassets
    # A keeled breastplate over mail, a surcoat hanging from the belt
    k.add(STEEL, lathe([(0.2, 0.94), (0.235, 1.0), (0.29, 1.2), (0.3, 1.36), (0.22, 1.49), (0.12, 1.53)], 14, kz=0.7).warp(lambda p: Vector((p.x, p.y, p.z + (0.035 * max(0, 1 - abs(p.x) / 0.09) if p.z > 0.1 else 0)))))
    k.add(dark, lathe([(0.23, 0.78), (0.245, 0.96), (0.2, 1.0)], 12, kz=0.75))
    k.add("#6b4a2e", lathe([(0.238, 0.93), (0.252, 0.95), (0.238, 0.985)], 14, kz=0.75))
    k.add("#d0a548", box(0.07, 0.06, 0.03, 0.01).at(0, 0.957, 0.19))
    k.add(red, sheet(lambda u, v: ((u - 0.5) * (0.26 + 0.05 * v), 1.4 - 0.95 * v - (0.05 * abs(math.sin(u * 7.5)) if v > 0.9 else 0), 0.245 - 0.1 * abs(u - 0.5) - 0.07 * max(0, v - 0.45) + 0.045 * math.sin(v * 3)), 6, 8, 0.012))
    k.add("#d0a548", (box(0.035, 0.2, 0.012) + box(0.13, 0.035, 0.012)).at(0, 1.27, 0.258))
    k.add(red, sheet(lambda u, v: ((u - 0.5) * (0.42 + 0.2 * v), 1.46 - 1.0 * v - 0.07 * abs(math.sin(u * 11 + 1)) * (v > 0.95), -0.2 - 0.14 * v + 0.03 * math.sin(u * 14) * v), 8, 6, 0.015))  # cape
    # A great helm: brow, breaths, a red plume
    k.add(STEEL, lathe([(0.13, 1.5), (0.165, 1.55), (0.172, 1.74), (0.16, 1.85), (0.1, 1.95), (0, 1.99)], 12, kz=1.05))
    k.add("#d0a548", box(0.035, 0.36, 0.02, 0.006).at(0, 1.71, 0.182) + box(0.3, 0.032, 0.05, 0.01).at(0, 1.765, 0.155))
    k.add(dark, box(0.115, 0.024, 0.03).at(-0.075, 1.735, 0.168) + box(0.115, 0.024, 0.03).at(0.075, 1.735, 0.168))
    for i in range(3):
        for x in (-1, 1):
            k.add(dark, box(0.012, 0.05, 0.02).at(x * (0.045 + 0.03 * i), 1.62, 0.172 - 0.008 * i))
    k.add(red, sheet(lambda u, v: (0.012 * math.sin(u * 9), 1.96 + 0.17 * math.sin(math.pi * min(1, u * 0.9 + 0.15)) * v - 0.24 * max(0, u - 0.45), 0.12 - 0.42 * u), 8, 2, 0.055))
    # Sword (5): fullered blade, crossguard, pommel; turned up as it was
    s = blade([(-0.03, -0.04), (0.72, -0.032), (0.86, 0), (0.72, 0.032), (-0.03, 0.04)], 0.026, 0.45)
    grip = tube([(0, 0, -0.2), (0, 0, -0.03)], 0.018, 6)
    for col, m in (("#d5dcec", s), (dark, grip), ("#d0a548", box(0.035, 0.24, 0.04, 0.012).at(0, 0, -0.035) + ball(0.032, 8, 5).at(0, 0, -0.215))):
        k.add(col, m.at(0.41, 0.86, 0.17, rx=-1.05), 5)
    # A heater shield (4), bossed and rimmed
    face = lambda e, dz: sheet(lambda u, v: ((u - 0.5) * 0.56 * e * (1 if v < 0.45 else 1 - 0.95 * ((v - 0.45) / 0.55) ** 1.7), (0.36 - 0.78 * v) * e, dz + 0.09 * (1 - (2 * u - 1) ** 2)), 8, 8, 0.025)
    for col, m in ((STEEL, face(1.07, 0)), (red, face(0.94, 0.022)), ("#d0a548", lathe([(0.075, 0), (0.06, 0.03), (0, 0.055)], 10).at(0, 0.03, 0.125, rx=PI / 2)), ("#d0a548", box(0.035, 0.5, 0.02, 0.005).at(0, -0.0, 0.112))):
        k.add(col, m.at(-0.5, 1.05, 0.1, ry=-0.35), 4)
    return k


def hollow_regent():
    k = Model()
    steel, light, gold, cape, dark, ember = "#686f92", "#8a92b8", "#d0a548", "#5a2742", "#141218", "#ff8a3d"
    for x in (-1, 1):
        leg, arm = (1 if x < 0 else 2), (3 if x < 0 else 4)
        k.add(steel, plates([(0.15 * x, 0.92, 0), (0.155 * x, 0.72, 0.02), (0.155 * x, 0.54, 0.03)], [0.2, 0.185, 0.15], 12, 0.018), leg)
        k.add(light, lathe([(0.15, -0.09), (0.165, -0.02), (0.13, 0.08), (0.05, 0.13), (0, 0.135)], 10, kz=1.1).at(0.155 * x, 0.5, 0.05, rx=0.55), leg)  # knee cop with a spike
        k.add(gold, horn([(0.155 * x, 0.52, 0.17), (0.16 * x, 0.55, 0.25), (0.165 * x, 0.62, 0.3)], 0.035, 5), leg)
        k.add(steel, plates([(0.155 * x, 0.44, 0.0), (0.155 * x, 0.26, -0.015), (0.155 * x, 0.1, 0.0)], [0.15, 0.165, 0.12], 12, 0.016), leg)
        k.add(gold, ring(0.135, 0.018, 12, 5).at(0.155 * x, 0.43, 0.0), leg)
        for i in range(3):  # a pointed sabaton in lames
            k.add(steel, box(0.21 - 0.045 * i, 0.12 - 0.028 * i, 0.16, 0.03, top=(0.75, 0.8)).at(0.155 * x, 0.06 - 0.012 * i, 0.0 + 0.11 * i), leg)
        # Shoulders: three lames, a gold rim, a horn sweeping up
        for i, r in enumerate([0.27, 0.245, 0.215]):
            k.add([steel, light, steel][i], lathe([(r, -0.07), (r * 1.04, -0.03), (r * 0.9, 0.1), (r * 0.5, 0.18), (0, 0.2)], 12).at(0.44 * x, 1.53 - 0.085 * i, 0, rz=-0.38 * x))
        k.add(gold, ring(0.272, 0.018, 14, 5).at(0.4 * x, 1.46, 0, rz=-0.38 * x))
        k.add(gold, horn([(0.5 * x, 1.66, -0.02), (0.6 * x, 1.78, -0.05), (0.64 * x, 1.95, -0.04), (0.6 * x, 2.1, 0.0)], 0.06, 7))
        k.add(gold, horn([(0.36 * x, 1.72, -0.06), (0.42 * x, 1.82, -0.1), (0.43 * x, 1.93, -0.1)], 0.042, 6))
        k.add(steel, plates([(0.45 * x, 1.34, 0.02), (0.455 * x, 1.17, 0.02), (0.46 * x, 1.02, 0.03)], [0.115, 0.115, 0.1], 10, 0.014), arm)
        k.add(light, ball(0.115, 10, 6).at(0.46 * x, 1.0, 0.03), arm)
        k.add(gold, horn([(0.47 * x, 1.0, -0.06), (0.49 * x, 1.0, -0.15), (0.5 * x, 1.05, -0.22)], 0.04, 5), arm)
        k.add(steel, plates([(0.46 * x, 0.97, 0.05), (0.45 * x, 0.78, 0.19)], [0.105, 0.125], 10, 0.016), arm)
        k.add(gold, ring(0.125, 0.014, 12, 5).at(0.45 * x, 0.77, 0.2, rx=0.65), arm)
        k.add(steel, gauntlet(0.45 * x, 0.7, 0.25, 1.35), arm)
        for i in range(3):
            k.add(gold, horn([(x * (0.42 + 0.035 * i), 0.76, 0.33), (x * (0.42 + 0.035 * i), 0.77, 0.38), (x * (0.42 + 0.035 * i), 0.74, 0.42)], 0.016, 4), arm)
        k.add(ember, ball(0.034, 8, 5, 1.5, 0.7, 0.6).at(0.07 * x, 1.955, 0.198, rz=0.3 * x), 0, True)
        # The cape: two heavy folds torn at the hem
        k.add(cape, sheet(lambda u, v, x=x: (x * (0.02 + (0.46 + 0.3 * v) * u), 1.68 - 1.62 * v + (0.17 * abs(math.sin(u * 8.3 + x)) * (v > 0.93)) + 0.05 * u, -0.27 - 0.3 * v * (1 - 0.35 * u) + 0.05 * math.sin(u * 13 + 2 * v) * (0.3 + v)), 9, 9, 0.025))
        k.add(steel, sheet(lambda u, v, x=x: (x * (0.05 + 0.33 * u), 1.04 - 0.4 * v * (1 - 0.35 * u), 0.33 - 0.25 * u * u + 0.05 * v), 4, 4, 0.03))  # tassets
        k.add(gold, tube([(x * (0.05 + 0.33 * u), 1.04 - 0.4 * (1 - 0.35 * u), 0.385 - 0.25 * u * u) for u in (0, 0.25, 0.5, 0.75, 1)], 0.014, 5))
        for i in range(3):  # ribs of light in the breastplate
            k.add(ember, box(0.1 - 0.018 * i, 0.016, 0.03).at(0.1 * x, 1.52 - 0.09 * i, 0.31 - 0.012 * i, rz=0.4 * x), 0, True)
    k.add(steel, lathe([(0.3, 1.08), (0.33, 1.13), (0.41, 1.36), (0.43, 1.55), (0.33, 1.7), (0.18, 1.76)], 16, kz=0.76).warp(lambda p: Vector((p.x, p.y, p.z + (0.06 * max(0, 1 - abs(p.x) / 0.12) if p.z > 0.12 else 0)))))
    k.add(dark, lathe([(0.35, 0.74), (0.36, 0.98), (0.29, 1.1)], 14, kz=0.8))
    k.add(gold, lathe([(0.33, 1.05), (0.355, 1.08), (0.355, 1.12), (0.33, 1.15)], 16, kz=0.8))
    k.add(gold, lathe([(0.075, 0), (0.07, 0.03), (0.03, 0.05), (0, 0.052)], 8).at(0, 1.1, 0.27, rx=PI / 2))
    k.add(ember, box(0.03, 0.4, 0.04, 0.01).at(0, 1.4, 0.355), 0, True)
    k.add(gold, box(0.02, 0.44, 0.03, 0.006).at(-0.035, 1.4, 0.35) + box(0.02, 0.44, 0.03, 0.006).at(0.035, 1.4, 0.35))
    # An empty helm: a black slit with embers behind it, a tall crown of blades
    k.add(steel, lathe([(0.25, 1.7), (0.2, 1.78), (0.15, 1.82)], 12, kz=0.9))
    beak = lambda p: Vector((p.x, p.y, p.z + (0.075 * max(0, 1 - abs(p.x) / 0.13) * min(1, max(0, (1.94 - p.y) / 0.1)) if p.z > 0.05 else 0)))
    k.add(steel, lathe([(0.12, 1.76), (0.165, 1.8), (0.185, 1.88), (0.19, 1.92)], 18, kz=1.05).warp(beak))
    k.add(dark, lathe([(0.172, 1.9), (0.172, 2.02)], 18, kz=1.05))
    k.add(steel, lathe([(0.172, 1.985), (0.2, 1.99), (0.198, 2.07), (0.12, 2.17), (0, 2.2)], 18, kz=1.05))
    k.add(steel, lathe([(0.194, 1.88), (0.194, 2.02)], 12, a0=0.95, arc=2 * PI - 1.9, kz=1.05))
    for i in range(3):
        for x in (-1, 1):
            k.add(dark, box(0.012, 0.045, 0.02).at(x * (0.05 + 0.03 * i), 1.85 - 0.006 * i, 0.222 - 0.02 * i, ry=0.5 * x))
    k.add(gold, lathe([(0.19, 2.04), (0.212, 2.06), (0.215, 2.11), (0.198, 2.13)], 14))
    for i in range(7):
        a = 2 * PI * i / 7
        h = 0.3 if i == 0 else 0.2 + 0.04 * (i % 2)
        k.add(gold, box(0.06, h, 0.02, 0.006, top=(0.08, 0.6)).at(math.sin(a) * 0.205, 2.12 + h / 2, math.cos(a) * 0.205, rx=0).warp(lambda p, a=a: Vector((math.cos(a) * (p.x - math.sin(a) * 0.205) + math.sin(a) * 0.205 + math.sin(a) * (p.z - math.cos(a) * 0.205), p.y, -math.sin(a) * (p.x - math.sin(a) * 0.205) + math.cos(a) * 0.205 + math.cos(a) * (p.z - math.cos(a) * 0.205)))))
    k.add(ember, rock(0.032, 1, 0, 1).at(0, 2.09, 0.215), 0, True)
    # The greatsword (5), point down: fuller, runes, a winged guard
    sword = blade([(0.055, 1.08), (0.075, 0.98), (0.05, 0.86), (0.052, 0.2), (0, 0.0), (-0.052, 0.2), (-0.05, 0.86), (-0.075, 0.98), (-0.055, 1.08)], 0.045, 0.5).at(ry=PI / 2)
    k.add("#a9b0cc", sword.at(0, 0, 0.42), 5)
    for i in range(5):
        k.add(ember, box(0.018, 0.05, 0.052, 0.004).at(0, 0.9 - 0.13 * i, 0.42), 5, True)
    for x in (-1, 1):
        k.add(gold, tube([(0, 1.1, 0.42), (0.12 * x, 1.12, 0.42), (0.21 * x, 1.09, 0.42), (0.27 * x, 1.02, 0.42)], [0.04, 0.034, 0.03, 0.008], 6), 5)
    k.add(dark, tube([(0, 1.1, 0.42), (0, 1.33, 0.42)], [0.03, 0.026], 7), 5)
    k.add(gold, rock(0.055, 2, 0, 1).at(0, 1.38, 0.42), 5)
    return k


# ---- The Neon Sprawl
def zero_day():
    k = Model()
    chrome, plate, dark, bone, wire, pink, cyan = "#a4adc0", "#5c6594", "#1c1c2a", "#e8e6ee", "#7a2a4a", "#ff2f6e", "#38ecff"
    for x in (-1, 1):
        leg, arm = (1 if x < 0 else 2), (3 if x > 0 else 4)
        k.add(dark, tube([(0.13 * x, 0.84, 0), (0.15 * x, 0.66, 0.02), (0.15 * x, 0.5, 0.05)], [0.085, 0.08, 0.055], 9), leg)
        k.add(plate, sheet(lambda u, v, x=x: (0.15 * x + math.sin((u - 0.5) * 3.2) * (0.125 - 0.04 * v), 0.84 - 0.32 * v, 0.02 + 0.03 * v + math.cos((u - 0.5) * 3.2) * (0.125 - 0.04 * v)), 6, 3, 0.022), leg)  # thigh plate
        k.add(chrome, lathe([(0.055, -0.045), (0.085, -0.03), (0.085, 0.03), (0.055, 0.045)], 10).at(0.15 * x, 0.48, 0.05, rz=PI / 2), leg)
        k.add(pink, lathe([(0.03, 0), (0.028, 0.012), (0, 0.014)], 8).at(0.15 * x + 0.045 * x, 0.48, 0.05, rz=-PI / 2 * x), leg, True)
        k.add(chrome, tube([(0.15 * x, 0.48, 0.05), (0.15 * x, 0.36, -0.04), (0.15 * x, 0.24, -0.09)], [(0.045, 0.06), (0.05, 0.065), (0.035, 0.05)], 8), leg)  # hocks bent back
        k.add(chrome, tube([(0.15 * x, 0.25, -0.09), (0.15 * x, 0.14, -0.03), (0.15 * x, 0.05, 0.02)], [(0.035, 0.05), (0.032, 0.04), (0.045, 0.04)], 8), leg)
        k.add(dark, tube([(0.12 * x, 0.46, 0.0), (0.12 * x, 0.3, -0.13), (0.13 * x, 0.12, -0.08)], 0.014, 5), leg)
        for dx in (-0.045, 0.045):  # two long toes
            k.add(dark, horn([(0.15 * x + dx * 0.5, 0.05, 0.0), (0.15 * x + dx, 0.055, 0.12), (0.15 * x + dx * 1.2, 0.02, 0.24)], 0.045, 6), leg)
        k.add(pink, box(0.012, 0.2, 0.02).at(0.15 * x + 0.108 * x, 0.68, 0.075, rx=-0.1), leg, True)
        # Shoulders: a cowl over a lit seam
        k.add(plate, lathe([(0.19, -0.08), (0.205, -0.03), (0.17, 0.08), (0.09, 0.14), (0, 0.15)], 12, kz=0.95).at(0.38 * x, 1.44, -0.01, rz=-0.5 * x), arm)
        k.add(pink, ring(0.19, 0.012, 14, 4).at(0.36 * x, 1.4, -0.01, rz=-0.5 * x), arm, True)
        k.add(chrome, horn([(0.44 * x, 1.54, -0.04), (0.55 * x, 1.63, -0.1), (0.6 * x, 1.76, -0.18)], 0.045, 5, 0.5), arm)
        for i in range(4):  # ribs round an open belly
            y = 1.22 - 0.065 * i
            k.add(chrome, tube([(0.03 * x, y + 0.02, -0.13), (0.15 * x, y + 0.01, -0.06), (0.16 * x - 0.012 * i * x, y - 0.015, 0.06), (0.06 * x, y - 0.035, 0.15)], [0.02, 0.018, 0.016, 0.006], 5))
        for i, (a, l) in enumerate([(0.32, 0.72), (0.68, 0.64), (1.05, 0.52), (1.42, 0.4)]):  # the fan behind its head
            s, c = math.sin(a) * x, math.cos(a)
            k.add(dark, tube([(s * 0.06, 1.6 + c * 0.05, -0.12), (s * l * 0.5, 1.6 + c * l * 0.5, -0.17), (s * l, 1.6 + c * l, -0.26)], [(0.022, 0.012), (0.03, 0.01), (0.006, 0.004)], 5))
            k.add(cyan if i % 2 else pink, ball(0.016, 6, 4).at(s * l, 1.6 + c * l, -0.26), 0, True)
    # The cannon arm (3)
    k.add(dark, tube([(0.41, 1.38, 0), (0.42, 1.18, 0.0)], [0.075, 0.07], 9), 3)
    k.add(plate, lathe([(0.075, 0.74), (0.135, 0.78), (0.15, 0.86), (0.15, 1.02), (0.12, 1.1), (0.08, 1.14)], 12).at(0.42), 3)
    k.add(dark, lathe([(0.153, 0.9), (0.162, 0.915), (0.162, 0.965), (0.153, 0.98)], 12).at(0.42), 3)
    for i in range(6):
        a = 2 * PI * i / 6
        k.add(chrome, box(0.03, 0.18, 0.02, 0.006).at(0.42 + math.sin(a) * 0.152, 0.94, math.cos(a) * 0.152, ry=a), 3)
    for i in range(3):
        a = i * 2.094
        c = (0.42 + math.sin(a) * 0.066, 0, math.cos(a) * 0.066)
        k.add(dark, lathe([(0.02, 0.46), (0.04, 0.45), (0.044, 0.5), (0.034, 0.52), (0.034, 0.78)], 8).at(*c), 3)
    k.add(pink, tube([(0.42, 0.5, 0), (0.42, 0.78, 0)], [0.03, 0.045], 8), 3, True)
    k.add(chrome, lathe([(0.115, 0.57), (0.122, 0.585), (0.115, 0.6)], 12).at(0.42), 3)
    k.add(wire, tube(bez((0.3, 1.35, -0.1), (0.52, 1.2, -0.24), (0.47, 0.98, -0.13)), 0.018, 5), 3)
    # The blade arm (4)
    k.add(dark, tube([(-0.41, 1.38, 0), (-0.42, 1.18, 0.0), (-0.42, 1.0, 0.03)], [0.07, 0.06, 0.055], 9), 4)
    k.add(chrome, tube([(-0.42, 1.12, 0.0), (-0.42, 0.98, 0.03), (-0.42, 0.82, 0.09)], [(0.06, 0.07), (0.085, 0.095), (0.055, 0.075)], 10), 4)
    k.add(plate, sheet(lambda u, v: (-0.5 - 0.02 * math.sin(u * 3.1), 1.1 - 0.34 * v + 0.05 * u, -0.12 + 0.3 * u), 4, 3, 0.03), 4)
    k.add(chrome, blade([(0.02, 0.9), (0.3, 0.92), (0.95, 0.9), (1.42, 0.76), (0.9, 0.755), (0.32, 0.745), (0.1, 0.7), (0.02, 0.76)], 0.05, 0.4).at(-0.42), 4)
    k.add(pink, tube([(-0.42, 0.7, 0.1), (-0.42, 0.738, 0.32), (-0.42, 0.748, 0.9), (-0.42, 0.757, 1.38)], [0.012, 0.014, 0.013, 0.005], 5), 4, True)
    k.add(dark, box(0.075, 0.24, 0.12, 0.02).at(-0.42, 0.83, 0.09), 4)
    # Chest, core, spine, hips
    k.add(plate, lathe([(0.17, 1.2), (0.24, 1.24), (0.32, 1.38), (0.31, 1.5), (0.19, 1.58), (0.09, 1.6)], 14, kz=0.72).warp(lambda p: Vector((p.x, p.y + (0.07 * abs(p.x) / 0.3 if p.y < 1.3 else 0), p.z))))
    k.add(chrome, sheet(lambda u, v: ((u - 0.5) * 0.36, 1.53 - 0.13 * v - 0.04 * abs(u - 0.5), 0.235 - 0.5 * (u - 0.5) ** 2 - 0.02 * v), 6, 2, 0.02))
    k.add(dark, lathe([(0.1, 0), (0.112, 0.02), (0.1, 0.045), (0.075, 0.04)], 12).at(0, 1.34, 0.205, rx=PI / 2))
    k.add(pink, ball(0.076, 10, 6).at(0, 1.34, 0.225), 0, True)
    for i in range(6):
        k.add(chrome, box(0.075, 0.045, 0.085, 0.014).at(0, 1.2 - 0.06 * i, -0.1 + 0.012 * abs(i - 3)))
    for x in (-0.055, 0.055):
        k.add(wire, tube(bez((x * 1.6, 1.24, -0.05), (x * 2.6, 1.05, 0.02), (x, 0.88, -0.03)), 0.017, 5))
    k.add(plate, lathe([(0.1, 0.74), (0.17, 0.77), (0.19, 0.84), (0.14, 0.92), (0.07, 0.94)], 12, kz=0.8))
    k.add(chrome, box(0.13, 0.17, 0.05, 0.02, bot=(0.4, 1)).at(0, 0.76, 0.13, rx=0.15))
    # The head: a cracked white mask, one round eye, one slit
    k.add(dark, tube([(0, 1.55, -0.02), (0, 1.66, 0.0)], [0.055, 0.05], 8))
    k.add(dark, ball(0.135, 12, 8, 0.95, 1.2, 1.08).at(0, 1.74, -0.01))
    k.add(bone, sheet(lambda u, v: (math.sin((u - 0.5) * 3) * 0.132 * math.sin(PI * (0.2 + 0.72 * v)) ** 0.55 * (1 - 0.42 * max(0, v - 0.5)), 1.89 - 0.31 * v, -0.005 + (0.02 + math.cos((u - 0.5) * 3) * 0.135) * math.sin(PI * (0.22 + 0.62 * v)) ** 0.4), 11, 9, 0.018))
    k.add(dark, box(0.1, 0.045, 0.04, 0.01).at(-0.055, 1.765, 0.13, rz=-0.22, ry=-0.35) + lathe([(0.036, 0), (0.036, 0.02), (0, 0.022)], 9).at(0.052, 1.755, 0.128, rx=PI / 2, ry=0) + box(0.075, 0.012, 0.03).at(0, 1.64, 0.14))
    k.add(pink, box(0.075, 0.018, 0.045, 0.004).at(-0.055, 1.765, 0.135, rz=-0.22, ry=-0.35) + ball(0.024, 8, 5).at(0.052, 1.755, 0.146), 0, True)
    crack = [(0.055, 1.73, 0.158), (0.07, 1.7, 0.15), (0.05, 1.67, 0.156), (0.066, 1.63, 0.14)]
    k.add(pink, tube(crack, 0.006, 4), 0, True)
    return k



def archer():
    k = Model()
    cloth, deep, leather, dark, wood, eye, bone = "#56633a", "#3d4a2a", "#6b4a2e", "#1e1a1c", "#8a6236", "#ffd27a", "#d8cdb0"
    k.add(deep, lathe([(0.33, 0.1), (0.3, 0.4), (0.22, 0.9), (0.18, 1.1)], 14, kz=0.85).warp(lambda p: Vector((p.x * (1 + 0.05 * math.sin(p.z * 30 + p.x * 20) * (p.y < 0.5)), p.y + (0.05 * math.sin(math.atan2(p.x, p.z) * 7) if p.y < 0.2 else 0), p.z))))
    for a0 in (0.35, 3.6):  # a ragged outer coat, open at the front
        k.add(cloth, sheet(lambda u, v, a0=a0: (lambda a, r: (math.sin(a) * r, 1.1 - 0.95 * v + 0.09 * abs(math.sin(u * 7)) * (v > 0.95), math.cos(a) * r * 0.85))(a0 + 2.35 * u, 0.215 + 0.17 * v + 0.012 * math.sin(u * 22)), 9, 5, 0.018))
    k.add(leather, lathe([(0.17, 1.0), (0.2, 1.06), (0.21, 1.25), (0.2, 1.42), (0.12, 1.5)], 12, kz=0.75))
    k.add(dark, lathe([(0.205, 1.02), (0.215, 1.045), (0.205, 1.08)], 12, kz=0.78))
    k.add("#b08d57", box(0.05, 0.05, 0.02, 0.008).at(0, 1.05, 0.168))
    k.add(dark, tube([(0.17, 1.44, 0.1), (0.02, 1.26, 0.165), (-0.15, 1.1, 0.12)], [(0.022, 0.01)] * 3, 4))
    k.add(dark, ball(0.12, 12, 8, 0.98, 1.2, 1).at(0, 1.645, 0.02))
    h, rim = hood(1.655, 0.165, 0.2, 0.135, -0.17, 2.3, 0.1, 0.035)
    k.add(cloth, h)
    k.add(deep, rim)
    k.add(cloth, lathe([(0.27, 1.38), (0.25, 1.46), (0.15, 1.54)], 12, kz=0.85))  # the cowl on his shoulders
    k.add(bone, sheet(lambda u, v: (math.sin((u - 0.5) * 2.5) * (0.122 - 0.05 * v), 1.645 - 0.125 * v, 0.022 + math.cos((u - 0.5) * 2.5) * (0.13 - 0.012 * v)), 8, 3, 0.014))  # a bone mask over nose and jaw
    k.add(dark, box(0.012, 0.05, 0.02).at(-0.03, 1.56, 0.135) + box(0.012, 0.055, 0.02).at(0, 1.558, 0.142) + box(0.012, 0.05, 0.02).at(0.03, 1.56, 0.135))
    for x in (-1, 1):
        k.add(eye, ball(0.023, 8, 5, 1.6, 0.75, 0.7).at(0.05 * x, 1.683, 0.128, rz=0.25 * x), 0, True)
        a = 1 if x < 0 else 2
        k.add(cloth, tube([(0.23 * x, 1.42, 0.0), (0.27 * x, 1.28, 0.03), (0.26 * x, 1.16, 0.09)], [0.075, 0.068, 0.058], 8), a)
        k.add(leather, tube([(0.265 * x, 1.18, 0.08), (0.26 * x, 1.0, 0.2)], [0.052, 0.042], 8), a)
        k.add(dark, box(0.07, 0.07, 0.08, 0.02).at(0.26 * x, 0.965, 0.23), a)
        k.add(leather, box(0.11, 0.1, 0.24, 0.035, top=(0.75, 0.6)).at(0.1 * x, 0.05, 0.12), 5 if x < 0 else 6)
        k.add(leather, tube([(0.1 * x, 0.32, 0.02), (0.1 * x, 0.08, 0.06)], [0.06, 0.05], 7), 5 if x < 0 else 6)
    k.add(leather, lathe([(0.06, 0), (0.07, 0.02), (0.075, 0.44), (0.08, 0.46), (0.06, 0.46)], 9).at(0.06, 1.14, -0.24, rz=0.35))  # quiver
    for i in range(4):
        a = i * 1.6
        q = Vector((0.06 - 0.17 + math.sin(a) * 0.03, 1.66 + 0.03 * (i % 2), -0.24 + math.cos(a) * 0.03))
        k.add(wood, tube([q + Vector((0.1, -0.26, 0)), q], 0.007, 4))
        k.add("#e6dcc8", (box(0.05, 0.09, 0.004) + box(0.004, 0.09, 0.05)).at(q.x + 0.012, q.y - 0.03, q.z, rz=0.35))
    pts = [(-0.32, 1.25 + math.sin(a) * 0.5, 0.08 + math.cos(a) * 0.4 - 0.0) for a in [i / 10 * PI - PI / 2 for i in range(11)]]  # a recurved bow (3)
    pts = [(x, y, z + (0.05 if i in (0, 10) else 0)) for i, (x, y, z) in enumerate(pts)]
    k.add(wood, tube(pts, [0.012, 0.018, 0.022, 0.026, 0.028, 0.03, 0.028, 0.026, 0.022, 0.018, 0.012], 6), 3)
    k.add(dark, tube([(-0.32, 1.17, 0.48), (-0.32, 1.33, 0.48)], 0.036, 6), 3)
    k.add(bone, ball(0.022, 6, 4).at(-0.32, 1.75, 0.12) + ball(0.022, 6, 4).at(-0.32, 0.75, 0.12), 3)
    k.add("#d8d2c0", tube([(-0.32, 0.75, 0.08), (-0.32, 1.0, 0.08), (-0.32, 1.25, 0.08), (-0.32, 1.5, 0.08), (-0.32, 1.75, 0.08)], 0.006, 4), 4)
    return k


def wing(x, base, span, drop, n=4, thick=0.012, lift=0.35, chord=0.42, k=3):
    """A bat's wing on the side x: finger bones from the wrist, skin hung between them. -> (bones, skin)"""
    b = Vector(base)
    wrist = b + Vector((span * 0.36 * x, span * lift, -0.03))
    tips = [wrist + Vector((span * 0.66 * x * math.cos(a), span * (lift * 0.75) * math.cos(a) - drop * math.sin(a) * 0.5, -chord * math.sin(a) * 1.15)) for a in [0.05 + 1.35 * i / (n - 1) for i in range(n)]] + [b + Vector((0.03 * x, -drop * 0.55, -chord * 0.55))]
    bones = tube([b, b + (wrist - b) * 0.5 + Vector((0, 0.03, 0)), wrist], [0.05 * span, 0.04 * span, 0.038 * span], 6)
    for t in tips[:-1]:
        bones = bones + tube([wrist, wrist + (t - wrist) * 0.5 + Vector((0, 0.05 * span, 0)), t], [0.03 * span, 0.022 * span, 0.005], 5)
    bones = bones + horn([wrist, wrist + Vector((0, 0.08 * span, 0.05 * span)), wrist + Vector((0.02 * x, 0.12 * span, 0.12 * span))], 0.03 * span, 5)
    skin = M([], [])
    for p, q in zip(tips[:-1], tips[1:]):
        def f(u, v, p=p, q=q):
            e = p + (q - p) * u
            o = wrist if q is not tips[-1] else wrist + (b - wrist) * u
            sag = math.sin(PI * u) * v
            return o + (e - o) * (v * (1 - 0.2 * math.sin(PI * u))) + Vector((0, -0.06 * span * sag, 0))
        skin = skin + sheet(f, k, k, thick)
    return bones, skin


def gargoyle():
    k = Model()
    stone, dim, dark, eye = "#828b80", "#5f675d", "#2b2a2e", "#ff9a3c"
    flesh = [(ball(0.27, 12, 9, 1.05, 0.9, 0.85).at(0, 1.55, 0.02), stone), (ball(0.2, 10, 8, 1, 1.1, 0.85).at(0, 1.26, -0.02), stone), (tube([(0, 1.66, 0.05), (0, 1.82, 0.14)], [0.13, 0.12], 9), stone),
             (ball(0.155, 12, 9, 1, 0.92, 1.1).at(0, 1.9, 0.17), stone), (tube([(0, 1.87, 0.26), (0, 1.84, 0.39)], [0.1, 0.07], 8), stone), (tube([(0, 1.78, 0.22), (0, 1.775, 0.35)], [0.075, 0.05], 8, 0.6), dim)]
    for x in (-1, 1):
        flesh += [(ball(0.12, 9, 7).at(0.27 * x, 1.6, 0.03), stone), (tube([(0.28 * x, 1.58, 0.04), (0.36 * x, 1.4, 0.1), (0.3 * x, 1.24, 0.24)], [0.075, 0.062, 0.05], 8), stone),
                  (tube([(0.12 * x, 1.2, 0.0), (0.2 * x, 1.08, 0.16), (0.17 * x, 0.92, 0.04)], [0.11, 0.09, 0.055], 8), stone), (tube([(0.05 * x, 1.985, 0.24), (0.12 * x, 1.98, 0.22)], 0.035, 6), dim), (ball(0.1, 8, 6).at(0.11 * x, 1.6, 0.2), stone)]
    k.add(stone, melt(flesh, 0.028, 1500, 3))
    for x in (-1, 1):
        k.add(dark, horn(bez((0.09 * x, 1.99, 0.12), (0.2 * x, 2.2, 0.08), (0.17 * x, 2.32, -0.12), 6), 0.05, 7))
        k.add(eye, ball(0.026, 7, 5, 1.4, 0.8, 0.8).at(0.072 * x, 1.93, 0.292, rz=0.35 * x), 0, True)
        k.add(stone, horn(bez((0.13 * x, 1.93, 0.12), (0.26 * x, 2.0, 0.08), (0.33 * x, 1.98, 0.0), 4), 0.055, 6, 0.4))
        k.add("#e8e0cc", horn([(0.04 * x, 1.8, 0.35), (0.045 * x, 1.76, 0.37), (0.045 * x, 1.73, 0.375)], 0.014, 5) + horn([(0.03 * x, 1.79, 0.36), (0.03 * x, 1.83, 0.375)], 0.01, 4))
        for i in range(3):
            k.add(dark, horn([(0.3 * x + (i - 1) * 0.03, 1.23, 0.26), (0.3 * x + (i - 1) * 0.036, 1.19, 0.33), (0.3 * x + (i - 1) * 0.036, 1.13, 0.35)], 0.017, 4) + horn([(0.17 * x + (i - 1) * 0.035, 0.92, 0.06), (0.17 * x + (i - 1) * 0.045, 0.86, 0.14), (0.17 * x + (i - 1) * 0.045, 0.79, 0.16)], 0.022, 4))
        b, s = wing(x, (0.2 * x, 1.66, -0.12), 1.05, 0.55)
        k.add(stone, b, 1 if x < 0 else 2)
        k.add(dim, s, 1 if x < 0 else 2)
    for i in range(5):
        k.add(dim, horn([(0, 1.78 - 0.11 * i, -0.1 - 0.05 * (i < 3)), (0, 1.8 - 0.11 * i, -0.24 - 0.02 * i)], 0.035, 4))
    tail = bez((0, 1.2, -0.12), (0, 0.85, -0.35), (0.12, 1.0, -0.72), 7)
    k.add(stone, tube(tail, [0.075, 0.065, 0.055, 0.045, 0.037, 0.03, 0.024, 0.018], 7))
    k.add(dark, blade([(0, 0), (0.08, 0.07), (0.2, 0.0), (0.08, -0.07)], 0.03).at(0.12, 1.0, -0.72, ry=PI - 0.4, rx=-0.3))
    return k


def bat():
    k = Model()
    fur, belly, skin, eye = "#6d5a7c", "#a894b4", "#b08fbc", "#ff5a5a"
    k.add(fur, melt([(ball(0.13, 10, 8, 1, 0.95, 1.25).at(0, 0.2, -0.02), fur), (ball(0.1, 10, 8).at(0, 0.245, 0.12), fur), (ball(0.09, 8, 6).at(0, 0.165, 0.04), belly), (tube([(0, 0.235, 0.18), (0, 0.225, 0.225)], [0.05, 0.035], 7), belly)], 0.016, 260, 2))
    for x in (-1, 1):
        ear = sheet(lambda u, v, x=x: (x * (0.065 + 0.05 * v) + (u - 0.5) * 0.09 * (1 - v ** 1.6), 0.31 + 0.15 * v, 0.09 - 0.03 * math.sin(PI * u)), 3, 3, 0.012)
        k.add(fur, ear)
        k.add(eye, ball(0.021, 7, 5).at(0.045 * x, 0.262, 0.205), 0, True)
        k.add("#f2ead8", horn([(0.018 * x, 0.205, 0.225), (0.018 * x, 0.17, 0.23)], 0.009, 4))
        k.add("#3a2c44", horn([(0.05 * x, 0.1, -0.05), (0.055 * x, 0.05, -0.02), (0.05 * x, 0.03, 0.02)], 0.014, 4))
        b, s = wing(x, (0.07 * x, 0.22, 0.02), 0.52, 0.16, 4, 0.008, 0.22, 0.24, 2)
        k.add(fur, b, 1 if x < 0 else 2)
        k.add(skin, s, 1 if x < 0 else 2)
    return k


# ---- The Hollow Deep
def burrower():
    k = Model()
    shell, plate, flesh, dark, glow = "#4a3a52", "#6a5470", "#94727a", "#1c1420", "#7fe6ff"
    k.add(flesh, melt([(ball(0.3, 12, 8, 1.05, 0.72, 1).at(0, 0.27, z), flesh) for z in (-0.52, -0.25, 0.02, 0.26)] + [(ball(0.24, 12, 8, 1, 0.8, 1).at(0, 0.29, 0.48), shell)], 0.04, 700, 3))
    for i, z in enumerate((-0.62, -0.38, -0.12, 0.14)):  # overlapping plates, each edge flared
        r = 0.35 + 0.035 * (i in (1, 2))
        k.add(plate if i % 2 else shell, sheet(lambda u, v, z=z, r=r: (math.sin((u - 0.5) * 3.3) * r * (1 - 0.12 * v), 0.25 + math.cos((u - 0.5) * 3.3) * r * 0.86 * (1 - 0.13 * v), z + 0.31 * v), 10, 3, 0.03))
        k.add(glow, horn([(0.0, 0.52 + 0.03 * (i in (1, 2)), z + 0.12), (0.03 * (-1) ** i, 0.68, z + 0.02), (0.05 * (-1) ** i, 0.86 - 0.06 * abs(i - 1), z - 0.12)], 0.06, 5), 0, True)
        for x in (-1, 1):
            k.add(glow, horn([(0.2 * x, 0.48, z + 0.14), (0.28 * x, 0.58, z + 0.06), (0.33 * x, 0.67, z - 0.02)], 0.036, 5), 0, True)
            k.add(dark, horn([(0.27 * x, 0.2, z + 0.16), (0.42 * x, 0.2, z + 0.22), (0.47 * x, 0.02, z + 0.26)], 0.034, 5))
    k.add(shell, sheet(lambda u, v: (math.sin((u - 0.5) * 2.9) * (0.27 - 0.07 * v), 0.28 + math.cos((u - 0.5) * 2.9) * (0.25 - 0.08 * v), 0.4 + 0.3 * v), 10, 4, 0.03))
    k.add("#120a14", ball(0.14, 10, 6, 1.1, 0.8, 0.5).at(0, 0.25, 0.68))
    for x in (-1, 1):
        jaw = bez((0.15 * x, 0.25, 0.62), (0.32 * x, 0.23, 0.86), (0.06 * x, 0.2, 1.02), 6)
        k.add(dark, tube(jaw, [(0.05, 0.075), (0.055, 0.075), (0.05, 0.065), (0.042, 0.055), (0.032, 0.042), (0.02, 0.028), (0.004, 0.006)], 7), 1 if x < 0 else 2)
        for i in (2, 3, 4):
            q = jaw[i]
            k.add("#e8dcc8", horn([q, q + Vector((-0.07 * x, 0, 0.0))], 0.018, 4), 1 if x < 0 else 2)
        for a, b in ((0.1, 0.42), (0.17, 0.36)):
            k.add(glow, ball(0.026, 7, 5).at(a * x, b, 0.66), 0, True)
    return k


def shardling():
    k = Model(24)
    stone, crystal, deep, dark = "#4c4860", "#6fd6ff", "#9d7bff", "#1c1a26"
    gem = lambda r, h, n=5, t=0.25: lathe([(r * 0.7, 0), (r, h * 0.2), (r * 0.85, h * (1 - t)), (0, h)], n)
    k.add(stone, melt([(rock(0.29, 3, 0.3, 2, 1, 1.05, 0.9).at(0, 0.6), stone), (rock(0.2, 5, 0.25, 2).at(0, 0.97, 0.05), stone), (rock(0.15, 6, 0.3, 2).at(-0.29, 0.72, 0.0), stone), (rock(0.15, 7, 0.3, 2).at(0.29, 0.74, 0.0), stone)], 0.03, 520, 1))
    for x, y, z, h, rx, rz, c in ((-0.15, 0.78, -0.2, 0.46, -0.6, 0.45, deep), (0.12, 0.8, -0.22, 0.56, -0.5, -0.3, crystal), (0.0, 0.62, -0.25, 0.38, -1.1, 0.0, deep), (0.03, 1.08, -0.04, 0.34, -0.35, 0.12, crystal), (-0.08, 1.05, -0.02, 0.24, -0.3, 0.5, deep), (0.11, 1.03, 0, 0.2, -0.2, -0.55, deep), (-0.33, 0.8, -0.03, 0.24, -0.2, 0.7, crystal)):
        k.add(c, gem(0.07 if h > 0.3 else 0.05, h).at(x, y, z, rx, 0, rz), 0, True)
    k.add(crystal, gem(0.085, 0.17, 6, 0.5).at(0, 0.6, 0.24, rx=PI / 2), 0, True)  # the heart
    k.add(dark, box(0.26, 0.07, 0.06, 0.02).at(0, 1.0, 0.2))
    for x in (-1, 1):
        k.add(crystal, box(0.075, 0.03, 0.04, 0.01).at(0.065 * x, 1.0, 0.225, rz=0.3 * x), 0, True)
        k.add(stone, tube([(0.13 * x, 0.42, 0.02), (0.19 * x, 0.25, 0.06), (0.17 * x, 0.07, 0.0)], [0.08, 0.062, 0.07], 6))
        k.add(dark, box(0.13, 0.08, 0.2, 0.03).at(0.17 * x, 0.04, 0.04))
    k.add(stone, tube([(-0.31, 0.7, 0.0), (-0.4, 0.5, 0.05), (-0.36, 0.33, 0.12)], [0.07, 0.06, 0.075], 6))
    k.add(stone, tube([(0.32, 0.76, 0.0), (0.38, 0.58, 0.04), (0.36, 0.42, 0.08)], [0.075, 0.065, 0.075], 6), 1)
    for i in range(3):
        k.add(crystal, gem(0.04, 0.24, 4).at(0.36 + (i - 1) * 0.055, 0.42, 0.08, rx=2.5 + 0.1 * i, rz=(i - 1) * 0.3), 1, True)
    return k


def deep_maw():
    k = Model()
    hide, dim, gum, tooth, throat, glow = "#6a4a5e", "#54394c", "#a03648", "#f2ead8", "#1a0508", "#7fe6ff"
    k.add(hide, melt([(ball(0.74, 18, 12, 1, 0.95, 1).at(0, 0.82, -0.12), hide), (ring(0.62, 0.24, 20, 10).at(0, 0.82, 0.5, rx=PI / 2), hide)] + [(ball(0.2, 8, 6, 1, 0.8, 1.6).at(math.sin(a) * 0.72, 0.82 + math.cos(a) * 0.7, 0.05), dim) for a in [i * PI / 4 + 0.39 for i in range(8)]], 0.07, 1300, 4))
    k.add(gum, ring(0.55, 0.13, 24, 8).at(0, 0.82, 0.7, rx=PI / 2))
    k.add("#7a2436", ring(0.42, 0.11, 20, 7).at(0, 0.82, 0.55, rx=PI / 2))
    k.add(throat, lathe([(0.5, 0), (0.36, -0.12), (0, -0.2)], 18).at(0, 0.82, 0.62, rx=PI / 2) + lathe([(0, -0.02), (0.44, 0)], 18).at(0, 0.82, 0.52, rx=PI / 2))
    for n, R, z, L, r, inn in ((12, 0.55, 0.78, 0.36, 0.062, 0.2), (9, 0.42, 0.62, 0.24, 0.045, 0.2)):
        for i in range(n):
            a = 2 * PI * (i + 0.5 * (n == 9)) / n
            L2 = L * (1 + 0.22 * math.sin(i * 2.4))
            s, c = math.sin(a), math.cos(a)
            k.add(tooth, horn([(s * R, 0.82 + c * R, z), (s * (R - 0.02), 0.82 + c * (R - 0.02), z + L2 * 0.55), (s * (R - inn), 0.82 + c * (R - inn), z + L2)], r, 6))
    for x in (-1, 1):
        for i, (px, py, pz, r) in enumerate(((0.36, 1.45, 0.42, 0.115), (0.56, 1.24, 0.46, 0.08), (0.17, 1.56, 0.4, 0.07))):
            k.add(dim, lathe([(r * 1.45, -r * 0.6), (r * 1.3, r * 0.1), (r * 0.9, r * 0.35)], 9).at(px * x, py, pz, rx=0.75, rz=-0.5 * x))
            k.add(glow, ball(r, 9, 6).at(px * x, py + r * 0.25, pz + r * 0.25), 0, True)
        k.add(dim, horn(bez((0.68 * x, 0.6, 0.3), (1.05 * x, 0.55, 0.55), (0.95 * x, 0.42, 0.98), 6), 0.13, 7))
        k.add(tooth, horn(bez((0.9 * x, 0.5, 0.72), (0.96 * x, 0.42, 0.92), (0.88 * x, 0.36, 1.06), 4), 0.05, 6))
    for i, (x, z, h) in enumerate(((0, 0.12, 0.6), (-0.24, -0.1, 0.48), (0.24, -0.1, 0.48), (0, -0.32, 0.52), (-0.38, -0.36, 0.34), (0.38, -0.36, 0.34))):
        y = 0.82 + 0.68 * math.sqrt(max(0.05, 1 - (x / 0.78) ** 2 - ((z + 0.12) / 0.8) ** 2))
        k.add(glow, lathe([(0.09, -0.06), (0.105, h * 0.2), (0.075, h * 0.7), (0, h)], 5).at(x, y, z, rx=-0.45, rz=-x * 1.3), 0, True)
    return k


def maw_segment():  # one ring of its body (game/worm.js): radius 1, along z
    k = Model()
    hide, dim, glow = "#6a4a5e", "#54394c", "#7fe6ff"
    k.add(hide, lathe([(0, -0.92), (0.5, -0.82), (0.86, -0.5), (0.98, -0.1), (1.0, 0.14), (0.9, 0.42), (0.6, 0.74), (0, 0.9)], 16).at(rx=PI / 2))
    k.add(dim, lathe([(0.9, -0.2), (1.05, -0.08), (1.06, 0.1), (0.93, 0.26)], 16, a0=-2.0, arc=4.0).at(rx=PI / 2, rz=PI))
    for a, h in ((0, 0.62), (0.6, 0.4), (-0.6, 0.4)):
        k.add(glow, lathe([(0.12, -0.12), (0.14, h * 0.25), (0.09, h * 0.7), (0, h)], 5).at(math.sin(a) * 0.96, math.cos(a) * 0.96, -0.05, rx=-0.5, rz=-a), 0, True)
    for x in (-1, 1):
        k.add(dim, horn([(0.85 * x, -0.4, 0.0), (1.15 * x, -0.6, 0.12), (1.2 * x, -0.9, 0.2)], 0.12, 5))
    return k


# ---- The Verdant Ruin
def goblin_head(k, y, z, s, skin, dark, ivory, ears=1.0):  # shared by the raider and his king
    src = [(ball(0.165 * s, 12, 9, 1.12, 0.92, 1).at(0, y, z), skin), (ball(0.11 * s, 10, 7, 1.25, 0.6, 1.1).at(0, y - 0.095 * s, z + 0.07 * s), skin), (tube([(0, y - 0.01 * s, z + 0.14 * s), (0, y - 0.05 * s, z + 0.27 * s), (0, y - 0.095 * s, z + 0.31 * s)], [0.036 * s, 0.04 * s, 0.024 * s], 8), skin)]
    for x in (-1, 1):
        src += [(tube([(0.015 * s * x, y + 0.03 * s, z + 0.155 * s), (0.12 * s * x, y + 0.075 * s, z + 0.11 * s)], 0.028 * s, 6), skin), (ball(0.045 * s, 7, 5).at(0.09 * s * x, y - 0.045 * s, z + 0.12 * s), skin)]
    m = melt(src, 0.017 * s, 400, 2)
    k.add(skin, m)
    for x in (-1, 1):
        a = Vector((0.14 * s * x, y + 0.02 * s, z))
        ear = sheet(lambda u, v, x=x, a=a: a + Vector((x * (0.36 * v) * s * ears, (0.1 * v + (u - 0.5) * 0.15 * (1 - v) ** 0.7 * (1 + 0.8 * v)) * s, (-0.1 * v + 0.05 * math.sin(PI * u) * (1 - v)) * s)), 4, 5, 0.018 * s)
        k.add(skin, ear)
        k.add(dark, box(0.07 * s, 0.045 * s, 0.03 * s, 0.01 * s).at(0.065 * s * x, y + 0.02 * s, z + 0.142 * s, rz=0.3 * x, ry=0.3 * x))
        k.add("#ffd23f", ball(0.023 * s, 7, 5, 1.35, 0.85, 0.8).at(0.066 * s * x, y + 0.018 * s, z + 0.158 * s, rz=0.3 * x), 0, True)
    k.add(dark, box(0.15 * s, 0.02 * s, 0.03 * s).at(0, y - 0.098 * s, z + 0.178 * s))
    for i, x in enumerate((-0.055, -0.02, 0.025, 0.06)):
        k.add(ivory, horn([(x * s, y - 0.105 * s, z + 0.185 * s), (x * s, y - (0.06 if i in (0, 3) else 0.08) * s, z + 0.2 * s)], 0.013 * s, 4))


def goblin():
    k = Model()
    skin, cloth, dark, steel, ivory, hide = "#6e9a3c", "#6b4527", "#1e1a1c", "#b9bcc4", "#efe6cf", "#8a6a42"
    goblin_head(k, 1.0, 0.04, 1.2, skin, dark, ivory)
    k.add(skin, melt([(ball(0.185, 11, 8, 1, 1, 0.85).at(0, 0.6, 0.02), "#8db552"), (ball(0.2, 11, 8, 1.1, 0.75, 0.8).at(0, 0.76, -0.01), skin), (tube([(0, 0.78, 0), (0, 0.92, 0.03)], [0.09, 0.08], 8), skin)], 0.024, 260, 3))
    k.add(cloth, sheet(lambda u, v: (lambda a, r: (math.sin(a) * r, 0.54 - 0.24 * v + 0.05 * abs(math.sin(u * 13)) * (v > 0.9), math.cos(a) * r * 0.85))(2 * PI * u, 0.19 + 0.06 * v), 12, 3, 0.015))
    k.add(hide, lathe([(0.19, 0.5), (0.21, 0.53), (0.19, 0.565)], 12, kz=0.85))
    k.add(hide, tube([(-0.17, 0.86, 0.05), (0.0, 0.7, 0.18), (0.16, 0.55, 0.1)], [(0.03, 0.012)] * 3, 4) + box(0.09, 0.09, 0.06, 0.02).at(-0.17, 0.47, 0.13))
    k.add(steel, lathe([(0.105, -0.03), (0.11, 0.0), (0.08, 0.055), (0, 0.08)], 9).at(-0.225, 0.83, 0, rz=0.6))  # one stolen pauldron
    for x in (-1, 1):
        leg, arm = (1 if x < 0 else 2), (3 if x > 0 else 4)
        k.add(cloth, tube([(0.1 * x, 0.46, 0), (0.115 * x, 0.3, 0.035)], [0.075, 0.06], 7), leg)
        k.add(skin, tube([(0.115 * x, 0.32, 0.035), (0.105 * x, 0.18, -0.005), (0.105 * x, 0.06, 0.0)], [0.045, 0.045, 0.034], 7), leg)
        for i in range(3):
            k.add(skin, horn([(0.105 * x, 0.045, -0.02), (0.105 * x + (i - 1) * 0.035, 0.045, 0.09), (0.105 * x + (i - 1) * 0.055, 0.02, 0.17)], 0.036, 5), leg)
        k.add(skin, tube([(0.21 * x, 0.8, 0.0), (0.27 * x, 0.65, -0.01), (0.27 * x, 0.46, 0.09)], [0.055, 0.045, 0.038], 7), arm)
        k.add(hide, tube([(0.272 * x, 0.58, 0.025), (0.27 * x, 0.48, 0.08)], [0.05, 0.047], 7), arm)
        k.add(skin, box(0.075, 0.08, 0.085, 0.022).at(0.27 * x, 0.42, 0.115), arm)
    k.add(dark, tube([(0.27, 0.42, 0.06), (0.27, 0.42, 0.2)], 0.02, 6), 3)
    k.add(steel, blade([(0.19, 0.385), (0.19, 0.455), (0.3, 0.47), (0.42, 0.455), (0.53, 0.4), (0.44, 0.4), (0.41, 0.385), (0.37, 0.4), (0.3, 0.38)], 0.026, 0.4).at(0.27), 3)
    k.add("#a85a32", box(0.03, 0.03, 0.06, 0.008).at(0.27, 0.44, 0.3), 3)
    return k


def goblin_king():
    k = Model()
    skin, belly, red, fur, gold, steel, dark, hide, ivory, fuse = "#5f8f34", "#8db552", "#8a2338", "#d3bd98", "#e0b040", "#c4c9d4", "#1e1a1c", "#4a3222", "#efe6cf", "#ff8a3d"
    goblin_head(k, 1.27, 0.09, 1.2, skin, dark, ivory, 1.25)
    k.add(skin, melt([(ball(0.2, 12, 9, 1, 1, 0.9).at(0, 0.74, 0.05), belly), (ball(0.235, 12, 9, 1.12, 0.8, 0.8).at(0, 0.95, 0.0), skin), (tube([(0, 0.98, 0.0), (0, 1.17, 0.06)], [0.13, 0.1], 9), skin)] + [(ball(0.105, 8, 6, 1.1, 0.8, 0.7).at(0.1 * x, 0.95, 0.13), skin) for x in (-1, 1)], 0.024, 620, 3))
    for i in range(16):  # a mane of tufts round the shoulders
        a = 2 * PI * i / 16
        s, c = math.sin(a), math.cos(a)
        k.add(fur if i % 2 else "#b89f78", horn([(s * 0.17, 1.12, c * 0.13 - 0.01), (s * 0.29, 1.11 - 0.02 * c, c * 0.23 - 0.01), (s * 0.35, 0.99 - 0.02 * (i % 3), c * 0.28 - 0.01)], 0.095, 5, 0.6))
    k.add(red, sheet(lambda u, v: ((u - 0.5) * (0.5 + 0.42 * v), 1.12 - 0.98 * v + 0.12 * abs(math.sin(u * 11.5)) * (v > 0.94), -0.17 - 0.32 * v + 0.05 * math.sin(u * 16) * (0.25 + v)), 14, 8, 0.02))
    k.add(gold, tube([((u - 0.5) * 0.5, 1.1, -0.185 + 0.05 * math.sin(u * 16) * 0.25) for u in (0, 0.2, 0.4, 0.6, 0.8, 1)], 0.02, 5))
    k.add(hide, lathe([(0.2, 0.53), (0.225, 0.56), (0.225, 0.61), (0.2, 0.64)], 14, kz=0.92))
    k.add(gold, lathe([(0.065, 0), (0.06, 0.02), (0.03, 0.035), (0, 0.036)], 9).at(0, 0.585, 0.2, rx=PI / 2))
    k.add(red, sheet(lambda u, v: ((u - 0.5) * (0.17 + 0.04 * v), 0.55 - 0.3 * v + 0.05 * abs(u - 0.5) * 2 * v, 0.215 + 0.03 * v), 3, 4, 0.014))
    for x in (-1, 1):
        leg, arm = (1 if x < 0 else 2), (3 if x > 0 else 4)
        k.add(red, tube([(0.12 * x, 0.58, 0), (0.15 * x, 0.42, 0.02), (0.135 * x, 0.29, 0.01)], [0.1, 0.112, 0.065], 9), leg)
        for i in range(3):
            k.add(fur, ring(0.058, 0.014, 9, 5).at(0.13 * x, 0.15 + 0.05 * i, 0.0, rx=0.2 * (-1) ** i), leg)
        k.add(fur, tube([(0.133 * x, 0.3, 0.01), (0.13 * x, 0.1, 0.0)], [0.056, 0.054], 8), leg)
        k.add(hide, tube([(0.13 * x, 0.06, -0.09), (0.13 * x, 0.065, 0.06), (0.13 * x, 0.075, 0.19), (0.13 * x, 0.17, 0.27), (0.13 * x, 0.2, 0.22)], [(0.06, 0.055), (0.068, 0.062), (0.05, 0.045), (0.026, 0.024), (0.01, 0.01)], 8), leg)
        k.add(gold, ball(0.022, 7, 5).at(0.13 * x, 0.205, 0.21), leg)
        k.add(skin, tube([(0.25 * x, 1.0, 0.0), (0.31 * x, 0.86, 0.0), (0.325 * x, 0.72, 0.04), (0.33 * x, 0.57, 0.11)], [0.08, 0.066, 0.052, 0.045], 8), arm)
        k.add(gold, tube([(0.327 * x, 0.7, 0.05), (0.33 * x, 0.59, 0.1)], [0.063, 0.058], 9), arm)
        k.add(gold, ring(0.072, 0.012, 9, 5).at(0.3 * x, 0.88, 0.0, rz=0.25 * x), arm)
        k.add(skin, gauntlet(0.33 * x, 0.52, 0.13, 0.8), arm)
        k.add(dark, tube([(0.33 * x, 0.52, 0.02), (0.33 * x, 0.52, 0.27)], 0.024, 7), arm)
        k.add(gold, ball(0.032, 7, 5).at(0.33 * x, 0.52, 0.01) + box(0.05, 0.13, 0.03, 0.01).at(0.33 * x, 0.52, 0.275), arm)
        # A cleaver, notched and hooked
        k.add(steel, blade([(0.28, 0.5), (0.28, 0.6), (0.62, 0.635), (0.86, 0.68), (0.8, 0.52), (0.72, 0.4), (0.63, 0.4), (0.605, 0.45), (0.565, 0.395), (0.45, 0.385), (0.42, 0.43), (0.385, 0.385), (0.3, 0.42)], 0.036, 0.3).at(0.33 * x), arm)
        k.add(gold, tube([(0.33 * x, 0.612, 0.3), (0.33 * x, 0.645, 0.6), (0.33 * x, 0.685, 0.83)], [0.02, 0.018, 0.012], 5), arm)
        k.add(gold, ring(0.05, 0.01, 10, 4).at(0.4 * x, 1.24, 0.0, rz=PI / 2, ry=0.4))
        k.add(dark, ball(0.082, 10, 7).at(0.205 * x, 0.52, 0.12))  # bombs on the belt
        k.add(dark, tube([(0.205 * x, 0.59, 0.12), (0.205 * x, 0.62, 0.12)], 0.026, 7))
        k.add(hide, tube([(0.205 * x, 0.61, 0.12), (0.215 * x, 0.66, 0.13), (0.2 * x, 0.69, 0.14)], 0.008, 4))
        k.add(fuse, rock(0.022, 3, 0, 1).at(0.2 * x, 0.7, 0.14), 0, True)
    crown = lathe([(0.168, 0), (0.182, 0.015), (0.18, 0.085), (0.165, 0.09)], 14)
    for i in range(7):
        a = 2 * PI * i / 7
        crown = crown + box(0.055, 0.13 + 0.05 * (i == 0), 0.018, 0.005, top=(0.06, 0.6)).at(0, 0, 0.176).warp(lambda p, a=a: Vector((p.x * math.cos(a) + p.z * math.sin(a), p.y + 0.14, -p.x * math.sin(a) + p.z * math.cos(a))))
    k.add(gold, crown.at(0.02, 1.4, 0.06, rx=-0.12, rz=-0.18))
    k.add(fuse, rock(0.03, 4, 0, 1).at(0.02, 1.47, 0.235), 0, True)
    return k


def mage():
    k = Model()
    robe, trim, cowl, dark, wood, glow, bone = "#4a5a48", "#c9b27a", "#2f3a30", "#141616", "#6b4a2b", "#9dff6a", "#d8d0b4"
    fold = lambda p: Vector((p.x * (1 + 0.07 * math.sin(math.atan2(p.x, p.z) * 9) * max(0, 0.8 - p.y)), p.y + (0.035 * math.sin(math.atan2(p.x, p.z) * 6) if p.y < 0.05 else 0), p.z * (1 + 0.07 * math.sin(math.atan2(p.x, p.z) * 9) * max(0, 0.8 - p.y))))
    k.add(robe, lathe([(0.37, 0.02), (0.33, 0.3), (0.24, 0.75), (0.175, 1.05), (0.2, 1.3), (0.21, 1.42), (0.12, 1.53)], 22, kz=0.85).warp(fold))
    k.add(trim, lathe([(0.38, 0.0), (0.388, 0.03), (0.368, 0.09)], 22, kz=0.85).warp(fold))
    k.add(trim, sheet(lambda u, v: ((u - 0.5) * (0.09 + 0.05 * v), 1.36 - 1.25 * v, 0.175 + 0.155 * max(0, v - 0.2) + 0.006), 2, 8, 0.012))
    for i in range(4):
        k.add(glow, box(0.035, 0.035, 0.02, 0.004).at(0, 1.1 - 0.22 * i, 0.205 + 0.042 * i, rz=PI / 4), 0, True)
    k.add("#6b4a2e", lathe([(0.185, 1.0), (0.2, 1.03), (0.185, 1.065)], 14, kz=0.88) + tube([(0.06, 1.03, 0.17), (0.09, 0.85, 0.235), (0.08, 0.7, 0.27)], [(0.016, 0.01)] * 3, 4))
    k.add(dark, ball(0.12, 10, 7, 0.95, 1.2, 1).at(0, 1.64, 0.02))
    k.add(bone, melt([(ball(0.095, 9, 7, 0.95, 1.1, 0.8).at(0, 1.66, 0.075), bone), (tube([(0, 1.62, 0.13), (0, 1.52, 0.2), (0, 1.46, 0.21)], [0.045, 0.03, 0.012], 7), bone)], 0.016, 260, 1))  # a bird-skull mask
    h, rim = hood(1.665, 0.17, 0.215, 0.11, -0.2, 2.3, 0.16, 0.05)
    k.add(cowl, h)
    k.add(trim, rim)
    k.add(cowl, lathe([(0.27, 1.34), (0.26, 1.43), (0.15, 1.53)], 14, kz=0.85))
    k.add(trim, lathe([(0.27, 1.32), (0.28, 1.345), (0.268, 1.37)], 14, kz=0.85))
    for x in (-1, 1):
        a = 1 if x > 0 else 2
        k.add(glow, ball(0.02, 7, 5, 1.3, 0.9, 0.8).at(0.045 * x, 1.68, 0.145), 0, True)
        k.add(wood, horn(bez((0.1 * x, 1.86, 0.06), (0.24 * x, 1.96, 0.02), (0.22 * x, 2.16, -0.02), 5), 0.03, 5) + horn([(0.19 * x, 1.97, 0.03), (0.29 * x, 2.0, 0.05), (0.33 * x, 2.06, 0.05)], 0.018, 4))  # antlers
        k.add(robe, tube([(0.2 * x, 1.42, 0.0), (0.26 * x, 1.24, 0.06), (0.28 * x, 1.05, 0.16)], [0.075, 0.085, 0.115], 10), a)  # bell sleeves
        k.add(trim, ring(0.113, 0.012, 11, 5).at(0.28 * x, 1.05, 0.16, rx=0.55), a)
        k.add(bone, tube([(0.28 * x, 1.1, 0.13), (0.29 * x, 0.97, 0.215)], [0.03, 0.026], 6), a)
        for i in range(3):
            k.add(bone, horn([(0.29 * x + (i - 1) * 0.02, 0.965, 0.22), (0.29 * x + (i - 1) * 0.032, 0.93, 0.27), (0.29 * x + (i - 1) * 0.03, 0.88, 0.28)], 0.013, 4), a)
    staff = [(0.3, 0.1, 0.22), (0.31, 0.6, 0.215), (0.295, 1.1, 0.225), (0.305, 1.62, 0.22)]
    k.add(wood, tube(staff, [0.022, 0.028, 0.025, 0.03], 7), 1)
    for i in range(4):  # roots grown round the orb
        a = i * PI / 2 + 0.4
        k.add(wood, horn(bez((0.305, 1.6, 0.22), (0.305 + math.sin(a) * 0.24, 1.76, 0.22 + math.cos(a) * 0.24), (0.305 + math.sin(a) * 0.05, 2.03, 0.22 + math.cos(a) * 0.05), 6), 0.026, 5), 1)
    k.add(glow, rock(0.095, 2, 0.0, 2).at(0.305, 1.82, 0.22), 1, True)
    return k


def golem():
    k = Model(24)
    stone, stone2, moss, glow = "#8a8a7e", "#6f7066", "#4f7a35", "#7dffb2"
    slab = lambda w, h, d, seed, b=0.05: box(w, h, d, b).warp(lambda p: p * (1 + 0.1 * noise.noise(p * 3 + Vector((seed * 5.1, seed, 0)))))
    tuft = lambda x, y, z, r, seed: rock(r, seed, 0.5, 2, 1.25, 0.42, 1).at(x, y, z)
    k.add(stone, slab(0.98, 0.5, 0.62, 1, 0.09).at(0, 1.42, 0.0, rx=0.08) + slab(0.72, 0.4, 0.52, 2, 0.08).at(0, 1.06, 0.0))
    k.add(stone2, slab(0.66, 0.26, 0.46, 3, 0.06).at(0, 0.78, 0))
    for x in (-1, 1):  # the front plate, split round its rune
        k.add(stone2, slab(0.38, 0.6, 0.12, 4 + x, 0.04).at(0.21 * x, 1.3, 0.34, rz=0.05 * x))
    k.add(glow, box(0.05, 0.5, 0.05).at(0, 1.3, 0.355) + ring(0.115, 0.02, 14, 4).at(0, 1.33, 0.405, rx=PI / 2) + box(0.09, 0.09, 0.03, 0.01).at(0, 1.33, 0.405, rz=PI / 4), 0, True)
    for x in (-1, 1):
        for i in range(2):
            k.add(glow, box(0.09, 0.018, 0.03).at((0.2 + 0.05 * i) * x, 1.42 - 0.2 * i, 0.405, rz=(0.5 - i) * 0.9 * x), 0, True)
    k.add(stone, slab(0.4, 0.34, 0.4, 7, 0.06).at(0, 1.82, 0.14))
    k.add(stone2, slab(0.44, 0.1, 0.16, 8, 0.03).at(0, 1.9, 0.3) + slab(0.34, 0.14, 0.16, 9, 0.04).at(0, 1.7, 0.3))
    k.add("#17201a", box(0.32, 0.09, 0.06).at(0, 1.815, 0.325))
    for x in (-1, 1):
        k.add(glow, ball(0.034, 8, 5, 1.3, 0.8, 0.8).at(0.085 * x, 1.815, 0.35), 0, True)
        leg, arm = (1 if x < 0 else 2), (3 if x > 0 else 4)
        k.add(stone, slab(0.27, 0.34, 0.3, 10 + x, 0.05).at(0.22 * x, 0.52, 0), leg)
        k.add(stone2, slab(0.35, 0.34, 0.42, 12 + x, 0.06).at(0.23 * x, 0.17, 0.03), leg)
        k.add(stone, rock(0.27, 14 + x, 0.35, 2, 1.05, 0.95, 1).at(0.62 * x, 1.52, 0), arm)
        k.add(stone2, tube([(0.63 * x, 1.4, 0.0), (0.65 * x, 1.08, 0.03)], [0.13, 0.12], 7), arm)
        k.add(stone, slab(0.32, 0.36, 0.33, 16 + x, 0.07).at(0.65 * x, 0.93, 0.05), arm)
        k.add(stone2, slab(0.38, 0.26, 0.4, 18 + x, 0.07).at(0.65 * x, 0.62, 0.07), arm)
        for i in range(3):
            k.add(stone, slab(0.11, 0.18, 0.14, 20 + i + x, 0.03).at(0.65 * x + (i - 1) * 0.12, 0.47, 0.17), arm)
        k.add(glow, ring(0.155, 0.014, 9, 4).at(0.65 * x, 0.76, 0.05), arm, True)
        k.add(moss, tuft(0.62 * x, 1.75, -0.02, 0.2, 3 + x) + tuft(0.66 * x, 1.12, 0.06, 0.12, 6 + x), arm)
        k.add(moss, tuft(0.22 * x, 0.7, 0.03, 0.13, 8 + x), leg)
    k.add(moss, tuft(-0.18, 1.69, -0.06, 0.27, 1) + tuft(0.22, 1.7, -0.1, 0.22, 2) + tuft(0.06, 2.0, 0.08, 0.17, 5) + tuft(-0.05, 1.3, -0.3, 0.26, 9) + tuft(0.25, 1.05, 0.28, 0.1, 4))
    trunk = bez((0.12, 1.7, -0.2), (0.18, 1.95, -0.25), (0.1, 2.15, -0.22), 4)  # a sapling has taken root on its back
    k.add("#6b4a2b", tube(trunk, [0.035, 0.028, 0.02, 0.016, 0.01], 6) + horn([(0.16, 1.93, -0.24), (0.27, 2.03, -0.22), (0.3, 2.1, -0.2)], 0.015, 4))
    for x, y, z, r in ((0.1, 2.2, -0.22, 0.13), (0.31, 2.12, -0.2, 0.085), (0.0, 2.13, -0.27, 0.08)):
        k.add("#c65a2e", rock(r, 7 + x * 9, 0.4, 2, 1, 0.8, 1).at(x, y, z))
    return k


def beetle():
    k = Model()
    shell, light, belly, dark, thorn, glow = "#2f5a4a", "#3f7a5e", "#1c2a22", "#151a16", "#a8b86a", "#d8ff5a"
    k.add(belly, ball(0.24, 8, 4, 1, 0.5, 1.4).at(0, 0.17, -0.04))
    for x in (-1, 1):  # two ridged wing cases, held open in flight, and the wings from under them
        up = lambda m, x=x: m.at(-0.02 * x, -0.33, -0.16).at(rz=0.75 * x, ry=-0.5 * x, rx=0.45).at(0.02 * x, 0.35, 0.14)
        k.add(shell, up(sheet(lambda u, v, x=x: (x * (0.012 + 0.275 * math.sin(u * PI / 2) * math.sin(PI * (0.1 + 0.88 * v)) ** 0.6), 0.17 + 0.21 * math.cos(u * PI / 2) * math.sin(PI * (0.14 + 0.8 * v)) ** 0.7 , 0.17 - 0.58 * v), 3, 4, 0.022)))
        for i, (px, pz) in enumerate(((0.13, 0.0), (0.13, -0.24))):
            y = 0.17 + 0.2 * math.cos(math.asin(min(1, px / 0.27)))
            k.add(thorn, up(horn([(px * x, y - 0.02, pz), (px * 1.15 * x, y + 0.07, pz - 0.03), (px * 1.3 * x, y + 0.13, pz - 0.1)], 0.034, 4)))
        k.add(glow, up(ball(0.032, 6, 3, 1, 0.5, 1.5).at(0.17 * x, 0.312, -0.03, rz=-0.6 * x) + ball(0.022, 5, 3, 1, 0.5, 1.4).at(0.17 * x, 0.29, -0.22, rz=-0.6 * x)), 0, True)
        for l, z, w in ((0.68, 0.06, 0.1), (0.48, -0.1, 0.085)):
            k.add("#d9e8b4", sheet(lambda u, v, x=x, l=l, z=z, w=w: (x * (0.05 + l * v), 0.3 + 0.05 * math.sin(PI * v), z - 0.22 * v + (u - 0.5) * 2 * w * math.sin(PI * (0.12 + 0.8 * v)) ** 0.6), 2, 3, 0.008), 3 if x < 0 else 4)
        for i in range(4):  # a banded tail, out from under the wings
            if x > 0:
                k.add(belly if i % 2 else light, ball(0.17 - 0.03 * i, 7, 4, 1, 0.8, 0.7).at(0, 0.15 - 0.03 * i, -0.24 - 0.1 * i))
        k.add(glow, ball(0.024, 6, 4).at(0.085 * x, 0.235, 0.47), 0, True)
        k.add(dark, horn(bez((0.07 * x, 0.16, 0.47), (0.17 * x, 0.14, 0.6), (0.03 * x, 0.12, 0.68), 3), 0.032, 4))
        k.add(dark, horn(bez((0.05 * x, 0.25, 0.48), (0.12 * x, 0.38, 0.55), (0.2 * x, 0.36, 0.7), 3), 0.012, 3))
        for j, z in enumerate((-0.22, 0.0, 0.2)):
            f = (j - 1) * 0.1
            k.add(dark, tube([(0.16 * x, 0.15, z), (0.3 * x, 0.1, z + f * 0.6 - 0.05), (0.27 * x, 0.02, z + f * 1.3 - 0.12), (0.22 * x, -0.06, z + f * 1.7 - 0.2)], [0.028, 0.03, 0.02, 0.006], 3), 1 if x < 0 else 2)
    k.add(light, sheet(lambda u, v: (math.sin((u - 0.5) * 3) * (0.215 - 0.05 * v), 0.17 + math.cos((u - 0.5) * 3) * (0.17 - 0.04 * v), 0.15 + 0.2 * v), 7, 2, 0.025))
    k.add(shell, ball(0.125, 8, 5, 1.1, 0.75, 1).at(0, 0.19, 0.4))
    k.add(thorn, horn(bez((0, 0.26, 0.42), (0, 0.34, 0.6), (0, 0.3, 0.82), 4), 0.05, 5))  # the horn it dives with
    return k


# ---- Apocalypse: people the fungus kept, and one it didn't
CAPS = ["#e8a85a", "#d8743c", "#f0cf98"]
SPORE = "#ffb24a"


def cap(r, h=0.35):  # one shelf of fungus, flat side down
    return lathe([(0, 0), (r * 0.7, -r * 0.08), (r, r * 0.05), (r * 0.82, r * h * 0.7), (r * 0.4, r * h), (0, r * h * 1.05)], 8)


def shelves(k, spots, part=0):  # (x, y, z, r, lean x, lean z)
    for i, (x, y, z, r, rx, rz) in enumerate(spots):
        k.add(CAPS[i % 3], cap(r).at(x, y, z - r * 0.35 * (rx < -0.7), rx=rx * 0.3, rz=rz * 0.6), part)


def petals(k, y, z, n, R, up, part=0, seed=0):  # plates of fungus split open like a flower, facing up and out
    for i in range(n):
        a = 2 * PI * i / n + 0.3 * math.sin(i * 7.0 + seed)
        s, c, l = math.sin(a), math.cos(a), R * (0.85 + 0.25 * math.sin(i * 3.1 + seed))
        k.add(CAPS[(i + seed) % 3], sheet(lambda u, v, s=s, c=c, l=l: (s * l * v + c * (u - 0.5) * 0.17 * math.sin(PI * (0.15 + 0.75 * v)), y + up * math.sin(PI * 0.5 * v) + 0.025 * math.cos((u - 0.5) * PI), z + c * l * v - s * (u - 0.5) * 0.17 * math.sin(PI * (0.15 + 0.75 * v))), 2, 3, 0.03), part)


def walker(k, skin, shirt, trousers, shoe, w=1.0, bent=0.12, n=8):  # someone in torn clothes; legs 1, 2, arms 3 (left, +x), 4
    k.add(shirt, lathe([(0.17 * w, 0.86), (0.18 * w, 1.0), (0.215 * w, 1.24), (0.2 * w, 1.4), (0.09, 1.5)], n + 4, kz=0.7).warp(lambda p: Vector((p.x * (1 + 0.04 * math.sin(math.atan2(p.x, p.z) * 7)), p.y + (0.05 * math.sin(math.atan2(p.x, p.z) * 5) if p.y < 0.9 else 0), p.z + bent * max(0, p.y - 0.95)))))
    k.add(trousers, lathe([(0.155 * w, 0.78), (0.175 * w, 0.86), (0.165 * w, 0.95)], n + 2, kz=0.75))
    for x in (-1, 1):
        leg, arm = (1 if x < 0 else 2), (3 if x > 0 else 4)
        k.add(trousers, tube([(0.11 * w * x, 0.88, 0), (0.125 * w * x, 0.62, 0.03), (0.12 * w * x, 0.44, 0.0), (0.12 * w * x, 0.17 + 0.06 * (x > 0), -0.02)], [0.095 * w, 0.085 * w, 0.075 * w, 0.075 * w], n), leg)
        k.add(skin, tube([(0.12 * w * x, 0.26, -0.02), (0.12 * w * x, 0.08, -0.01)], [0.045, 0.045], 6), leg)
        k.add(shoe, box(0.11, 0.1, 0.25, 0.03, top=(0.8, 0.7)).at(0.12 * w * x, 0.05, 0.04), leg)
        k.add(shirt, tube([(0.24 * w * x, 1.4, 0.04), (0.29 * w * x, 1.24, 0.05), (0.31 * w * x, 1.12, 0.06)], [0.08, 0.075, 0.08], n), arm)
        k.add(skin, tube([(0.305 * w * x, 1.15, 0.06), (0.315 * w * x, 0.98, 0.08), (0.31 * w * x, 0.8, 0.13)], [0.05, 0.046, 0.034], 7), arm)
        k.add(skin, ball(0.05, 7, 5, 0.9, 1.1, 0.7).at(0.31 * w * x, 0.76, 0.14), arm)
        for i in range(3):
            k.add(skin, horn([(0.31 * w * x + (i - 1) * 0.03, 0.74, 0.15), (0.31 * w * x + (i - 1) * 0.042, 0.67, 0.18), (0.31 * w * x + (i - 1) * 0.035, 0.61, 0.17)], 0.015, 3), arm)


def husk():
    k = Model()
    skin, shirt, dark = "#a3a08a", "#6d8791", "#3a3230"
    walker(k, skin, shirt, "#4d5568", "#3b332e", 1.0, 0.2, 7)
    k.add(skin, tube([(0, 1.44, 0.08), (0, 1.58, 0.13)], [0.06, 0.055], 7) + ball(0.115, 10, 7, 0.92, 1.15, 1.0).at(0, 1.66, 0.16))
    k.add(dark, sheet(lambda u, v: (math.sin((u - 0.5) * 3.6) * 0.124, 1.71 + 0.09 * math.cos(v * 1.4), 0.15 - math.cos((u - 0.5) * 3.6) * 0.12 * math.sin(0.35 + v * 1.1)), 6, 3, 0.02) + ball(0.034, 6, 4, 1.3, 0.8, 0.5).at(0, 1.59, 0.265))
    for x in (-1, 1):
        k.add(SPORE, ball(0.018, 6, 4).at(0.045 * x, 1.68, 0.262), 0, True)
    shelves(k, [(0.09, 1.74, 0.17, 0.085, 0.2, -0.7), (0.12, 1.65, 0.13, 0.06, 0.1, -1.0), (0.13, 1.44, 0.12, 0.09, 0.2, -0.5), (-0.1, 1.3, -0.07, 0.08, -1.2, 0.2), (0.05, 1.2, -0.09, 0.1, -1.3, 0.0)])
    k.add(SPORE, ball(0.022, 6, 4).at(0.17, 1.5, 0.15) + ball(0.018, 6, 4).at(-0.05, 1.42, -0.06), 0, True)
    return k


def listener():
    k = Model()
    skin, shirt = "#b3a184", "#7d4a3c"
    walker(k, skin, shirt, "#4a4a42", "#2e2a28", 1.12, 0.16)
    k.add(skin, tube([(0, 1.44, 0.06), (0, 1.6, 0.1)], [0.075, 0.07], 8) + ball(0.11, 10, 7, 1, 0.9, 1).at(0, 1.63, 0.13))
    k.add("#4a2a22", ball(0.05, 8, 5, 1.2, 0.7, 0.5).at(0, 1.585, 0.225))  # a mouth is all that is left of the face
    for i in range(5):
        k.add("#efe6cf", horn([(0.022 * (i - 2), 1.6, 0.245), (0.022 * (i - 2), 1.57, 0.255)], 0.008, 3))
    petals(k, 1.67, 0.1, 9, 0.36, 0.16, 0, 1)
    petals(k, 1.72, 0.09, 7, 0.26, 0.24, 0, 4)
    petals(k, 1.76, 0.08, 5, 0.15, 0.27, 0, 2)
    k.add(SPORE, rock(0.06, 3, 0.3, 1).at(0, 1.83, 0.08) + ball(0.02, 6, 4).at(0.2, 1.84, 0.12) + ball(0.018, 6, 4).at(-0.17, 1.86, 0.02), 0, True)
    shelves(k, [(0.27, 1.45, 0.05, 0.13, 0, -0.6), (0.3, 1.33, 0.02, 0.1, 0, -0.9)], 3)
    shelves(k, [(-0.28, 1.44, 0.04, 0.11, 0, 0.6)], 4)
    shelves(k, [(0.0, 1.32, -0.11, 0.14, -1.2, 0), (-0.1, 1.17, -0.1, 0.1, -1.3, 0.2), (0.12, 1.1, -0.1, 0.09, -1.3, -0.2)])
    return k


def puffer():
    k = Model()
    flesh, pale, dark = "#8f9a74", "#c9c79a", "#4b4a3a"
    k.add(flesh, melt([(ball(0.36, 14, 10, 1, 0.95, 0.92).at(0, 0.62, 0.02), flesh), (ball(0.27, 12, 8).at(0, 0.98, 0.03), flesh), (ball(0.23, 12, 8, 1, 0.8, 0.7).at(0, 0.6, 0.2), pale), (ball(0.15, 9, 6).at(-0.17, 0.16, 0.05), flesh), (ball(0.15, 9, 6).at(0.17, 0.16, 0.05), flesh)], 0.045, 900, 3))
    k.add("#5f6f58", lathe([(0.375, 0.42), (0.385, 0.5), (0.36, 0.62)], 14, kz=0.94).warp(lambda p: Vector((p.x, p.y + 0.04 * math.sin(math.atan2(p.x, p.z) * 5), p.z))))
    k.add(CAPS[1], lathe([(0.16, 1.2), (0.44, 1.18), (0.5, 1.24), (0.44, 1.4), (0.27, 1.54), (0, 1.6)], 18).warp(lambda p: Vector((p.x, p.y + 0.03 * math.sin(math.atan2(p.x, p.z) * 4), p.z))))
    k.add(CAPS[2], lathe([(0.14, 1.12), (0.2, 1.19), (0.43, 1.19)], 16))
    for i in range(9):
        a, q = i * 2.4, 0.1 + 0.035 * i
        k.add(CAPS[2], ball(0.05 + 0.015 * (i % 3), 7, 4, 1, 0.5, 1).at(math.sin(a) * q, 1.585 - q * q * 1.0, math.cos(a) * q))
    for x in (-1, 1):
        a = 1 if x > 0 else 2
        k.add(dark, ball(0.032, 7, 5).at(0.08 * x, 1.06, 0.262))
        k.add(SPORE, ball(0.017, 6, 4).at(0.08 * x, 1.065, 0.288), 0, True)
        k.add(flesh, tube([(0.28 * x, 1.05, 0.05), (0.42 * x, 0.88, 0.1), (0.44 * x, 0.7, 0.2)], [0.085, 0.075, 0.06], 8), a)
        k.add(SPORE, rock(0.075, 2, 0.15, 1).at(0.45 * x, 0.68, 0.26) if x > 0 else ball(0.03, 6, 4).at(-0.44, 0.68, 0.24), a, True)
        k.add(SPORE, ball(0.05, 7, 5, 1, 1, 0.6).at(0.2 * x, 0.72, 0.3) + ball(0.035, 6, 4, 1, 1, 0.6).at(0.12 * x, 0.45, 0.335), 0, True)
    shelves(k, [(-0.22, 0.95, -0.15, 0.14, -0.8, 0.5), (0.12, 0.8, -0.27, 0.17, -1.2, 0), (-0.1, 0.6, -0.3, 0.13, -1.3, 0)])
    return k


def scavenger():
    k = Model()
    coat, deep, jeans, leather, dark, scarf, steel, wood, lens = "#8a7a52", "#6b5f40", "#54637a", "#6a4630", "#24221f", "#b8503a", "#7d8288", "#7a5234", "#ffd27a"
    for x in (-1, 1):
        leg, arm = (1 if x < 0 else 2), (3 if x > 0 else 4)
        k.add(jeans, tube([(0.115 * x, 0.88, 0), (0.135 * x, 0.6, 0.03), (0.13 * x, 0.4, 0.01)], [0.11, 0.1, 0.082], 9), leg)
        k.add(leather, tube([(0.13 * x, 0.42, 0.01), (0.13 * x, 0.12, 0.0)], [0.088, 0.075], 9) + box(0.13, 0.11, 0.28, 0.03, top=(0.8, 0.7)).at(0.13 * x, 0.055, 0.045), leg)
        k.add(dark, box(0.13, 0.1, 0.05, 0.02).at(0.135 * x, 0.56, 0.1), leg)
        k.add(coat, tube([(0.29 * x, 1.42, 0), (0.33 * x, 1.24, 0.0), (0.34 * x, 1.1, 0.0)], [0.09, 0.085, 0.075], 9), arm)
        k.add(deep, tube([(0.34 * x, 1.12, 0.0), (0.34 * x, 0.86, 0.02)], [0.07, 0.056], 9), arm)
        k.add(leather, ball(0.058, 8, 6, 0.9, 1.15, 0.9).at(0.335 * x, 0.8, 0.03), arm)
        k.add(dark, ball(0.047, 9, 6, 1, 1, 0.45).at(0.055 * x, 1.7, 0.125))
        k.add(lens, ball(0.033, 8, 5, 1, 1, 0.5).at(0.055 * x, 1.7, 0.14), 0, True)
        k.add(dark, box(0.03, 0.42, 0.025, 0.008).at(0.12 * x, 1.24, 0.185, rx=-0.05))
    k.add(coat, lathe([(0.29, 0.66), (0.24, 0.9), (0.225, 1.02), (0.265, 1.3), (0.25, 1.43), (0.12, 1.54)], 14, kz=0.72).warp(lambda p: Vector((p.x, p.y + (0.03 * math.sin(math.atan2(p.x, p.z) * 6) if p.y < 0.7 else 0), p.z))))
    k.add(leather, lathe([(0.232, 0.95), (0.243, 0.98), (0.238, 1.03)], 14, kz=0.76) + box(0.09, 0.09, 0.05, 0.012).at(0.13, 0.95, 0.17) + box(0.09, 0.09, 0.05, 0.012).at(-0.12, 0.95, 0.17))
    k.add(scarf, lathe([(0.16, 1.45), (0.185, 1.49), (0.17, 1.56), (0.12, 1.58)], 12, kz=0.95) + sheet(lambda u, v: (-0.1 + (u - 0.5) * 0.1, 1.5 - 0.34 * v, 0.17 + 0.03 * math.sin(v * 4)), 2, 4, 0.014))
    k.add("#d8b494", ball(0.115, 10, 7, 0.92, 1.12, 1).at(0, 1.7, 0.02))
    k.add(dark, box(0.1, 0.08, 0.08, 0.025).at(0, 1.625, 0.11) + lathe([(0.04, 0), (0.045, 0.05), (0, 0.055)], 9).at(0.06, 1.61, 0.13, rx=1.3, rz=-0.6))  # a breathing mask
    h, rim = hood(1.72, 0.165, 0.19, 0.07, -0.19, 2.3, 0.03, 0.03)
    k.add(deep, h)
    k.add(coat, rim)
    k.add(leather, box(0.36, 0.42, 0.18, 0.05).at(0, 1.2, -0.27) + box(0.24, 0.16, 0.08, 0.03).at(0, 1.1, -0.38))  # the pack, a bedroll over it
    k.add(jeans, tube([(-0.24, 1.47, -0.27), (0.24, 1.47, -0.27)], 0.08, 9))
    k.add(scarf, ring(0.082, 0.012, 9, 4).at(0.13, 1.47, -0.27, rz=PI / 2) + ring(0.082, 0.012, 9, 4).at(-0.13, 1.47, -0.27, rz=PI / 2))
    # A hunting rifle down along the arm (3): it points as the arm comes up
    k.add(wood, box(0.05, 0.3, 0.1, 0.015).at(0.34, 0.92, -0.05) + box(0.045, 0.34, 0.07, 0.015).at(0.34, 0.56, 0.03), 3)
    k.add(steel, tube([(0.34, 0.8, 0.05), (0.34, 0.0, 0.05)], 0.018, 7) + box(0.045, 0.2, 0.05, 0.01).at(0.34, 0.74, 0.05), 3)
    k.add(dark, tube([(0.34, 0.86, 0.105), (0.34, 0.6, 0.105)], [0.022, 0.026], 8) + tube([(0.34, 0.72, 0.05), (0.40, 0.72, 0.03)], 0.01, 5), 3)
    k.add(lens, ball(0.02, 7, 4, 1, 0.5, 1).at(0.34, 0.595, 0.105), 3, True)
    return k


def first_host():  # what became of the first one: a hill of fungus in the rags of a hospital gown
    k = Model()
    flesh, pale, gown, dark, bark = "#9a8f74", "#bfb18c", "#7fa3a0", "#3a2a24", "#7a5f48"
    k.add(flesh, melt([(ball(0.42, 14, 10, 1.05, 0.95, 0.85).at(0, 1.02, 0.0), flesh), (ball(0.46, 14, 10, 1.18, 0.72, 0.85).at(0, 1.42, 0.02), flesh), (ball(0.28, 12, 8, 1, 0.9, 0.7).at(0, 1.02, 0.2), pale), (ball(0.17, 10, 8).at(0, 1.62, 0.26), flesh)], 0.045, 1400, 3))
    k.add(gown, lathe([(0.47, 0.56), (0.45, 0.8), (0.44, 1.02), (0.42, 1.16)], 18, kz=0.88).warp(lambda p: Vector((p.x, p.y + (0.07 * math.sin(math.atan2(p.x, p.z) * 7) + 0.04 * math.sin(math.atan2(p.x, p.z) * 3) if p.y < 0.6 or p.y > 1.1 else 0), p.z))))
    k.add(dark, ball(0.075, 9, 6, 1.4, 0.75, 0.5).at(0, 1.55, 0.4))
    for i in range(6):
        k.add("#efe6cf", horn([(0.03 * (i - 2.5), 1.585, 0.425), (0.03 * (i - 2.5), 1.535, 0.44)], 0.012, 4))
    petals(k, 1.66, 0.22, 9, 0.34, 0.13, 0, 0)
    petals(k, 1.72, 0.19, 7, 0.24, 0.17, 0, 3)
    k.add(SPORE, rock(0.085, 5, 0.3, 1).at(0, 1.86, 0.18), 0, True)
    shelves(k, [(0.3, 1.72, -0.12, 0.26, -0.2, -0.45), (-0.32, 1.7, -0.1, 0.24, -0.2, 0.5), (0.0, 1.78, -0.24, 0.27, -0.5, 0), (0.18, 1.5, -0.38, 0.25, -1.1, -0.2), (-0.2, 1.42, -0.38, 0.23, -1.2, 0.2), (0.02, 1.18, -0.4, 0.24, -1.3, 0), (0.42, 1.2, 0.1, 0.12, 0.3, -1.1)])
    for x, y, z, q in ((0.24, 1.3, 0.36, 0.07), (-0.2, 1.22, 0.37, 0.055), (-0.33, 1.4, 0.26, 0.06), (0.1, 1.12, 0.41, 0.045), (0.0, 1.9, -0.25, 0.06), (0.3, 1.86, -0.1, 0.05)):
        k.add(SPORE, ball(q, 8, 5, 1, 1, 0.8).at(x, y, z), 0, True)
    for x in (-1, 1):
        leg, arm = (1 if x < 0 else 2), (3 if x > 0 else 4)
        k.add(flesh, tube([(0.23 * x, 0.86, 0), (0.28 * x, 0.55, 0.05), (0.26 * x, 0.28, 0.0), (0.27 * x, 0.1, 0.02)], [0.21, 0.19, 0.15, 0.17], 10), leg)
        k.add(bark, lathe([(0.2, 0.0), (0.21, 0.05), (0.16, 0.14), (0, 0.17)], 9, kz=1.3).at(0.27 * x, 0, 0.06), leg)
        shelves(k, [(0.42 * x, 0.52, 0.02, 0.12, 0, -1.0 * x)], leg)
    k.add(flesh, tube([(-0.5, 1.5, 0.02), (-0.68, 1.22, 0.05), (-0.7, 0.92, 0.12), (-0.68, 0.66, 0.2)], [0.18, 0.16, 0.13, 0.1], 10), 4)
    k.add(flesh, ball(0.13, 9, 7, 1, 0.9, 1).at(-0.68, 0.58, 0.23), 4)
    for i in range(4):
        k.add(bark, horn([(-0.76 + 0.055 * i, 0.55, 0.3), (-0.77 + 0.06 * i, 0.44, 0.36), (-0.755 + 0.05 * i, 0.34, 0.33)], 0.034, 5), 4)
    # The other arm is all fungus now: a club as big as a door
    k.add(bark, tube([(0.5, 1.5, 0.02), (0.72, 1.22, 0.05), (0.76, 0.95, 0.12)], [0.2, 0.18, 0.17], 10), 3)
    k.add(CAPS[1], rock(0.27, 8, 0.35, 2, 1, 1.35, 1).at(0.77, 0.66, 0.2), 3)
    shelves(k, [(0.98, 0.78, 0.2, 0.17, 0, -1.2), (0.95, 0.55, 0.26, 0.16, 0.2, -1.4), (0.76, 0.62, 0.46, 0.17, 1.3, 0), (0.58, 0.72, 0.28, 0.13, 0.3, 1.2), (0.78, 0.86, 0.0, 0.16, -1.1, 0)], 3)
    k.add(SPORE, ball(0.055, 7, 5).at(0.84, 0.42, 0.36) + ball(0.045, 7, 5).at(0.66, 0.5, 0.42) + ball(0.05, 7, 5).at(0.98, 0.66, 0.36), 3, True)
    return k


# ---- The Neon Sprawl's street
def ganger():
    k = Model()
    coat, deep, trim, steel, dark, skin, pink, cyan = "#5b638f", "#3f456c", "#c23a6a", "#aab6c8", "#14141c", "#b98a72", "#ff2f8e", "#38ecff"
    for x in (-1, 1):
        leg, arm = (1 if x < 0 else 2), (3 if x > 0 else 4)
        k.add(dark, tube([(0.11 * x, 0.92, 0.0), (0.13 * x, 0.74, 0.03), (0.125 * x, 0.54, 0.06)], [0.105, 0.095, 0.06], 9), leg)
        k.add(trim, box(0.05, 0.13, 0.09, 0.015).at(0.215 * x, 0.76, 0.03, rz=0.1 * x), leg)
        k.add(steel, lathe([(0.045, -0.05), (0.066, -0.035), (0.066, 0.035), (0.045, 0.05)], 9).at(0.125 * x, 0.52, 0.06, rz=PI / 2), leg)
        # Running blades: a sprung hook of steel
        k.add(steel, tube([(0.125 * x, 0.52, 0.05), (0.125 * x, 0.38, -0.05), (0.125 * x, 0.24, -0.11), (0.125 * x, 0.11, -0.07), (0.125 * x, 0.03, 0.05), (0.125 * x, 0.025, 0.17)], [(0.035, 0.03), (0.042, 0.024), (0.045, 0.02), (0.045, 0.018), (0.045, 0.016), (0.04, 0.01)], 7), leg)
        k.add(pink, box(0.012, 0.14, 0.025).at(0.172 * x, 0.38, -0.05, rx=0.6), leg, True)
        k.add(coat, lathe([(0.115, -0.05), (0.12, 0.0), (0.09, 0.075), (0, 0.11)], 10).at(0.25 * x, 1.41, 0, rz=-0.5 * x), arm)
    k.add(steel, tube([(0.28, 1.4, 0), (0.3, 1.24, -0.01), (0.3, 1.1, 0.0)], [0.055, 0.06, 0.045], 8), 3)
    k.add(dark, ball(0.055, 8, 6).at(0.3, 1.1, 0.0), 3)
    k.add(steel, tube([(0.3, 1.1, 0.0), (0.3, 0.98, 0.05), (0.3, 0.86, 0.09)], [(0.05, 0.055), (0.06, 0.07), (0.04, 0.055)], 8), 3)
    k.add(dark, box(0.09, 0.13, 0.16, 0.025).at(0.3, 0.85, 0.12), 3)
    k.add(steel, blade([(0.1, 0.8), (0.1, 0.92), (0.62, 0.91), (0.98, 0.8), (0.6, 0.79)], 0.032, 0.4).at(0.3), 3)
    k.add(cyan, tube([(0.3, 0.792, 0.14), (0.3, 0.782, 0.6), (0.3, 0.795, 0.94)], [0.013, 0.013, 0.005], 5), 3, True)
    k.add(coat, tube([(-0.28, 1.42, 0), (-0.31, 1.25, -0.01), (-0.31, 1.08, 0.02)], [0.075, 0.075, 0.07], 8), 4)
    k.add(coat, lathe([(0.075, 0), (0.085, 0.02), (0.075, 0.045)], 9).at(-0.31, 1.05, 0.03, rx=-0.2), 4)
    k.add(skin, tube([(-0.31, 1.08, 0.02), (-0.305, 0.9, 0.1)], [0.045, 0.035], 7), 4)
    k.add(dark, box(0.075, 0.09, 0.08, 0.022).at(-0.305, 0.86, 0.115), 4)
    # The jacket: cropped front, long tails, a stand-up collar with a lit edge
    k.add(dark, lathe([(0.15, 0.88), (0.15, 1.0), (0.2, 1.3), (0.12, 1.46)], 11, kz=0.75))
    for x in (-1, 1):
        k.add(coat, sheet(lambda u, v, x=x: (x * (0.055 + 0.03 * v + math.sin(u * 1.75) * (0.2 - 0.03 * v)), 1.46 - 0.46 * v - 0.04 * u * (1 - v), (0.2 - 0.02 * v) * math.cos(u * 2.6) * 0.95), 7, 4, 0.028))
        k.add(deep, sheet(lambda u, v, x=x: (x * (0.01 + (0.19 + 0.08 * v) * u), 1.05 - 0.45 * v + 0.07 * u * v, -0.15 - 0.13 * v + 0.08 * u * u), 4, 5, 0.018))
        k.add(trim, tube([(0.075 * x, 1.45, 0.185), (0.085 * x, 1.2, 0.185), (0.095 * x, 1.01, 0.165)], 0.013, 5))
    collar = sheet(lambda u, v: (math.sin((u - 0.5) * 4.6) * (0.15 + 0.04 * v), 1.42 + 0.17 * v - 0.02 * math.cos((u - 0.5) * 4.6), -0.01 - math.cos((u - 0.5) * 4.6) * (0.13 + 0.05 * v)), 10, 2, 0.022)
    k.add(coat, collar)
    k.add(pink, tube([(math.sin(a) * 0.19, 1.59, -0.01 - math.cos(a) * 0.18) for a in [(-0.5 + i / 8) * 4.4 for i in range(9)]], 0.009, 4), 0, True)
    k.add(pink, box(0.17, 0.035, 0.015, 0.004).at(0, 1.27, -0.215) + box(0.035, 0.14, 0.015, 0.004).at(0, 1.2, -0.212), 0, True)
    k.add("#6b4a2e", lathe([(0.17, 0.93), (0.185, 0.95), (0.17, 0.985)], 12, kz=0.8))
    # Head: half mask, visor, a shaved side and a crest of dyed hair
    k.add(skin, melt([(ball(0.115, 11, 8, 0.95, 1.12, 1).at(0, 1.645, 0.02), skin), (ball(0.07, 8, 6).at(0, 1.56, 0.06), skin), (tube([(0, 1.42, 0), (0, 1.55, 0.01)], 0.055, 8), skin)], 0.018, 260, 2))
    k.add(dark, sheet(lambda u, v: (math.sin((u - 0.5) * 2.6) * (0.118 - 0.03 * v), 1.62 - 0.12 * v, 0.02 + math.cos((u - 0.5) * 2.6) * (0.118 - 0.02 * v)), 6, 2, 0.02))
    k.add(dark, sheet(lambda u, v: (math.sin((u - 0.5) * 3.3) * 0.126, 1.705 - 0.06 * v, 0.018 + math.cos((u - 0.5) * 3.3) * 0.13), 8, 1, 0.02))
    k.add(pink, sheet(lambda u, v: (math.sin((u - 0.5) * 2.5) * 0.132, 1.69 - 0.03 * v, 0.02 + math.cos((u - 0.5) * 2.5) * 0.137), 7, 1, 0.012), 0, True)
    for i in range(6):
        t = i / 5
        k.add(trim, horn([(0.0, 1.73 - 0.1 * t * t, 0.09 - 0.2 * t), (0.012, 1.83 - 0.09 * t, 0.07 - 0.25 * t), (0.05, 1.87 - 0.15 * t, 0.0 - 0.28 * t)], 0.046, 5, 0.55))
    return k


def gunner():
    k = Model()
    coat, deep, plate, dark, gun, yellow, pink = "#6d559c", "#4d3a75", "#a9b2c6", "#171620", "#3a3f4c", "#ffd83a", "#ff2f8e"
    for x in (-1, 1):
        leg, arm = (1 if x < 0 else 2), (3 if x > 0 else 4)
        k.add(dark, tube([(0.13 * x, 0.9, 0), (0.15 * x, 0.64, 0.02), (0.145 * x, 0.42, 0.03)], [0.125, 0.115, 0.085], 9), leg)
        k.add(plate, lathe([(0.075, -0.07), (0.1, -0.04), (0.1, 0.04), (0.06, 0.09), (0, 0.1)], 8).at(0.147 * x, 0.42, 0.06, rx=0.9), leg)
        k.add(plate, tube([(0.145 * x, 0.4, 0.015), (0.145 * x, 0.24, -0.01), (0.145 * x, 0.1, 0.0)], [0.092, 0.115, 0.085], 9), leg)
        k.add(dark, box(0.17, 0.11, 0.31, 0.035, top=(0.8, 0.75)).at(0.145 * x, 0.055, 0.045), leg)
        k.add(yellow, box(0.012, 0.13, 0.03, 0.003).at(0.258 * x, 0.25, -0.01), leg, True)
        for i, (r, dy) in enumerate(((0.185, 0.0), (0.165, -0.075))):
            k.add(plate, lathe([(r, -0.055), (r * 1.04, -0.02), (r * 0.8, 0.09), (r * 0.35, 0.13), (0, 0.135)], 10).at(0.335 * x, 1.46 + dy, 0, rz=-0.4 * x), arm)
        k.add(coat, tube([(0.34 * x, 1.42, 0), (0.355 * x, 1.16, 0.0)], [0.09, 0.08], 9), arm)
        k.add(dark, ball(0.078, 9, 6).at(0.355 * x, 1.12, 0), arm)
        k.add(plate, tube([(0.355 * x, 1.12, 0.0), (0.355 * x, 0.96, 0.0), (0.35 * x, 0.82, 0.0)], [0.075, 0.09, 0.062], 9), arm)
        k.add(coat, sheet(lambda u, v, x=x: (x * (0.02 + (0.26 + 0.12 * v) * u), 0.98 - 0.78 * v + 0.06 * u * v, -0.19 - 0.17 * v + 0.12 * u * u + 0.02 * math.sin(u * 9) * v), 6, 6, 0.024))
        k.add(deep, sheet(lambda u, v, x=x: (x * (0.13 + 0.12 * u), 1.0 - 0.4 * v - 0.03 * u, 0.19 - 0.17 * u * u + 0.05 * v), 3, 4, 0.022))
        k.add(dark, box(0.07, 0.1, 0.05, 0.012).at(0.085 * x, 0.93, 0.225))  # magazines
        k.add(yellow, box(0.02, 0.17, 0.012, 0.003).at(0.13 * x, 1.33, 0.238, rz=0.25 * x), 0, True)
    k.add(dark, box(0.1, 0.1, 0.1, 0.025).at(-0.35, 0.77, 0.02), 4)
    # The gun, muzzle down along the arm (3) so it points when the arm comes up: body, shroud, twin barrels, drum, stock
    k.add(gun, box(0.12, 0.34, 0.17, 0.02).at(0.31, 0.66, 0.02), 3)
    k.add(dark, box(0.09, 0.2, 0.11, 0.015).at(0.31, 0.41, 0.03), 3)
    for i in range(3):
        k.add(plate, box(0.1, 0.02, 0.122, 0.004).at(0.31, 0.35 + 0.05 * i, 0.03), 3)
    for z in (0.0, 0.065):
        k.add(gun, lathe([(0.016, 0.055), (0.033, 0.05), (0.033, 0.12), (0.022, 0.13), (0.022, 0.4)], 8).at(0.31, 0, z), 3)
    k.add(dark, lathe([(0.09, -0.05), (0.095, -0.03), (0.095, 0.03), (0.09, 0.05), (0, 0.055)], 11).at(0.31, 0.62, -0.13, rz=PI / 2) + box(0.05, 0.2, 0.06, 0.012).at(0.31, 0.86, -0.02), 3)
    k.add(pink, box(0.012, 0.26, 0.03, 0.003).at(0.375, 0.66, 0.05) + box(0.06, 0.012, 0.09).at(0.31, 0.5, 0.075), 3, True)
    k.add(coat, lathe([(0.24, 0.92), (0.23, 1.02), (0.3, 1.3), (0.29, 1.45), (0.16, 1.55)], 14, kz=0.74))
    k.add(plate, lathe([(0.262, 1.14), (0.31, 1.3), (0.302, 1.42), (0.2, 1.51)], 12, a0=-1.15, arc=2.3, kz=0.82))
    k.add(dark, box(0.13, 0.18, 0.05, 0.015).at(0, 1.3, 0.235))
    k.add(yellow, ball(0.026, 8, 5).at(0, 1.35, 0.262), 0, True)
    k.add(dark, lathe([(0.24, 0.9), (0.262, 0.925), (0.262, 0.975), (0.24, 1.0)], 14, kz=0.8))
    k.add(coat, sheet(lambda u, v: (math.sin((u - 0.5) * 4.9) * (0.17 + 0.05 * v), 1.5 + 0.17 * v, -0.01 - math.cos((u - 0.5) * 4.9) * (0.14 + 0.05 * v)), 10, 2, 0.026))  # a high collar
    # A chrome skull of a helmet: three lenses, a jaw grille, an aerial
    k.add(plate, melt([(ball(0.14, 12, 9, 0.95, 1.1, 1.05).at(0, 1.71, 0.0), plate), (box(0.17, 0.1, 0.13, 0.03).at(0, 1.6, 0.075), plate)], 0.02, 420, 2))
    k.add(dark, box(0.23, 0.085, 0.07, 0.025).at(0, 1.71, 0.115) + box(0.11, 0.05, 0.03, 0.01).at(0, 1.59, 0.142))
    for px, py, r in ((-0.065, 1.72, 0.03), (0.055, 1.728, 0.037), (0.008, 1.678, 0.02)):
        k.add(dark, lathe([(r * 1.35, 0), (r * 1.35, 0.03), (r, 0.032)], 10).at(px, py, 0.14, rx=PI / 2))
        k.add(yellow, ball(r, 9, 5, 1, 1, 0.5).at(px, py, 0.165), 0, True)
    for i in range(3):
        k.add(plate, box(0.01, 0.045, 0.012).at(-0.03 + 0.03 * i, 1.59, 0.16))
    k.add(dark, tube([(-0.13, 1.72, -0.02), (-0.15, 1.85, -0.04), (-0.17, 2.02, -0.07)], [0.02, 0.01, 0.005], 5) + lathe([(0.045, -0.02), (0.05, 0.0), (0.045, 0.02)], 9).at(-0.137, 1.71, -0.01, rz=PI / 2))
    return k


def drone():
    k = Model()
    shell, grey, dark, bl, pink, cyan = "#c9ced8", "#8d95a6", "#22232e", "#5a6070", "#ff2f8e", "#38ecff"
    k.add(shell, melt([(ball(0.22, 14, 9, 1.05, 0.62, 1.2).at(0, 0.32, -0.02), shell), (box(0.2, 0.1, 0.34, 0.03).at(0, 0.36, -0.12), shell)], 0.028, 280, 3))
    k.add(dark, box(0.24, 0.08, 0.42, 0.03, bot=(0.7, 0.8)).at(0, 0.2, -0.03))
    k.add(grey, lathe([(0.1, 0), (0.135, 0.02), (0.14, 0.07), (0.115, 0.1), (0.095, 0.085)], 14).at(0, 0.3, 0.17, rx=PI / 2))
    k.add(dark, lathe([(0.1, 0), (0.1, 0.02), (0, 0.022)], 14).at(0, 0.3, 0.235, rx=PI / 2))
    k.add(pink, ball(0.072, 11, 7, 1, 1, 0.6).at(0, 0.3, 0.255), 0, True)
    for i in range(3):  # shutter leaves over the lens
        k.add(dark, box(0.075, 0.03, 0.02, 0.006).at(math.sin(i * 2.09) * 0.082, 0.3 + math.cos(i * 2.09) * 0.082, 0.268, rz=-i * 2.09))
    k.add(dark, lathe([(0.03, 0), (0.05, 0.02), (0.05, 0.16), (0.034, 0.18), (0.034, 0.25), (0.022, 0.25)], 9).at(0, 0.125, 0.04, rx=PI / 2) + box(0.05, 0.08, 0.1, 0.012).at(0, 0.165, 0.06))  # the emitter
    k.add(cyan, ring(0.045, 0.009, 10, 4).at(0, 0.125, 0.23, rx=PI / 2) + box(0.17, 0.012, 0.02).at(0, 0.43, 0.08), 0, True)
    k.add(dark, box(0.012, 0.13, 0.1, 0.004, top=(1, 0.5)).at(0, 0.48, -0.2) + tube([(0.07, 0.44, -0.15), (0.08, 0.62, -0.2)], [0.008, 0.004], 4))
    for x in (-1, 1):
        k.add(dark, tube([(0.18 * x, 0.36, 0), (0.34 * x, 0.4, 0)], [(0.05, 0.03), (0.036, 0.022)], 7))
        k.add(shell, lathe([(0.2, 0.33), (0.225, 0.335), (0.235, 0.37), (0.225, 0.405), (0.2, 0.41), (0.19, 0.37), (0.2, 0.33)], 12).at(0.52 * x))
        k.add(cyan, ring(0.236, 0.008, 12, 3).at(0.52 * x, 0.37), 0, True)
        k.add(dark, box(0.38, 0.018, 0.03).at(0.52 * x, 0.335) + lathe([(0.04, 0.32), (0.05, 0.35), (0.03, 0.4), (0, 0.41)], 9).at(0.52 * x))
        for a in (0, PI / 2):
            k.add(bl, box(0.35, 0.008, 0.045, 0.0).warp(lambda p: Vector((p.x, p.y + p.z * (0.35 if p.x > 0 else -0.35), p.z))).at(0.52 * x, 0.385, 0, ry=a), 1 if x < 0 else 2)
        k.add(pink, box(0.03, 0.03, 0.05, 0.006).at(0.1 * x, 0.34, -0.29), 0, True)
        k.add(grey, tube([(0.09 * x, 0.18, 0.02), (0.15 * x, 0.06, 0.06), (0.13 * x, 0.0, 0.1)], [0.018, 0.014, 0.01], 5))  # parcel claws
    return k


def riot():
    k = Model()
    blue, deep, white, dark, red, cyan = "#3a5290", "#2a3a68", "#c6ccd8", "#1a1c28", "#ff4030", "#38ecff"
    for x in (-1, 1):
        leg, arm = (1 if x < 0 else 2), (3 if x > 0 else 4)
        k.add(dark, tube([(0.19 * x, 0.78, 0), (0.21 * x, 0.6, 0.02), (0.21 * x, 0.42, 0.02)], [0.14, 0.13, 0.1], 9), leg)
        k.add(blue, box(0.26, 0.2, 0.24, 0.05).at(0.215 * x, 0.6, 0.04), leg)
        k.add(blue, box(0.27, 0.34, 0.29, 0.055, top=(0.8, 0.8)).at(0.21 * x, 0.25, 0.0), leg)
        k.add(white, box(0.13, 0.24, 0.04, 0.015, bot=(0.7, 1)).at(0.21 * x, 0.27, 0.145, rx=-0.09) + box(0.3, 0.12, 0.42, 0.04, top=(0.8, 0.75)).at(0.21 * x, 0.06, 0.05), leg)
        k.add(blue, box(0.34, 0.3, 0.4, 0.07, top=(0.85, 0.85)).at(0.5 * x, 1.44, 0, rz=-0.12 * x), arm)
        k.add(white, box(0.35, 0.055, 0.41, 0.02).at(0.515 * x, 1.53, 0, rz=-0.12 * x), arm)
        k.add(dark, tube([(0.52 * x, 1.35, 0), (0.53 * x, 1.08, 0.02)], [0.105, 0.095], 9), arm)
        k.add(white, box(0.23, 0.32, 0.26, 0.05, bot=(0.85, 0.85)).at(0.53 * x, 0.89, 0.05), arm)
        k.add(deep, box(0.245, 0.06, 0.275, 0.015).at(0.53 * x, 0.95, 0.05), arm)
        k.add(dark, gauntlet(0.53 * x, 0.68, 0.07, 1.3), arm)
        k.add(dark, tube([(0.12 * x, 1.52, -0.28), (0.13 * x, 1.75, -0.3)], 0.045, 8))  # exhausts
        k.add(red, lathe([(0.05, 0), (0.052, 0.045), (0.035, 0.07), (0, 0.075)], 9).at(0.12 * x, 1.955, -0.01), 0, True)
        k.add(white, box(0.2, 0.16, 0.05, 0.02).at(0.13 * x, 1.4, 0.305, ry=0.28 * x))
    k.add(blue, box(0.78, 0.5, 0.52, 0.12, bot=(0.72, 0.8)).at(0, 1.3, 0))
    k.add(deep, box(0.46, 0.24, 0.2, 0.05).at(0, 1.42, -0.27))
    k.add(dark, tube([(0, 0.74, 0), (0, 1.12, 0)], [0.24, 0.27], 11, 0.8))
    for i in range(3):
        k.add(deep, lathe([(0.25, 0), (0.27, 0.02), (0.25, 0.05)], 12, kz=0.8).at(0, 0.88 + 0.075 * i))
    k.add(blue, box(0.36, 0.16, 0.34, 0.05, bot=(0.7, 0.8)).at(0, 0.76, 0))
    k.add(cyan, box(0.1, 0.05, 0.02, 0.005).at(0, 1.22, 0.285) + box(0.05, 0.1, 0.02, 0.005).at(0, 1.22, 0.286), 0, True)
    # A bucket of a head sunk between the shoulders
    k.add(white, box(0.36, 0.3, 0.36, 0.08, top=(0.85, 0.85)).at(0, 1.79, 0.01))
    k.add(deep, box(0.37, 0.05, 0.37, 0.02).at(0, 1.9, 0.01) + box(0.2, 0.1, 0.08, 0.025).at(0, 1.68, 0.18))
    k.add(dark, box(0.33, 0.11, 0.1, 0.03).at(0, 1.795, 0.155))
    k.add(cyan, box(0.27, 0.03, 0.03, 0.006).at(0, 1.8, 0.205), 0, True)
    # The shield (5): hard light in a steel frame, its owner showing through
    for x in (-0.46, 0.46):
        k.add(white, box(0.05, 0.44, 0.05, 0.012).at(x - 0.1, 0.62, 0.61) + box(0.05, 0.44, 0.05, 0.012).at(x - 0.1, 1.36, 0.61), 5)
        k.add(cyan, box(0.03, 1.4, 0.03).at(x - 0.1, 0.98, 0.635), 5, True)
    for y, w in ((0.29, 0.92), (1.67, 0.92)):
        k.add(white, box(w, 0.06, 0.05, 0.015).at(-0.1, y, 0.61), 5)
        k.add(cyan, box(w - 0.1, 0.02, 0.03).at(-0.1, y + (0.045 if y < 1 else -0.045), 0.635), 5, True)
    for i in range(6):
        k.add(cyan, box(0.86, 0.014, 0.014).at(-0.1, 0.46 + i * 0.21, 0.63), 5, True)
    for dx in (-0.2, 0, 0.2):
        k.add(cyan, box(0.014, 1.3, 0.014).at(-0.1 + dx, 0.98, 0.63), 5, True)
    k.add(dark, box(0.3, 0.42, 0.07, 0.025).at(-0.1, 1.0, 0.58), 5)
    k.add(white, box(0.2, 0.05, 0.03, 0.01).at(-0.1, 1.08, 0.625), 5)
    return k


KINDS = {"knight": knight, "gargoyle": gargoyle, "archer": archer, "hollow_regent": hollow_regent, "burrower": burrower, "shardling": shardling, "bat": bat, "deep_maw": deep_maw, "maw_segment": maw_segment,
         "goblin": goblin, "mage": mage, "golem": golem, "beetle": beetle, "goblin_king": goblin_king, "ganger": ganger, "gunner": gunner, "drone": drone, "riot": riot, "zero_day": zero_day,
         "husk": husk, "listener": listener, "puffer": puffer, "scavenger": scavenger, "first_host": first_host}
