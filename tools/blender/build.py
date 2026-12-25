"""Builds the enemies' and heroes' bodies and the worlds' pieces into assets/:  blender -b --factory-startup -P tools/blender/build.py

Each file is gzip over: a uint32 header length, a JSON header, then arrays, each padded to 4 bytes.
enemies.bin  { size, kinds: { kind: { v, i, at, lo, hi } } }: int16 positions in the box lo..hi, int8 normals, uint8 sRGB
             colours, uint8 parts, uint16 indices.
heroes.bin   { size, kinds: { kind: { pal: ["#rrggbb"], parts: [{ j, m, v, i, at, lo, hi }] } } }, one part a joint and
             material (0 plain, 1 mask, 2 gear, 3 blade): positions and normals as above, then 4 bytes a vertex: palette
             index, occlusion, edge wear, whether the afterimage keeps it; uint16 indices.
props.bin    the same, j empty and m 0 plain or 1 glowing.
world/bodies.js reads them all; their checksums are written into it, so a browser never pairs it with an older file.
"""
import gzip, json, os, re, struct, sys, time, zlib
from array import array
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy  # noqa: E402
import enemies, heroes, props  # noqa: E402
from kit import M, bake  # noqa: E402

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..")
pad = lambda b: b + b"\0" * (-len(b) % 4)
b8 = lambda v: max(0, min(255, round(v * 255)))


def shape(P, N):  # -> the box, packed positions and normals
    assert len(P) < 65536
    lo = [min(p[a] for p in P) for a in range(3)]
    hi = [max(p[a] for p in P) for a in range(3)]
    q = lambda v, a: round((v - lo[a]) / max(hi[a] - lo[a], 1e-6) * 65535 - 32768)
    data = pad(array("h", [q(p[a], a) for p in P for a in range(3)]).tobytes())
    return {"lo": [round(x, 5) for x in lo], "hi": [round(x, 5) for x in hi]}, data + pad(array("b", [round(max(-1, min(1, n[a])) * 127) for n in N for a in range(3)]).tobytes())


indices = lambda T: pad(array("H", [i for t in T for i in t]).tobytes())


def write(name, kinds, body):
    js = json.dumps({"size": len(body), "kinds": kinds}, separators=(",", ":")).encode()
    js += b" " * (-len(js) % 4)
    data = gzip.compress(struct.pack("<I", len(js)) + js + body, 9, mtime=0)
    open(os.path.join(ROOT, "assets", name), "wb").write(data)
    loader = os.path.join(ROOT, "src", "world", "bodies.js")
    src = open(loader).read()
    open(loader, "w").write(re.sub(re.escape(name) + r"\?v=[0-9a-f]+", f"{name}?v={zlib.crc32(data):08x}", src))
    print("wrote", name, len(data), "bytes")


def clean():
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)


kinds, body = {}, b""
for kind, make in enemies.KINDS.items():
    clean()
    P, N, C, Q, T = make().finish()
    h, data = shape(P, N)
    kinds[kind] = {"v": len(P), "i": len(T) * 3, **h, "at": len(body)}
    body += data + pad(array("B", [b8(c[a]) for c in C for a in range(3)]).tobytes()) + pad(array("B", Q).tobytes()) + indices(T)
    print(f"{kind}: {len(T)} triangles")
write("enemies.bin", kinds, body)



def pack(kinds, body, kind, parts, pal):  # parts: [(j, m, positions, normals, colour index, occlusion, wear, ghost, triangles)]
    out = []
    for j, m, P, N, K, A, W, G, T in parts:
        h, data = shape(P, N)
        out.append({"j": j, "m": m, "v": len(P), "i": len(T) * 3, **h, "at": len(body)})
        body += data + array("B", [x for k, a, w, g in zip(K, A, W, G) for x in (k, b8(a), b8(w), g)]).tobytes() + indices(T)
    kinds[kind] = {"pal": pal, "parts": out}
    print(f"{kind}: {sum(len(p[8]) for p in parts)} triangles")
    return body


kinds, body = {}, b""
for kind, make in heroes.HEROES.items():
    clean()
    parts, pal = heroes.groups(make())
    body = pack(kinds, body, kind, parts, pal)
write("heroes.bin", kinds, body)

kinds, body = {}, b""
for kind, make in props.PROPS.items():
    clean()
    k = make()
    ms = [q[0] for q in k.p]
    ground = [] if any(w in kind for w in props.FLAT) else [M([(-9, -0.03, 9), (9, -0.03, 9), (9, -0.03, -9), (-9, -0.03, -9)], [(0, 1, 2, 3)])]
    pal, parts = [], {}
    for (m, c, _, glow), (src, nr, shade, edge, tri) in zip(k.p, bake(ms, k.hard, 0.6, 0.5, ms + ground)):
        hx = "#" + "".join(f"{b8(x):02x}" for x in c)
        if hx not in pal:
            pal.append(hx)
        g = parts.setdefault(int(glow), [[], [], [], [], [], [], []])
        n = len(g[0])
        g[0] += [m.v[i] for i in src]; g[1] += nr; g[2] += [pal.index(hx)] * len(src)
        g[3] += [1] * len(src) if glow else shade; g[4] += [0] * len(src) if glow else edge; g[5] += [0] * len(src)
        g[6] += [tuple(i + n for i in t) for t in tri]
    body = pack(kinds, body, kind, [("", m, *g) for m, g in sorted(parts.items())], pal)
write("props.bin", kinds, body)
