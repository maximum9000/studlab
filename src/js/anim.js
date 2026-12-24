// ANIM: reads KeyframeSequence animations and plays them on built-in R6 / R15 block rigs.
const ANIM = (() => {
  // ---------- CFrame math (rotation row-major) ----------
  const CF = (x, y, z, ...r) => ({ p: [x, y, z], r: r.length ? r : [1, 0, 0, 0, 1, 0, 0, 0, 1] });
  const mul = (a, b) => {
    const A = a.r, B = b.r, r = new Array(9);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) r[i * 3 + j] = A[i * 3] * B[j] + A[i * 3 + 1] * B[3 + j] + A[i * 3 + 2] * B[6 + j];
    const p = [0, 1, 2].map(i => A[i * 3] * b.p[0] + A[i * 3 + 1] * b.p[1] + A[i * 3 + 2] * b.p[2] + a.p[i]);
    return { p, r };
  };
  const inv = a => { const R = a.r, r = [R[0], R[3], R[6], R[1], R[4], R[7], R[2], R[5], R[8]]; return { r, p: [0, 1, 2].map(i => -(r[i * 3] * a.p[0] + r[i * 3 + 1] * a.p[1] + r[i * 3 + 2] * a.p[2])) }; };
  function quat(r) {
    const [m00, m01, m02, m10, m11, m12, m20, m21, m22] = r, t = m00 + m11 + m22;
    let q;
    if (t > 0) { const s = Math.sqrt(t + 1) * 2; q = [(m21 - m12) / s, (m02 - m20) / s, (m10 - m01) / s, s / 4]; }
    else if (m00 > m11 && m00 > m22) { const s = Math.sqrt(1 + m00 - m11 - m22) * 2; q = [s / 4, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s]; }
    else if (m11 > m22) { const s = Math.sqrt(1 + m11 - m00 - m22) * 2; q = [(m01 + m10) / s, s / 4, (m12 + m21) / s, (m02 - m20) / s]; }
    else { const s = Math.sqrt(1 + m22 - m00 - m11) * 2; q = [(m02 + m20) / s, (m12 + m21) / s, s / 4, (m10 - m01) / s]; }
    const l = Math.hypot(...q) || 1; return q.map(v => v / l);
  }
  function rot([x, y, z, w]) { return [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), 2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), 2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]; }
  function slerp(a, b, t) {
    let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
    if (d < 0) { b = b.map(v => -v); d = -d; }
    if (d > 0.9995) { const q = a.map((v, i) => v + (b[i] - v) * t); const l = Math.hypot(...q); return q.map(v => v / l); }
    const th = Math.acos(d), s = Math.sin(th), wa = Math.sin((1 - t) * th) / s, wb = Math.sin(t * th) / s;
    return a.map((v, i) => v * wa + b[i] * wb);
  }
  const lerpCF = (a, b, t) => ({ p: a.p.map((v, i) => v + (b.p[i] - v) * t), r: rot(slerp(quat(a.r), quat(b.r), t)) });

  // ---------- easing (PoseEasingStyle / PoseEasingDirection) ----------
  const bounceOut = t => { const n = 7.5625, d = 2.75; if (t < 1 / d) return n * t * t; if (t < 2 / d) return n * (t -= 1.5 / d) * t + 0.75; if (t < 2.5 / d) return n * (t -= 2.25 / d) * t + 0.9375; return n * (t -= 2.625 / d) * t + 0.984375; };
  const elasticOut = t => t === 0 || t === 1 ? t : Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * (2 * Math.PI / 3)) + 1;
  const IN = { 0: t => t, 2: t => 1 - elasticOut(1 - t), 3: t => t * t * t, 4: t => 1 - bounceOut(1 - t), 5: t => t * t * t };
  function ease(style, dir, t) {
    if (style === 1) return 0; // Constant: hold until the next keyframe
    const f = IN[style] || IN[0];
    if (dir === 1) return 1 - f(1 - t);
    if (dir === 2) return t < 0.5 ? f(t * 2) / 2 : 1 - f((1 - t) * 2) / 2;
    return f(t);
  }

  // ---------- reading ----------
  const STYLE = ['Linear', 'Constant', 'Elastic', 'Cubic', 'Bounce', 'CubicV2'];
  function fromDom(dom) {
    const seqs = dom.all.filter(i => i.cls === 'KeyframeSequence');
    return seqs.map(seq => {
      const kfs = seq.children.filter(c => c.cls === 'Keyframe').map(kf => {
        const poses = {};
        const walk = p => {
          for (const c of p.children) if (c.cls === 'Pose') {
            const w = typeof c.props.Weight === 'number' ? c.props.Weight : 1;
            if (c.props.CFrame && w > 0) poses[c.name] = { cf: c.props.CFrame, style: c.props.EasingStyle | 0, dir: c.props.EasingDirection | 0 };
            walk(c);
          }
        };
        walk(kf);
        const markers = kf.children.filter(c => c.cls === 'KeyframeMarker').map(c => c.name);
        return { time: +kf.props.Time || 0, name: kf.name, poses, markers };
      }).sort((a, b) => a.time - b.time);
      const parts = [...new Set(kfs.flatMap(k => Object.keys(k.poses)))];
      return { name: seq.name, loop: seq.props.Loop !== false, priority: seq.props.Priority, keyframes: kfs, length: kfs.length ? kfs[kfs.length - 1].time : 0, parts, styles: [...new Set(kfs.flatMap(k => Object.values(k.poses).map(p => STYLE[p.style] || p.style)))] };
    });
  }
  function sample(a, t) {
    const out = {};
    for (const part of a.parts) {
      let prev = null, next = null;
      for (const k of a.keyframes) { const p = k.poses[part]; if (!p) continue; if (k.time <= t) prev = { k, p }; else { next = { k, p }; break; } }
      if (!prev && next) { out[part] = next.p.cf; continue; }
      if (!prev) continue;
      if (!next) { out[part] = prev.p.cf; continue; }
      const span = next.k.time - prev.k.time, x = span > 0 ? (t - prev.k.time) / span : 1;
      out[part] = lerpCF(prev.p.cf, next.p.cf, ease(prev.p.style, prev.p.dir, x));
    }
    return out;
  }

  // ---------- rigs ----------
  const SKIN = [0.96, 0.8, 0.41], SHIRT = [0.05, 0.41, 0.67], PANTS = [0.64, 0.74, 0.28];
  const R6 = {
    name: 'R6',
    parts: { HumanoidRootPart: [2, 2, 1], Torso: [2, 2, 1], Head: [1.25, 1.25, 1.25], 'Right Arm': [1, 2, 1], 'Left Arm': [1, 2, 1], 'Right Leg': [1, 2, 1], 'Left Leg': [1, 2, 1] },
    colors: { Torso: SHIRT, Head: SKIN, 'Right Arm': SKIN, 'Left Arm': SKIN, 'Right Leg': PANTS, 'Left Leg': PANTS },
    joints: [
      ['Torso', 'HumanoidRootPart', CF(0, 0, 0, -1, 0, 0, 0, 0, 1, 0, 1, 0), CF(0, 0, 0, -1, 0, 0, 0, 0, 1, 0, 1, 0)],
      ['Head', 'Torso', CF(0, 1, 0, -1, 0, 0, 0, 0, 1, 0, 1, 0), CF(0, -0.5, 0, -1, 0, 0, 0, 0, 1, 0, 1, 0)],
      ['Right Arm', 'Torso', CF(1, 0.5, 0, 0, 0, 1, 0, 1, 0, -1, 0, 0), CF(-0.5, 0.5, 0, 0, 0, 1, 0, 1, 0, -1, 0, 0)],
      ['Left Arm', 'Torso', CF(-1, 0.5, 0, 0, 0, -1, 0, 1, 0, 1, 0, 0), CF(0.5, 0.5, 0, 0, 0, -1, 0, 1, 0, 1, 0, 0)],
      ['Right Leg', 'Torso', CF(1, -1, 0, 0, 0, 1, 0, 1, 0, -1, 0, 0), CF(0.5, 1, 0, 0, 0, 1, 0, 1, 0, -1, 0, 0)],
      ['Left Leg', 'Torso', CF(-1, -1, 0, 0, 0, -1, 0, 1, 0, 1, 0, 0), CF(-0.5, 1, 0, 0, 0, -1, 0, 1, 0, 1, 0, 0)],
    ],
  };
  // R15 block rig. Joint offsets approximate Roblox's default blocky R15 character.
  const R15 = (() => {
    const S = { HumanoidRootPart: [2, 2, 1], LowerTorso: [2, 0.4, 1], UpperTorso: [2, 1.6, 1], Head: [1.2, 1.2, 1.2] };
    for (const side of ['Left', 'Right']) Object.assign(S, { [side + 'UpperArm']: [1, 1.169, 1], [side + 'LowerArm']: [1, 1.052, 1], [side + 'Hand']: [1, 0.3, 1], [side + 'UpperLeg']: [1, 1.217, 1], [side + 'LowerLeg']: [1, 1.193, 1], [side + 'Foot']: [1, 0.3, 1] });
    const J = [['LowerTorso', 'HumanoidRootPart', CF(0, -1, 0), CF(0, -0.2, 0)], ['UpperTorso', 'LowerTorso', CF(0, 0.2, 0), CF(0, -0.8, 0)], ['Head', 'UpperTorso', CF(0, 0.8, 0), CF(0, -0.6, 0)]];
    for (const [side, sx] of [['Right', 1], ['Left', -1]]) {
      const h = k => S[side + k][1] / 2;
      J.push([side + 'UpperArm', 'UpperTorso', CF(sx, 0.563, 0), CF(-sx * 0.5, 0.42, 0)], [side + 'LowerArm', side + 'UpperArm', CF(0, -h('UpperArm'), 0), CF(0, h('LowerArm'), 0)], [side + 'Hand', side + 'LowerArm', CF(0, -h('LowerArm'), 0), CF(0, h('Hand'), 0)],
        [side + 'UpperLeg', 'LowerTorso', CF(sx * 0.5, -0.2, 0), CF(0, h('UpperLeg'), 0)], [side + 'LowerLeg', side + 'UpperLeg', CF(0, -h('UpperLeg'), 0), CF(0, h('LowerLeg'), 0)], [side + 'Foot', side + 'LowerLeg', CF(0, -h('LowerLeg'), 0), CF(0, h('Foot'), 0)]);
    }
    const C = { UpperTorso: SHIRT, LowerTorso: SHIRT, Head: SKIN };
    for (const s of ['Left', 'Right']) Object.assign(C, { [s + 'UpperArm']: SKIN, [s + 'LowerArm']: SKIN, [s + 'Hand']: SKIN, [s + 'UpperLeg']: PANTS, [s + 'LowerLeg']: PANTS, [s + 'Foot']: PANTS });
    return { name: 'R15', parts: S, colors: C, joints: J };
  })();
  const RIGS = { R6, R15 };
  const guessRig = a => a.parts.some(p => /UpperTorso|LowerTorso|UpperArm|UpperLeg/.test(p)) ? 'R15' : 'R6';

  // Part CFrames for a rig given per-part transforms (Motor6D.Transform), root at `root`.
  function solve(rig, transforms, root) {
    const cf = { HumanoidRootPart: root };
    for (const [part1, part0, c0, c1] of rig.joints) {
      const t = transforms[part1];
      cf[part1] = mul(mul(mul(cf[part0], c0), t || CF(0, 0, 0)), inv(c1));
    }
    return cf;
  }
  // Drawable items for the viewer (eyes mark the front of the head).
  function items(rig, cfs) {
    const box = MESH.prim('box'), list = [];
    for (const [name, size] of Object.entries(rig.parts)) {
      if (name === 'HumanoidRootPart') continue;
      list.push({ name, mesh: box, matrix: MESH.cfMat(cfs[name], size.map(v => v * 0.985)), color: rig.colors[name] || [0.7, 0.7, 0.7], alpha: 1 });
    }
    const head = cfs.Head, hs = rig.parts.Head[2] / 2;
    for (const ex of [-0.22, 0.22]) list.push({ name: 'eye', mesh: box, matrix: MESH.cfMat(mul(head, CF(ex, 0.12, -hs - 0.01)), [0.12, 0.22, 0.04]), color: [0.08, 0.08, 0.1], alpha: 1 });
    return list;
  }
  function restHeight(rig) {
    const cfs = solve(rig, {}, CF(0, 0, 0));
    let lo = Infinity; for (const [n, s] of Object.entries(rig.parts)) if (cfs[n]) lo = Math.min(lo, cfs[n].p[1] - s[1] / 2);
    return -lo;
  }
  return { fromDom, sample, solve, items, RIGS, guessRig, restHeight, CF, mul, STYLE };
})();
