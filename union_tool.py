#!/usr/bin/env python3
"""union_tool.py - PartOperationAsset -> UnionOperation, with bulk download.

The command-line companion to Studlab (https://maximum9000.github.io/studlab/)
It rebuilds the fuller tool that converter.py was trimmed down from:
  * reads LZ4, Zstandard (needs `pip install zstandard`), uncompressed and gzipped files
  * writes UnionOperations with CustomPhysicalProperties and, when the asset has it,
    its collision data (PhysicalConfigData, stored through an SSTR chunk)
  * packs many unions into one model, LZ4-compresses the output
  * saves each union's original parts (ChildData) as their own .rbxm
  * bulk-downloads SolidModel assets by ID with a Roblox Open Cloud API key

Usage
  python union_tool.py                         interactive menu (drag files in, or paste IDs)
  python union_tool.py convert a.rbxm b.rbxm   convert files (results go into a new "converted" folder)
  python union_tool.py convert "C:\\Users\\me\\Downloads"   convert every model file in a folder
  python union_tool.py fetch "8418226035 8418226089" --convert
  python union_tool.py fetch assets.txt --convert --one-model Unions
  python union_tool.py cloud --help            Roblox Open Cloud: data stores, messaging, Luau, bans,
                                               uploads, place publishing, and any API by its ID
  python union_tool.py cloud ops datastore     search every Open Cloud operation
  python union_tool.py cloud place 1818 --versions 1-20   download place versions as .rbxl
  python union_tool.py --help                  every option
"""
import argparse, gzip, io, json, os, re, struct, sys, time, urllib.error, urllib.parse, urllib.request, zipfile

MAGIC = b"<roblox!\x89\xff\r\n\x1a\n"
API = os.environ.get("UNION_TOOL_API", "https://apis.roblox.com/asset-delivery-api/v1/assetId/")
MATERIALS = {"Plastic": 256, "SmoothPlastic": 272, "Neon": 288, "Wood": 512, "WoodPlanks": 528, "Marble": 784,
             "Basalt": 788, "Slate": 800, "CrackedLava": 804, "Concrete": 816, "Limestone": 820, "Granite": 832,
             "Pavement": 836, "Brick": 848, "Pebble": 864, "Cobblestone": 880, "Rock": 896, "Sandstone": 912,
             "CorrodedMetal": 1040, "DiamondPlate": 1056, "Foil": 1072, "Metal": 1088, "Grass": 1280,
             "LeafyGrass": 1284, "Sand": 1296, "Fabric": 1312, "Snow": 1328, "Mud": 1344, "Ground": 1360,
             "Asphalt": 1376, "Salt": 1392, "Ice": 1536, "Glacier": 1552, "Glass": 1568, "ForceField": 1584}
COLLISION = {"default": 0, "hull": 1, "box": 2, "precise": 3, "preciseconvexdecomposition": 3}
RENDER = {"automatic": 0, "precise": 1, "performance": 2}


# ---------------------------------------------------------------- LZ4 block format
def lz4_decompress(src: bytes, size: int) -> bytes:
    dst = bytearray(size)
    s = d = 0
    n = len(src)
    while s < n:
        token = src[s]; s += 1
        lit = token >> 4
        if lit == 15:
            while True:
                x = src[s]; s += 1; lit += x
                if x != 255: break
        if d + lit > size or s + lit > n: raise ValueError("LZ4 data is corrupt (literal overrun)")
        dst[d:d + lit] = src[s:s + lit]; d += lit; s += lit
        if s >= n: break
        off = src[s] | (src[s + 1] << 8); s += 2
        ml = (token & 15) + 4
        if ml == 19:
            while True:
                x = src[s]; s += 1; ml += x
                if x != 255: break
        m = d - off
        if off == 0 or m < 0 or d + ml > size: raise ValueError("LZ4 data is corrupt (bad match)")
        if off >= ml:
            dst[d:d + ml] = dst[m:m + ml]; d += ml
        else:
            for _ in range(ml):
                dst[d] = dst[m]; d += 1; m += 1
    return bytes(dst[:d])


def lz4_compress(src: bytes) -> bytes:
    """Greedy LZ4 block compressor; produces exactly the same bytes as the website's."""
    n = len(src)
    out = bytearray()
    anchor = i = 0

    def put_len(v):
        while v >= 255: out.append(255); v -= 255
        out.append(v)

    def emit(end, off, ml):
        lit, mc = end - anchor, ml - 4
        out.append((min(lit, 15) << 4) | (min(mc, 15) if off else 0))
        if lit >= 15: put_len(lit - 15)
        out.extend(src[anchor:end])
        if off:
            out.append(off & 255); out.append(off >> 8)
            if mc >= 15: put_len(mc - 15)

    if n >= 13:
        table = [-1] * 65536
        mflimit, matchlimit = n - 12, n - 5
        while i < mflimit:
            seq = int.from_bytes(src[i:i + 4], "little")
            h = ((seq * 2654435761) & 0xFFFFFFFF) >> 16
            ref = table[h]; table[h] = i
            if ref >= 0 and i - ref < 65536 and src[ref:ref + 4] == src[i:i + 4]:
                ml = 4
                while i + ml < matchlimit and src[ref + ml] == src[i + ml]: ml += 1
                emit(i, i - ref, ml); i += ml; anchor = i
            else:
                i += 1
    emit(n, 0, 0)
    return bytes(out)


# ---------------------------------------------------------------- reading
def _zstd(body: bytes, size: int) -> bytes:
    try:
        import zstandard
    except ImportError:
        raise RuntimeError("this file uses Zstandard chunks; run: pip install zstandard")
    return zstandard.ZstdDecompressor().decompress(body, max_output_size=size)


def read_chunks(raw: bytes):
    if raw[:2] == b"\x1f\x8b": raw = gzip.decompress(raw)
    if raw[:14] != MAGIC:
        head = raw[:64].decode("utf-8", "replace").lstrip("﻿").lstrip()
        if re.match(r"(<\?xml[^>]*>\s*)?<roblox[\s>]", head): raise ValueError("XML model (.rbxmx); save it from Studio as binary .rbxm")
        if head[:1] in "{[": raise ValueError("a JSON reply, not a model (download refused?)")
        if head[:5].lower() in ("<!doc", "<html"): raise ValueError("a web page, not a model (sign-in needed?)")
        raise ValueError("not a binary Roblox model (missing <roblox! header)")
    version, classes, instances = struct.unpack_from("<HII", raw, 14)
    o, chunks = 32, []
    while o + 16 <= len(raw):
        name = raw[o:o + 4].rstrip(b"\0").decode("ascii", "replace")
        comp, size = struct.unpack_from("<II", raw, o + 4); o += 16
        if comp == 0:
            data, codec = raw[o:o + size], "none"; o += size
        else:
            body = raw[o:o + comp]; o += comp
            if body[:4] == b"\x28\xb5\x2f\xfd": data, codec = _zstd(body, size), "zstd"
            else: data, codec = lz4_decompress(body, size), "lz4"
        chunks.append((name, codec, data))
        if name == "END": break
    return {"version": version, "classes": classes, "instances": instances}, chunks


def _lane(d, p, n, k):
    q = p + k * 4 * n
    return (d[q] << 24) | (d[q + n] << 16) | (d[q + 2 * n] << 8) | d[q + 3 * n]


def _unrot_f32(u):
    u = ((u >> 1) | (u << 31)) & 0xFFFFFFFF
    return struct.unpack(">f", struct.pack(">I", u))[0]


CSG_KEY = bytes([86, 46, 110, 88, 49, 32, 48, 4, 52, 105, 12, 119, 12, 1, 94, 0, 26, 96, 55, 105, 29, 82, 43, 7, 79, 36, 89, 101, 83, 4, 122])


def mesh_info(m: bytes):
    """Exact size of a union mesh: CSGMDL v2/v4 (XOR-obfuscated, 84-byte vertices) or v5 (plain positions)."""
    if len(m) < 16 or m[:6] != b"\x15\x7d\x29\x15\x75\x6c": return None
    ver = m[6] ^ 48
    plain = lambda off, n: bytes(m[off + i] ^ CSG_KEY[(off + i) % 31] for i in range(n))
    pts = []
    if ver in (2, 4):
        if len(m) < 50: return None
        count, vsize = struct.unpack("<II", plain(42, 8))
        if vsize != 84 or 50 + count * 84 > len(m): return None
        pts = [struct.unpack("<3f", plain(50 + i * 84, 12)) for i in range(count)]
    elif ver == 5:
        count = struct.unpack_from("<H", m, 10)[0]
        if 12 + count * 12 > len(m): return None
        pts = [struct.unpack_from("<3f", m, 12 + i * 12) for i in range(count)]
    if not pts: return {"version": ver}
    return {"version": ver, "vertices": len(pts), "size": tuple(max(p[k] for p in pts) - min(p[k] for p in pts) for k in range(3))}


NORMALS = [(1, 0, 0), (0, 1, 0), (0, 0, 1), (-1, 0, 0), (0, -1, 0), (0, 0, -1)]


def _rot_from_id(i):
    r, u = NORMALS[(i - 1) // 6], NORMALS[(i - 1) % 6]
    b = (r[1] * u[2] - r[2] * u[1], r[2] * u[0] - r[0] * u[2], r[0] * u[1] - r[1] * u[0])
    return (r[0], u[0], b[0], r[1], u[1], b[1], r[2], u[2], b[2])


def _lane_i(d, p, n, k, i):
    q = p + k * 4 * n + i
    return (d[q] << 24) | (d[q + n] << 16) | (d[q + 2 * n] << 8) | d[q + 3 * n]


def _f32(v):  # round a double to float32, as the website does
    return struct.unpack("<f", struct.pack("<f", v))[0]


def summarise(raw: bytes):
    """Class counts and the bounding box of the parts in a model (ChildData parts sit in the union's own space)."""
    header, chunks = read_chunks(raw)
    classes, cls, cf, sz = {}, {}, {}, {}
    for name, _, d in chunks:
        if name == "INST":
            l = struct.unpack_from("<I", d, 4)[0]
            cn = d[8:8 + l].decode("utf-8", "replace"); n = struct.unpack_from("<I", d, 9 + l)[0]
            classes[cn] = classes.get(cn, 0) + n
            cls[struct.unpack_from("<I", d, 0)[0]] = (cn, n)
    for name, _, d in chunks:
        if name != "PROP": continue
        ci, l = struct.unpack_from("<II", d, 0)
        if ci not in cls: continue
        pn, t, p, n = d[8:8 + l].decode("utf-8", "replace"), d[8 + l], 9 + l, cls[ci][1]
        if pn == "size" and t == 0x0E:
            sz[ci] = [tuple(_unrot_f32(_lane_i(d, p, n, a, i)) for a in range(3)) for i in range(n)]
        if pn == "CFrame" and t == 0x10:
            rots = []
            for _ in range(n):
                rid = d[p]; p += 1
                if rid == 0: rots.append(struct.unpack_from("<9f", d, p)); p += 36
                else: rots.append(_rot_from_id(rid))
            cf[ci] = [(R, tuple(_unrot_f32(_lane_i(d, p, n, a, i)) for a in range(3))) for i, R in enumerate(rots)]
    lo, hi, parts = [float("inf")] * 3, [float("-inf")] * 3, 0
    for ci, (cn, n) in cls.items():
        if cn == "NegateOperation" or ci not in cf or ci not in sz: continue
        for i in range(n):
            (R, pos), s = cf[ci][i], sz[ci][i]
            for a in range(3):
                e = (abs(R[3 * a]) * s[0] + abs(R[3 * a + 1]) * s[1] + abs(R[3 * a + 2]) * s[2]) / 2
                lo[a] = min(lo[a], pos[a] - e); hi[a] = max(hi[a], pos[a] + e)
            parts += 1
    bounds = {"size": tuple(hi[a] - lo[a] for a in range(3)), "parts": parts} if parts else None
    return {"instances": header["instances"], "classes": classes, "bounds": bounds}


def parse_asset(raw: bytes) -> dict:
    header, chunks = read_chunks(raw)
    r = {"name": "Union", "mesh": b"", "child": b"", "size": None, "physics": None, "class": None, "parts": None, "props": {}}
    shared = []
    for name, _, d in chunks:
        if name == "SSTR":
            count, p = struct.unpack_from("<I", d, 4)[0], 8
            for _ in range(count):
                p += 16; l = struct.unpack_from("<I", d, p)[0]
                shared.append(d[p + 4:p + 4 + l]); p += 4 + l
    P = r["props"]
    for name, _, d in chunks:
        if name == "INST" and r["class"] is None:
            l = struct.unpack_from("<I", d, 4)[0]; r["class"] = d[8:8 + l].decode("utf-8", "replace")
        if name != "PROP" or struct.unpack_from("<I", d, 0)[0] != 0: continue
        nl = struct.unpack_from("<I", d, 4)[0]
        pname, typ, p = d[8:8 + nl].decode("utf-8", "replace"), d[8 + nl], 9 + nl
        if typ == 0x01:
            l = struct.unpack_from("<I", d, p)[0]; P[pname] = d[p + 4:p + 4 + l]
        elif typ == 0x1C:
            idx = _lane(d, p, (len(d) - p) // 4, 0)
            if idx < len(shared): P[pname] = shared[idx]
        elif typ == 0x0E and pname in ("InitialSize", "size"):
            n = (len(d) - p) // 12
            if n >= 1 and (pname == "InitialSize" or not r["size"]):
                r["size"] = tuple(_unrot_f32(_lane(d, p, n, k)) for k in range(3))
    if "Name" in P: r["name"] = P["Name"].decode("utf-8", "replace")
    r["mesh"] = P.get("MeshData") or (P["MeshData2"] if P.get("MeshData2", b"")[:6] == b"CSGMDL" else b"")
    r["child"] = P.get("ChildData") or (P["ChildData2"] if P.get("ChildData2", b"")[:14] == MAGIC else b"")
    for k in ["PhysicalConfigData", "PhysicsData"] + list(P):
        if k in ("MeshData", "ChildData", "Name"): continue
        if P.get(k, b"")[:6] == b"CSGPHS": r["physics"] = P[k]; break
    if r["child"][:14] == MAGIC:
        try: r["parts"] = summarise(r["child"])
        except Exception: pass
    b = r["parts"] and r["parts"]["bounds"]
    r["parts_size"] = b["size"] if b and all(0 < v < 1e6 for v in b["size"]) else None
    try: r["mesh_info"] = mesh_info(r["mesh"])
    except Exception: r["mesh_info"] = None
    ms = r["mesh_info"] and r["mesh_info"].get("size")
    r["mesh_size"] = ms if ms and all(0 < v < 1e6 for v in ms) else None
    if r["name"] == "Instance": r["name"] = "Union"   # PartOperationAssets keep Roblox's default name
    return r


# ---------------------------------------------------------------- writing
def _interleave(vals):
    n = len(vals); b = bytearray(4 * n)
    for i, v in enumerate(vals):
        b[i] = (v >> 24) & 255; b[n + i] = (v >> 16) & 255; b[2 * n + i] = (v >> 8) & 255; b[3 * n + i] = v & 255
    return bytes(b)


def _zigzag(v): return ((v << 1) ^ (v >> 31)) & 0xFFFFFFFF


def _rotf(f):
    v = struct.unpack(">I", struct.pack(">f", f))[0]
    return ((v << 1) | (v >> 31)) & 0xFFFFFFFF


def _refs(ids):
    out, prev = [], 0
    for i in ids: out.append(_zigzag(i - prev)); prev = i
    return _interleave(out)


def _floats(a): return _interleave([_rotf(x) for x in a])
def _vec3s(vs): return _floats([v[0] for v in vs]) + _floats([v[1] for v in vs]) + _floats([v[2] for v in vs])
def _strs(a): return b"".join(struct.pack("<I", len(s)) + s for s in a)
def _str(s): s = s.encode() if isinstance(s, str) else s; return struct.pack("<I", len(s)) + s


def _chunk(name: str, payload: bytes, compress: bool) -> bytes:
    head = name.encode().ljust(4, b"\0")
    if compress and name != "END" and len(payload) > 64:
        c = lz4_compress(payload)
        if len(c) < len(payload): return head + struct.pack("<III", len(c), len(payload), 0) + c
    return head + struct.pack("<III", 0, len(payload), 0) + payload


def build_model(unions, model=None, compress=True, physics=True) -> bytes:
    """unions: list of dicts with mesh, child, name, size, color, material, transparency,
    collision, render, anchored, can_collide, cast_shadow, use_part_color, physics."""
    z, n = compress, len(unions)
    sizes = [u.get("size") or (1, 2.5, 2.5) for u in unions]
    pos, x = [], 0.0
    for i in range(n):
        if i: x += sizes[i - 1][0] / 2 + 4 + sizes[i][0] / 2
        pos.append((x, 0.0, 0.0))
    ids, mref = list(range(n)), n
    prop = lambda cls, nm, t, body: _chunk("PROP", struct.pack("<I", cls) + _str(nm) + bytes([t]) + body, z)
    inst = lambda cls, nm, rs: _chunk("INST", struct.pack("<I", cls) + _str(nm) + b"\0" + struct.pack("<I", len(rs)) + _refs(rs), z)
    c = [_chunk("META", struct.pack("<I", 1) + _str("ExplicitAutoJoints") + _str("true"), False)]
    with_phys = physics and any(u.get("physics") for u in unions)
    sidx = []
    if with_phys:
        table, seen = [b""], {}
        for u in unions:
            p = u.get("physics") or b""
            if not p: sidx.append(0); continue
            key = (len(p), p[:64], p[-64:])
            if key not in seen: seen[key] = len(table); table.append(p)
            sidx.append(seen[key])
        c.append(_chunk("SSTR", struct.pack("<II", 0, len(table)) + b"".join(b"\0" * 16 + _str(t) for t in table), z))
    c.append(inst(0, "UnionOperation", ids))
    if model: c.append(inst(1, "Model", [mref]))
    B = lambda key: bytes(1 if u[key] else 0 for u in unions)
    c.append(prop(0, "Anchored", 0x02, B("anchored")))
    c.append(prop(0, "CFrame", 0x10, b"\x02" * n + _vec3s(pos)))
    c.append(prop(0, "CanCollide", 0x02, B("can_collide")))
    c.append(prop(0, "CastShadow", 0x02, B("cast_shadow")))
    c.append(prop(0, "ChildData", 0x01, _strs([u["child"] for u in unions])))
    c.append(prop(0, "CollisionFidelity", 0x12, _interleave([u["collision"] for u in unions])))
    c.append(prop(0, "Color3uint8", 0x1A, bytes(u["color"][0] for u in unions) + bytes(u["color"][1] for u in unions) + bytes(u["color"][2] for u in unions)))
    c.append(prop(0, "CustomPhysicalProperties", 0x19, b"\0" * n))
    c.append(prop(0, "InitialSize", 0x0E, _vec3s(sizes)))
    c.append(prop(0, "Material", 0x12, _interleave([u["material"] for u in unions])))
    c.append(prop(0, "MeshData", 0x01, _strs([u["mesh"] for u in unions])))
    c.append(prop(0, "Name", 0x01, _strs([u["name"].encode() for u in unions])))
    if with_phys: c.append(prop(0, "PhysicalConfigData", 0x1C, _interleave(sidx)))
    c.append(prop(0, "RenderFidelity", 0x12, _interleave([u["render"] for u in unions])))
    c.append(prop(0, "Transparency", 0x04, _floats([u["transparency"] for u in unions])))
    c.append(prop(0, "UsePartColor", 0x02, B("use_part_color")))
    c.append(prop(0, "size", 0x0E, _vec3s(sizes)))
    if model: c.append(prop(1, "Name", 0x01, _strs([model.encode()])))
    kids = ids + [mref] if model else ids
    parents = [mref] * n + [-1] if model else [-1] * n
    c.append(_chunk("PRNT", b"\0" + struct.pack("<I", len(kids)) + _refs(kids) + _refs(parents), z))
    c.append(_chunk("END", b"</roblox>", False))
    return MAGIC + struct.pack("<HII", 0, 2 if model else 1, n + (1 if model else 0)) + b"\0" * 8 + b"".join(c)


# ---------------------------------------------------------------- asset IDs and bulk download
def parse_ids(text: str):
    rows, seen, deleted, other = [], set(), 0, 0
    for line in text.splitlines():
        m = re.search(r"\[?\s*(\d{5,})\s*\|([^|\]]*)\|[^|\]]*\|([^|\]]*)\|([^\]]*)\]?", line)
        if m:
            aid, typ, _, name = m.groups()
            if re.search(r"content deleted", name, re.I): deleted += 1; continue
            if typ.strip().lower() != "solidmodel": other += 1; continue
            if aid not in seen: seen.add(aid); rows.append(aid)
            continue
        for aid in re.findall(r"\d{5,}", line):
            if aid not in seen: seen.add(aid); rows.append(aid)
    return rows, deleted, other


def _get(url, headers=None, tries=4):
    for attempt in range(tries):
        req = urllib.request.Request(url, headers={"User-Agent": "union-tool/2", "Accept-Encoding": "gzip", **(headers or {})})
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                data = r.read()
                return gzip.decompress(data) if data[:2] == b"\x1f\x8b" else data
        except urllib.error.HTTPError as e:
            if e.code == 429 and attempt < tries - 1:
                time.sleep(float(e.headers.get("Retry-After") or 2 ** attempt)); continue
            body = e.read()[:300].decode("utf-8", "replace")
            raise RuntimeError(f"HTTP {e.code}: {body.strip() or e.reason}")


def fetch_asset(aid: str, key: str) -> bytes:
    info = json.loads(_get(API + aid, {"x-api-key": key}))
    loc = info.get("location") or ((info.get("locations") or [{}])[0].get("location"))
    if not loc: raise RuntimeError(f"no download location in reply: {str(info)[:200]}")
    return _get(loc)


# ---------------------------------------------------------------- conversion front end
def safe(s): return re.sub(r"\s+", " ", re.sub(r"[^\w .-]+", " ", s)).strip() or "model"


def union_from(asset, a, rename=None):
    color = tuple(int(v) for v in a.color.split(","))
    known = asset["size"] or asset["mesh_size"] or asset["parts_size"]
    size = known if (known and not a.size) else tuple(float(v) for v in (a.size or "1,2.5,2.5").split(","))
    mat = a.material if str(a.material).isdigit() else MATERIALS.get(a.material)
    if mat is None: raise SystemExit(f"unknown material {a.material!r}; try one of: {', '.join(MATERIALS)}")
    return {"mesh": asset["mesh"], "child": asset["child"], "name": rename or a.name or asset["name"], "size": size,
            "color": color, "material": int(mat), "transparency": a.transparency,
            "collision": COLLISION[a.collision.lower()], "render": RENDER[a.render.lower()],
            "anchored": not a.unanchored, "can_collide": not a.no_collide, "cast_shadow": not a.no_shadow,
            "use_part_color": a.use_part_color, "physics": None if a.no_physics else asset["physics"]}


def convert_many(items, a, outdir):
    """items: list of (label, raw bytes). Writes results into outdir; returns count written."""
    os.makedirs(outdir, exist_ok=True)
    unions, used, written = [], set(), 0
    for label, raw in items:
        try:
            asset = parse_asset(raw)
        except Exception as e:
            print(f"  ✗ {label}: {e}"); continue
        if not asset["mesh"]:
            print(f"  ✗ {label}: no MeshData, skipped"); continue
        stem = os.path.splitext(os.path.basename(label))[0]
        base = f"{asset['name']} {stem}" if stem.isdigit() else f"{asset['name']} {stem[:8]}" if re.fullmatch(r"[0-9a-f]{24,}", stem, re.I) else stem
        base = safe(base); nm = base; k = 2
        while nm in used: nm = f"{base} {k}"; k += 1
        used.add(nm)
        u = union_from(asset, a); unions.append(u)
        extra = []
        if asset["physics"] and not a.no_physics: extra.append("collision data kept")
        if asset["parts"]: extra.append(f"{asset['parts']['instances']} source parts")
        if not asset["size"] and not a.size:
            if asset["mesh_size"]: extra.append("size {:.3g} x {:.3g} x {:.3g} from mesh".format(*asset["mesh_size"]))
            elif asset["parts_size"]: extra.append("size {:.3g} x {:.3g} x {:.3g} from parts".format(*asset["parts_size"]))
        print(f"  ✓ {label}: {asset['name']!r}, mesh {len(asset['mesh'])} B" + (f" ({', '.join(extra)})" if extra else ""))
        if not a.one_model:
            with open(os.path.join(outdir, nm + "_union.rbxm"), "wb") as f: f.write(build_model([u], compress=not a.raw)); written += 1
        if a.parts and asset["child"][:14] == MAGIC:
            with open(os.path.join(outdir, nm + "_parts.rbxm"), "wb") as f: f.write(asset["child"]); written += 1
    if a.one_model and unions:
        path = os.path.join(outdir, safe(a.one_model) + ".rbxm")
        with open(path, "wb") as f: f.write(build_model(unions, model=a.one_model, compress=not a.raw)); written += 1
        print(f"  → {len(unions)} unions packed into {path}")
    return written


OUTPUT_RE = re.compile(r"_(union|parts)( \d+)?\.rbxm$", re.I)


def looks_like_model(path):
    try:
        with open(path, "rb") as f: head = f.read(14)
    except OSError:
        return False
    return head == MAGIC or head[:2] == b"\x1f\x8b"


def folder_files(folder, recursive=False):
    """Model files in a folder (top level, or every subfolder with recursive), skipping earlier results."""
    found, other = [], 0
    for root, dirs, names in os.walk(folder):
        dirs[:] = [d for d in dirs if d.lower() not in ("converted", "downloaded")] if recursive else []
        for n in sorted(names):
            p = os.path.join(root, n)
            if not OUTPUT_RE.search(n) and looks_like_model(p): found.append(p)
            else: other += 1
    return found, other


def cmd_convert(a):
    paths, first_dir = [], None
    for p in a.files:
        p = p.strip().strip("\"'")
        if os.path.isdir(p):
            found, other = folder_files(p, a.recursive)
            print(f"Folder {p}: {len(found)} model file(s)" + (f", {other} other file(s) skipped" if other else ""))
            paths += found; first_dir = first_dir or p
        elif os.path.isfile(p):
            paths.append(p); first_dir = first_dir or os.path.dirname(os.path.abspath(p))
        else:
            print(f"  ✗ not found: {p}")
    items = []
    for p in paths:
        with open(p, "rb") as f: items.append((p, f.read()))
    if not items: print("Nothing to convert."); return
    out = a.output or os.path.join(first_dir or ".", "converted")
    n = convert_many(items, a, out)
    print(f"\nDone: {n} file(s) written to {os.path.abspath(out)}")


def cmd_fetch(a):
    key = a.api_key or os.environ.get("ROBLOX_API_KEY")
    if not key: raise SystemExit("an Open Cloud API key is needed: pass --api-key or set ROBLOX_API_KEY")
    text = " ".join(open(t, encoding="utf-8", errors="replace").read() if os.path.isfile(t) and not t.strip().isdigit() else t for t in a.ids)
    ids, deleted, other = parse_ids(text.replace(" [", "\n["))
    print(f"{len(ids)} asset(s) to fetch" + (f", {deleted} deleted skipped" if deleted else "") + (f", {other} other types skipped" if other else ""))
    out = a.output or "unions"
    rawdir = os.path.join(out, "downloaded"); os.makedirs(rawdir, exist_ok=True)
    items = []
    for i, aid in enumerate(ids, 1):
        try:
            data = fetch_asset(aid, key)
            with open(os.path.join(rawdir, aid + ".rbxm"), "wb") as f: f.write(data)
            items.append((aid, data)); print(f"  [{i}/{len(ids)}] {aid}: {len(data)} B")
        except Exception as e:
            print(f"  [{i}/{len(ids)}] {aid}: ✗ {e}")
        time.sleep(a.delay)
    print(f"Downloaded {len(items)}/{len(ids)} into {os.path.abspath(rawdir)}")
    if a.convert and items:
        conv = os.path.join(out, "converted")
        print("Converting…"); n = convert_many(items, a, conv)
        print(f"\nDone: {n} file(s) written to {os.path.abspath(conv)}")


# ================================================================ Roblox Open Cloud
# Every Open Cloud API that accepts an API key, plus shortcuts for the common jobs. The key comes from
# --api-key or the ROBLOX_API_KEY environment variable and is sent only to Roblox (*.roblox.com).
SPEC_URL = "https://raw.githubusercontent.com/Roblox/creator-docs/main/content/en-us/reference/cloud/openapi.json"
CLOUD_BASE = os.environ.get("STUDLAB_CLOUD_BASE", "https://{host}.roblox.com")
UPLOAD_MIME = {"png": "image/png", "jpg": "image/jpeg", "jpeg": "image/jpeg", "bmp": "image/bmp", "tga": "image/tga",
               "mp3": "audio/mpeg", "ogg": "audio/ogg", "wav": "audio/wav", "flac": "audio/flac", "fbx": "model/fbx",
               "glb": "model/gltf-binary", "gltf": "model/gltf+json", "rbxm": "model/x-rbxm", "rbxmx": "model/x-rbxm",
               "mp4": "video/mp4", "mov": "video/mov"}


class CloudError(RuntimeError):
    pass


def _key(a):
    k = getattr(a, "api_key", None) or os.environ.get("ROBLOX_API_KEY")
    if not k: raise SystemExit("an Open Cloud API key is needed: pass --api-key or set ROBLOX_API_KEY")
    return k


def _explain(status, data):
    msg = ""
    if isinstance(data, dict):
        msg = data.get("message") or (data.get("errors") or [{}])[0].get("message", "") or data.get("error", "")
    if status == 401: return f"Roblox refused the key ({msg}). Check it is correct, not expired, and that its Accepted IP addresses include this computer."
    if status == 403: return f"The key isn't allowed to do this ({msg}). Add the needed permission for this experience in the Creator Dashboard."
    if status == 404: return f"Not found. {msg}".strip()
    if status == 429: return "Rate limited by Roblox. Wait a minute and try again."
    return msg or f"HTTP {status}"


def cloud_request(key, method, path, host="apis", query=None, body=None, ctype=None, tries=4):
    """Call an Open Cloud endpoint. body: dict/list (sent as JSON) or bytes (sent as ctype). Returns (status, data, raw)."""
    q = []
    for k, v in (query or {}).items():
        if v is None or v == "": continue
        for x in (v if isinstance(v, list) else [v]): q.append((k, "true" if x is True else "false" if x is False else str(x)))
    url = CLOUD_BASE.format(host=host) + path + ("?" + urllib.parse.urlencode(q) if q else "")
    headers = {"User-Agent": "studlab-union-tool/3"}
    if key: headers["x-api-key"] = key
    data = None
    if body is not None and not isinstance(body, (bytes, bytearray)):
        data = json.dumps(body).encode(); headers["Content-Type"] = ctype or "application/json"
    elif body is not None:
        data = bytes(body); headers["Content-Type"] = ctype or "application/octet-stream"
    for attempt in range(tries):
        req = urllib.request.Request(url, data=data, method=method.upper(), headers=headers)
        try:
            with urllib.request.urlopen(req, timeout=120) as r:
                raw = r.read(); status = r.status
        except urllib.error.HTTPError as e:
            raw = e.read(); status = e.code
            if status == 429 and attempt < tries - 1:
                time.sleep(float(e.headers.get("Retry-After") or 2 ** attempt)); continue
        except urllib.error.URLError as e:
            raise CloudError(f"couldn't reach {url.split('/')[2]}: {e.reason}")
        try: parsed = json.loads(raw) if raw.strip()[:1] in (b"{", b"[") else None
        except ValueError: parsed = None
        if status >= 400: raise CloudError(f"{status}: {_explain(status, parsed or {'message': raw[:300].decode('utf-8', 'replace')})}")
        return status, parsed, raw


def _v2(key, method, path, **kw):
    return cloud_request(key, method, "/cloud/v2" + path, **kw)[1] or {}


def _pages(key, path, field, query=None, limit=10000):
    out, token = [], None
    while True:
        d = _v2(key, "GET", path, query={"maxPageSize": 100, **(query or {}), "pageToken": token})
        out += d.get(field) or []; token = d.get("nextPageToken")
        if not token or len(out) >= limit: return out


def _multipart(fields, files):
    boundary = "----studlab" + os.urandom(8).hex(); parts = []
    for name, value in fields.items():
        parts.append(f'--{boundary}\r\nContent-Disposition: form-data; name="{name}"\r\n\r\n'.encode() + value.encode() + b"\r\n")
    for name, (fname, mime, data) in files.items():
        parts.append(f'--{boundary}\r\nContent-Disposition: form-data; name="{name}"; filename="{fname}"\r\nContent-Type: {mime}\r\n\r\n'.encode() + data + b"\r\n")
    return b"".join(parts) + f"--{boundary}--\r\n".encode(), f"multipart/form-data; boundary={boundary}"


def _yes(a, what):
    if getattr(a, "yes", False): return True
    if not sys.stdin.isatty(): raise SystemExit(f"refusing to {what} without --yes")
    return input(f"{what}? Type yes to continue: ").strip().lower() in ("y", "yes")


def _out(obj):
    print(json.dumps(obj, indent=2, ensure_ascii=False))


def _value(s):
    try: return json.loads(s)
    except ValueError: return s


def _seconds(s):
    if not s or s.lower() in ("perm", "permanent", "forever"): return None
    m = re.fullmatch(r"(\d+)\s*([smhdw]?)", s.strip().lower())
    if not m: raise SystemExit("durations look like 3600, 30m, 12h, 7d or 2w")
    return int(m.group(1)) * {"": 1, "s": 1, "m": 60, "h": 3600, "d": 86400, "w": 604800}[m.group(2)]


# ---------- the spec (for `cloud ops` and `cloud call`) ----------
def load_spec(refresh=False):
    path = os.environ.get("STUDLAB_SPEC") or os.path.join(os.path.expanduser("~"), ".studlab", "openapi.json")
    if refresh or not os.path.exists(path):
        print("Downloading Roblox's Open Cloud reference…", file=sys.stderr)
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "wb") as f: f.write(_get(SPEC_URL))
    spec = json.load(open(path, encoding="utf-8"))
    ops = []
    for p, item in spec["paths"].items():
        for m, op in item.items():
            if m not in ("get", "post", "put", "patch", "delete"): continue
            alts = [set(d) for d in op.get("security", spec.get("security", []))]
            sec = set().union(*alts) if alts else set()
            # An empty alternative means signing in is optional, so the operation is public.
            auth = "public" if (not alts or any(not x for x in alts)) else "key" if "roblox-api-key" in sec else "sign-in" if "roblox-legacy-cookie" in sec else "oauth"
            server = (op.get("servers") or item.get("servers") or [{"url": "https://apis.roblox.com"}])[0]["url"]
            host = re.match(r"https://([a-z0-9-]+)\.roblox\.com", server).group(1)
            params = [x for x in item.get("parameters", []) + op.get("parameters", []) if "$ref" not in x]
            ops.append({"id": op.get("operationId", f"{m}_{p}"), "method": m.upper(), "path": p.split("#")[0], "host": host, "auth": auth,
                        "summary": op.get("summary", ""), "tag": (op.get("tags") or ["Other"])[0],
                        "scopes": sorted({x["name"] for x in op.get("x-roblox-scopes", [])}),
                        "params": [(x["name"], x["in"], bool(x.get("required") or x["in"] == "path")) for x in params if x.get("in") != "cookie"],
                        "body": next(iter((op.get("requestBody") or {}).get("content") or {}), None)})
    return ops


def cmd_cloud(a):
    k = lambda: _key(a)
    w = a.what
    if w == "ops":
        ops = load_spec(a.refresh); words = [x.lower() for x in (a.search or [])]
        hits = [o for o in ops if (a.all or o["auth"] != "sign-in") and all(x in f"{o['id']} {o['summary']} {o['path']} {o['tag']} {o['host']}.roblox.com {o['auth']} {' '.join(o['scopes'])}".lower() for x in words)]
        if a.feature: hits = [o for o in hits if o["tag"].lower() == a.feature.lower()]
        if a.domain: hits = [o for o in hits if o["host"] == a.domain.split(".")[0].lower()]
        for o in hits: print(f"{o['method']:6} {o['auth']:7} {o['id']:58} {o['host']}.roblox.com{o['path']}")
        tags = sorted({o["tag"] for o in ops}); hosts = sorted({o["host"] for o in ops})
        print(f"\n{len(hits)} of {len(ops)} operations ({len(tags)} features, {len(hosts)} domains)."
              + ("" if a.all else " Sign-in-only ones are hidden; add --all to list them.") + " Run one with: cloud call OPERATION name=value ...", file=sys.stderr)
    elif w == "call":
        ops = {o["id"]: o for o in load_spec()}
        o = ops.get(a.operation) or next((x for x in ops.values() if x["id"].lower() == a.operation.lower()), None)
        if not o: raise SystemExit(f"unknown operation {a.operation}; list them with: cloud ops SEARCH")
        if o["auth"] in ("sign-in", "oauth") or o["host"] == "auth":
            raise SystemExit(f"{o['id']} only works for a signed-in Roblox account ({o['auth']}), not with an API key, so union_tool.py doesn't send it.")
        given = dict(x.split("=", 1) for x in a.params)
        path, query, headers = o["path"], {}, {}
        for name, where, req in o["params"]:
            v = given.pop(name, None)
            if v is None:
                if req: raise SystemExit(f"{name} is required ({where}); pass {name}=VALUE")
                continue
            if where == "path": path = path.replace("{" + name + "}", urllib.parse.quote(v, safe=""))
            elif where == "query": query[name] = v
        if given: raise SystemExit("unknown parameters: " + ", ".join(given) + "; this operation takes: " + ", ".join(p[0] for p in o["params"]))
        body, ctype = None, None
        if a.file:
            body = open(a.file, "rb").read(); ctype = o["body"] or "application/octet-stream"
        elif a.body is not None:
            body = json.load(open(a.body[1:], encoding="utf-8")) if a.body.startswith("@") else json.loads(a.body)
        if o["method"] != "GET" and not _yes(a, f"Send {o['method']} {path}"): return
        status, data, raw = cloud_request(k() if o["auth"] == "key" else None, o["method"], path, host=o["host"], query=query, body=body, ctype=ctype)
        if a.save: open(a.save, "wb").write(raw); print(f"saved {len(raw)} bytes to {a.save}")
        elif data is not None: _out(data)
        else: print(raw.decode("utf-8", "replace") or f"HTTP {status}")
    elif w == "raw":
        body = None
        if a.body is not None: body = json.load(open(a.body[1:], encoding="utf-8")) if a.body.startswith("@") else json.loads(a.body)
        if a.file: body = open(a.file, "rb").read()
        if a.method.upper() != "GET" and not _yes(a, f"Send {a.method.upper()} {a.path}"): return
        _, data, raw = cloud_request(k(), a.method, a.path, host=a.host, query=dict(x.split("=", 1) for x in a.query or []), body=body)
        _out(data) if data is not None else print(raw.decode("utf-8", "replace"))
    elif w == "datastore":
        u, base = a.universe, f"/universes/{a.universe}/data-stores"
        if a.action == "list":
            for d in _pages(k(), base, "dataStores"): print(d.get("id"))
            return
        if not a.store: raise SystemExit("name the data store")
        sc = f"{base}/{urllib.parse.quote(a.store, safe='')}/scopes/{urllib.parse.quote(a.scope, safe='')}/entries"
        if a.action == "keys":
            q = {"filter": f'id.startsWith("{a.prefix}")'} if a.prefix else None
            for e in _pages(k(), sc, "dataStoreEntries", q): print(e.get("id"))
        elif a.action == "export":
            keys = [e["id"] for e in _pages(k(), sc, "dataStoreEntries")]; out = {}
            for i, key in enumerate(keys, 1):
                out[key] = _v2(k(), "GET", f"{sc}/{urllib.parse.quote(key, safe='')}").get("value")
                print(f"\r  {i}/{len(keys)}", end="", file=sys.stderr)
            dest = a.output or f"{safe(a.store)}-{safe(a.scope)}.json"
            json.dump({"universe": u, "dataStore": a.store, "scope": a.scope, "entries": out}, open(dest, "w", encoding="utf-8"), indent=2, ensure_ascii=False)
            print(f"\nExported {len(keys)} entries to {os.path.abspath(dest)}")
        else:
            if not a.key: raise SystemExit("name the entry key")
            ep = f"{sc}/{urllib.parse.quote(a.key, safe='')}"
            if a.action == "get": _out(_v2(k(), "GET", ep))
            elif a.action == "set":
                if a.value is None: raise SystemExit("give the value (JSON or text)")
                body = {"value": _value(a.value)}
                if a.users: body["users"] = ["users/" + x for x in a.users.split(",") if x]
                if _yes(a, f"Overwrite {a.key} in {a.store}"): _out(_v2(k(), "PATCH", ep, query={"allowMissing": True}, body=body))
            elif a.action == "increment":
                _out(_v2(k(), "POST", ep + ":increment", body={"amount": int(a.value or 1)}))
            elif a.action == "delete":
                if _yes(a, f"Delete {a.key} from {a.store}"): _v2(k(), "DELETE", ep); print("deleted")
            elif a.action == "revisions":
                for r in _pages(k(), ep + ":listRevisions", "dataStoreEntries", limit=200): print(r.get("revisionId"), r.get("revisionCreateTime"))
    elif w == "ordered":
        base = f"/universes/{a.universe}/ordered-data-stores/{urllib.parse.quote(a.store, safe='')}/scopes/{urllib.parse.quote(a.scope, safe='')}/entries"
        if a.action == "list":
            for i, e in enumerate(_pages(k(), base, "orderedDataStoreEntries", {"orderBy": None if a.ascending else "value desc"}, limit=a.limit), 1): print(f"{i:4}. {e['id']}  {e.get('value')}")
        elif a.action == "set": _out(_v2(k(), "PATCH", f"{base}/{urllib.parse.quote(a.key, safe='')}", query={"allowMissing": True}, body={"value": int(a.value)}))
        elif a.action == "increment": _out(_v2(k(), "POST", f"{base}/{urllib.parse.quote(a.key, safe='')}:increment", body={"amount": int(a.value)}))
        elif a.action == "delete":
            if _yes(a, f"Delete {a.key}"): _v2(k(), "DELETE", f"{base}/{urllib.parse.quote(a.key, safe='')}"); print("deleted")
    elif w == "memory":
        base = f"/universes/{a.universe}/memory-store"
        if a.action == "flush":
            if _yes(a, "Flush the whole memory store (every sorted map and queue)"): _out(_v2(k(), "POST", base + ":flush", query={"scope": "LIVE"}))
            return
        if not a.name: raise SystemExit("name the sorted map or queue")
        sm, qu = f"{base}/sorted-maps/{urllib.parse.quote(a.name, safe='')}/items", f"{base}/queues/{urllib.parse.quote(a.name, safe='')}/items"
        if a.action == "map-list": _out(_pages(k(), sm, "memoryStoreSortedMapItems", limit=1000))
        elif a.action == "map-set": _out(_v2(k(), "PATCH", f"{sm}/{urllib.parse.quote(a.key, safe='')}", query={"allowMissing": True}, body={"value": _value(a.value), "ttl": f"{a.ttl}s"}))
        elif a.action == "map-delete":
            if _yes(a, f"Delete {a.key}"): _v2(k(), "DELETE", f"{sm}/{urllib.parse.quote(a.key, safe='')}"); print("deleted")
        elif a.action == "queue-add": _out(_v2(k(), "POST", qu, body={"data": _value(a.value), "ttl": f"{a.ttl}s", "priority": a.priority}))
        elif a.action == "queue-read":
            d = _v2(k(), "GET", qu + ":read", query={"count": a.count, "invisibilityWindow": "30s"}); _out(d)
            if a.discard and d.get("readId"): _v2(k(), "POST", qu + ":discard", body={"readId": d["readId"]}); print("discarded", file=sys.stderr)
    elif w == "message":
        _v2(k(), "POST", f"/universes/{a.universe}:publishMessage", body={"topic": a.topic, "message": a.message}); print("published")
    elif w == "restart":
        body = {"closeAllVersions": a.all_versions, "bleedOffServers": bool(a.bleed)}
        if a.places: body["placeIds"] = [int(x) for x in a.places.split(",")]
        if a.bleed: body["bleedOffDurationMinutes"] = a.bleed
        if _yes(a, "Restart servers"): _v2(k(), "POST", f"/universes/{a.universe}:restartServers", body=body); print("restart requested")
    elif w == "luau":
        script = open(a.script, encoding="utf-8").read() if os.path.isfile(a.script) else a.script
        path = f"/universes/{a.universe}/places/{a.place}" + (f"/versions/{a.version}" if a.version else "") + "/luau-execution-session-tasks"
        task = _v2(k(), "POST", path, body={"script": script, "timeout": f"{a.timeout}s"}); t0 = time.time()
        while task.get("state") not in ("COMPLETE", "FAILED", "CANCELLED"):
            print(f"\r  {task.get('state', 'QUEUED')} {int(time.time() - t0)} s", end="", file=sys.stderr); time.sleep(2)
            task = _v2(k(), "GET", "/" + task["path"])
        print(file=sys.stderr)
        try:
            logs = _v2(k(), "GET", "/" + task["path"] + "/logs", query={"view": "FLAT"})
            for entry in logs.get("luauExecutionSessionTaskLogs") or []:
                for m in entry.get("messages") or []: print(m)
        except CloudError: pass
        if task.get("error"): print("error:", task["error"].get("message", task["error"]))
        if (task.get("output") or {}).get("results") is not None: print("returned:", json.dumps(task["output"]["results"]))
        print(task.get("state"))
    elif w in ("ban", "unban"):
        path = f"/universes/{a.universe}" + (f"/places/{a.place}" if a.place else "") + f"/user-restrictions/{a.user}"
        if w == "unban":
            g = {"active": False}
        else:
            g = {"active": True, "displayReason": a.reason or "", "privateReason": a.private or "", "excludeAltAccounts": a.no_alts}
            secs = _seconds(a.duration)
            if secs: g["duration"] = f"{secs}s"
        if _yes(a, f"{'Ban' if w == 'ban' else 'Unban'} user {a.user}"):
            _out(_v2(k(), "PATCH", path, query={"updateMask": "gameJoinRestriction"}, body={"gameJoinRestriction": g}))
    elif w == "bans":
        if a.logs:
            for l in _pages(k(), f"/universes/{a.universe}/user-restrictions:listLogs", "logs", limit=500):
                print(l.get("createTime"), l.get("user"), "ban" if l.get("active") else "unban", l.get("duration") or "", l.get("displayReason") or "")
        else:
            for r in _pages(k(), f"/universes/{a.universe}/user-restrictions", "userRestrictions"):
                g = r.get("gameJoinRestriction") or {}
                if g.get("active"): print(r.get("user"), g.get("duration") or "permanent", g.get("startTime"), g.get("displayReason") or "")
    elif w == "upload":
        data = open(a.file, "rb").read(); ext = a.file.rsplit(".", 1)[-1].lower()
        creator = {"groupId": str(a.group)} if a.group else {"userId": str(a.user)}
        if not (a.group or a.user): raise SystemExit("say who owns it: --user ID or --group ID")
        req = {"assetType": a.type, "displayName": a.name or os.path.splitext(os.path.basename(a.file))[0][:50], "description": a.description or "", "creationContext": {"creator": creator}}
        body, ctype = _multipart({"request": json.dumps(req)}, {"fileContent": (os.path.basename(a.file), UPLOAD_MIME.get(ext, "application/octet-stream"), data)})
        _, op, _ = cloud_request(k(), "POST", "/assets/v1/assets", body=body, ctype=ctype); t0 = time.time()
        while not op.get("done"):
            time.sleep(1.5); print(f"\r  processing {int(time.time() - t0)} s", end="", file=sys.stderr)
            op = cloud_request(k(), "GET", "/assets/v1/" + op["path"].lstrip("/"))[1] or {}
            if time.time() - t0 > 180: raise SystemExit(f"\nstill processing; check later: {op.get('path')}")
        print(file=sys.stderr)
        if op.get("error"): raise SystemExit("upload failed: " + json.dumps(op["error"]))
        res = op.get("response") or {}; print(f"asset {res.get('assetId')}  rbxassetid://{res.get('assetId')}")
    elif w == "publish":
        data = open(a.file, "rb").read(); kind = "Published" if a.publish else "Saved"
        if a.publish and not _yes(a, f"Publish {a.file} as the live version of place {a.place}"): return
        _, d, _ = cloud_request(k(), "POST", f"/universes/v1/{a.universe}/places/{a.place}/versions", query={"versionType": kind}, body=data,
                                ctype="application/xml" if a.file.lower().endswith(".rbxlx") else "application/octet-stream")
        print(f"{kind.lower()} as version {(d or {}).get('versionNumber')}")
    elif w == "place":
        key = k()
        def has(v):
            try:
                _, d, _ = cloud_request(key, "GET", f"/asset-delivery-api/v1/assetId/{a.place}/version/{v}")
                return bool((d or {}).get("location") or (d or {}).get("locations"))
            except CloudError as e:
                if str(e).startswith(("401", "403")): raise
                return False
        try:
            info = json.loads(_get(f"https://economy.roblox.com/v2/assets/{a.place}/details"))
            name = info.get("Name") or f"Place {a.place}"
        except Exception:
            name = f"Place {a.place}"
        if a.count or a.versions == "all":
            if not has(1): raise SystemExit("Roblox won't give any version of this place to your key (copylocked, or the key lacks legacy-asset:manage).")
            lo, hi = 1, 2
            while has(hi): lo, hi = hi, hi * 2
            while hi - lo > 1:
                mid = (lo + hi) // 2
                lo, hi = (mid, hi) if has(mid) else (lo, mid)
            print(f"{name}: {lo} version(s)")
            if a.count: return
            versions = list(range(1, lo + 1))
        elif a.versions:
            m = re.fullmatch(r"(\d+)(?:-(\d+))?", a.versions)
            if not m: raise SystemExit("--versions looks like 5, 1-20 or all")
            versions = list(range(int(m.group(1)), int(m.group(2) or m.group(1)) + 1))
        else:
            versions = [a.version] if a.version else [None]
        out = a.output or "."; os.makedirs(out, exist_ok=True)
        for v in versions:
            path = f"/asset-delivery-api/v1/assetId/{a.place}" + (f"/version/{v}" if v else "")
            try:
                d = cloud_request(key, "GET", path)[1] or {}
                loc = d.get("location") or ((d.get("locations") or [{}])[0].get("location"))
                if not loc: raise CloudError("no download location")
                data = _get(loc)
                dest = os.path.join(out, f"{safe(name)}{f' v{v}' if v else ''}.rbxl")
                with open(dest, "wb") as f: f.write(data)
                print(f"  {os.path.basename(dest)}  {len(data):,} B")
            except (CloudError, RuntimeError) as e:
                print(f"  version {v or 'latest'}: {e}")
            time.sleep(0.2)
    elif w == "asset":
        _out(cloud_request(k(), "GET", f"/assets/v1/assets/{a.id}", query={"readMask": "description,displayName,icon,creationContext,moderationResult,state,revisionId,revisionCreateTime"})[1])
        if a.versions: _out(cloud_request(k(), "GET", f"/assets/v1/assets/{a.id}/versions", query={"maxPageSize": 50})[1])


def add_cloud_parser(sub):
    c = sub.add_parser("cloud", help="Roblox Open Cloud: data stores, messaging, Luau, bans, uploads, any API",
                       description="Roblox Open Cloud with your API key (--api-key or ROBLOX_API_KEY). Things that change or delete data ask first; pass --yes to skip that.")
    cs = c.add_subparsers(dest="what", required=True)
    def common(p): p.add_argument("--api-key", help="Open Cloud API key (or set ROBLOX_API_KEY)"); p.add_argument("--yes", "-y", action="store_true", help="don't ask before changing data"); return p
    p = common(cs.add_parser("ops", help="list operations from Roblox's API reference (searchable)")); p.add_argument("search", nargs="*"); p.add_argument("--refresh", action="store_true", help="download Roblox's reference again")
    p.add_argument("--feature", help='only this feature, e.g. "Data and memory stores"'); p.add_argument("--domain", help="only this domain, e.g. games.roblox.com"); p.add_argument("--all", action="store_true", help="also list sign-in-only operations")
    p = common(cs.add_parser("call", help="call an operation by its ID, e.g. Cloud_GetUniverse universeId=123 (API-key and public ones)"))
    p.add_argument("operation"); p.add_argument("params", nargs="*", metavar="name=value"); p.add_argument("--body", help="JSON body, or @file.json"); p.add_argument("--file", help="send this file as the body"); p.add_argument("--save", help="write the raw reply to this file")
    p = common(cs.add_parser("raw", help="call a path directly: raw GET /cloud/v2/universes/123"))
    p.add_argument("method"); p.add_argument("path"); p.add_argument("--host", default="apis"); p.add_argument("--query", nargs="*", metavar="k=v"); p.add_argument("--body"); p.add_argument("--file")
    p = common(cs.add_parser("datastore", help="standard data stores: list, keys, get, set, increment, delete, revisions, export"))
    p.add_argument("action", choices=["list", "keys", "get", "set", "increment", "delete", "revisions", "export"]); p.add_argument("universe"); p.add_argument("store", nargs="?"); p.add_argument("key", nargs="?"); p.add_argument("value", nargs="?")
    p.add_argument("--scope", default="global"); p.add_argument("--prefix"); p.add_argument("--users", help="comma-separated user IDs to tag the entry with"); p.add_argument("-o", "--output")
    p = common(cs.add_parser("ordered", help="ordered data stores: list, set, increment, delete"))
    p.add_argument("action", choices=["list", "set", "increment", "delete"]); p.add_argument("universe"); p.add_argument("store"); p.add_argument("key", nargs="?"); p.add_argument("value", nargs="?")
    p.add_argument("--scope", default="global"); p.add_argument("--ascending", action="store_true"); p.add_argument("--limit", type=int, default=100)
    p = common(cs.add_parser("memory", help="memory stores: map-list, map-set, map-delete, queue-add, queue-read, flush"))
    p.add_argument("action", choices=["map-list", "map-set", "map-delete", "queue-add", "queue-read", "flush"]); p.add_argument("universe"); p.add_argument("name", nargs="?"); p.add_argument("key", nargs="?"); p.add_argument("value", nargs="?")
    p.add_argument("--ttl", type=int, default=3600); p.add_argument("--priority", type=float, default=0); p.add_argument("--count", type=int, default=10); p.add_argument("--discard", action="store_true", help="remove the items after reading them")
    p = common(cs.add_parser("message", help="publish a MessagingService message to live servers")); p.add_argument("universe"); p.add_argument("topic"); p.add_argument("message")
    p = common(cs.add_parser("restart", help="restart servers")); p.add_argument("universe"); p.add_argument("--places", help="comma-separated place IDs"); p.add_argument("--all-versions", action="store_true", help="also servers on the current version"); p.add_argument("--bleed", type=int, metavar="MINUTES", help="let players leave over this many minutes")
    p = common(cs.add_parser("luau", help="run Luau in a place and print its output")); p.add_argument("universe"); p.add_argument("place"); p.add_argument("script", help="a .luau/.lua file or the code itself"); p.add_argument("--version"); p.add_argument("--timeout", type=int, default=60)
    p = common(cs.add_parser("ban", help="ban a player")); p.add_argument("universe"); p.add_argument("user", help="user ID"); p.add_argument("--duration", default="perm", help="3600, 30m, 12h, 7d, 2w or perm (default)"); p.add_argument("--reason", help="shown to the player"); p.add_argument("--private", help="private note"); p.add_argument("--no-alts", action="store_true", help="don't ban alt accounts"); p.add_argument("--place", help="only this place")
    p = common(cs.add_parser("unban", help="unban a player")); p.add_argument("universe"); p.add_argument("user"); p.add_argument("--place")
    p = common(cs.add_parser("bans", help="list banned players (or --logs)")); p.add_argument("universe"); p.add_argument("--logs", action="store_true")
    p = common(cs.add_parser("upload", help="upload an asset (Model, Decal, Image, Audio, Animation, Video)")); p.add_argument("file"); p.add_argument("--type", default="Model"); p.add_argument("--name"); p.add_argument("--description"); p.add_argument("--user", help="owner user ID"); p.add_argument("--group", help="owner group ID")
    p = common(cs.add_parser("publish", help="upload a place file (saved, or --publish to make it live)")); p.add_argument("universe"); p.add_argument("place"); p.add_argument("file"); p.add_argument("--publish", action="store_true")
    p = common(cs.add_parser("place", help="download a place as .rbxl: latest, one version, a range, or all; --count finds how many versions"))
    p.add_argument("place", help="place ID"); p.add_argument("--version"); p.add_argument("--versions", help="1-20 or all"); p.add_argument("--count", action="store_true"); p.add_argument("-o", "--output", help="folder (default: here)")
    p = common(cs.add_parser("asset", help="show an asset's details")); p.add_argument("id"); p.add_argument("--versions", action="store_true")


def add_style_args(p):
    g = p.add_argument_group("union properties")
    g.add_argument("--name", help="name for every union (default: each asset's own)")
    g.add_argument("--material", default="SmoothPlastic", help="material name or enum number (default SmoothPlastic)")
    g.add_argument("--color", default="163,162,165", help="r,g,b 0-255 (default 163,162,165)")
    g.add_argument("--size", help="x,y,z studs; default: the stored size, else measured from the mesh, else from the source parts, else 1,2.5,2.5")
    g.add_argument("--transparency", type=float, default=0.0)
    g.add_argument("--collision", default="Default", help="Default, Hull, Box or Precise")
    g.add_argument("--render", default="Precise", help="Automatic, Precise or Performance")
    g.add_argument("--unanchored", action="store_true"); g.add_argument("--no-collide", action="store_true")
    g.add_argument("--no-shadow", action="store_true"); g.add_argument("--use-part-color", action="store_true")
    o = p.add_argument_group("output")
    o.add_argument("-o", "--output", help="output folder (default: a new 'converted' folder next to the input)")
    o.add_argument("-r", "--recursive", action="store_true", help="with a folder: also convert files in its subfolders")
    o.add_argument("--one-model", metavar="NAME", help="pack every union into one model file with this name")
    o.add_argument("--parts", action="store_true", help="also save each union's source parts (ChildData) as NAME_parts.rbxm")
    o.add_argument("--raw", action="store_true", help="write uncompressed chunks instead of LZ4")
    o.add_argument("--no-physics", action="store_true", help="don't carry over collision data")


def interactive():
    print("union-converter · PartOperationAsset → UnionOperation\n")
    print("  1) Convert files or a whole folder (drag them into this window)")
    print("  2) Download assets by ID and convert them (needs an Open Cloud API key)\n")
    choice = input("Choose 1 or 2: ").strip()
    ns = argparse.Namespace(name=None, material="SmoothPlastic", color="163,162,165", size=None, transparency=0.0,
                            collision="Default", render="Precise", unanchored=False, no_collide=False, no_shadow=False,
                            use_part_color=False, output=None, one_model=None, parts=False, raw=False, no_physics=False,
                            api_key=None, convert=True, delay=0.25, recursive=False)
    if choice == "2":
        ns.ids = [input("Paste asset IDs or an asset list line: ")]
        if not os.environ.get("ROBLOX_API_KEY"): ns.api_key = input("Open Cloud API key: ").strip()
        cmd_fetch(ns)
    else:
        print("Drag files or a folder here and press Enter (empty line to finish).")
        files = []
        while True:
            line = input("File: ").strip()
            if not line: break
            files += [m[0] or m[1] for m in re.findall(r'"([^"]+)"|(\S+)', line)]
        ns.files = files
        if files: cmd_convert(ns)
    input("\nPress Enter to close.")


def main():
    for stream in (sys.stdout, sys.stderr):
        try: stream.reconfigure(errors="replace")
        except Exception: pass
    if len(sys.argv) == 1: return interactive()
    p = argparse.ArgumentParser(description="Studlab command line: union converter, bulk download and Roblox Open Cloud.")
    sub = p.add_subparsers(dest="cmd", required=True)
    c = sub.add_parser("convert", help="convert PartOperationAsset files"); c.add_argument("files", nargs="+"); add_style_args(c)
    f = sub.add_parser("fetch", help="download SolidModel assets by ID (and convert with --convert)")
    f.add_argument("ids", nargs="+", help="asset IDs, an asset list line, or a .txt file of them; downloads go to OUTPUT/downloaded, conversions to OUTPUT/converted")
    f.add_argument("--api-key", help="Open Cloud API key (or set ROBLOX_API_KEY)")
    f.add_argument("--convert", action="store_true", help="convert everything that downloads")
    f.add_argument("--delay", type=float, default=0.25, help="seconds between requests (default 0.25)")
    add_style_args(f)
    add_cloud_parser(sub)
    a = p.parse_args()
    try:
        {"convert": cmd_convert, "fetch": cmd_fetch, "cloud": cmd_cloud}[a.cmd](a)
    except CloudError as e:
        raise SystemExit(f"Open Cloud: {e}")


if __name__ == "__main__":
    main()
