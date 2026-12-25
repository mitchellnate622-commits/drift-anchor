"""Builds every enemy's body into assets/enemies.bin:  blender -b --factory-startup -P tools/blender/build.py [-- kind ...]

The file: a uint32 header length, a JSON header { size, kinds: { kind: { v, i, at, lo, hi } } }, then per kind int16 positions in the box
lo..hi, int8 normals, uint8 sRGB colours, uint8 parts and uint16 indices, each array padded to 4 bytes. With kinds named
after "--" only those are rebuilt; the others keep what the file has.
"""
import json, os, re, struct, sys, time, zlib
from array import array
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy  # noqa: E402
import enemies  # noqa: E402

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "assets", "enemies.bin")
only = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
pad = lambda b: b + b"\0" * (-len(b) % 4)

old = {}
if only and os.path.exists(OUT):
    raw = open(OUT, "rb").read()
    n = struct.unpack("<I", raw[:4])[0]
    head = json.loads(raw[4:4 + n])["kinds"]
    keys = sorted(head, key=lambda k: head[k]["at"])
    ends = [head[k]["at"] for k in keys[1:]] + [len(raw) - 4 - n]
    old = {k: (head[k], raw[4 + n + head[k]["at"]:4 + n + e]) for k, e in zip(keys, ends)}

head, body = {}, b""
for kind, make in enemies.KINDS.items():
    if only and kind not in only and kind in old:
        h, data = old[kind]
    else:
        t = time.time()
        for o in list(bpy.data.objects):
            bpy.data.objects.remove(o)
        P, N, C, Q, T = make().finish()
        assert len(P) < 65536, kind
        lo = [min(p[a] for p in P) for a in range(3)]
        hi = [max(p[a] for p in P) for a in range(3)]
        q = lambda v, a: round((v - lo[a]) / max(hi[a] - lo[a], 1e-6) * 65535 - 32768)
        b8 = lambda v: max(0, min(255, round(v * 255)))
        data = pad(array("h", [q(p[a], a) for p in P for a in range(3)]).tobytes())
        data += pad(array("b", [round(max(-1, min(1, n[a])) * 127) for n in N for a in range(3)]).tobytes())
        data += pad(array("B", [b8(c[a]) for c in C for a in range(3)]).tobytes())
        data += pad(array("B", Q).tobytes()) + pad(array("H", [i for t3 in T for i in t3]).tobytes())
        h = {"v": len(P), "i": len(T) * 3, "lo": [round(x, 5) for x in lo], "hi": [round(x, 5) for x in hi]}
        print(f"{kind}: {len(T)} triangles, {len(P)} vertices, {time.time() - t:.1f} s")
    head[kind] = {**h, "at": len(body)}
    body += data
js = json.dumps({"size": len(body), "kinds": head}, separators=(",", ":")).encode()
js += b" " * (-len(js) % 4)
os.makedirs(os.path.dirname(OUT), exist_ok=True)
data = struct.pack("<I", len(js)) + js + body
open(OUT, "wb").write(data)
LOADER = os.path.join(os.path.dirname(OUT), "..", "src", "world", "enemyMeshes.js")
src = open(LOADER).read()
open(LOADER, "w").write(re.sub(r"enemies\.bin\?v=[0-9a-f]+", f"enemies.bin?v={zlib.crc32(data):08x}", src))
print("wrote", os.path.normpath(OUT), len(data), "bytes")
