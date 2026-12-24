// MESH: geometry readers for the 3D viewer. Roblox .mesh files (versions 1 to 7), union meshes
// (CSGMDL v2/v4/v5 stored in MeshData), OBJ files, and whole models (unions + basic parts).
// Layouts follow the formats documented by the rbx_mesh project.
const MESH = (() => {
  const dec = new TextDecoder();
  const CSG_KEY = [86, 46, 110, 88, 49, 32, 48, 4, 52, 105, 12, 119, 12, 1, 94, 0, 26, 96, 55, 105, 29, 82, 43, 7, 79, 36, 89, 101, 83, 4, 122];
  const OBF = [0x15, 0x7d, 0x29, 0x15, 0x75, 0x6c];
  const out = (pos, nrm, col, idx, info) => ({ positions: pos, normals: nrm, colors: col, indices: idx, info });

  // ---------- detection ----------
  function kind(b) {
    if (!b || b.length < 4) return null;
    const head = dec.decode(b.subarray(0, 13));
    if (/^version [1-7]\.0\d/.test(head)) return 'mesh';
    if (OBF.every((v, i) => b[i] === v)) return 'csg';
    if (head.startsWith('CSGK')) return 'csgk';
    if (head.startsWith('CSGPHS')) return 'csgphs';
    return null;
  }

  // ---------- Roblox .mesh ----------
  function readVerts(dv, o, n, size, pos, nrm, col) {
    for (let i = 0; i < n; i++, o += size) {
      for (let k = 0; k < 3; k++) { pos[i * 3 + k] = dv.getFloat32(o + k * 4, true); nrm[i * 3 + k] = dv.getFloat32(o + 12 + k * 4, true); }
      if (size >= 40) for (let k = 0; k < 4; k++) col[i * 4 + k] = dv.getUint8(o + 36 + k); else col.fill(255, i * 4, i * 4 + 4);
    }
    return o;
  }
  const lodSlice = (faces, lods, nf) => {
    if (!lods || lods.length < 2) return faces;
    const a = lods[0], b = Math.min(lods[1], nf);
    return b > a ? faces.subarray(a * 3, b * 3) : faces;
  };
  function parseMesh(b) {
    const nl = b.indexOf(10);
    const ver = dec.decode(b.subarray(8, nl)).trim();
    const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
    if (ver.startsWith('1.')) return parseMeshV1(dec.decode(b), ver);
    let o = nl + 1;
    if (ver.startsWith('6.') || ver.startsWith('7.')) return parseChunked(b, dv, o, ver);
    const hsize = dv.getUint16(o, true);
    let nv, nf, vsize = 40, nlods = 0, nbones = 0, bnl = 0, nsub = 0;
    if (ver.startsWith('2.')) { vsize = dv.getUint8(o + 2); nv = dv.getUint32(o + 4, true); nf = dv.getUint32(o + 8, true); }
    else if (ver.startsWith('3.')) { vsize = dv.getUint8(o + 2); nlods = dv.getUint16(o + 6, true); nv = dv.getUint32(o + 8, true); nf = dv.getUint32(o + 12, true); }
    else { nv = dv.getUint32(o + 4, true); nf = dv.getUint32(o + 8, true); nlods = dv.getUint16(o + 12, true); nbones = dv.getUint16(o + 14, true); bnl = dv.getUint32(o + 16, true); nsub = dv.getUint16(o + 20, true); }
    o += hsize;
    const pos = new Float32Array(nv * 3), nrm = new Float32Array(nv * 3), col = new Uint8Array(nv * 4);
    o = readVerts(dv, o, nv, vsize, pos, nrm, col);
    if (nbones) o += nv * 8;
    const faces = new Uint32Array(nf * 3);
    for (let i = 0; i < nf * 3; i++) faces[i] = dv.getUint32(o + i * 4, true);
    o += nf * 12;
    const lods = []; for (let i = 0; i < nlods; i++) lods.push(dv.getUint32(o + i * 4, true));
    o += nlods * 4;
    const bones = [];
    if (nbones) {
      const namesAt = o + nbones * 60;
      for (let i = 0; i < nbones; i++) { const p = dv.getUint32(o + i * 60, true); const s = namesAt + p; let e = s; while (e < b.length && b[e]) e++; bones.push(dec.decode(b.subarray(s, e))); }
    }
    const idx = lodSlice(faces, lods, nf);
    return out(pos, nrm, col, idx, { format: 'Roblox mesh', version: ver, vertices: nv, triangles: idx.length / 3, lods: Math.max(0, nlods - 2), bones: bones.length, boneNames: bones.slice(0, 80), subsets: nsub, facs: ver.startsWith('5.') });
  }
  function parseMeshV1(text, ver) {
    const lines = text.split('\n');
    const nf = parseInt(lines[1], 10);
    const nums = [...(lines[2] || '').matchAll(/\[([^\]]*)\]/g)].map(m => m[1].split(',').map(Number));
    const scale = ver === '1.00' ? 0.5 : 1;
    const nv = Math.min(nums.length / 3 | 0, nf * 3);
    const pos = new Float32Array(nv * 3), nrm = new Float32Array(nv * 3), col = new Uint8Array(nv * 4).fill(255), idx = new Uint32Array(nv);
    for (let i = 0; i < nv; i++) { const p = nums[i * 3], n = nums[i * 3 + 1]; for (let k = 0; k < 3; k++) { pos[i * 3 + k] = p[k] * scale; nrm[i * 3 + k] = n[k]; } idx[i] = i; }
    return out(pos, nrm, col, idx, { format: 'Roblox mesh', version: ver, vertices: nv, triangles: nv / 3 });
  }
  function parseChunked(b, dv, o, ver) {
    let core = null, lods = null; const names = [];
    while (o + 16 <= b.length) {
      const name = dec.decode(b.subarray(o, o + 8)).replace(/\0+$/, ''), cver = dv.getUint32(o + 8, true), size = dv.getUint32(o + 12, true);
      const s = o + 16; names.push(`${name} v${cver}`);
      if (name === 'COREMESH') {
        if (cver !== 1) throw new Error(`This mesh (version ${ver}) is stored with Draco compression, which the viewer can't decode yet. Older mesh versions and unions work.`);
        let p = s; const nv = dv.getUint32(p, true); p += 4;
        const pos = new Float32Array(nv * 3), nrm = new Float32Array(nv * 3), col = new Uint8Array(nv * 4);
        p = readVerts(dv, p, nv, 40, pos, nrm, col);
        const nf = dv.getUint32(p, true); p += 4;
        const faces = new Uint32Array(nf * 3); for (let i = 0; i < nf * 3; i++) faces[i] = dv.getUint32(p + i * 4, true);
        core = { pos, nrm, col, faces, nv, nf };
      } else if (name === 'LODS') {
        const n = dv.getUint32(s + 3, true); lods = []; for (let i = 0; i < n; i++) lods.push(dv.getUint32(s + 7 + i * 4, true));
      }
      o = s + size;
    }
    if (!core) throw new Error('This mesh has no geometry chunk.');
    const idx = lodSlice(core.faces, lods, core.nf);
    return out(core.pos, core.nrm, core.col, idx, { format: 'Roblox mesh', version: ver, vertices: core.nv, triangles: idx.length / 3, lods: lods ? Math.max(0, lods.length - 2) : 0, chunks: names });
  }

  // ---------- union meshes (CSGMDL) ----------
  function parseCsg(m) {
    const ver = m[6] ^ 48;
    if (ver === 2 || ver === 4) {
      const d = new Uint8Array(m.length); for (let i = 0; i < m.length; i++) d[i] = m[i] ^ CSG_KEY[i % 31];
      const dv = new DataView(d.buffer);
      const nv = dv.getUint32(42, true);
      const pos = new Float32Array(nv * 3), nrm = new Float32Array(nv * 3), col = new Uint8Array(nv * 4);
      let o = 50;
      for (let i = 0; i < nv; i++, o += 84) {
        for (let k = 0; k < 3; k++) { pos[i * 3 + k] = dv.getFloat32(o + k * 4, true); nrm[i * 3 + k] = dv.getFloat32(o + 12 + k * 4, true); }
        for (let k = 0; k < 4; k++) col[i * 4 + k] = d[o + 24 + k];
      }
      const ni = dv.getUint32(o, true); o += 4;
      const idx = new Uint32Array(ni); for (let i = 0; i < ni; i++) idx[i] = dv.getUint32(o + i * 4, true);
      return out(pos, nrm, col, idx, { format: 'Union mesh', version: 'CSGMDL v' + ver, vertices: nv, triangles: ni / 3 });
    }
    if (ver === 5) {
      const dv = new DataView(m.buffer, m.byteOffset, m.byteLength);
      let o = 10;
      const np = dv.getUint16(o, true); o += 2;
      const pos = new Float32Array(np * 3); for (let i = 0; i < np * 3; i++) pos[i] = dv.getFloat32(o + i * 4, true); o += np * 12;
      const nn = dv.getUint16(o, true); o += 6;
      const q = u => { let s = (u - 0x7fff) & 0xffff; if (s >= 0x8000) s -= 0x10000; return s / 32767; };
      const nrm = new Float32Array(np * 3);
      for (let i = 0; i < Math.min(nn, np) * 3; i++) nrm[i] = q(dv.getUint16(o + i * 2, true));
      o += nn * 6;
      const nc = dv.getUint16(o, true); o += 2;
      const col = new Uint8Array(np * 4).fill(255);
      for (let i = 0; i < Math.min(nc, np); i++) for (let k = 0; k < 4; k++) col[i * 4 + k] = m[o + i * 4 + k];
      o += nc * 4;
      const nid = dv.getUint16(o, true); o += 2 + nid;
      const nt = dv.getUint16(o, true); o += 2 + nt * 8;
      const ntan = dv.getUint16(o, true); o += 6 + ntan * 6;
      const count = dv.getUint32(o, true), dlen = dv.getUint32(o + 4, true); o += 8;
      const data = m.subarray(o, o + dlen); o += dlen;
      const nm = m[o]; o += 1;
      const markers = []; for (let i = 0; i < nm; i++) markers.push(dv.getUint32(o + i * 4, true));
      const all = new Uint32Array(count); let p = 0, cur = 0;
      for (let i = 0; i < count; i++) {
        const v0 = data[p++]; let off;
        if (v0 < 64) off = v0; else if (v0 < 128) off = v0 - 128;
        else { const v1 = data[p++], v2 = data[p++]; off = ((v0 - 128) << 16) | (v1 << 8) | v2; }
        cur = (cur + off) >>> 0; all[i] = cur & 0x7fffff;
      }
      const a = markers[0] || 0, b = markers.length > 2 ? markers[1] : count;
      const idx = all.slice(a, b);
      return out(pos, nrm, col, idx, { format: 'Union mesh', version: 'CSGMDL v5', vertices: np, triangles: idx.length / 3 });
    }
    throw new Error('Unknown union mesh version ' + ver + '.');
  }

  // ---------- OBJ ----------
  function parseObj(text) {
    const vs = [], ns = [], pos = [], nrm = [], idx = [], cache = new Map(); let hasN = false;
    const vi = (s, n) => { const i = parseInt(s, 10); return i < 0 ? n + i : i - 1; };
    for (const line of text.split('\n')) {
      const t = line.trim().split(/\s+/);
      if (t[0] === 'v') vs.push([+t[1], +t[2], +t[3]]);
      else if (t[0] === 'vn') ns.push([+t[1], +t[2], +t[3]]);
      else if (t[0] === 'f') {
        const corner = t.slice(1).map(c => {
          if (cache.has(c)) return cache.get(c);
          const [a, , cc] = c.split('/'); const p = vs[vi(a, vs.length)] || [0, 0, 0]; const nn = cc ? ns[vi(cc, ns.length)] : null;
          if (nn) hasN = true;
          const k = pos.length / 3; pos.push(...p); nrm.push(...(nn || [0, 0, 0])); cache.set(c, k); return k;
        });
        for (let i = 1; i + 1 < corner.length; i++) idx.push(corner[0], corner[i], corner[i + 1]);
      }
    }
    if (!idx.length) throw new Error('No faces found in this OBJ file.');
    return out(new Float32Array(pos), hasN ? new Float32Array(nrm) : null, null, new Uint32Array(idx), { format: 'OBJ', vertices: pos.length / 3, triangles: idx.length / 3 });
  }
  function toObj(items, title = 'Studlab export') {
    const lines = [`# ${title}`, '# exported by Studlab'];
    let base = 1;
    items.forEach((it, n) => {
      const g = it.mesh, m = it.matrix, P = g.positions, N = g.normals;
      lines.push(`o ${String(it.name || 'mesh' + (n + 1)).replace(/\s+/g, '_')}`);
      for (let i = 0; i < P.length; i += 3) { const [x, y, z] = [P[i], P[i + 1], P[i + 2]]; lines.push(`v ${r6(m[0] * x + m[4] * y + m[8] * z + m[12])} ${r6(m[1] * x + m[5] * y + m[9] * z + m[13])} ${r6(m[2] * x + m[6] * y + m[10] * z + m[14])}`); }
      if (N) { const nm = M3.normalMat(m); for (let i = 0; i < N.length; i += 3) { const v = M3.apply(nm, N[i], N[i + 1], N[i + 2]); lines.push(`vn ${r6(v[0])} ${r6(v[1])} ${r6(v[2])}`); } }
      const I = g.indices;
      for (let i = 0; i < I.length; i += 3) { const a = I[i] + base, b = I[i + 1] + base, c = I[i + 2] + base; lines.push(N ? `f ${a}//${a} ${b}//${b} ${c}//${c}` : `f ${a} ${b} ${c}`); }
      base += P.length / 3;
    });
    return lines.join('\n') + '\n';
  }
  const r6 = v => String(+v.toFixed(6));

  // ---------- tiny math ----------
  const M3 = {
    normalMat(m) { // inverse-transpose of the upper 3x3 of a column-major mat4
      const a = m[0], b = m[4], c = m[8], d = m[1], e = m[5], f = m[9], g = m[2], h = m[6], i = m[10];
      const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g, det = a * A + b * B + c * C || 1;
      return [A / det, B / det, C / det, -(b * i - c * h) / det, (a * i - c * g) / det, -(a * h - b * g) / det, (b * f - c * e) / det, -(a * f - c * d) / det, (a * e - b * d) / det];
    },
    apply(n, x, y, z) { const v = [n[0] * x + n[1] * y + n[2] * z, n[3] * x + n[4] * y + n[5] * z, n[6] * x + n[7] * y + n[8] * z]; const l = Math.hypot(...v) || 1; return v.map(q => q / l); },
  };
  // CFrame (row-major rotation r, position p) + size scale → column-major mat4
  function cfMat(cf, s = [1, 1, 1]) {
    const r = cf ? cf.r : [1, 0, 0, 0, 1, 0, 0, 0, 1], p = cf ? cf.p : [0, 0, 0];
    return new Float32Array([r[0] * s[0], r[3] * s[0], r[6] * s[0], 0, r[1] * s[1], r[4] * s[1], r[7] * s[1], 0, r[2] * s[2], r[5] * s[2], r[8] * s[2], 0, p[0], p[1], p[2], 1]);
  }
  function bounds(g) {
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], P = g.positions;
    for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) { const v = P[i + k]; if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; }
    return { lo, hi, size: hi.map((v, k) => v - lo[k]) };
  }

  // ---------- primitives (unit size, centred) ----------
  const PRIM = {};
  function box() {
    const P = [], N = [], I = [];
    const faces = [[[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[-1, 0, 0], [0, 1, 0], [0, 0, -1]], [[0, 1, 0], [0, 0, 1], [1, 0, 0]], [[0, -1, 0], [0, 0, -1], [1, 0, 0]], [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [-1, 0, 0], [0, 1, 0]]];
    for (const [n, u, v] of faces) {
      const k = P.length / 3;
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { for (let j = 0; j < 3; j++) P.push((n[j] + a * u[j] + b * v[j]) / 2); N.push(...n); }
      I.push(k, k + 1, k + 2, k, k + 2, k + 3);
    }
    return out(new Float32Array(P), new Float32Array(N), null, new Uint32Array(I), {});
  }
  function sphere(seg = 24) {
    const P = [], N = [], I = [];
    for (let y = 0; y <= seg; y++) for (let x = 0; x <= seg; x++) {
      const th = y / seg * Math.PI, ph = x / seg * 2 * Math.PI, n = [Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph)];
      P.push(...n.map(v => v / 2)); N.push(...n);
    }
    for (let y = 0; y < seg; y++) for (let x = 0; x < seg; x++) { const a = y * (seg + 1) + x, b = a + seg + 1; I.push(a, a + 1, b, a + 1, b + 1, b); }
    return out(new Float32Array(P), new Float32Array(N), null, new Uint32Array(I), {});
  }
  function cylinder(seg = 28) { // along X, like Roblox cylinders
    const P = [], N = [], I = [];
    for (let i = 0; i <= seg; i++) { const a = i / seg * 2 * Math.PI, y = Math.cos(a), z = Math.sin(a); P.push(-.5, y / 2, z / 2, .5, y / 2, z / 2); N.push(0, y, z, 0, y, z); }
    for (let i = 0; i < seg; i++) { const a = i * 2; I.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    for (const sx of [-.5, .5]) { const c = P.length / 3; P.push(sx, 0, 0); N.push(Math.sign(sx), 0, 0); for (let i = 0; i <= seg; i++) { const a = i / seg * 2 * Math.PI; P.push(sx, Math.cos(a) / 2, Math.sin(a) / 2); N.push(Math.sign(sx), 0, 0); } for (let i = 0; i < seg; i++) sx > 0 ? I.push(c, c + 1 + i, c + 2 + i) : I.push(c, c + 2 + i, c + 1 + i); }
    return out(new Float32Array(P), new Float32Array(N), null, new Uint32Array(I), {});
  }
  function wedge() { // slope from top-back to bottom-front, like Roblox wedges
    const v = [[-.5, -.5, -.5], [.5, -.5, -.5], [.5, -.5, .5], [-.5, -.5, .5], [-.5, .5, .5], [.5, .5, .5]];
    const tris = [[0, 2, 1], [0, 3, 2], [3, 5, 2], [3, 4, 5], [0, 1, 5], [0, 5, 4], [0, 4, 3], [1, 2, 5]];
    const P = [], N = [], I = [];
    for (const t of tris) { const [a, b, c] = t.map(i => v[i]); const u = b.map((x, k) => x - a[k]), w = c.map((x, k) => x - a[k]); const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]; const l = Math.hypot(...n); for (const p of [a, b, c]) { I.push(P.length / 3); P.push(...p); N.push(...n.map(x => x / l)); } }
    return out(new Float32Array(P), new Float32Array(N), null, new Uint32Array(I), {});
  }
  const prim = k => PRIM[k] || (PRIM[k] = { box, sphere, cylinder, wedge }[k]());

  // ---------- whole models ----------
  // Returns drawable items: { name, mesh, matrix, color:[r,g,b], alpha, vertexColors }
  function fromModel(dom) {
    const items = [], skipped = {};
    const csgClasses = /^(UnionOperation|NegateOperation|PartOperation|PartOperationAsset|IntersectOperation)$/;
    for (const inst of dom.all) {
      if (items.length >= 20000) { skipped['parts past the first 20,000'] = (skipped['parts past the first 20,000'] || 0) + 1; continue; }
      const P = inst.props;
      const color = Array.isArray(P.Color3uint8) ? P.Color3uint8 : Array.isArray(P.Color) ? P.Color : [0.64, 0.64, 0.64];
      const alpha = 1 - (typeof P.Transparency === 'number' ? P.Transparency : 0);
      const size = P.size || P.Size;
      if (P.MeshData && P.MeshData.bin && P.MeshData.bin.length) {
        let g;
        try { g = parseCsg(P.MeshData.bin); } catch (e) { skipped['unreadable union mesh'] = (skipped['unreadable union mesh'] || 0) + 1; continue; }
        if (!g.indices.length) continue;
        const init = P.InitialSize, s = init && size ? size.map((v, k) => init[k] ? v / init[k] : 1) : [1, 1, 1];
        const usePart = P.UsePartColor === true || inst.cls === 'PartOperationAsset' ? false : P.UsePartColor;
        items.push({ name: inst.name, cls: inst.cls, mesh: g, matrix: cfMat(P.CFrame, s), color: usePart ? color : [1, 1, 1], alpha: Math.max(alpha, 0.15), vertexColors: !usePart, negate: inst.cls === 'NegateOperation' });
        continue;
      }
      if (csgClasses.test(inst.cls)) { skipped['unions with their mesh stored on Roblox'] = (skipped['unions with their mesh stored on Roblox'] || 0) + 1; continue; }
      if (!size || !P.CFrame) continue;
      let shape = null;
      if (/^(Part|SpawnLocation|Seat|SkateboardPlatform|VehicleSeat|TrussPart|FlagStand)$/.test(inst.cls)) shape = ({ 0: 'sphere', 2: 'cylinder', 3: 'wedge' })[P.Shape] || 'box';
      else if (inst.cls === 'WedgePart') shape = 'wedge';
      else if (inst.cls === 'CornerWedgePart') shape = 'box';
      else if (inst.cls === 'MeshPart') { skipped['MeshParts (mesh stored on Roblox)'] = (skipped['MeshParts (mesh stored on Roblox)'] || 0) + 1; shape = 'box'; }
      if (!shape || alpha <= 0.02) continue;
      const s = shape === 'sphere' ? [Math.min(...size), Math.min(...size), Math.min(...size)] : size;
      items.push({ name: inst.name, cls: inst.cls, mesh: prim(shape), matrix: cfMat(P.CFrame, s), color, alpha: inst.cls === 'MeshPart' ? Math.min(alpha, 0.35) : alpha, vertexColors: false });
    }
    return { items, skipped };
  }
  function parse(bytes) {
    const k = kind(bytes);
    if (k === 'mesh') return parseMesh(bytes);
    if (k === 'csg') return parseCsg(bytes);
    if (k === 'csgk') throw new Error('This union stores its mesh on Roblox’s servers (CSGK), so there is no geometry in the file.');
    if (k === 'csgphs') throw new Error('This is union physics data, not the visible mesh.');
    throw new Error('Not a mesh file.');
  }
  return { kind, parse, parseCsg, parseObj, toObj, fromModel, cfMat, bounds, prim, M3 };
})();
