// RBXDOM: reads whole Roblox model/place files (.rbxm/.rbxl binary and .rbxmx/.rbxlx XML) into an
// instance tree with typed property values. Used by the asset inspector, 3D viewer and animation viewer.
// Binary layout follows the format documented by the rbx-dom project.
const RBXDOM = (() => {
  const dec = new TextDecoder();
  const zstd = async (b, size) => fzstd.decompress(b);

  // ---------- binary helpers ----------
  class R {
    constructor(d) { this.d = d; this.o = 0; this.v = new DataView(d.buffer, d.byteOffset, d.byteLength); }
    u8() { return this.d[this.o++]; }
    u16() { const x = this.v.getUint16(this.o, true); this.o += 2; return x; }
    i16() { const x = this.v.getInt16(this.o, true); this.o += 2; return x; }
    u32() { const x = this.v.getUint32(this.o, true); this.o += 4; return x; }
    f32() { const x = this.v.getFloat32(this.o, true); this.o += 4; return x; }
    f64() { const x = this.v.getFloat64(this.o, true); this.o += 8; return x; }
    bytes(n) { const b = this.d.subarray(this.o, this.o + n); this.o += n; if (b.length < n) throw new Error('truncated'); return b; }
    str() { return dec.decode(this.bytes(this.u32())); }
    rawStr() { return this.bytes(this.u32()); }
    // n values of `size` bytes stored as byte planes (big-endian per value)
    planes(n, size) { const b = this.bytes(n * size); return i => { let x = 0; for (let k = 0; k < size; k++) x = x * 256 + b[k * n + i]; return x; }; }
    u32s(n) { const g = this.planes(n, 4); return Array.from({ length: n }, (_, i) => g(i) >>> 0); }
    i32s(n) { return this.u32s(n).map(u => (u >>> 1) ^ -(u & 1)); }
    f32s(n) { const t = new DataView(new ArrayBuffer(4)); return this.u32s(n).map(u => { t.setUint32(0, ((u >>> 1) | (u << 31)) >>> 0); return t.getFloat32(0); }); }
    refs(n) { let acc = 0; return this.i32s(n).map(d => (acc += d)); }
    i64s(n) {
      const b = this.bytes(n * 8);
      return Array.from({ length: n }, (_, i) => { let x = 0n; for (let k = 0; k < 8; k++) x = (x << 8n) | BigInt(b[k * n + i]); const v = (x >> 1n) ^ -(x & 1n); return Number.isSafeInteger(Number(v)) ? Number(v) : v.toString(); });
    }
  }
  const NORM = [[1, 0, 0], [0, 1, 0], [0, 0, 1], [-1, 0, 0], [0, -1, 0], [0, 0, -1]];
  // Rotation IDs: columns are the right and up normals, look column is their cross product. Row-major result.
  function basicRot(id) {
    const a = NORM[Math.floor((id - 1) / 6)], b = NORM[(id - 1) % 6];
    const c = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    return [a[0], b[0], c[0], a[1], b[1], c[1], a[2], b[2], c[2]];
  }
  const T = { 1: 'string', 2: 'bool', 3: 'int', 4: 'float', 5: 'double', 6: 'UDim', 7: 'UDim2', 8: 'Ray', 9: 'Faces', 10: 'Axes', 11: 'BrickColor', 12: 'Color3', 13: 'Vector2', 14: 'Vector3', 16: 'CFrame', 18: 'Enum', 19: 'Ref', 20: 'Vector3int16', 21: 'NumberSequence', 22: 'ColorSequence', 23: 'NumberRange', 24: 'Rect', 25: 'PhysicalProperties', 26: 'Color3uint8', 27: 'int64', 28: 'SharedString', 29: 'Bytecode', 30: 'OptionalCFrame', 31: 'UniqueId', 32: 'Font', 33: 'SecurityCapabilities', 34: 'Content' };

  function readValues(r, type, n, ctx) {
    const cframes = () => {
      const rots = [];
      for (let i = 0; i < n; i++) { const id = r.u8(); rots.push(id === 0 ? Array.from({ length: 9 }, () => r.f32()) : basicRot(id)); }
      const x = r.f32s(n), y = r.f32s(n), z = r.f32s(n);
      return rots.map((rot, i) => ({ p: [x[i], y[i], z[i]], r: rot }));
    };
    switch (type) {
      case 1: return Array.from({ length: n }, () => { const b = r.rawStr(); const s = dec.decode(b); return /[\x00-\x08\x0e-\x1f]/.test(s.slice(0, 256)) ? { bin: b.slice() } : s; });
      case 29: return Array.from({ length: n }, () => ({ bin: r.rawStr().slice() }));
      case 2: return Array.from({ length: n }, () => !!r.u8());
      case 3: return r.i32s(n);
      case 4: return r.f32s(n);
      case 5: return Array.from({ length: n }, () => r.f64());
      case 6: { const s = r.f32s(n), o = r.i32s(n); return s.map((v, i) => [v, o[i]]); }
      case 7: { const sx = r.f32s(n), sy = r.f32s(n), ox = r.i32s(n), oy = r.i32s(n); return sx.map((v, i) => [[v, ox[i]], [sy[i], oy[i]]]); }
      case 8: return Array.from({ length: n }, () => ({ o: [r.f32(), r.f32(), r.f32()], d: [r.f32(), r.f32(), r.f32()] }));
      case 9: case 10: return Array.from({ length: n }, () => r.u8());
      case 11: case 18: return r.u32s(n);
      case 12: { const a = r.f32s(n), b = r.f32s(n), c = r.f32s(n); return a.map((v, i) => [v, b[i], c[i]]); }
      case 13: { const a = r.f32s(n), b = r.f32s(n); return a.map((v, i) => [v, b[i]]); }
      case 14: { const a = r.f32s(n), b = r.f32s(n), c = r.f32s(n); return a.map((v, i) => [v, b[i], c[i]]); }
      case 16: return cframes();
      case 19: return r.refs(n);
      case 20: return Array.from({ length: n }, () => [r.i16(), r.i16(), r.i16()]);
      case 21: return Array.from({ length: n }, () => Array.from({ length: r.u32() }, () => [r.f32(), r.f32(), r.f32()]));
      case 22: return Array.from({ length: n }, () => Array.from({ length: r.u32() }, () => [r.f32(), r.f32(), r.f32(), r.f32(), r.f32()]));
      case 23: return Array.from({ length: n }, () => [r.f32(), r.f32()]);
      case 24: { const a = r.f32s(n), b = r.f32s(n), c = r.f32s(n), d = r.f32s(n); return a.map((v, i) => [v, b[i], c[i], d[i]]); }
      case 25: return Array.from({ length: n }, () => { const f = r.u8(); if (!(f & 1)) return 'Default'; const v = [r.f32(), r.f32(), r.f32(), r.f32(), r.f32()]; if (f & 2) v.push(r.f32()); return v; });
      case 26: { const a = r.bytes(n), b = r.bytes(n), c = r.bytes(n); return Array.from({ length: n }, (_, i) => [a[i] / 255, b[i] / 255, c[i] / 255]); }
      case 27: return r.i64s(n);
      case 28: return r.u32s(n).map(i => ({ shared: i }));
      case 30: { if (r.u8() !== 16) throw new Error('bad OptionalCFrame'); const cf = cframes(); if (r.u8() !== 2) throw new Error('bad OptionalCFrame'); const has = Array.from({ length: n }, () => !!r.u8()); return cf.map((c, i) => has[i] ? c : null); }
      case 31: { const b = r.bytes(n * 16); return Array.from({ length: n }, (_, i) => Array.from({ length: 16 }, (_, k) => b[k * n + i].toString(16).padStart(2, '0')).join('')); }
      case 32: return Array.from({ length: n }, () => ({ family: r.str(), weight: r.u16(), style: r.u8() ? 'Italic' : 'Normal', cached: r.str() }));
      case 33: return r.i64s(n);
      case 34: {
        const kinds = r.i32s(n); const uris = Array.from({ length: r.u32() }, () => r.str()); const objs = r.refs(r.u32());
        let ui = 0, oi = 0; return kinds.map(k => k === 1 ? uris[ui++] : k === 2 ? { ref: objs[oi++] } : '');
      }
      default: throw new Error('unknown type ' + type);
    }
  }

  async function readBinary(buf) {
    const { header, chunks } = await RBX.readChunks(buf, zstd);
    const classes = new Map(), byRef = new Map(), all = [], meta = {}, shared = [], warnings = [];
    for (const c of chunks) {
      try {
        const r = new R(c.data);
        if (c.name === 'META') { const n = r.u32(); for (let i = 0; i < n; i++) meta[r.str()] = r.str(); }
        else if (c.name === 'SSTR') { r.u32(); const n = r.u32(); for (let i = 0; i < n; i++) { r.bytes(16); shared.push(r.rawStr().slice()); } }
        else if (c.name === 'INST') {
          const id = r.u32(), name = r.str(), service = r.u8(), n = r.u32(), refs = r.refs(n);
          const list = refs.map(ref => { const inst = { cls: name, ref, props: {}, types: {}, children: [], parent: null, service: !!service }; byRef.set(ref, inst); all.push(inst); return inst; });
          classes.set(id, { name, list });
        } else if (c.name === 'PROP') {
          const id = r.u32(), prop = r.str(), type = r.u8(), cls = classes.get(id);
          if (!cls) continue;
          let vals;
          try { vals = readValues(r, type, cls.list.length); }
          catch (e) { warnings.push(`${cls.name}.${prop}: ${T[type] || 'type 0x' + type.toString(16)} not readable`); cls.list.forEach(inst => { inst.props[prop] = undefined; inst.types[prop] = 'unknown'; }); continue; }
          cls.list.forEach((inst, i) => { let v = vals[i]; if (type === 28 && v) v = shared[v.shared] ? { bin: shared[v.shared] } : v; inst.props[prop] = v; inst.types[prop] = T[type] || '?'; });
        } else if (c.name === 'PRNT') {
          r.u8(); const n = r.u32(), kids = r.refs(n), parents = r.refs(n);
          kids.forEach((k, i) => { const ch = byRef.get(k), p = byRef.get(parents[i]); if (!ch) return; if (p) { ch.parent = p; p.children.push(ch); } });
        }
      } catch (e) { warnings.push(`${c.name} chunk: ${e.message}`); }
    }
    for (const inst of all) { inst.name = typeof inst.props.Name === 'string' ? inst.props.Name : inst.cls; }
    return { format: 'binary', version: header.version, roots: all.filter(i => !i.parent), all, meta, warnings, codecs: [...new Set(chunks.map(c => c.codec))] };
  }

  // ---------- XML (.rbxmx / .rbxlx) ----------
  function readXml(text) {
    const doc = new DOMParser().parseFromString(text, 'application/xml');
    if (doc.querySelector('parsererror')) throw new Error('This XML file could not be read.');
    const rootEl = doc.documentElement;
    if (rootEl.tagName !== 'roblox') throw new Error('Not a Roblox XML file.');
    const shared = {};
    rootEl.querySelectorAll(':scope > SharedStrings > SharedString').forEach(s => { shared[s.getAttribute('md5')] = s.textContent.trim(); });
    const all = [], byRef = new Map(), warnings = [];
    const kid = (el, t) => { const x = [...el.children].find(c => c.tagName === t); return x ? x.textContent : ''; };
    const nums = (el, ks) => ks.map(k => parseFloat(kid(el, k)) || 0);
    const b64 = s => { try { const b = atob(s.replace(/\s+/g, '')); return Uint8Array.from(b, c => c.charCodeAt(0)); } catch (e) { return new Uint8Array(); } };
    function value(el) {
      const t = el.tagName;
      switch (t) {
        case 'string': case 'ProtectedString': case 'Content': case 'ContentId': return [el.querySelector('url') ? el.querySelector('url').textContent : el.textContent, t === 'ProtectedString' ? 'string' : t === 'string' ? 'string' : 'Content'];
        case 'bool': return [el.textContent.trim() === 'true', 'bool'];
        case 'int': return [parseInt(el.textContent, 10), 'int'];
        case 'int64': return [Number(el.textContent), 'int64'];
        case 'float': return [parseFloat(el.textContent), 'float'];
        case 'double': return [parseFloat(el.textContent), 'double'];
        case 'token': return [parseInt(el.textContent, 10), 'Enum'];
        case 'BrickColor': return [parseInt(el.textContent, 10), 'BrickColor'];
        case 'Vector3': return [nums(el, ['X', 'Y', 'Z']), 'Vector3'];
        case 'Vector2': return [nums(el, ['X', 'Y']), 'Vector2'];
        case 'Color3': {
          if (el.children.length) return [nums(el, ['R', 'G', 'B']), 'Color3'];
          const u = parseInt(el.textContent, 10) >>> 0; return [[(u >> 16 & 255) / 255, (u >> 8 & 255) / 255, (u & 255) / 255], 'Color3'];
        }
        case 'Color3uint8': { const u = parseInt(el.textContent, 10) >>> 0; return [[(u >> 16 & 255) / 255, (u >> 8 & 255) / 255, (u & 255) / 255], 'Color3uint8']; }
        case 'CoordinateFrame': case 'CFrame': case 'OptionalCoordinateFrame': {
          const cf = t === 'OptionalCoordinateFrame' ? [...el.children].find(c => c.tagName === 'CFrame') : el;
          if (!cf) return [null, 'OptionalCFrame'];
          return [{ p: nums(cf, ['X', 'Y', 'Z']), r: nums(cf, ['R00', 'R01', 'R02', 'R10', 'R11', 'R12', 'R20', 'R21', 'R22']) }, 'CFrame'];
        }
        case 'Ref': return [el.textContent.trim(), 'Ref'];
        case 'BinaryString': return [{ bin: b64(el.textContent) }, 'BinaryString'];
        case 'SharedString': return [{ bin: b64(shared[el.textContent.trim()] || '') }, 'SharedString'];
        case 'UDim': return [nums(el, ['S', 'O']), 'UDim'];
        case 'UDim2': return [[nums(el, ['XS', 'XO']), nums(el, ['YS', 'YO'])], 'UDim2'];
        case 'NumberRange': return [el.textContent.trim().split(/\s+/).map(Number), 'NumberRange'];
        case 'PhysicalProperties': return [kid(el, 'CustomPhysics') === 'true' ? nums(el, ['Density', 'Friction', 'Elasticity', 'FrictionWeight', 'ElasticityWeight']) : 'Default', 'PhysicalProperties'];
        case 'Font': return [{ family: el.querySelector('Family url') ? el.querySelector('Family url').textContent : '', weight: +kid(el, 'Weight'), style: kid(el, 'Style') }, 'Font'];
        default: return [el.textContent.trim().slice(0, 200), t];
      }
    }
    function item(el, parent) {
      const inst = { cls: el.getAttribute('class'), ref: el.getAttribute('referent'), props: {}, types: {}, children: [], parent };
      const props = [...el.children].find(c => c.tagName === 'Properties');
      if (props) for (const p of props.children) { try { const [v, t] = value(p); inst.props[p.getAttribute('name')] = v; inst.types[p.getAttribute('name')] = t; } catch (e) { warnings.push(e.message); } }
      inst.name = typeof inst.props.Name === 'string' ? inst.props.Name : inst.cls;
      all.push(inst); if (inst.ref) byRef.set(inst.ref, inst);
      for (const c of el.children) if (c.tagName === 'Item') inst.children.push(item(c, inst));
      return inst;
    }
    const roots = [...rootEl.children].filter(c => c.tagName === 'Item').map(c => item(c, null));
    // Turn Ref strings into the same numeric style as binary (index into `all`), keeping 'null' as -1.
    const idx = new Map(all.map((x, i) => [x, i]));
    all.forEach((x, i) => { x.refIndex = i; });
    for (const inst of all) for (const [k, t] of Object.entries(inst.types)) if (t === 'Ref') { const tgt = byRef.get(inst.props[k]); inst.props[k] = tgt ? idx.get(tgt) : -1; }
    all.forEach((x, i) => { x.ref = i; });
    return { format: 'xml', version: rootEl.getAttribute('version'), roots, all, meta: {}, warnings, codecs: [] };
  }

  async function read(bytes) {
    const raw = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    if (RBX.hasMagic(raw)) return readBinary(raw);
    const head = dec.decode(raw.subarray(0, 200));
    if (/^﻿?\s*(<\?xml[^>]*>\s*)?<roblox[\s>]/.test(head)) return readXml(dec.decode(raw));
    throw new Error('Not a Roblox model or place file.');
  }

  // ---------- helpers for viewers ----------
  const refOf = (dom, ref) => ref == null || ref < 0 ? null : (dom._byRef || (dom._byRef = new Map(dom.all.map(x => [x.ref, x])))).get(ref) || null;
  const fmtN = v => typeof v === 'number' ? (Number.isInteger(v) ? String(v) : String(+v.toFixed(4))) : String(v);
  function show(dom, inst, k) {
    const v = inst.props[k], t = inst.types[k];
    if (v === undefined) return '(not readable)';
    if (v === null) return 'nil';
    switch (t) {
      case 'CFrame': case 'OptionalCFrame': return `${v.p.map(fmtN).join(', ')}  ·  rot ${v.r.map(fmtN).join(' ')}`;
      case 'Color3': case 'Color3uint8': return `rgb(${v.map(x => Math.round(x * 255)).join(', ')})`;
      case 'Vector3': case 'Vector2': case 'Vector3int16': case 'NumberRange': case 'Rect': return v.map(fmtN).join(', ');
      case 'UDim': return `{${v.map(fmtN).join(', ')}}`;
      case 'UDim2': return `{${v[0].map(fmtN).join(', ')}}, {${v[1].map(fmtN).join(', ')}}`;
      case 'Ref': { const tgt = refOf(dom, v); return tgt ? `→ ${tgt.name} (${tgt.cls})` : 'nil'; }
      case 'PhysicalProperties': return Array.isArray(v) ? `custom: ${v.map(fmtN).join(', ')}` : 'default';
      case 'NumberSequence': case 'ColorSequence': return `${v.length} keypoints`;
      case 'Font': return `${v.family} · ${v.weight} · ${v.style}`;
      case 'Content': return typeof v === 'object' ? 'object reference' : v || '(empty)';
      default:
        if (v && v.bin) return `${v.bin.length.toLocaleString()} bytes of binary data`;
        if (typeof v === 'string') return v;
        return fmtN(v);
    }
  }
  const find = (dom, pred) => dom.all.filter(pred);
  const path = inst => { const p = []; for (let x = inst; x; x = x.parent) p.unshift(x.name); return p.join('.'); };
  return { read, show, find, path, refOf, basicRot };
})();
