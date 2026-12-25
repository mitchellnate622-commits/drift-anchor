"""Modelling kit for the game's enemies (Blender 5.2, run headless by build.py).

Everything is in the game's own axes: x to the enemy's left, y up, z forward, metres, feet at y = 0. A model is a list of
pieces, each with a colour, a joint (part id: src/world/models.js ENEMY_PIVOTS) and whether it glows. finish() bakes
occlusion and edge wear into the vertex colours, so the game needs no textures.
"""
import math
import random
import bpy
import bmesh
from mathutils import Matrix, Vector, noise
from mathutils.bvhtree import BVHTree
from mathutils.geometry import tessellate_polygon

PI = math.pi


def rgb(h):
    h = h.lstrip("#")
    return Vector([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)])


class M:
    """A mesh in plain lists. c: one colour a vertex, or None for the piece's own; k: the same as "#rrggbb", unblended."""
    def __init__(s, v, f, c=None, k=None):
        s.v, s.f, s.c, s.k = [Vector(p) for p in v], [tuple(q) for q in f], c, k

    def at(s, x=0, y=0, z=0, rx=0, ry=0, rz=0, k=1, kx=1, ky=1, kz=1):  # turned x, then y, then z in place, as THREE's XYZ
        m = Matrix.Translation((x, y, z)) @ (Matrix.Rotation(rx, 4, "X") @ Matrix.Rotation(ry, 4, "Y") @ Matrix.Rotation(rz, 4, "Z")) @ Matrix.Diagonal((k * kx, k * ky, k * kz, 1))
        flip = kx * ky * kz < 0
        return M([m @ p for p in s.v], [q[::-1] for q in s.f] if flip else s.f, s.c, s.k)

    def __add__(s, o):
        n = len(s.v)
        c = None if s.c is None and o.c is None else (s.c or [None] * n) + (o.c or [None] * len(o.v))
        return M(s.v + o.v, s.f + [tuple(i + n for i in q) for q in o.f], c)

    def warp(s, fn):
        return M([fn(p.copy()) for p in s.v], s.f, s.c, s.k)


def _bm(m):
    bm = bmesh.new()
    vs = [bm.verts.new(p) for p in m.v]
    for q in m.f:
        try:
            bm.faces.new([vs[i] for i in q])
        except ValueError:
            pass
    bm.normal_update()
    return bm


def _un(bm):
    bm.verts.index_update()
    m = M([v.co for v in bm.verts], [[v.index for v in f.verts] for f in bm.faces])
    bm.free()
    return m


# ---- Shapes
def box(w, h, d, b=0.0, seg=1, top=(1, 1), bot=(1, 1)):
    """A block with bevelled edges; top, bot scale its upper and lower face (x, z)."""
    v = [(sx * w / 2 * t[0], y, sz * d / 2 * t[1]) for y, t in ((-h / 2, bot), (h / 2, top)) for sx, sz in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    m = M(v, [(0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)])
    if not b:
        return m
    bm = _bm(m)
    bmesh.ops.bevel(bm, geom=bm.edges[:], offset=b, segments=seg, profile=0.7, affect="EDGES")
    return _un(bm)


def lathe(prof, n=12, a0=0.0, arc=2 * PI, kz=1.0):
    """prof [(radius, y)] from the bottom up, spun round y. A radius of 0 closes an end."""
    full = arc > 2 * PI - 1e-3
    v, rows = [], []
    for r, y in prof:
        if r < 1e-5:
            v.append((0, y, 0)); rows.append([len(v) - 1] * (n if full else n + 1))
        else:
            row = []
            for i in range(n if full else n + 1):
                a = a0 + arc * i / n
                v.append((math.sin(a) * r, y, math.cos(a) * r * kz)); row.append(len(v) - 1)
            rows.append(row)
    f = []
    for lo, hi in zip(rows[:-1], rows[1:]):
        for i in range(n):
            j = (i + 1) % n if full else i + 1
            q = [lo[i], lo[j], hi[j], hi[i]]
            q = [k for t, k in enumerate(q) if k not in q[:t]]
            if len(q) > 2:
                f.append(q)
    return M(v, f)


def tube(pts, rad, n=8, flat=1.0, up=(0, 0, 1), cap=True):
    """A limb along pts with a radius at each (or (wide, thick)); flat squashes it along its second axis."""
    P = [Vector(p) for p in pts]
    R = [(r, r * flat) if not isinstance(r, tuple) else r for r in (rad if isinstance(rad, (list, tuple)) else [rad] * len(P))]
    v, rows = [], []
    side = None
    for i, p in enumerate(P):
        t = (P[min(i + 1, len(P) - 1)] - P[max(i - 1, 0)]).normalized()
        if side is None:
            side = Vector(up).cross(t)
            if side.length < 1e-3:
                side = Vector((0, 1, 0)).cross(t)  # running forward: wide is across, thick is up
        side = (side - t * side.dot(t)).normalized()
        nrm = t.cross(side)
        a, b = R[i]
        row = []
        for k in range(n):
            w = 2 * PI * k / n
            v.append(p + side * (math.cos(w) * a) + nrm * (math.sin(w) * b)); row.append(len(v) - 1)
        rows.append(row)
    f = [(lo[i], lo[(i + 1) % n], hi[(i + 1) % n], hi[i]) for lo, hi in zip(rows[:-1], rows[1:]) for i in range(n)]
    if cap:
        f += [tuple(rows[0][::-1]), tuple(rows[-1])]
    return M(v, f)


def horn(pts, r, n=6, flat=1.0, tip=0.004):
    k = len(pts) - 1
    return tube(pts, [max(tip, r * (1 - (i / k) ** 1.3)) for i in range(k + 1)], n, flat)


def ball(r, n=12, m=8, kx=1, ky=1, kz=1):
    return lathe([(math.sin(PI * i / m) * r, -math.cos(PI * i / m) * r) for i in range(m + 1)], n).at(kx=kx, ky=ky, kz=kz)


def rock(r, seed=0, rough=0.25, sub=2, kx=1, ky=1, kz=1):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=r)
    for v in bm.verts:
        v.co *= 1 + rough * noise.noise(v.co * (1.6 / r) + Vector((seed * 7.3, seed * 3.1, 0)))
    return _un(bm).at(kx=kx, ky=ky, kz=kz)


def ring(R, r, n=16, m=6, kz=1.0):  # lying flat, round y
    v = [((R + math.cos(b) * r) * math.sin(a), math.sin(b) * r, (R + math.cos(b) * r) * math.cos(a) * kz) for a in [2 * PI * i / n for i in range(n)] for b in [2 * PI * j / m for j in range(m)]]
    return M(v, [(i * m + j, ((i + 1) % n) * m + j, ((i + 1) % n) * m + (j + 1) % m, i * m + (j + 1) % m) for i in range(n) for j in range(m)])


def sheet(fn, nu, nv, thick=0.02):
    """Cloth: fn(u, v) -> point for u, v in 0..1, given a thickness."""
    p = [Vector(fn(u / nu, v / nv)) for v in range(nv + 1) for u in range(nu + 1)]
    W = nu + 1
    f = [(v * W + u, v * W + u + 1, (v + 1) * W + u + 1, (v + 1) * W + u) for v in range(nv) for u in range(nu)]
    bm = _bm(M(p, f))
    nr = [v.normal.copy() for v in bm.verts]
    bm.free()
    n = len(p)
    q = p + [a - b * thick for a, b in zip(p, nr)]
    rim = [u for u in range(nu)] + [v * W + nu for v in range(nv)] + [nv * W + u for u in range(nu, 0, -1)] + [v * W for v in range(nv, 0, -1)]
    m = M(q, f + [tuple(i + n for i in x[::-1]) for x in f] + [(rim[(i + 1) % len(rim)], rim[i], rim[i] + n, rim[(i + 1) % len(rim)] + n) for i in range(len(rim))])
    vol = sum(m.v[x[0]].cross(m.v[x[i]]).dot(m.v[x[i + 1]]) for x in m.f for i in range(1, len(x) - 1))
    return m if vol > 0 else M(m.v, [x[::-1] for x in m.f])  # faces out, whichever way fn runs


def hood(cy, rx, ry, front, back, amax=2.35, peak=0.0, brow=0.0, thick=0.022, nu=16, nv=7):
    """A round hood: arches from jaw over the crown to jaw, one behind the other, closing at the back of the head. Its
    mouth is a circle round the face at z = front. peak: how far the crown is drawn out behind; brow: how far the
    top of the rim leans over the face. -> (hood, its rolled rim)"""
    def at(u, v):
        a = (u - 0.5) * 2 * (amax + (PI - amax) * min(1, v * 1.6))  # behind the jaw it goes all the way round the neck
        f = math.sqrt(max(0.0, 1 - (0.999 * v) ** 2.4))
        top = max(0.0, math.cos(a)) ** 2
        return Vector((math.sin(a) * rx * f, cy + math.cos(a) * ry * f - peak * 0.35 * top * v * v, front + (back - front) * v + brow * top * (1 - v) - peak * top * v ** 2.5))
    rim = tube([at(i / nu, 0.0) for i in range(nu + 1)], thick * 0.75, 6)
    return sheet(at, nu, nv, thick), rim


def blade(outline, t, edge=0.35):
    """A flat blade from its outline [(z, y)] (point first or last): thick t down the middle, thin at the rim."""
    n = len(outline)
    cz, cy = sum(p[0] for p in outline) / n, sum(p[1] for p in outline) / n
    inner = [(cz + (z - cz) * (1 - edge), cy + (y - cy) * (1 - edge)) for z, y in outline]
    v = [(0, y, z) for z, y in outline] + [(t / 2, y, z) for z, y in inner] + [(-t / 2, y, z) for z, y in inner]
    area = sum(outline[i][0] * outline[(i + 1) % n][1] - outline[(i + 1) % n][0] * outline[i][1] for i in range(n))
    f = [tuple(range(n, 2 * n)), tuple(range(3 * n - 1, 2 * n - 1, -1))]
    for i in range(n):
        j = (i + 1) % n
        f += [(i, j, j + n, i + n), (j, i, i + 2 * n, j + 2 * n)]
    m = M(v, f)
    return m if area < 0 else M(m.v, [q[::-1] for q in m.f])


# ---- Flesh: shapes melted together. Each source is (shape, colour); a vertex takes the colour of the nearest source.
def melt(parts, voxel=0.03, tris=900, smooth=4, blend=0.03):
    v = M([], [])
    for m, _ in parts:
        v = v + M(m.v, m.f)
    me = bpy.data.meshes.new("melt")
    me.from_pydata(v.v, [], v.f)
    o = bpy.data.objects.new("melt", me)
    bpy.context.collection.objects.link(o)
    r = o.modifiers.new("r", "REMESH"); r.mode = "VOXEL"; r.voxel_size = voxel
    s = o.modifiers.new("s", "SMOOTH"); s.factor = 0.5; s.iterations = smooth
    dg = bpy.context.evaluated_depsgraph_get()
    n = len(o.evaluated_get(dg).data.loop_triangles) or sum(len(p.vertices) - 2 for p in o.evaluated_get(dg).data.polygons)
    d = o.modifiers.new("d", "DECIMATE"); d.ratio = min(1, tris / max(1, n))
    dg = bpy.context.evaluated_depsgraph_get()
    e = o.evaluated_get(dg).data
    out = M([p.co.copy() for p in e.vertices], [tuple(q.vertices) for q in e.polygons])
    bpy.data.objects.remove(o); bpy.data.meshes.remove(me)
    trees = [(BVHTree.FromPolygons(m.v, m.f), rgb(c)) for m, c in parts]
    out.c, out.k = [], []
    for p in out.v:
        ds = []
        for t, c in trees:
            loc, nr, _, dist = t.find_nearest(p)
            inside = (p - loc).dot(nr) < 0
            ds.append((-dist if inside else dist, c))
        lo = min(q[0] for q in ds)
        out.k.append(parts[[q[0] for q in ds].index(lo)][1])
        w = [(max(0.0, 1 - (q[0] - lo) / blend), q[1]) for q in ds]
        t = sum(a for a, _ in w)
        out.c.append(sum((c * a for a, c in w), Vector((0, 0, 0))) / t)
    return out


class Model:
    def __init__(s, hard=50):  # hard: edges sharper than this (degrees) stay crisp; low for stone and crystal
        s.p, s.hard = [], hard

    def add(s, color, m, part=0, glow=False):
        s.p.append((m, rgb(color), part, glow))

    def pair(s, color, fn, parts=(0, 0), glow=False):
        """fn(side) for the left (x > 0, side 1) and the right (-1); parts (right, left) as the pivots list them."""
        for x in (-1, 1):
            s.add(color, fn(x), parts[0] if x < 0 else parts[1], glow)

    def finish(s, ao=0.62, reach=0.45, wear=0.16):
        """-> positions, normals, colours (0..1 sRGB), parts, triangles: occlusion darkens hollows, wear lights edges."""
        P, N, C, Q, T = [], [], [], [], []
        for (m, col, part, glow), (src, nr, shade, edge, tri) in zip(s.p, bake([q[0] for q in s.p], s.hard, ao, reach)):
            n = len(P)
            T += [tuple(i + n for i in t) for t in tri]
            for i, a, b, w in zip(src, nr, shade, edge):
                c = m.c[i] if m.c and m.c[i] is not None else col
                if not glow:
                    c = c * b
                    c = c + (Vector((1, 1, 1)) - c) * (wear * w * b)
                P.append(m.v[i]); N.append(a); C.append(c); Q.append(part + (16 if glow else 0))
        return P, N, C, Q, T


def bake(ms, hard=50, ao=0.62, reach=0.45, near=None):
    """For each mesh: the source vertex, normal, occlusion (1 open) and edge wear of every vertex it needs (split where an
    edge is sharper than `hard` degrees), and its triangles. near: the meshes that shade them (all of them)."""
    allv, allf = [], []
    for m in near or ms:
        n = len(allv)
        allv += m.v
        allf += [tuple(i + n for i in q) for q in m.f]
    tree = BVHTree.FromPolygons(allv, allf)
    rnd = random.Random(1)
    dirs = []
    while len(dirs) < 40:
        d = Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(-1, 1)))
        if 0.1 < d.length < 1:
            dirs.append(d.normalized())
    lim = math.cos(math.radians(hard))
    out = []
    for m in ms:
        fn = []
        for q in m.f:
            a = Vector((0, 0, 0))
            for i in range(1, len(q) - 1):
                a += (m.v[q[i]] - m.v[q[0]]).cross(m.v[q[i + 1]] - m.v[q[0]])
            fn.append(a)
        byv = [[] for _ in m.v]
        for fi, q in enumerate(m.f):
            for i in q:
                byv[i].append(fi)
        unit = [a.normalized() if a.length > 1e-12 else Vector((0, 1, 0)) for a in fn]
        seen, shade, edge = {}, {}, {}
        src, nor, tri = [], [], []
        for fi, q in enumerate(m.f):
            ids = []
            for i in q:
                nr = Vector((0, 0, 0))
                for g in byv[i]:
                    if unit[g].dot(unit[fi]) > lim:
                        nr += fn[g]
                nr = nr.normalized() if nr.length > 1e-12 else unit[fi]
                key = (i, round(nr.x, 2), round(nr.y, 2), round(nr.z, 2))
                if key not in seen:
                    if i not in shade:
                        av = sum((unit[g] for g in byv[i]), Vector((0, 0, 0)))
                        av = av.normalized() if av.length > 1e-6 else nr
                        hit = tot = 0.0
                        for d in dirs:
                            c = d.dot(av)
                            if c < 0:
                                d, c = -d, -c
                            if c < 0.05:
                                continue
                            tot += c
                            h = tree.ray_cast(m.v[i] + av * 0.006, d, reach)
                            if h[0] is not None:
                                hit += c * (1 - h[3] / reach)
                        shade[i] = 1 - ao * (hit / max(tot, 1e-6)) ** 0.8
                        edge[i] = min(1.0, max(0.0, (1 - min(unit[g].dot(av) for g in byv[i])) * 2.2))
                    seen[key] = len(src)
                    src.append(i); nor.append(nr)
                ids.append(seen[key])
            if len(ids) < 5:
                tri += [(ids[0], ids[i], ids[i + 1]) for i in range(1, len(ids) - 1)]
                continue
            for t in tessellate_polygon([[m.v[i] for i in q]]):  # a notched outline is no fan
                a, b, c = (m.v[q[i]] for i in t)
                tri.append(tuple(ids[i] for i in (t if (b - a).cross(c - a).dot(fn[fi]) > 0 else t[::-1])))
        out.append((src, nor, [shade[i] for i in src], [edge[i] for i in src], tri))
    return out
