// union-converter core: PartOperationAsset -> UnionOperation
// A JavaScript rebuild of converter.py, with the parts the trimmed script left unused put back:
// multi-instance models, CustomPhysicalProperties, PhysicalConfigData (SSTR), LZ4 compression,
// plus reading of ChildData (the original source parts).
const RBX = (() => {
  const MAGIC = [0x3c,0x72,0x6f,0x62,0x6c,0x6f,0x78,0x21,0x89,0xff,0x0d,0x0a,0x1a,0x0a]; // <roblox!\x89\xff\r\n\x1a\n
  const enc = new TextEncoder(), dec = new TextDecoder();
  const hasMagic = b => b && b.length >= 14 && MAGIC.every((m, i) => b[i] === m);
  const startsWith = (b, s) => b && b.length >= s.length && [...s].every((ch, i) => b[i] === ch.charCodeAt(0));

  // ---------- LZ4 block format ----------
  function lz4(src, size) {
    const dst = new Uint8Array(size);
    let s = 0, d = 0;
    const n = src.length;
    while (s < n) {
      const token = src[s++];
      let lit = token >> 4;
      if (lit === 15) { let x; do { x = src[s++]; lit += x; } while (x === 255); }
      if (d + lit > size || s + lit > n) throw new Error('LZ4 data is corrupt (literal overrun)');
      dst.set(src.subarray(s, s + lit), d); d += lit; s += lit;
      if (s >= n) break;
      const off = src[s] | (src[s + 1] << 8); s += 2;
      let ml = (token & 15) + 4;
      if (ml === 19) { let x; do { x = src[s++]; ml += x; } while (x === 255); }
      let m = d - off;
      if (off === 0 || m < 0 || d + ml > size) throw new Error('LZ4 data is corrupt (bad match)');
      for (let i = 0; i < ml; i++) dst[d++] = dst[m++];
    }
    return dst.subarray(0, d);
  }

  // Greedy LZ4 block compressor (the converter.py stub only raised NotImplementedError).
  function lz4c(src) {
    const n = src.length, out = new Uint8Array(n + ((n / 255) | 0) + 32);
    let o = 0, anchor = 0, i = 0;
    const len = (v) => { while (v >= 255) { out[o++] = 255; v -= 255; } out[o++] = v; };
    const emit = (end, off, ml) => {
      const lit = end - anchor, mc = ml - 4;
      out[o++] = (Math.min(lit, 15) << 4) | (off ? Math.min(mc, 15) : 0);
      if (lit >= 15) len(lit - 15);
      out.set(src.subarray(anchor, end), o); o += lit;
      if (off) { out[o++] = off & 255; out[o++] = off >> 8; if (mc >= 15) len(mc - 15); }
    };
    if (n >= 13) {
      const table = new Int32Array(1 << 16).fill(-1);
      const r32 = p => (src[p] | (src[p + 1] << 8) | (src[p + 2] << 16) | (src[p + 3] << 24)) >>> 0;
      const mflimit = n - 12, matchlimit = n - 5;
      while (i < mflimit) {
        const seq = r32(i), h = Math.imul(seq, 2654435761) >>> 16, ref = table[h];
        table[h] = i;
        if (ref >= 0 && i - ref < 65536 && r32(ref) === seq) {
          let ml = 4;
          while (i + ml < matchlimit && src[ref + ml] === src[i + ml]) ml++;
          emit(i, i - ref, ml); i += ml; anchor = i;
        } else i++;
      }
    }
    emit(n, 0, 0);
    return out.subarray(0, o);
  }

  const isZstd = b => b.length >= 4 && b[0] === 0x28 && b[1] === 0xb5 && b[2] === 0x2f && b[3] === 0xfd;

  // ---------- reader ----------
  async function readChunks(buf, zstd) {
    const raw = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
    if (!hasMagic(raw)) {
      const head = dec.decode(raw.subarray(0, 64));
      if (/^﻿?\s*(<\?xml[^>]*>\s*)?<roblox[\s>]/.test(head)) throw new Error('This is an XML model (.rbxmx). Save it from Studio as a binary .rbxm.');
      if (/^\s*[{[]/.test(head)) throw new Error('This is a JSON reply, not a model. Roblox probably refused the download; check you are signed in and can access the asset.');
      if (/^\s*<(!doctype|html)/i.test(head)) throw new Error('This is a web page, not a model. The download link probably needs you to sign in to Roblox first.');
      throw new Error('Not a binary Roblox model file (missing <roblox! header).');
    }
    const dv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
    const header = { version: dv.getUint16(14, true), classes: dv.getUint32(16, true), instances: dv.getUint32(20, true) };
    let o = 32;
    const chunks = [];
    while (o + 16 <= raw.length) {
      const name = dec.decode(raw.subarray(o, o + 4)).replace(/\0+$/, '');
      const comp = dv.getUint32(o + 4, true), size = dv.getUint32(o + 8, true);
      o += 16;
      let data, codec = 'none';
      if (comp === 0) { data = raw.subarray(o, o + size); o += size; }
      else {
        const body = raw.subarray(o, o + comp); o += comp;
        if (isZstd(body)) { codec = 'zstd'; data = await zstd(body, size); }
        else { codec = 'lz4'; data = lz4(body, size); }
      }
      chunks.push({ name, codec, data });
      if (name === 'END') break;
    }
    return { header, chunks };
  }

  const unrot = u => ((u >>> 1) | (u << 31)) >>> 0;
  const f32 = u => { const b = new DataView(new ArrayBuffer(4)); b.setUint32(0, u); return b.getFloat32(0); };
  const lane = (d, p, n, k, i = 0) => { const q = p + k * 4 * n + i; return ((d[q] << 24) | (d[q + n] << 16) | (d[q + 2 * n] << 8) | d[q + 3 * n]) >>> 0; };

  // Exact size of a union mesh (MeshData). Roblox stores it as CSGMDL v2/v4 (XOR-obfuscated, 84-byte
  // vertices) or v5 (plain positions); layouts as documented by the rbx_mesh project.
  const CSG_KEY = [86, 46, 110, 88, 49, 32, 48, 4, 52, 105, 12, 119, 12, 1, 94, 0, 26, 96, 55, 105, 29, 82, 43, 7, 79, 36, 89, 101, 83, 4, 122];
  function meshInfo(m) {
    if (!m || m.length < 16) return null;
    const enc6 = [0x15, 0x7d, 0x29, 0x15, 0x75, 0x6c];
    if (!enc6.every((v, i) => m[i] === v)) return null;
    const ver = m[6] ^ 48, dv = new DataView(m.buffer, m.byteOffset, m.byteLength);
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    const take = (x, y, z) => { const v = [x, y, z]; for (let k = 0; k < 3; k++) { if (v[k] < lo[k]) lo[k] = v[k]; if (v[k] > hi[k]) hi[k] = v[k]; } };
    let count = 0;
    if (ver === 2 || ver === 4) {
      const plain = (off, len) => { const b = new Uint8Array(len); for (let i = 0; i < len; i++) b[i] = m[off + i] ^ CSG_KEY[(off + i) % 31]; return new DataView(b.buffer); };
      if (m.length < 50) return null;
      const h = plain(42, 8); count = h.getUint32(0, true);
      if (h.getUint32(4, true) !== 84 || 50 + count * 84 > m.length) return null;
      for (let i = 0; i < count; i++) { const v = plain(50 + i * 84, 12); take(v.getFloat32(0, true), v.getFloat32(4, true), v.getFloat32(8, true)); }
    } else if (ver === 5) {
      count = dv.getUint16(10, true);
      if (12 + count * 12 > m.length) return null;
      for (let i = 0; i < count; i++) { const p = 12 + i * 12; take(dv.getFloat32(p, true), dv.getFloat32(p + 4, true), dv.getFloat32(p + 8, true)); }
    } else return { version: ver };
    if (!count) return { version: ver };
    return { version: ver, vertices: count, size: [0, 1, 2].map(k => hi[k] - lo[k]) };
  }

  // Rotation ids used by CFrame values: id-1 = 6*xNormal + yNormal (Right, Top, Back, Left, Bottom, Front).
  const NORMALS = [[1, 0, 0], [0, 1, 0], [0, 0, 1], [-1, 0, 0], [0, -1, 0], [0, 0, -1]];
  function rotFromId(id) {
    const r = NORMALS[((id - 1) / 6) | 0], u = NORMALS[(id - 1) % 6];
    const b = [r[1] * u[2] - r[2] * u[1], r[2] * u[0] - r[0] * u[2], r[0] * u[1] - r[1] * u[0]];
    return [r[0], u[0], b[0], r[1], u[1], b[1], r[2], u[2], b[2]];   // row-major, columns = local axes
  }

  // Summarise any binary model: class names, instance counts, and the bounding box of its parts
  // (used on ChildData, whose parts sit in the union's own space, to recover the union's size).
  async function summarise(buf, zstd) {
    const { header, chunks } = await readChunks(buf, zstd);
    const classes = {}, cls = {};
    for (const c of chunks) if (c.name === 'INST') {
      const dv = new DataView(c.data.buffer, c.data.byteOffset, c.data.byteLength);
      const l = dv.getUint32(4, true), cn = dec.decode(c.data.subarray(8, 8 + l)), n = dv.getUint32(9 + l, true);
      classes[cn] = (classes[cn] || 0) + n;
      cls[dv.getUint32(0, true)] = { name: cn, n };
    }
    const cf = {}, sz = {};
    for (const c of chunks) if (c.name === 'PROP') {
      const d = c.data, dv = new DataView(d.buffer, d.byteOffset, d.byteLength);
      const ci = dv.getUint32(0, true), l = dv.getUint32(4, true), pn = dec.decode(d.subarray(8, 8 + l)), t = d[8 + l];
      const k = cls[ci]; if (!k) continue;
      let p = 9 + l; const n = k.n;
      if (pn === 'size' && t === 0x0E) sz[ci] = [...Array(n)].map((_, i) => [0, 1, 2].map(a => f32(unrot(lane(d, p, n, a, i)))));
      if (pn === 'CFrame' && t === 0x10) {
        const rots = [];
        for (let i = 0; i < n; i++) {
          const id = d[p++];
          if (id === 0) { rots.push([...Array(9)].map((_, j) => dv.getFloat32(p + 4 * j, true))); p += 36; }
          else rots.push(rotFromId(id));
        }
        cf[ci] = rots.map((R, i) => ({ R, pos: [0, 1, 2].map(a => f32(unrot(lane(d, p, n, a, i)))) }));
      }
    }
    let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], parts = 0;
    for (const ci in cls) {
      if (cls[ci].name === 'NegateOperation' || !cf[ci] || !sz[ci]) continue;
      for (let i = 0; i < cls[ci].n; i++) {
        const { R, pos } = cf[ci][i], s = sz[ci][i];
        for (let a = 0; a < 3; a++) {
          const e = (Math.abs(R[3 * a]) * s[0] + Math.abs(R[3 * a + 1]) * s[1] + Math.abs(R[3 * a + 2]) * s[2]) / 2;
          lo[a] = Math.min(lo[a], pos[a] - e); hi[a] = Math.max(hi[a], pos[a] + e);
        }
        parts++;
      }
    }
    const bounds = parts ? { size: [0, 1, 2].map(a => hi[a] - lo[a]), parts } : null;
    return { instances: header.instances, classes, bounds };
  }

  async function parseAsset(buf, zstd) {
    const { header, chunks } = await readChunks(buf, zstd);
    const r = { name: 'Union', meshData: new Uint8Array(0), childData: new Uint8Array(0), initialSize: null, physics: null,
                className: null, header, props: {}, parts: null,
                chunks: chunks.map(c => c.name + (c.codec !== 'none' ? '·' + c.codec : '')),
                sizes: chunks.map(c => ({ name: c.name, codec: c.codec, n: c.data.length })) };
    const shared = [];
    for (const c of chunks) if (c.name === 'SSTR') {
      const dv = new DataView(c.data.buffer, c.data.byteOffset, c.data.byteLength);
      let p = 8; const count = dv.getUint32(4, true);
      for (let i = 0; i < count; i++) { p += 16; const l = dv.getUint32(p, true); shared.push(c.data.slice(p + 4, p + 4 + l)); p += 4 + l; }
    }
    for (const c of chunks) {
      if (c.name === 'INST' && !r.className) {
        const dv = new DataView(c.data.buffer, c.data.byteOffset, c.data.byteLength);
        r.className = dec.decode(c.data.subarray(8, 8 + dv.getUint32(4, true)));
      }
      if (c.name !== 'PROP') continue;
      const dv = new DataView(c.data.buffer, c.data.byteOffset, c.data.byteLength);
      if (dv.getUint32(0, true) !== 0) continue;            // first class only (the asset itself)
      const nl = dv.getUint32(4, true), name = dec.decode(c.data.subarray(8, 8 + nl)), type = c.data[8 + nl], p = 9 + nl;
      if (type === 0x01) {
        const len = dv.getUint32(p, true);
        r.props[name] = c.data.slice(p + 4, p + 4 + len);
      } else if (type === 0x1C) {
        const n = (c.data.length - p) / 4, idx = lane(c.data, p, n, 0);
        if (shared[idx]) r.props[name] = shared[idx];
      } else if (type === 0x0E && (name === 'InitialSize' || name === 'size')) {
        const n = (c.data.length - p) / 12;
        if (n >= 1 && (name === 'InitialSize' || !r.initialSize)) r.initialSize = [0, 1, 2].map(k => f32(unrot(lane(c.data, p, n, k))));
      }
    }
    const P = r.props;
    if (P.Name) r.name = dec.decode(P.Name);
    r.meshData = P.MeshData && P.MeshData.length ? P.MeshData : (P.MeshData2 && startsWith(P.MeshData2, 'CSGMDL') ? P.MeshData2 : r.meshData);
    r.childData = P.ChildData && P.ChildData.length ? P.ChildData : (P.ChildData2 && hasMagic(P.ChildData2) ? P.ChildData2 : r.childData);
    for (const k of ['PhysicalConfigData', 'PhysicsData', ...Object.keys(P)]) {
      if (k === 'MeshData' || k === 'ChildData' || k === 'Name') continue;
      if (P[k] && startsWith(P[k], 'CSGPHS')) { r.physics = P[k]; r.physicsFrom = k; break; }
    }
    if (hasMagic(r.childData)) { try { r.parts = await summarise(r.childData, zstd); } catch (e) { r.parts = null; } }
    if (r.parts && r.parts.bounds && r.parts.bounds.size.every(v => v > 0 && v < 1e6)) r.partsSize = r.parts.bounds.size;
    try { r.mesh = meshInfo(r.meshData); } catch (e) { r.mesh = null; }
    if (r.mesh && r.mesh.size && r.mesh.size.every(v => v > 0 && v < 1e6)) r.meshSize = r.mesh.size;
    if (r.name === 'Instance') { r.name = 'Union'; r.defaultName = true; }   // PartOperationAssets keep Roblox's default name
    return r;
  }

  // ---------- writer ----------
  class W {
    constructor() { this.parts = []; this.len = 0; }
    bytes(b) { this.parts.push(b); this.len += b.length; return this; }
    u8(v) { return this.bytes(Uint8Array.of(v)); }
    u16(v) { const b = new Uint8Array(2); new DataView(b.buffer).setUint16(0, v, true); return this.bytes(b); }
    u32(v) { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, v >>> 0, true); return this.bytes(b); }
    str(s) { const b = typeof s === 'string' ? enc.encode(s) : s; return this.u32(b.length).bytes(b); }
    out() { const o = new Uint8Array(this.len); let i = 0; for (const p of this.parts) { o.set(p, i); i += p.length; } return o; }
  }
  const interleave = vals => {
    const n = vals.length, b = new Uint8Array(4 * n);
    vals.forEach((v, i) => { b[i] = v >>> 24; b[n + i] = (v >>> 16) & 255; b[2 * n + i] = (v >>> 8) & 255; b[3 * n + i] = v & 255; });
    return b;
  };
  const zigzag = v => ((v << 1) ^ (v >> 31)) >>> 0;
  const rotf = f => { const b = new DataView(new ArrayBuffer(4)); b.setFloat32(0, f); const v = b.getUint32(0); return ((v << 1) | (v >>> 31)) >>> 0; };
  const refs = ids => { let prev = 0; return interleave(ids.map(id => { const d = id - prev; prev = id; return zigzag(d); })); };
  const floats = a => interleave(a.map(rotf));
  const vec3s = vs => new W().bytes(floats(vs.map(v => v[0]))).bytes(floats(vs.map(v => v[1]))).bytes(floats(vs.map(v => v[2]))).out();
  const strs = a => { const w = new W(); a.forEach(s => w.str(s)); return w.out(); };

  function chunk(name, payload, compress) {
    const head = enc.encode(name.padEnd(4, '\0'));
    if (compress && name !== 'END' && payload.length > 64) {
      const c = lz4c(payload);
      if (c.length < payload.length) return new W().bytes(head).u32(c.length).u32(payload.length).u32(0).bytes(c).out();
    }
    return new W().bytes(head).u32(0).u32(payload.length).u32(0).bytes(payload).out();
  }
  const prop = (cls, name, type, body, z) => chunk('PROP', new W().u32(cls).str(name).u8(type).bytes(body).out(), z);
  const inst = (cls, name, ids, z) => chunk('INST', new W().u32(cls).str(name).u8(0).u32(ids.length).bytes(refs(ids)).out(), z);

  // Build one .rbxm holding every union given; optionally wrapped in a Model.
  // u: {meshData, childData, name, size, color, material, transparency, collisionFidelity, renderFidelity,
  //     anchored, canCollide, castShadow, usePartColor, physics?, position?}
  function buildModel(unions, o = {}) {
    const z = o.compress !== false, n = unions.length;
    const sizes = unions.map(u => u.size || [1, 2.5, 2.5]);
    let x = 0;
    const pos = unions.map((u, i) => {
      if (u.position) return u.position;
      if (i) x += sizes[i - 1][0] / 2 + 4 + sizes[i][0] / 2;
      return [x, 0, 0];
    });
    const ids = unions.map((_, i) => i), modelRef = n;
    const c = [];
    c.push(chunk('META', new W().u32(1).str('ExplicitAutoJoints').str('true').out(), false));
    const withPhys = o.physics !== false && unions.some(u => u.physics && u.physics.length);
    let sIdx = [];
    if (withPhys) {
      const table = [new Uint8Array(0)], seen = new Map();
      sIdx = unions.map(u => {
        if (!u.physics || !u.physics.length) return 0;
        const key = u.physics.length + ':' + u.physics.subarray(0, 64).join(',') + ':' + u.physics.subarray(-64).join(',');
        if (!seen.has(key)) { seen.set(key, table.length); table.push(u.physics); }
        return seen.get(key);
      });
      const w = new W().u32(0).u32(table.length);
      table.forEach(t => w.bytes(new Uint8Array(16)).str(t));    // zero hashes, as rbx-dom writes them
      c.push(chunk('SSTR', w.out(), z));
    }
    c.push(inst(0, 'UnionOperation', ids, z));
    if (o.model) c.push(inst(1, 'Model', [modelRef], z));
    const B = a => Uint8Array.from(a.map(v => (v ? 1 : 0)));
    c.push(prop(0, 'Anchored', 0x02, B(unions.map(u => u.anchored)), z));
    c.push(prop(0, 'CFrame', 0x10, new W().bytes(new Uint8Array(n).fill(2)).bytes(vec3s(pos)).out(), z));
    c.push(prop(0, 'CanCollide', 0x02, B(unions.map(u => u.canCollide)), z));
    c.push(prop(0, 'CastShadow', 0x02, B(unions.map(u => u.castShadow)), z));
    c.push(prop(0, 'ChildData', 0x01, strs(unions.map(u => u.childData)), z));
    c.push(prop(0, 'CollisionFidelity', 0x12, interleave(unions.map(u => u.collisionFidelity >>> 0)), z));
    c.push(prop(0, 'Color3uint8', 0x1A, new W().bytes(Uint8Array.from(unions.map(u => u.color[0]))).bytes(Uint8Array.from(unions.map(u => u.color[1]))).bytes(Uint8Array.from(unions.map(u => u.color[2]))).out(), z));
    c.push(prop(0, 'CustomPhysicalProperties', 0x19, new Uint8Array(n), z));
    c.push(prop(0, 'InitialSize', 0x0E, vec3s(sizes), z));
    c.push(prop(0, 'Material', 0x12, interleave(unions.map(u => u.material >>> 0)), z));
    c.push(prop(0, 'MeshData', 0x01, strs(unions.map(u => u.meshData)), z));
    c.push(prop(0, 'Name', 0x01, strs(unions.map(u => u.name)), z));
    if (withPhys) c.push(prop(0, 'PhysicalConfigData', 0x1C, interleave(sIdx), z));
    c.push(prop(0, 'RenderFidelity', 0x12, interleave(unions.map(u => u.renderFidelity >>> 0)), z));
    c.push(prop(0, 'Transparency', 0x04, floats(unions.map(u => u.transparency)), z));
    c.push(prop(0, 'UsePartColor', 0x02, B(unions.map(u => u.usePartColor)), z));
    c.push(prop(0, 'size', 0x0E, vec3s(sizes), z));
    if (o.model) c.push(prop(1, 'Name', 0x01, strs([o.model]), z));
    const kids = o.model ? [...ids, modelRef] : ids;
    const parents = o.model ? [...ids.map(() => modelRef), -1] : ids.map(() => -1);
    c.push(chunk('PRNT', new W().u8(0).u32(kids.length).bytes(refs(kids)).bytes(refs(parents)).out(), z));
    c.push(chunk('END', enc.encode('</roblox>'), false));
    const w = new W().bytes(Uint8Array.from(MAGIC)).u16(0).u32(o.model ? 2 : 1).u32(n + (o.model ? 1 : 0)).bytes(new Uint8Array(8));
    c.forEach(x => w.bytes(x));
    return w.out();
  }

  // The exact single-union layout converter.py writes (kept for byte-for-byte regression tests).
  function buildUnion(o) {
    const size = o.size || [1, 2.5, 2.5], c = [];
    const ch = (nm, p) => chunk(nm, p, false), pr = (nm, t, b) => prop(0, nm, t, b, false);
    c.push(ch('META', new W().u32(1).str('ExplicitAutoJoints').str('true').out()));
    c.push(inst(0, 'UnionOperation', [0], false));
    c.push(pr('Anchored', 0x02, Uint8Array.of(o.anchored ? 1 : 0)));
    c.push(pr('CFrame', 0x10, new W().u8(2).bytes(vec3s([o.position || [0, 0, 0]])).out()));
    c.push(pr('CanCollide', 0x02, Uint8Array.of(o.canCollide ? 1 : 0)));
    c.push(pr('CastShadow', 0x02, Uint8Array.of(o.castShadow ? 1 : 0)));
    c.push(pr('ChildData', 0x01, strs([o.childData])));
    c.push(pr('CollisionFidelity', 0x12, interleave([o.collisionFidelity >>> 0])));
    c.push(pr('Color3uint8', 0x1A, Uint8Array.from(o.color)));
    c.push(pr('InitialSize', 0x0E, vec3s([size])));
    c.push(pr('MeshData', 0x01, strs([o.meshData])));
    c.push(pr('Material', 0x12, interleave([o.material >>> 0])));
    c.push(pr('Name', 0x01, strs([o.name])));
    c.push(pr('RenderFidelity', 0x12, interleave([o.renderFidelity >>> 0])));
    c.push(pr('Transparency', 0x04, floats([o.transparency])));
    c.push(pr('UsePartColor', 0x02, Uint8Array.of(o.usePartColor ? 1 : 0)));
    c.push(pr('size', 0x0E, vec3s([size])));
    c.push(ch('PRNT', new W().u8(0).u32(1).bytes(refs([0])).bytes(refs([-1])).out()));
    c.push(ch('END', o.legacyEnd ? new Uint8Array(9) : enc.encode('</roblox>')));
    const w = new W().bytes(Uint8Array.from(MAGIC)).u16(0).u32(1).u32(1).bytes(new Uint8Array(8));
    c.forEach(x => w.bytes(x));
    return w.out();
  }

  // ---------- minimal STORE zip ----------
  const crcT = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc32 = b => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = crcT[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  function zip(files) {
    const w = new W(), cd = new W();
    const now = new Date();
    const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
    const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
    for (const f of files) {
      const nb = enc.encode(f.name), crc = crc32(f.data), off = w.len;
      w.u32(0x04034b50).u16(20).u16(0x0800).u16(0).u16(time).u16(date).u32(crc).u32(f.data.length).u32(f.data.length).u16(nb.length).u16(0).bytes(nb).bytes(f.data);
      cd.u32(0x02014b50).u16(20).u16(20).u16(0x0800).u16(0).u16(time).u16(date).u32(crc).u32(f.data.length).u32(f.data.length).u16(nb.length).u16(0).u16(0).u16(0).u16(0).u32(0).u32(off).bytes(nb);
    }
    const cdo = w.len, cdb = cd.out();
    w.bytes(cdb).u32(0x06054b50).u16(0).u16(0).u16(files.length).u16(files.length).u32(cdb.length).u32(cdo).u16(0);
    return w.out();
  }

  return { lz4, lz4c, readChunks, parseAsset, summarise, meshInfo, buildModel, buildUnion, zip, crc32, hasMagic };
})();
if (typeof module !== 'undefined') module.exports = RBX;
