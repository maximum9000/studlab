// V3D: a small WebGL2 renderer with orbit / fly camera, wireframe, grid, transparency and PNG capture.
const V3D = (() => {
  const VS = `#version 300 es
  in vec3 aPos; in vec3 aNrm; in vec4 aCol;
  uniform mat4 uVP, uM; uniform mat3 uN; uniform bool uVC;
  out vec3 vN; out vec4 vC; out vec3 vW;
  void main(){ vec4 w = uM*vec4(aPos,1.0); vW=w.xyz; vN=uN*aNrm; vC = uVC ? aCol/255.0 : vec4(1.0); gl_Position = uVP*w; }`;
  const FS = `#version 300 es
  precision highp float;
  in vec3 vN; in vec4 vC; in vec3 vW;
  uniform vec3 uTint; uniform float uA; uniform bool uLit; uniform vec3 uEye;
  out vec4 o;
  void main(){
    vec3 base = vC.rgb*uTint;
    if(!uLit){ o=vec4(base,uA); return; }
    vec3 v=normalize(uEye-vW);
    vec3 n = length(vN)<0.01 ? normalize(cross(dFdx(vW),dFdy(vW))) : normalize(vN);
    if(dot(n,v)<0.0) n=-n;
    vec3 l1=normalize(vec3(0.45,0.85,0.35)), l2=normalize(vec3(-0.6,0.2,-0.7));
    vec3 h=normalize(l1+v);
    float d = 0.38 + 0.62*max(dot(n,l1),0.0) + 0.22*max(dot(n,l2),0.0);
    float s = pow(max(dot(n,h),0.0),40.0)*0.18;
    o = vec4(base*d + s, uA);
  }`;
  const mat = {
    persp(fov, asp, n, f) { const t = 1 / Math.tan(fov / 2); return [t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, 2 * f * n / (n - f), 0]; },
    look(e, c, u) {
      let z = [e[0] - c[0], e[1] - c[1], e[2] - c[2]]; let l = Math.hypot(...z); z = z.map(v => v / l);
      let x = [u[1] * z[2] - u[2] * z[1], u[2] * z[0] - u[0] * z[2], u[0] * z[1] - u[1] * z[0]]; l = Math.hypot(...x) || 1; x = x.map(v => v / l);
      const y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
      return [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -(x[0] * e[0] + x[1] * e[1] + x[2] * e[2]), -(y[0] * e[0] + y[1] * e[1] + y[2] * e[2]), -(z[0] * e[0] + z[1] * e[1] + z[2] * e[2]), 1];
    },
    mul(a, b) { const o = new Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; },
  };
  const ID = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);

  function create(canvas, opts = {}) {
    const gl = canvas.getContext('webgl2', { antialias: true, preserveDrawingBuffer: true, premultipliedAlpha: false });
    if (!gl) throw new Error('This browser has no WebGL2, so the 3D viewer can’t run here.');
    const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); return x; };
    const prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog);
    const U = n => gl.getUniformLocation(prog, n);
    const u = { vp: U('uVP'), m: U('uM'), n: U('uN'), vc: U('uVC'), tint: U('uTint'), a: U('uA'), lit: U('uLit'), eye: U('uEye') };
    const geoms = new Map();
    function upload(g) {
      if (geoms.has(g)) return geoms.get(g);
      const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
      const buf = (data, loc, size, type, norm) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, type, norm, 0, 0); };
      const n = g.positions.length / 3;
      buf(g.positions, 0, 3, gl.FLOAT, false);
      if (g.normals) buf(g.normals, 1, 3, gl.FLOAT, false); else { gl.disableVertexAttribArray(1); gl.vertexAttrib3f(1, 0, 0, 0); }
      if (g.colors && g.colors.length >= n * 4) buf(g.colors, 2, 4, gl.UNSIGNED_BYTE, false); else { gl.disableVertexAttribArray(2); gl.vertexAttrib4f(2, 255, 255, 255, 255); }
      const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, g.indices, gl.STATIC_DRAW);
      // edges for wireframe
      const seen = new Set(), E = []; const I = g.indices;
      for (let i = 0; i + 2 < I.length; i += 3) for (const [a, b] of [[I[i], I[i + 1]], [I[i + 1], I[i + 2]], [I[i + 2], I[i]]]) { const k = a < b ? a * 4294967296 + b : b * 4294967296 + a; if (!seen.has(k)) { seen.add(k); E.push(a, b); } }
      const evao = gl.createVertexArray(); gl.bindVertexArray(evao);
      buf(g.positions, 0, 3, gl.FLOAT, false); gl.disableVertexAttribArray(1); gl.disableVertexAttribArray(2); gl.vertexAttrib3f(1, 0, 0, 0); gl.vertexAttrib4f(2, 255, 255, 255, 255);
      const eb = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, eb); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(E), gl.STATIC_DRAW);
      gl.bindVertexArray(null);
      const r = { vao, count: I.length, evao, ecount: E.length, vc: !!(g.colors && g.colors.length >= n * 4) };
      geoms.set(g, r); return r;
    }
    // grid
    let grid = null;
    function makeGrid(size, step) {
      const P = [], half = Math.ceil(size / step) * step;
      for (let v = -half; v <= half + 1e-6; v += step) P.push(v, 0, -half, v, 0, half, -half, 0, v, half, 0, v);
      const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
      const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(P), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0); gl.disableVertexAttribArray(1); gl.disableVertexAttribArray(2); gl.vertexAttrib4f(2, 255, 255, 255, 255);
      gl.bindVertexArray(null); grid = { vao, count: P.length / 3, y: 0 };
    }

    const st = { items: [], wire: false, solid: true, showGrid: opts.grid !== false, auto: false, fly: false, target: [0, 0, 0], yaw: 2.5, pitch: 0.42, dist: 10, eye: [0, 0, 10], fpos: [0, 2, 10], fyaw: Math.PI, fpitch: 0, onFrame: null, bg: null, dirty: true, alive: true, keys: new Set(), lastT: 0 };
    function eye() {
      if (st.fly) return st.fpos;
      const c = Math.cos(st.pitch);
      return [st.target[0] + st.dist * c * Math.sin(st.yaw), st.target[1] + st.dist * Math.sin(st.pitch), st.target[2] + st.dist * c * Math.cos(st.yaw)];
    }
    function bgColor() {
      const v = getComputedStyle(canvas).getPropertyValue('--viewer-bg') || getComputedStyle(document.documentElement).getPropertyValue('--card');
      const m = String(v).trim().match(/^#([0-9a-f]{6})$/i); if (m) { const n = parseInt(m[1], 16); return [(n >> 16) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; }
      return [0.12, 0.12, 0.14];
    }
    function draw(t) {
      if (!st.alive) return;
      if (!canvas.isConnected) { st.alive = false; return; }
      requestAnimationFrame(draw);
      const dt = st.lastT ? Math.min(0.1, (t - st.lastT) / 1000) : 0; st.lastT = t;
      if (st.onFrame && st.onFrame(dt)) st.dirty = true;
      if (st.auto && !st.fly) { st.yaw += dt * 0.5; st.dirty = true; }
      if (st.fly && st.keys.size) {
        const sp = Math.max(st.dist, 4) * 0.8 * dt * (st.keys.has('shift') ? 3 : 1);
        const f = [Math.sin(st.fyaw) * Math.cos(st.fpitch), Math.sin(st.fpitch), Math.cos(st.fyaw) * Math.cos(st.fpitch)], r = [Math.cos(st.fyaw), 0, -Math.sin(st.fyaw)];
        const mv = (v, s) => { for (let k = 0; k < 3; k++) st.fpos[k] += v[k] * s; };
        if (st.keys.has('w')) mv(f, -sp); if (st.keys.has('s')) mv(f, sp); if (st.keys.has('a')) mv(r, -sp); if (st.keys.has('d')) mv(r, sp);
        if (st.keys.has('e')) st.fpos[1] += sp; if (st.keys.has('q')) st.fpos[1] -= sp;
        st.dirty = true;
      }
      const w = Math.round(canvas.clientWidth * devicePixelRatio), h = Math.round(canvas.clientHeight * devicePixelRatio);
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; st.dirty = true; }
      if (!st.dirty) return;
      st.dirty = false;
      const bg = st.bg || bgColor();
      gl.viewport(0, 0, w, h); gl.clearColor(bg[0], bg[1], bg[2], 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
      gl.useProgram(prog);
      const e = eye(); st.eye = e;
      const center = st.fly ? [e[0] - Math.sin(st.fyaw) * Math.cos(st.fpitch), e[1] - Math.sin(st.fpitch), e[2] - Math.cos(st.fyaw) * Math.cos(st.fpitch)] : st.target;
      const far = Math.max(st.dist * 40, 2000);
      const vp = mat.mul(mat.persp(0.75, w / Math.max(h, 1), Math.max(st.dist / 500, 0.01), far), mat.look(e, center, [0, 1, 0]));
      gl.uniformMatrix4fv(u.vp, false, vp); gl.uniform3fv(u.eye, e);
      if (st.showGrid && grid) {
        gl.uniform1i(u.lit, 0); gl.uniform1i(u.vc, 0); gl.uniformMatrix4fv(u.m, false, new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, grid.y, 0, 1])); gl.uniformMatrix3fv(u.n, false, [1, 0, 0, 0, 1, 0, 0, 0, 1]);
        const lum = bg[0] * 0.3 + bg[1] * 0.6 + bg[2] * 0.1; gl.uniform3fv(u.tint, lum > 0.5 ? [0.72, 0.72, 0.76] : [0.3, 0.32, 0.38]); gl.uniform1f(u.a, 1);
        gl.bindVertexArray(grid.vao); gl.drawArrays(gl.LINES, 0, grid.count);
      }
      const opaque = st.items.filter(i => !i.hidden && (i.alpha ?? 1) >= 0.99), clear = st.items.filter(i => !i.hidden && (i.alpha ?? 1) < 0.99);
      const pass = (list, blend) => {
        if (blend) { gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); } else { gl.disable(gl.BLEND); gl.depthMask(true); }
        for (const it of list) {
          const g = upload(it.mesh), m = it.matrix || ID;
          gl.uniformMatrix4fv(u.m, false, m); gl.uniformMatrix3fv(u.n, true, MESH.M3.normalMat(m));
          if (st.solid) {
            gl.uniform1i(u.lit, 1); gl.uniform1i(u.vc, it.vertexColors && g.vc ? 1 : 0); gl.uniform3fv(u.tint, it.color || [0.75, 0.75, 0.78]); gl.uniform1f(u.a, it.alpha ?? 1);
            gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1, 1);
            gl.bindVertexArray(g.vao); gl.drawElements(gl.TRIANGLES, g.count, gl.UNSIGNED_INT, 0);
            gl.disable(gl.POLYGON_OFFSET_FILL);
          }
          if (st.wire) {
            gl.uniform1i(u.lit, 0); gl.uniform1i(u.vc, 0); gl.uniform3fv(u.tint, st.solid ? [0.05, 0.05, 0.08] : [0.55, 0.75, 1]); gl.uniform1f(u.a, st.solid ? 0.55 : 1);
            if (st.solid) { gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); }
            gl.bindVertexArray(g.evao); gl.drawElements(gl.LINES, g.ecount, gl.UNSIGNED_INT, 0);
            if (st.solid && !blend) gl.disable(gl.BLEND);
          }
        }
        gl.depthMask(true); gl.disable(gl.BLEND);
      };
      pass(opaque, false); pass(clear, true);
      gl.bindVertexArray(null);
    }
    requestAnimationFrame(draw);

    // ---------- input ----------
    let drag = null, pinch = null;
    canvas.style.touchAction = 'none';
    canvas.addEventListener('contextmenu', e => e.preventDefault());
    canvas.addEventListener('pointerdown', e => { canvas.setPointerCapture(e.pointerId); drag = { x: e.clientX, y: e.clientY, b: e.button, shift: e.shiftKey, id: e.pointerId }; canvas.focus({ preventScroll: true }); });
    canvas.addEventListener('pointerup', () => { drag = null; });
    canvas.addEventListener('pointermove', e => {
      if (!drag || pinch || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY;
      if (st.fly) { st.fyaw -= dx * 0.005; st.fpitch = Math.max(-1.5, Math.min(1.5, st.fpitch - dy * 0.005)); }
      else if (drag.b === 2 || drag.b === 1 || drag.shift) {
        const s = st.dist * 0.0016, cy = Math.cos(st.yaw), sy = Math.sin(st.yaw);
        st.target[0] -= (cy * dx) * s; st.target[2] -= (-sy * dx) * s; st.target[1] += dy * s;
      } else { st.yaw -= dx * 0.008; st.pitch = Math.max(-1.55, Math.min(1.55, st.pitch + dy * 0.008)); }
      st.dirty = true;
    });
    canvas.addEventListener('wheel', e => { e.preventDefault(); st.dist = Math.max(0.05, st.dist * Math.exp(e.deltaY * 0.0012)); st.dirty = true; }, { passive: false });
    const touches = new Map();
    canvas.addEventListener('pointerdown', e => { if (e.pointerType === 'touch') touches.set(e.pointerId, [e.clientX, e.clientY]); if (touches.size === 2) { const [a, b] = [...touches.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), dist: st.dist }; } });
    canvas.addEventListener('pointermove', e => { if (!touches.has(e.pointerId)) return; touches.set(e.pointerId, [e.clientX, e.clientY]); if (pinch && touches.size === 2) { const [a, b] = [...touches.values()]; st.dist = Math.max(0.05, pinch.dist * pinch.d / Math.max(10, Math.hypot(a[0] - b[0], a[1] - b[1]))); st.dirty = true; } });
    const tEnd = e => { touches.delete(e.pointerId); if (touches.size < 2) pinch = null; };
    canvas.addEventListener('pointerup', tEnd); canvas.addEventListener('pointercancel', tEnd);
    canvas.tabIndex = 0;
    canvas.addEventListener('keydown', e => { const k = e.key.toLowerCase(); if (st.fly && 'wasdqe'.includes(k) || k === 'shift') { st.keys.add(k); e.preventDefault(); } });
    canvas.addEventListener('keyup', e => st.keys.delete(e.key.toLowerCase()));
    canvas.addEventListener('blur', () => st.keys.clear());

    // ---------- API ----------
    function worldBounds(items) {
      const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
      for (const it of items) {
        const P = it.mesh.positions, m = it.matrix || ID, step = Math.max(3, Math.floor(P.length / 3 / 4000) * 3);
        for (let i = 0; i < P.length; i += step) { const x = P[i], y = P[i + 1], z = P[i + 2]; const w = [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]]; for (let k = 0; k < 3; k++) { if (w[k] < lo[k]) lo[k] = w[k]; if (w[k] > hi[k]) hi[k] = w[k]; } }
      }
      return lo[0] === Infinity ? { lo: [-1, -1, -1], hi: [1, 1, 1] } : { lo, hi };
    }
    function frame(items = st.items) {
      const { lo, hi } = worldBounds(items.filter(i => !i.hidden));
      const size = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2], 0.1);
      st.target = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2];
      st.dist = size * 1.7; st.yaw = 2.5; st.pitch = 0.42;
      st.fpos = [st.target[0], st.target[1] + size * 0.3, st.target[2] - size * 1.6]; st.fyaw = Math.PI; st.fpitch = -0.15;
      const step = Math.pow(10, Math.floor(Math.log10(size / 2))) || 1;
      makeGrid(Math.max(size * 2, step * 10), step);
      grid.y = lo[1];
      st.dirty = true;
      return { size: [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]] };
    }
    return {
      set(items, refit = true) { st.items = items; if (refit) frame(); st.dirty = true; },
      frame, invalidate() { st.dirty = true; },
      opt(k, v) { st[k] = v; if (k === 'fly' && v) { st.fpos = eye().slice(); st.fyaw = st.yaw; st.fpitch = -st.pitch; } st.dirty = true; canvas.focus({ preventScroll: true }); },
      get: k => st[k], onFrame(fn) { st.onFrame = fn; },
      setGround(y) { if (grid) { grid.y = y; st.dirty = true; } },
      png: () => new Promise(r => { st.dirty = true; requestAnimationFrame(() => requestAnimationFrame(() => canvas.toBlob(r, 'image/png'))); }),
      destroy() { st.alive = false; },
    };
  }
  return { create };
})();
