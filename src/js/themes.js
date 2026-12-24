// Studlab appearance: colour themes, design styles, layout, backgrounds and effects.
// A theme is a few seed colours; everything else is derived here and checked for readable contrast.
const Themes = (() => {
  // ---------- colour maths ----------
  const rgb = h => { h = h.replace('#', ''); if (h.length === 3) h = [...h].map(c => c + c).join(''); return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)); };
  const hex = a => '#' + a.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
  const mix = (a, b, t) => { const x = rgb(a), y = rgb(b); return hex(x.map((v, i) => v + (y[i] - v) * t)); };
  const lum = h => { const [r, g, b] = rgb(h).map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
  const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
  const alpha = (h, a) => `rgba(${rgb(h).join(',')},${a})`;
  const isDark = h => lum(h) < .2;
  // Text colour for a filled area; whichever of white / near-black reads better.
  const on = h => contrast('#ffffff', h) >= contrast('#10161b', h) ? '#ffffff' : '#10161b';
  // Move a colour away from its backgrounds until it is readable on all of them.
  function readable(c, bgs, min) {
    const to = isDark(bgs[0]) || lum(bgs[0]) < .35 ? '#ffffff' : '#000000';
    for (let t = 0; t <= 1; t += .04) { const m = mix(c, to, t); if (bgs.every(b => contrast(m, b) >= min)) return m; }
    return to;
  }

  // ---------- colour themes: [id, name, description, background, panel, text, accent, [look up, explore, files, inspect, open cloud]] ----------
  const BRICK = ['#0d69ac', '#da8541', '#f5cd30', '#287f47', '#6b327c'];
  const LIST = [
    ['day', 'Day', 'white and stone grey', '#eceeee', '#ffffff', '#1b2a35', '#0d69ac', BRICK],
    ['snow', 'Snow', 'cool white, icy blue', '#e6eff7', '#ffffff', '#16283a', '#1c6fb8', ['#1c6fb8', '#2f9ec4', '#a9d8ef', '#2c7a8c', '#4a55a2']],
    ['sand', 'Sandcastle', 'brick yellow beach', '#efe3c2', '#fdf8e8', '#3a2c14', '#9a5312', ['#9a5312', '#d9772b', '#f2c14e', '#4f7f52', '#2f6f8f']],
    ['bubblegum', 'Bubblegum', 'pink and lilac', '#ffe1ee', '#fff7fb', '#4a1432', '#c2246e', ['#d6307f', '#f58ab8', '#ffd166', '#5aa9a0', '#8a4fc7']],
    ['sakura', 'Sakura', 'blossom and bark', '#f7e7e6', '#fffafa', '#40272b', '#a83a56', ['#a83a56', '#e79aa8', '#f0cfa0', '#6c8a5d', '#6a4c5b']],
    ['mint', 'Mint', 'fresh green', '#dcf3e6', '#f8fffb', '#123528', '#0b7a53', ['#0b7a53', '#46b98a', '#e6e36a', '#1d6f86', '#4d5fa8']],
    ['matcha', 'Matcha', 'tea green and cream', '#e3e8cf', '#fbfcf2', '#2c3518', '#5b6f1e', ['#5b6f1e', '#a3b54a', '#efd9a0', '#3f7a5c', '#7a5a35']],
    ['lavender', 'Lavender', 'soft violet', '#e9e4f8', '#fcfbff', '#2a2145', '#6541c2', ['#6541c2', '#a184e8', '#f3cf6b', '#3f8f86', '#b0438f']],
    ['peach', 'Peach', 'sunrise orange', '#ffe6d3', '#fffaf5', '#46210f', '#b8451a', ['#c94f1f', '#f59a5b', '#ffd36b', '#6a8f4a', '#8f3f63']],
    ['citrus', 'Citrus', 'lemon and lime', '#f5f3b5', '#fffff0', '#2f3207', '#5e7300', ['#5e7300', '#e8872e', '#f7dd1e', '#2f8f4e', '#c43d55']],
    ['spawn', 'Spawn', 'yellow, blue and green classic', '#dbe9f5', '#ffffff', '#14263a', '#0b5fa5', ['#0b5fa5', '#e2572b', '#f7cf1d', '#4b974b', '#24445f']],
    ['classic', 'Classic 2016', 'the old Roblox website', '#e3e3e3', '#ffffff', '#191919', '#0074b8', BRICK],
    ['y2008', 'Website 2008', 'baby blue and navy', '#bcd6ee', '#f4f9fd', '#10253f', '#1a4f94', ['#1a4f94', '#5b8fc9', '#ffcc33', '#4c8a3f', '#8c2f39']],
    ['paperwhite', 'High contrast', 'black on white', '#ffffff', '#ffffff', '#000000', '#0000c8', ['#0000c8', '#b34700', '#ffd800', '#006b1d', '#7a0080']],
    ['night', 'Night', 'dark blue-black', '#0f1a22', '#1b2a35', '#f2f3f3', '#5fb2ea', BRICK],
    ['midnight', 'Midnight', 'true black for OLED', '#000000', '#0c0d10', '#eceef2', '#7aa7ff', ['#2b5fd9', '#d9742b', '#e8c22e', '#2f8f5a', '#7d46c9']],
    ['studio', 'Studio', 'charcoal and sky blue', '#232527', '#2e3134', '#e8eaec', '#35b5ff', ['#0e7bbf', '#c86b2a', '#e3b92f', '#3a8f56', '#7a55b8']],
    ['steel', 'Steel', 'slate and cold blue', '#1c222b', '#28313d', '#e6ebf2', '#8fb8de', ['#3f6f9f', '#a8765a', '#c9b45a', '#4f8577', '#6f649f']],
    ['ocean', 'Deep sea', 'teal in dark water', '#04212b', '#0a3340', '#dff6f7', '#35d0c8', ['#0f8f97', '#e07a5f', '#f2cc6b', '#2a9d6f', '#4a6fc4']],
    ['blueprint', 'Blueprint', 'cobalt drafting paper', '#0b2a8f', '#0e34a8', '#f2f6ff', '#ffffff', BRICK],
    ['forest', 'Forest', 'pine and moss', '#0f1f16', '#193024', '#e6f2e4', '#8fd07a', ['#3f7f45', '#b0763a', '#d8c25a', '#2b8a78', '#6b5a94']],
    ['toxic', 'Toxic', 'lime on dark purple', '#1a1026', '#271a38', '#efe9f7', '#b6f03c', ['#6a3fb0', '#d95f9a', '#b6f03c', '#2f9a5c', '#3f55b8']],
    ['grape', 'Grape', 'plum and violet', '#1f1030', '#2e1a45', '#f3eafc', '#c79bff', ['#7a3fd0', '#d06aa8', '#f0c04a', '#3f9488', '#4a55c0']],
    ['neon', 'Neon', 'hot pink and cyan', '#140a2a', '#21123f', '#f6ecff', '#ff5fd2', ['#d41f9d', '#ff8a3c', '#ffe14d', '#0b9bb3', '#5b3df0']],
    ['nebula', 'Nebula', 'indigo and rose', '#12132b', '#1f2145', '#ebebff', '#f79ac0', ['#5a5fd6', '#d4608f', '#f2c46d', '#3a94a8', '#8a45b5']],
    ['rose', 'Dark rose', 'wine and blush', '#26121a', '#381c27', '#fbe9ee', '#ff9db5', ['#b03a5b', '#d97b52', '#e8c268', '#5c8f6e', '#7a4f9e']],
    ['lava', 'Lava', 'basalt and magma', '#1c0f0b', '#2c1812', '#fbeae2', '#ff8a4a', ['#c23a14', '#e8792a', '#ffc53d', '#7a7f3a', '#8a3560']],
    ['null', 'Null', 'black and red', '#08080a', '#0f0f12', '#e8e4e4', '#e3262f', BRICK],
    ['gold', 'Black and gold', 'dark with old gold', '#12100a', '#1f1b11', '#f4ecd8', '#e2b84a', ['#8f6b16', '#b5562c', '#e2b84a', '#4f7a55', '#6a4a8a']],
    ['cocoa', 'Cocoa', 'chocolate and caramel', '#241a14', '#35271e', '#f5e9dd', '#e0a878', ['#8f5a34', '#c9803f', '#e8c78a', '#5f8560', '#7a4f6a']],
    ['rust', 'Rust', 'oxide and concrete', '#26211e', '#352e2a', '#f0e8e2', '#e8966a', ['#a8502b', '#cf8a3a', '#d8c08a', '#5b7f7a', '#6f5f78']],
    ['phosphor', 'Phosphor', 'green terminal glow', '#030d06', '#07180c', '#c6f7cf', '#3dff74', ['#12843a', '#7a9a1c', '#b6e84a', '#0f8a78', '#3a6f9a']],
    ['amber', 'Amber', 'old amber monitor', '#140b02', '#221405', '#ffe3b3', '#ffb12e', ['#a8620a', '#d9822b', '#ffc75a', '#7f7f2a', '#9a4a3a']],
    ['blackout', 'High contrast dark', 'white on black', '#000000', '#000000', '#ffffff', '#ffe600', ['#0050d8', '#c24a00', '#ffe600', '#007a33', '#8a1fc0']],
  ];
  const HAND = new Set(['day', 'night', 'classic', 'blueprint', 'null']); // tuned by hand in studlab.css
  const byId = id => LIST.find(t => t[0] === id);

  function derive(bg, card, ink, acc, areas) {
    const dark = isDark(bg) && lum(ink) > .3, B = dark ? '#ffffff' : '#000000';
    const field = dark ? mix(bg, card, .4) : mix(card, bg, .5), card2 = mix(card, ink, .035);
    const surf = [card, bg, field], a = readable(acc, surf, 4.5);
    const btn = contrast(on(acc), acc) >= 4.5 ? acc : readable(acc, [on(acc)], 4.5);
    const v = { bg, bar: dark ? mix(bg, card, .6) : card, card, card2, field, line: mix(card, ink, .17), ink, ink2: readable(mix(ink, card, .16), surf, 7), mute: readable(mix(ink, card, .42), surf, 4.6),
      acc: a, acch: mix(a, B, .15), acci: on(a), btn, btni: on(btn), hov: alpha(ink, .07), sel: alpha(a, .17), glow: alpha(a, .25), skel: alpha(ink, .08),
      ok: readable(dark ? '#5fd08a' : '#1f7a41', surf, 4.5), bad: readable(dark ? '#f2776c' : '#c4281c', surf, 4.5), warn: readable(dark ? '#f0c23c' : '#8a6500', surf, 4.5),
      c1: mix(areas[0], '#ffffff', .4), c2: areas[0], c3: mix(areas[0], '#000000', .35), s1: areas[2], s2: areas[1], u1: a, lz: areas[0], zs: areas[4], raw: mix(ink, card, .5),
      top: dark ? mix(card, ink, .16) : mix(ink, bg, .06) };
    v.topi = on(v.top); v.brandc = a;
    ['look', 'find', 'files', 'insp', 'cloud'].forEach((k, i) => { let c = areas[i], t = on(c); for (let n = 0; n < 20 && contrast(t, c) < 4.5; n++) c = mix(c, t === '#ffffff' ? '#000000' : '#ffffff', .05); v[k] = c; v[k + 'i'] = t; });
    return { dark, v };
  }
  const css = v => Object.entries(v).map(([k, x]) => `--${k}:${x}`).join(';');
  function look(id) {
    const t = id === 'custom' ? customSeed() : byId(id); if (!t) return null;
    return derive(t[3], t[4], t[5], t[6], t[7]);
  }
  const customSeed = () => { const c = S.custom || {}; return ['custom', 'My theme', 'your own colors', c.bg || '#eceeee', c.card || '#ffffff', c.ink || '#1b2a35', c.acc || '#0d69ac', c.areas && c.areas.length === 5 ? c.areas : BRICK]; };
  const darkOf = id => { const t = id === 'custom' ? customSeed() : byId(id); return t ? isDark(t[3]) : false; };

  // ---------- the other choices ----------
  const OPT = {
    look: ['Design', [['brick', 'Bricks', 'pressed studs and bevels'], ['flat', 'Flat', 'no bevels, hairlines'], ['soft', 'Soft', 'big round corners'], ['glass', 'Glass', 'see-through panels'], ['pop', 'Pop art', 'thick outlines, hard shadows'], ['pixel', 'Pixel', '8-bit blocks'], ['desktop', 'Old desktop', 'grey-era windows'], ['terminal', 'Terminal', 'monospace and lines'], ['notebook', 'Notebook', 'ruled paper, ink borders'], ['poster', 'Poster', 'huge type, no boxes']]],
    layout: ['Navigation', [['top', 'Top bar'], ['side', 'Side bar']]],
    plate: ['Lookup pages', [['left', 'Summary left'], ['right', 'Summary right'], ['top', 'Summary on top']]],
    density: ['Spacing', [['normal', 'Normal'], ['compact', 'Compact'], ['large', 'Large']]],
    width: ['Page width', [['normal', 'Normal'], ['wide', 'Wide'], ['full', 'Full screen']]],
    corners: ['Corners', [['auto', 'From the design'], ['square', 'Square'], ['round', 'Round'], ['pill', 'Very round']]],
    pattern: ['Background', [['auto', 'From the design'], ['none', 'Plain'], ['studs', 'Studs'], ['grid', 'Grid'], ['dots', 'Dots'], ['stripes', 'Stripes'], ['glow', 'Color glow'], ['stars', 'Stars'], ['image', 'My picture']]],
    fx: ['Falling effect', [['none', 'None'], ['snow', 'Snow'], ['bricks', 'Bricks'], ['embers', 'Embers'], ['bubbles', 'Bubbles']]],
  };
  const FONTS = [['auto', 'From the design', '', ''], ['rubik', 'Rubik', 'Rubik', ''], ['system', 'Your device', 'system-ui', ''], ['source', 'Source Sans', '"Source Sans 3"', ''], ['lexend', 'Lexend', 'Lexend', 'Lexend:wght@400;500;600;700;800'], ['atkinson', 'Atkinson (easy to read)', '"Atkinson Hyperlegible"', 'Atkinson+Hyperlegible:wght@400;700'], ['grotesk', 'Space Grotesk', '"Space Grotesk"', 'Space+Grotesk:wght@400;500;600;700'], ['bricolage', 'Bricolage', '"Bricolage Grotesque"', 'Bricolage+Grotesque:wght@400;500;600;700;800'], ['slab', 'Zilla Slab', '"Zilla Slab"', 'Zilla+Slab:wght@400;500;600;700'], ['mono', 'JetBrains Mono', '"JetBrains Mono"', 'JetBrains+Mono:wght@400;500;600;700;800'], ['comic', 'Comic Neue', '"Comic Neue"', 'Comic+Neue:wght@400;700'], ['pixel', 'Pixelify Sans', '"Pixelify Sans"', 'Pixelify+Sans:wght@400;500;600;700']];
  const LOOK_FONT = { terminal: 'mono', pixel: 'pixel', notebook: 'slab', poster: 'bricolage', pop: 'grotesk', soft: 'lexend' };
  const DEF = { skin: '', auto: false, light: 'day', dark: 'night', accent: '', look: 'brick', layout: 'top', plate: 'left', density: 'normal', width: 'normal', corners: 'auto', pattern: 'auto', fx: 'none', font: 'auto', dim: 70, buddy: false, streamer: false, custom: null };
  let S = { ...DEF, ...(UI.store.get('studlab-appearance', {}) || {}) };
  const mq = matchMedia('(prefers-color-scheme: dark)'), calm = matchMedia('(prefers-reduced-motion: reduce)');
  const clean = o => { // only accept known values, from storage or a pasted theme code
    const r = { ...DEF }; o = o && typeof o === 'object' ? o : {};
    for (const [k, [, xs]] of Object.entries(OPT)) if (xs.some(x => x[0] === o[k])) r[k] = o[k];
    if (FONTS.some(f => f[0] === o.font)) r.font = o.font;
    const H = /^#[0-9a-f]{6}$/i, sk = x => x === 'custom' || byId(x);
    if (sk(o.skin)) r.skin = o.skin; if (byId(o.light)) r.light = o.light; if (byId(o.dark)) r.dark = o.dark;
    if (H.test(o.accent)) r.accent = o.accent;
    for (const k of ['auto', 'buddy', 'streamer']) r[k] = !!o[k];
    if (Number.isFinite(+o.dim)) r.dim = Math.max(0, Math.min(95, +o.dim));
    const c = o.custom; if (c && [c.bg, c.card, c.ink, c.acc].every(x => H.test(x))) r.custom = { bg: c.bg, card: c.card, ink: c.ink, acc: c.acc, areas: Array.isArray(c.areas) && c.areas.length === 5 && c.areas.every(x => H.test(x)) ? c.areas : BRICK };
    return r;
  };
  S = clean(S);
  const current = () => S.auto ? (mq.matches ? S.dark : S.light) : S.skin || document.documentElement.dataset.skin || 'day';

  const loaded = new Set();
  function loadFont(key) {
    const f = FONTS.find(x => x[0] === key); if (!f || !f[3] || loaded.has(key)) return;
    loaded.add(key); const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = `https://fonts.googleapis.com/css2?family=${f[3]}&display=swap`; document.head.appendChild(l);
  }
  function apply() {
    const h = document.documentElement, id = current(), vars = {};
    let scheme = darkOf(id) ? 'dark' : 'light';
    if (!HAND.has(id)) Object.assign(vars, look(id).v);
    if (S.accent) { const t = id === 'custom' ? customSeed() : byId(id), a = derive(t[3], t[4], t[5], S.accent, t[7]).v; for (const k of ['acc', 'acch', 'acci', 'btn', 'btni', 'sel', 'glow', 'u1', 'brandc']) vars[k] = a[k]; }
    const fk = S.font !== 'auto' ? S.font : LOOK_FONT[S.look]; const f = FONTS.find(x => x[0] === fk);
    if (f) { loadFont(fk); vars.hf = vars.bf = `${f[2]},system-ui,sans-serif`; if (fk === 'pixel') { loadFont('mono'); vars.bf = '"JetBrains Mono",ui-monospace,monospace'; } } // pixel digits are hard to read small, so only headings use them
    const st = css(vars) + (HAND.has(id) ? '' : `;color-scheme:${scheme}`) + `;--dim:${S.dim}%`;
    const attrs = { skin: id, look: S.look, layout: S.layout, plate: S.plate, density: S.density, width: S.width, corners: S.corners, pattern: S.pattern, streamer: S.streamer ? 'on' : 'off', scheme };
    h.style.cssText = st; Object.assign(h.dataset, attrs);
    picture();
    try { localStorage.setItem('studlab-skin', id); localStorage.setItem('studlab-boot', JSON.stringify({ st, attrs })); } catch (e) { }
    const get = k => getComputedStyle(h).getPropertyValue(k).trim();
    const col = get('--brandc') || get('--look') || '#0d69ac';
    const ic = document.querySelector('link[rel=icon]'); if (ic) ic.href = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'><path fill='${col}' d='M5 8h8v4H5zM19 8h8v4h-8zM2 12h28v15H2z'/></svg>`)}`;
    Effects.set(S.fx, S.buddy);
    document.dispatchEvent(new CustomEvent('studlab-theme'));
  }
  function set(patch) {
    if (patch.skin) { patch = { ...patch }; if (byId(patch.skin)) patch[darkOf(patch.skin) ? 'dark' : 'light'] = patch.skin; if (S.auto && !byId(patch.skin)) patch.auto = false; if (S.auto && byId(patch.skin) && darkOf(patch.skin) !== mq.matches) patch.auto = false; }
    S = clean({ ...S, ...patch }); UI.store.set('studlab-appearance', S); apply();
  }
  mq.addEventListener('change', () => { if (S.auto) apply(); });

  // Background picture: kept small, only in this browser.
  function picture() {
    let u = ''; try { u = localStorage.getItem('studlab-picture') || ''; } catch (e) { }
    if (S.pattern === 'image' && /^data:image\/(jpeg|webp|png);base64,[A-Za-z0-9+/=]+$/.test(u)) document.documentElement.style.setProperty('--picture', `url("${u}")`);
  }
  async function setPicture(file) {
    const bmp = await createImageBitmap(file), k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas');
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k); c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    for (const q of [.8, .6, .4]) { const u = c.toDataURL('image/jpeg', q); if (u.length < 1.6e6) { localStorage.setItem('studlab-picture', u); set({ pattern: 'image' }); return; } }
    throw new Error('That picture is too large.');
  }

  // ---------- falling effects and the brick buddy ----------
  const Effects = (() => {
    let kind = 'none', cv = null, ps = [], raf = 0, last = 0, buddy = null, bx = 60, by = 60, tx = 60, ty = 60, br = 0;
    const cols = () => { const g = getComputedStyle(document.documentElement); return ['--look', '--find', '--files', '--insp', '--cloud'].map(k => g.getPropertyValue(k).trim()); };
    let C = [];
    const spawn = (p, y) => Object.assign(p, { x: Math.random() * innerWidth, y: y ?? (kind === 'snow' || kind === 'bricks' ? -20 : innerHeight + 20), r: 1.5 + Math.random() * (kind === 'bricks' ? 7 : kind === 'bubbles' ? 10 : 3), v: .4 + Math.random(), w: Math.random() * 6.3, c: Math.floor(Math.random() * 5) });
    function frame(t) {
      raf = requestAnimationFrame(frame); if (t - last < 32) return; last = t;
      const g = cv.getContext('2d'); g.clearRect(0, 0, cv.width, cv.height);
      const dark = document.documentElement.dataset.scheme === 'dark';
      for (const p of ps) {
        const up = kind === 'embers' || kind === 'bubbles'; p.y += (up ? -1 : 1) * p.v * (kind === 'bricks' ? 1.6 : 1.1); p.w += .03; p.x += Math.sin(p.w) * .5;
        if (p.y > innerHeight + 24 || p.y < -24) spawn(p);
        if (kind === 'bricks') { g.save(); g.translate(p.x, p.y); g.rotate(p.w * .4); g.globalAlpha = .55; g.fillStyle = C[p.c]; g.fillRect(-p.r - 3, -p.r * .5, p.r * 2 + 6, p.r + 2); g.fillRect(-p.r, -p.r * .5 - 2.5, p.r * .7, 2.6); g.fillRect(p.r * .3, -p.r * .5 - 2.5, p.r * .7, 2.6); g.restore(); continue; }
        g.globalAlpha = kind === 'embers' ? .35 + .4 * Math.abs(Math.sin(p.w * 2)) : kind === 'bubbles' ? .35 : .8; g.beginPath(); g.arc(p.x, p.y, p.r, 0, 6.3);
        if (kind === 'bubbles') { g.strokeStyle = C[p.c]; g.lineWidth = 1.5; g.stroke(); } else { g.fillStyle = kind === 'embers' ? '#ff8a3c' : dark ? '#ffffff' : '#9fc0dc'; g.fill(); }
      }
      g.globalAlpha = 1;
    }
    const size = () => { if (cv) { cv.width = innerWidth; cv.height = innerHeight; } };
    const run = () => { cancelAnimationFrame(raf); raf = 0; if (cv && !document.hidden) raf = requestAnimationFrame(frame); };
    addEventListener('resize', size); document.addEventListener('visibilitychange', run);
    function hop() {
      if (!buddy) return; const dx = tx - bx, dy = ty - by, d = Math.hypot(dx, dy);
      if (d > 46) { bx += dx / d * Math.min(9, d / 9); by += dy / d * Math.min(9, d / 9); br += .35; }
      const j = d > 46 ? Math.abs(Math.sin(br)) * 9 : 0; buddy.style.transform = `translate(${bx - 15}px,${by - 13 - j}px) scaleX(${dx < 0 ? -1 : 1})`; requestAnimationFrame(hop);
    }
    addEventListener('pointermove', e => { tx = e.clientX + 26; ty = e.clientY + 26; }, { passive: true });
    return {
      set(k, bud) {
        if (calm.matches) { k = 'none'; bud = false; } C = cols();
        if (k !== kind) { kind = k; cancelAnimationFrame(raf); if (cv) { cv.remove(); cv = null; }
          if (k !== 'none') { cv = document.createElement('canvas'); cv.className = 'fx'; cv.setAttribute('aria-hidden', 'true'); document.body.appendChild(cv); size(); ps = Array.from({ length: Math.min(70, Math.round(innerWidth / 18)) }, () => spawn({}, Math.random() * innerHeight)); run(); } }
        if (bud && !buddy) { buddy = document.createElement('div'); buddy.className = 'buddy'; buddy.setAttribute('aria-hidden', 'true'); buddy.innerHTML = '<svg viewBox="0 0 30 26" width="30" height="26"><path fill="var(--files)" d="M5 2h7v4H5zM18 2h7v4h-7zM2 6h26v18H2z"/><path fill="#10161b" d="M9 12h3v5H9zM19 12h3v5h-3z"/></svg>'; document.body.appendChild(buddy); requestAnimationFrame(hop); }
        else if (!bud && buddy) { buddy.remove(); buddy = null; }
      },
    };
  })();

  // ---------- page ----------
  const { esc, toast } = UI;
  const seedStyle = id => HAND.has(id) ? '' : ` style="${css(look(id).v)}"`;
  const card = t => `<button class="themecard" type="button" data-skin="${t[0]}" data-skin-pick="${t[0]}"${seedStyle(t[0])}><span class="tp"><i class="tpt"></i><i class="tpb"></i><i class="tpc"><b></b><b></b><u></u></i><em>${['look', 'find', 'files', 'insp', 'cloud'].map(k => `<s style="background:var(--${k})"></s>`).join('')}</em></span><b>${esc(t[1])}</b><small>${esc(t[2])}</small></button>`;
  const seg = k => `<div class="optrow"><h3>${OPT[k][0]}</h3><div class="picks" data-opt="${k}">${OPT[k][1].map(([v, n, d]) => `<button type="button" class="pick" data-v="${v}" aria-pressed="${S[k] === v}">${n}${d ? `<small>${d}</small>` : ''}</button>`).join('')}</div></div>`;
  function mark(root = document) {
    const id = current();
    root.querySelectorAll('[data-skin-pick]').forEach(b => b.setAttribute(b.getAttribute('role') ? 'aria-checked' : 'aria-pressed', String(b.dataset.skinPick === id)));
    root.querySelectorAll('[data-opt]').forEach(g => g.querySelectorAll('[data-v]').forEach(b => b.setAttribute('aria-pressed', String(S[g.dataset.opt] === b.dataset.v))));
  }
  const all = () => [...LIST, ...(S.custom ? [customSeed()] : [])];
  function view(root) {
    const areaNames = ['Look up', 'Explore', 'Files', 'Inspect', 'Open Cloud'];
    const draw = () => {
      const seed = byId(current()) || customSeed(), c = S.custom || { bg: seed[3], card: seed[4], ink: seed[5], acc: seed[6], areas: [...seed[7]] };
      root.innerHTML = `<section class="vh"><h1>Appearance</h1><p>${LIST.length} color themes and ${OPT.look[1].length} designs, in any combination. Everything here is saved in this browser.</p></section>
      <div class="btns"><button class="btn sm" id="ap-rand">Surprise me</button><button class="btn sec sm" id="ap-copy">Copy theme code</button><button class="btn sec sm" id="ap-paste">Use a theme code</button><button class="btn sec sm" id="ap-reset">Reset everything</button></div>
      <section class="card ap"><div class="pad"><div class="optrow"><h3>Color theme</h3><div class="seg" id="ap-f" role="tablist"><button role="tab" aria-selected="true" data-f="all">All</button><button role="tab" aria-selected="false" data-f="light">Light</button><button role="tab" aria-selected="false" data-f="dark">Dark</button></div></div>
        <div class="themes" id="ap-grid">${all().map(card).join('')}</div>
        <div class="checks one"><label><input type="checkbox" data-flag="auto"${S.auto ? ' checked' : ''}>Follow my device: ${esc(byId(S.light)[1])} in light mode, ${esc(byId(S.dark)[1])} in dark mode</label></div>
        <div class="optrow"><h3>Accent color</h3><div class="sws"><button type="button" class="pick" id="ap-noacc" aria-pressed="${!S.accent}">From the theme</button>${['#e3262f', '#f26b21', '#f5cd30', '#3fae49', '#12a5a5', '#0d8bf0', '#6b4de6', '#d9399a'].map(x => `<button type="button" class="sw" style="background:${x}" data-acc="${x}" aria-label="Accent ${x}" aria-pressed="${S.accent === x}"></button>`).join('')}<input type="color" id="ap-acc" aria-label="Any accent color" value="${S.accent || seed[6]}"></div></div></div></section>
      <section class="card ap"><div class="pad">${seg('look')}${seg('layout')}${seg('plate')}${seg('density')}${seg('width')}${seg('corners')}
        <div class="optrow"><h3>Font</h3><select class="field" id="ap-font" aria-label="Font">${FONTS.map(f => `<option value="${f[0]}"${S.font === f[0] ? ' selected' : ''}>${esc(f[1])}</option>`).join('')}</select></div></div></section>
      <section class="card ap"><div class="pad">${seg('pattern')}
        <div class="optrow" id="ap-pic"${S.pattern === 'image' ? '' : ' hidden'}><h3>My picture</h3><div class="stack g10"><div class="btns"><label class="btn sec sm">Choose a picture<input class="vis" type="file" id="ap-file" accept="image/*"></label></div><label class="note" for="ap-dim">Fade the picture</label><input type="range" id="ap-dim" min="0" max="95" value="${S.dim}"></div></div>
        ${seg('fx')}
        <div class="optrow"><h3>Extras</h3><div class="checks one"><label><input type="checkbox" data-flag="buddy"${S.buddy ? ' checked' : ''}>Brick buddy that follows the cursor</label><label><input type="checkbox" data-flag="streamer"${S.streamer ? ' checked' : ''}>Streamer mode: blur names, IDs and avatars until you point at them</label></div></div>
        ${calm.matches ? '<p class="note">Your device asks for less motion, so moving effects stay off.</p>' : ''}</div></section>
      <section class="card ap"><div class="ch"><h3>Make your own theme</h3></div><div class="pad stack g14"><p class="note">Pick the colors you care about. Studlab works out the rest and keeps the text readable.</p>
        <div class="mix">${[['bg', 'Background'], ['card', 'Panels'], ['ink', 'Text'], ['acc', 'Accent']].map(([k, n]) => `<label><input type="color" data-c="${k}" value="${c[k]}">${n}</label>`).join('')}${areaNames.map((n, i) => `<label><input type="color" data-a="${i}" value="${c.areas[i]}">${n}</label>`).join('')}</div>
        <div class="btns"><button class="btn sm" id="ap-save">Use my theme</button></div></div></section>`;
      mark(root);
      const on = (id, ev, fn) => UI.$(id).addEventListener(ev, fn);
      root.querySelectorAll('[data-skin-pick]').forEach(b => b.addEventListener('click', () => { set({ skin: b.dataset.skinPick }); mark(); sync(); }));
      const sync = () => { const a = root.querySelector('[data-flag=auto]'); a.checked = S.auto; a.parentElement.lastChild.textContent = `Follow my device: ${byId(S.light)[1]} in light mode, ${byId(S.dark)[1]} in dark mode`; root.querySelector('#ap-noacc').setAttribute('aria-pressed', String(!S.accent)); root.querySelectorAll('[data-acc]').forEach(x => x.setAttribute('aria-pressed', String(S.accent === x.dataset.acc))); };
      root.querySelectorAll('[data-opt] [data-v]').forEach(b => b.addEventListener('click', () => { const k = b.parentElement.dataset.opt; set({ [k]: b.dataset.v }); mark(root); UI.$('ap-pic').hidden = S.pattern !== 'image'; }));
      root.querySelectorAll('[data-flag]').forEach(x => x.addEventListener('change', () => { set({ [x.dataset.flag]: x.checked }); mark(); }));
      root.querySelectorAll('[data-acc]').forEach(b => b.addEventListener('click', () => { set({ accent: b.dataset.acc }); sync(); }));
      on('ap-acc', 'input', e => { set({ accent: e.target.value }); sync(); }); on('ap-noacc', 'click', () => { set({ accent: '' }); sync(); });
      on('ap-font', 'change', e => set({ font: e.target.value }));
      on('ap-dim', 'input', e => set({ dim: +e.target.value }));
      on('ap-file', 'change', async e => { const f = e.target.files[0]; if (!f) return; try { await setPicture(f); toast('Picture set', 'ok'); } catch (x) { toast('Could not use that picture: ' + (x.message || x), 'bad'); } });
      UI.$('ap-f').querySelectorAll('button').forEach(b => b.addEventListener('click', () => { UI.$('ap-f').querySelectorAll('button').forEach(x => x.setAttribute('aria-selected', String(x === b))); UI.$('ap-grid').querySelectorAll('.themecard').forEach(t => { t.hidden = b.dataset.f !== 'all' && darkOf(t.dataset.skinPick) !== (b.dataset.f === 'dark'); }); }));
      on('ap-rand', 'click', () => { const r = xs => xs[Math.floor(Math.random() * xs.length)]; set({ auto: false, accent: '', font: 'auto', corners: 'auto', pattern: 'auto', skin: r(LIST)[0], look: r(OPT.look[1])[0] }); draw(); });
      on('ap-reset', 'click', () => { S = clean({}); UI.store.set('studlab-appearance', S); set({ skin: mq.matches ? 'night' : 'day' }); draw(); });
      on('ap-copy', 'click', () => { const o = {}; for (const k in S) if (JSON.stringify(S[k]) !== JSON.stringify(DEF[k]) && !['streamer', 'light', 'dark', 'auto'].includes(k)) o[k] = S[k]; o.skin = current(); UI.copy('studlab:' + btoa(JSON.stringify(o)), 'Theme code copied'); });
      on('ap-paste', 'click', async () => { const box = document.createElement('dialog'); box.className = 'dlg'; box.innerHTML = '<form method="dialog"><h3>Use a theme code</h3><div class="dlgb"><input class="field" id="ap-code" aria-label="Theme code" placeholder="studlab:…"></div><div class="btns" style="justify-content:flex-end"><button class="btn sec sm" value="no" formnovalidate>Cancel</button><button class="btn sm" value="yes">Use it</button></div></form>'; document.body.appendChild(box);
        box.addEventListener('close', () => { const v = box.querySelector('input').value.trim(), ok = box.returnValue === 'yes'; box.remove(); if (!ok) return; try { const o = JSON.parse(atob(v.replace(/^studlab:/, ''))); set({ ...DEF, light: S.light, dark: S.dark, streamer: S.streamer, ...o }); draw(); toast('Theme applied', 'ok'); } catch (e) { toast('That is not a Studlab theme code.', 'bad'); } }); box.showModal(); });
      on('ap-save', 'click', () => { const v = k => root.querySelector(`[data-c=${k}]`).value; if (contrast(v('ink'), v('card')) < 4.5 || contrast(v('ink'), v('bg')) < 4.5) return toast('That text color is too close to the background or panels to read. Pick a lighter or darker one.', 'bad'); set({ skin: 'custom', accent: '', auto: false, custom: { bg: v('bg'), card: v('card'), ink: v('ink'), acc: v('acc'), areas: [0, 1, 2, 3, 4].map(i => root.querySelector(`[data-a="${i}"]`).value) } }); draw(); toast('Your theme is on', 'ok'); });
    };
    draw();
  }
  // Quick menu in the header
  function menu(el) {
    el.innerHTML = `<div class="sw9">${all().map(t => `<button type="button" role="menuitemradio" data-skin-pick="${t[0]}" data-skin="${t[0]}"${seedStyle(t[0])} title="${esc(t[1])}" aria-label="${esc(t[1])}"><i></i></button>`).join('')}</div><button type="button" class="linkish" data-all>All themes and designs</button>`;
    el.querySelectorAll('[data-skin-pick]').forEach(b => b.addEventListener('click', () => { set({ skin: b.dataset.skinPick }); mark(); }));
    mark(el);
  }
  const name = () => (byId(current()) || customSeed())[1];
  return { LIST, OPT, view, menu, apply, set, mark, name, current, derive, contrast, state: () => S };
})();
