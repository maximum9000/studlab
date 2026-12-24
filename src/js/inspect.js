// Inspect: asset inspector, 3D viewer and animation viewer. All files stay in the browser.
const Inspect = (() => {
  const { $, esc, kb, toast } = UI;
  const files = []; let uid = 0, selId = null, viewerSel = null, animSel = null;
  const dec = new TextDecoder();

  // ---------- detection ----------
  const startsWith = (b, sig, at = 0) => sig.every((v, i) => b[at + i] === v);
  const ascii = (b, a, n) => dec.decode(b.subarray(a, a + n));
  async function gunzip(b) { const ds = new DecompressionStream('gzip'); return new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(ds)).arrayBuffer()); }
  function sniff(b, name) {
    if (b.length >= 8 && startsWith(b, [0x89, 0x50, 0x4e, 0x47])) return ['image', 'PNG image', 'image/png'];
    if (startsWith(b, [0xff, 0xd8, 0xff])) return ['image', 'JPEG image', 'image/jpeg'];
    if (ascii(b, 0, 4) === 'GIF8') return ['image', 'GIF image', 'image/gif'];
    if (ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 4) === 'WEBP') return ['image', 'WebP image', 'image/webp'];
    if (ascii(b, 0, 2) === 'BM') return ['image', 'BMP image', 'image/bmp'];
    if (startsWith(b, [0xab, 0x4b, 0x54, 0x58, 0x20])) return ['texture', ascii(b, 5, 2) === '20' ? 'KTX2 texture' : 'KTX texture', ''];
    if (ascii(b, 0, 4) === 'OggS') return ['audio', 'OGG audio', 'audio/ogg'];
    if (ascii(b, 0, 3) === 'ID3' || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0)) return ['audio', 'MP3 audio', 'audio/mpeg'];
    if (ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 4) === 'WAVE') return ['audio', 'WAV audio', 'audio/wav'];
    if (ascii(b, 0, 4) === 'fLaC') return ['audio', 'FLAC audio', 'audio/flac'];
    if (startsWith(b, [0x1a, 0x45, 0xdf, 0xa3])) return ['video', 'WebM video', 'video/webm'];
    if (ascii(b, 4, 4) === 'ftyp') return ['video', 'MP4 video', 'video/mp4'];
    if (RBX.hasMagic(b)) return ['model', 'Roblox binary model', ''];
    const mk = MESH.kind(b);
    if (mk === 'mesh') return ['mesh', 'Roblox mesh ' + ascii(b, 8, 4), ''];
    if (mk === 'csg' || mk === 'csgk' || mk === 'csgphs') return ['mesh', mk === 'csg' ? 'Union mesh (CSG)' : mk === 'csgk' ? 'Union reference (CSGK)' : 'Union physics (CSGPHS)', ''];
    if (startsWith(b, [0x50, 0x4b, 0x03, 0x04])) return ['other', 'ZIP archive', 'application/zip'];
    const head = dec.decode(b.subarray(0, 400)).replace(/^﻿/, '');
    if (/^\s*(<\?xml[^>]*>\s*)?<roblox[\s>]/.test(head)) return ['model', 'Roblox XML model', ''];
    if (/^\s*[{[]/.test(head)) { try { JSON.parse(dec.decode(b)); return ['json', 'JSON', 'application/json']; } catch (e) { } }
    if (/\.obj$/i.test(name) || /^(#.*\n|\s*\n)*\s*(v|o|g|mtllib)\s/m.test(head) && /\nf\s/.test(dec.decode(b.subarray(0, 200000)))) return ['obj', 'OBJ model', 'text/plain'];
    if (/^\s*<(!doctype|html)/i.test(head)) return ['text', 'Web page (probably a sign-in or error page, not an asset)', 'text/html'];
    const sample = b.subarray(0, 2000); let bin = 0; for (const x of sample) if (x < 9 || (x > 13 && x < 32)) bin++;
    if (bin < sample.length * 0.02) return ['text', /\b(local|function|end|game:GetService)\b/.test(head) ? 'Lua / Luau source' : 'Text', 'text/plain'];
    return ['other', 'Unknown binary data', ''];
  }

  async function analyse(f) {
    try {
      if (f.bytes[0] === 0x1f && f.bytes[1] === 0x8b) { f.bytes = await gunzip(f.bytes); f.note = 'was gzip-compressed'; }
      const [k, label, mime] = sniff(f.bytes, f.name);
      Object.assign(f, { kind: k, label, mime });
      if (k === 'model') {
        f.dom = await RBXDOM.read(f.bytes);
        f.anims = ANIM.fromDom(f.dom);
        const m = MESH.fromModel(f.dom); f.draw = m.items; f.skipped = m.skipped;
        f.scripts = f.dom.all.filter(i => typeof i.props.Source === 'string');
        f.isUnionAsset = f.dom.all.some(i => i.cls === 'PartOperationAsset');
        if (f.dom.roots.some(i => i.cls === 'Workspace')) { f.isPlace = true; f.label = f.label.includes('XML') ? 'Roblox XML place' : 'Roblox place'; }
      } else if (k === 'mesh') {
        try { const g = MESH.parse(f.bytes); f.geom = g; f.draw = [{ name: f.name, mesh: g, matrix: MESH.cfMat(null), color: [0.78, 0.78, 0.8], vertexColors: !!g.colors && /Union/.test(g.info.format) }]; }
        catch (e) { f.meshError = e.message; }
      } else if (k === 'obj') {
        const g = MESH.parseObj(dec.decode(f.bytes)); f.geom = g; f.draw = [{ name: f.name, mesh: g, matrix: MESH.cfMat(null), color: [0.78, 0.78, 0.8] }];
      }
    } catch (e) { f.error = e.message || String(e); f.kind = f.kind || 'other'; f.label = f.label || 'Unreadable'; }
    return f;
  }
  async function addBytes(name, bytes, source) {
    const f = { id: ++uid, name, size: bytes.length, bytes: bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes), source };
    await analyse(f); files.unshift(f); selId = f.id;
    if (f.draw && f.draw.length) viewerSel = f.id;
    if (f.anims && f.anims.length) animSel = f.id + ':0';
    return f;
  }
  async function add(list) {
    const out = [];
    for (const file of list) out.push(await addBytes(file.name, new Uint8Array(await file.arrayBuffer()), 'file'));
    refresh();
    return out;
  }
  function refresh() { const v = App.view(); if (v === 'inspect' || v === 'viewer' || v === 'anim') App.route(v); }
  const byId = id => files.find(f => f.id === id);
  const chipFor = f => f.error ? '<span class="chip bad">unreadable</span>' : f.anims && f.anims.length ? '<span class="chip ok">animation</span>' : f.draw && f.draw.length ? '<span class="chip ok">3D</span>' : '';
  const sha = async b => [...new Uint8Array(await crypto.subtle.digest('SHA-256', b))].map(x => x.toString(16).padStart(2, '0')).join('');
  const blobUrl = f => f._url || (f._url = URL.createObjectURL(new Blob([f.bytes], { type: f.mime || 'application/octet-stream' })));
  const extFor = f => ({ image: (f.mime || '').split('/')[1] || 'png', audio: { 'audio/ogg': 'ogg', 'audio/mpeg': 'mp3', 'audio/wav': 'wav', 'audio/flac': 'flac' }[f.mime] || 'bin', video: f.mime === 'video/webm' ? 'webm' : 'mp4', model: f.isPlace ? (f.label.includes('XML') ? 'rbxlx' : 'rbxl') : f.label.includes('XML') ? 'rbxmx' : 'rbxm', mesh: 'mesh', obj: 'obj', json: 'json', text: /Lua/.test(f.label) ? 'lua' : 'txt', texture: 'ktx2' })[f.kind] || 'bin';
  const baseName = f => f.name.replace(/\.[^.]{1,6}$/, '');
  const dropZone = (id, title, sub) => `<label class="drop" id="${id}"><input type="file" id="${id}-pick" multiple><strong>${title}</strong><span>${sub}</span></label>`;
  function wireDrop(id) {
    const pick = $(id + '-pick'); if (!pick) return;
    pick.addEventListener('change', () => { if (pick.files.length) add([...pick.files]).catch(e => toast(e.message, 'bad')); });
  }

  // ---------- fetch by ID through Open Cloud ----------
  async function fetchIds(text) {
    const ids = [...new Set((String(text).match(/\d{3,}/g) || []))].slice(0, 25);
    if (!ids.length) { toast('Type one or more asset IDs.', 'bad'); return; }
    if (!CLOUD.ready()) { toast('Connect Open Cloud first (Open Cloud → Connect).', 'bad'); App.go('cloud'); return; }
    let ok = 0;
    for (const id of ids) {
      try { const { bytes } = await CLOUD.download(id); await addBytes(String(id), bytes, 'open cloud'); ok++; }
      catch (e) { toast(`${id}: ${e.message}`, 'bad'); }
    }
    if (ok) toast(`Fetched ${ok} asset${ok > 1 ? 's' : ''}.`, 'ok');
    refresh();
  }

  // =====================================================================
  // Asset inspector
  // =====================================================================
  function inspectView(root) {
    const f = byId(selId) || files[0];
    root.innerHTML = `<section class="vh"><div><h1>Asset inspector</h1><p>Drop any Roblox asset: images, audio, models, meshes, unions, animations, JSON. See what it really is, browse its instances and properties, preview it, and export it. Nothing is uploaded.</p></div></section>
    <div class="ins">
      <div class="card"><div class="ch"><h3>Files</h3><small>${files.length ? files.length + ' loaded' : 'none yet'}</small></div>
        ${dropZone('idrop', 'Drop assets here', 'Or anywhere on this page. Files with no extension (straight from Roblox) are fine.')}
        <form class="qform sm" id="fetchf" style="margin:12px 18px 0"><input id="fetchq" placeholder="Asset IDs to fetch" aria-label="Asset IDs to fetch with Open Cloud" inputmode="numeric"><button class="btn sec sm" type="submit">Fetch</button></form>
        <p class="hint" style="margin:6px 18px 0">${CLOUD.ready() ? 'Fetches through your Open Cloud relay.' : 'Fetching by ID needs <a href="#cloud" data-go="cloud">Open Cloud</a>.'}</p>
        <ul class="rows flist" id="flist">${files.map(x => `<li class="${x.id === (f && f.id) ? 'on' : ''}"><button class="t" data-sel="${x.id}"><b>${esc(x.name)}</b><span>${esc(x.label || '')} · ${kb(x.size)}</span></button>${chipFor(x)}</li>`).join('') || '<li class="empty" style="padding:14px 0">Nothing loaded yet.</li>'}</ul>
      </div>
      <div class="stack" id="idetail">${f ? detail(f) : `<div class="card"><div class="pad empty">Pick or drop a file to inspect it.</div></div>`}</div>
    </div>`;
    wireDrop('idrop');
    $('fetchf').addEventListener('submit', e => { e.preventDefault(); fetchIds($('fetchq').value); });
    root.querySelectorAll('[data-sel]').forEach(b => b.addEventListener('click', () => { selId = +b.dataset.sel; App.route('inspect'); }));
    Lookups.bindGo(root);
    if (f) wireDetail(f, root);
  }
  function detail(f) {
    const acts = [`<button class="btn sm" data-act="save">${f.isPlace ? 'Save as .' + extFor(f) : 'Save file'}</button>`];
    if (f.draw && f.draw.length) acts.push(`<button class="btn sec sm" data-act="view3d">Open in 3D viewer</button>`);
    if (f.anims && f.anims.length) acts.push(`<button class="btn sec sm" data-act="anim">Play animation</button>`);
    if (f.isUnionAsset) acts.push(`<button class="btn sec sm" data-act="convert">Convert to union</button>`);
    if (/^\d{3,}$/.test(f.name)) acts.push(`<a class="btn sec sm" href="?q=${f.name}#item" data-go="item" data-q="${f.name}">Look up item ${f.name}</a>`);
    acts.push(`<button class="btn sec sm" data-act="remove">Remove</button>`);
    const facts = [['Type', f.label], ['Size', kb(f.size) + (f.note ? ` (${f.note})` : '')], ['SHA-256', '<span id="ihash" class="mono">…</span>']];
    let body = '';
    if (f.error) body = UI.errBox(f.error);
    else if (f.kind === 'image') body = `<div class="ipreview"><img id="iimg" src="${blobUrl(f)}" alt="${esc(f.name)}"></div>`;
    else if (f.kind === 'audio') body = `<audio controls preload="metadata" src="${blobUrl(f)}" style="width:100%"></audio>`;
    else if (f.kind === 'video') body = `<video controls preload="metadata" src="${blobUrl(f)}" style="width:100%;border-radius:var(--rs)"></video>`;
    else if (f.kind === 'texture') body = `<p class="note">This is a GPU texture (${esc(f.label)}). Roblox serves many images this way; previewing needs a texture transcoder, which Studlab doesn't include yet. Save it and open it with a KTX viewer.</p>`;
    else if (f.kind === 'json') body = `<pre class="code">${esc(JSON.stringify(JSON.parse(dec.decode(f.bytes)), null, 2).slice(0, 200000))}</pre>`;
    else if (f.kind === 'text') body = `<pre class="code">${esc(dec.decode(f.bytes.subarray(0, 200000)))}</pre>`;
    else if (f.kind === 'mesh' || f.kind === 'obj') {
      if (f.meshError) body = `<p class="note">${esc(f.meshError)}</p>`;
      else { const g = f.geom, i = g.info, bnd = MESH.bounds(g); facts.push(['Format', `${i.format}${i.version ? ' ' + i.version : ''}`], ['Vertices', UI.num(i.vertices)], ['Triangles', UI.num(i.triangles)], ['Bounds', bnd.size.map(v => +v.toFixed(3)).join(' × ')]); if (i.lods) facts.push(['Extra LODs', i.lods]); if (i.bones) facts.push(['Bones', i.bones]); if (i.facs) facts.push(['Face animation', 'FACS data']); body = `<div class="mini3d"><canvas id="mini"></canvas></div>${i.boneNames && i.boneNames.length ? `<p class="hint">Bones: ${esc(i.boneNames.join(', '))}</p>` : ''}`; }
    } else if (f.kind === 'model') {
      const d = f.dom, counts = {}; d.all.forEach(x => counts[x.cls] = (counts[x.cls] || 0) + 1);
      facts.push(['Instances', UI.num(d.all.length)], ['Format', `${d.format === 'xml' ? 'XML' : 'binary'}${d.codecs.length ? ' · ' + d.codecs.join(', ') : ''}`]);
      if (f.anims.length) facts.push(['Animations', f.anims.map(a => `${a.name} (${a.length.toFixed(2)} s, ${a.keyframes.length} keyframes)`).join('; ')]);
      if (f.scripts.length) facts.push(['Scripts', f.scripts.length]);
      if (Object.keys(f.skipped || {}).length) facts.push(['Not drawn in 3D', Object.entries(f.skipped).map(([k, v]) => `${v} ${k}`).join('; ')]);
      body = `<div class="chips" style="margin-bottom:12px">${Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 14).map(([c, n]) => `<span class="chip">${esc(c)} ${n}</span>`).join('')}</div>
        <div class="tree2"><div><input class="filter" id="tfilter" placeholder="Filter instances" aria-label="Filter instances"><div class="tree" id="tree">${treeHtml(d, '')}</div></div><div id="props" class="props"><p class="note">Pick an instance to see its properties.</p></div></div>
        ${d.warnings.length ? `<p class="hint">Some data couldn't be read: ${esc(d.warnings.slice(0, 4).join('; '))}${d.warnings.length > 4 ? '…' : ''}</p>` : ''}`;
    } else body = `<pre class="code hex">${hex(f.bytes.subarray(0, 512))}</pre>`;
    return `<div class="card"><div class="ch"><h3 style="overflow-wrap:anywhere">${esc(f.name)}</h3>${chipFor(f)}</div><div class="pad stack g14">
      <dl class="kv">${facts.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${k === 'SHA-256' ? v : esc(v)}</dd>`).join('')}</dl>
      <div class="btns">${acts.join('')}</div></div></div>
      <div class="card"><div class="ch"><h3>Contents</h3></div><div class="pad">${body}</div></div>`;
  }
  function treeHtml(d, q) {
    let n = 0; const ql = q.toLowerCase();
    const match = i => !ql || i.name.toLowerCase().includes(ql) || i.cls.toLowerCase().includes(ql);
    const any = i => match(i) || i.children.some(any);
    const node = (i, depth) => {
      if (n > 3000 || !any(i)) return '';
      n++;
      const kids = i.children.map(c => node(c, depth + 1)).join('');
      const label = `<button class="tn${match(i) && ql ? ' hit' : ''}" data-ref="${esc(String(i.ref))}"><b>${esc(i.name)}</b><span>${esc(i.cls)}</span></button>`;
      return i.children.length ? `<details${depth < 2 || ql ? ' open' : ''}><summary>${label}</summary>${kids}</details>` : `<div class="leaf">${label}</div>`;
    };
    return d.roots.map(r => node(r, 0)).join('') + (n > 3000 ? '<p class="hint">Showing the first 3,000 instances. Filter to find others.</p>' : '');
  }
  function propsHtml(f, inst) {
    const keys = Object.keys(inst.props).sort((a, b) => a === 'Name' ? -1 : b === 'Name' ? 1 : a.localeCompare(b));
    const src = typeof inst.props.Source === 'string' ? inst.props.Source : null;
    return `<div class="sh" style="margin:0 0 8px"><div><h3 style="margin:0">${esc(inst.name)}</h3><p style="margin:2px 0 0">${esc(inst.cls)} · ${esc(RBXDOM.path(inst))}</p></div></div>
      <table class="tbl ptbl"><tbody>${keys.filter(k => k !== 'Source').map(k => `<tr><th>${esc(k)}<small>${esc(inst.types[k] || '')}</small></th><td>${esc(RBXDOM.show(f.dom, inst, k)).slice(0, 600)}</td></tr>`).join('')}</tbody></table>
      ${src !== null ? `<div class="btns" style="margin:12px 0 8px"><button class="btn sec sm" id="savesrc">Save source</button><button class="btn sec sm" id="copysrc">Copy source</button></div><pre class="code">${esc(src.slice(0, 200000)) || '(empty)'}</pre>` : ''}`;
  }
  function wireDetail(f, root) {
    sha(f.bytes).then(h => { const el = $('ihash'); if (el) el.textContent = h; });
    const img = $('iimg'); if (img) img.addEventListener('load', () => { const dd = document.createElement('div'); dd.className = 'hint'; dd.textContent = `${img.naturalWidth} × ${img.naturalHeight} pixels`; img.after(dd); });
    root.querySelectorAll('[data-act]').forEach(b => b.addEventListener('click', async () => {
      const a = b.dataset.act;
      if (a === 'save') { try { await UI.save(`${baseName(f)}.${extFor(f)}`, f.bytes); toast('Saved', 'ok'); } catch (e) { toast(e.message, 'bad'); } }
      if (a === 'view3d') { viewerSel = f.id; App.go('viewer'); }
      if (a === 'anim') { animSel = f.id + ':0'; App.go('anim'); }
      if (a === 'convert') { await Tools.addFiles([new File([f.bytes], f.name)]); App.go('convert'); }
      if (a === 'remove') { const i = files.indexOf(f); files.splice(i, 1); if (f._url) URL.revokeObjectURL(f._url); selId = files[0] && files[0].id; App.route('inspect'); }
    }));
    const tree = $('tree');
    if (tree) {
      const show = ref => { const inst = f.dom.all.find(x => String(x.ref) === ref); if (!inst) return; $('props').innerHTML = propsHtml(f, inst); tree.querySelectorAll('.tn.on').forEach(x => x.classList.remove('on')); const on = tree.querySelector(`[data-ref="${CSS.escape(ref)}"]`); if (on) on.classList.add('on');
        const s1 = $('savesrc'); if (s1) { s1.onclick = async () => { try { await UI.save(`${inst.name}.lua`, new Blob([inst.props.Source], { type: 'text/plain' })); toast('Saved', 'ok'); } catch (e) { toast(e.message, 'bad'); } }; $('copysrc').onclick = () => UI.copy(inst.props.Source, 'Source copied'); } };
      tree.addEventListener('click', e => { const b = e.target.closest('[data-ref]'); if (b) { e.preventDefault(); show(b.dataset.ref); } });
      $('tfilter').addEventListener('input', e => { tree.innerHTML = treeHtml(f.dom, e.target.value.trim()); });
      const first = f.dom.roots[0]; if (first) show(String(first.ref));
    }
    const mini = $('mini');
    if (mini && f.draw) { try { const v = V3D.create(mini, { grid: false }); v.set(f.draw); v.opt('auto', true); } catch (e) { mini.replaceWith(Object.assign(document.createElement('p'), { className: 'note', textContent: e.message })); } }
  }
  const hex = b => { const rows = []; for (let i = 0; i < b.length; i += 16) { const s = b.subarray(i, i + 16); rows.push(i.toString(16).padStart(6, '0') + '  ' + [...s].map(x => x.toString(16).padStart(2, '0')).join(' ').padEnd(48) + '  ' + [...s].map(x => x >= 32 && x < 127 ? String.fromCharCode(x) : '.').join('')); } return esc(rows.join('\n')); };

  // =====================================================================
  // 3D viewer
  // =====================================================================
  function viewerView(root) {
    const withGeo = files.filter(f => f.draw && f.draw.length);
    const f = byId(viewerSel) && byId(viewerSel).draw ? byId(viewerSel) : withGeo[0];
    root.innerHTML = `<section class="vh"><div><h1>3D viewer</h1><p>Look at meshes, unions and whole models: Roblox .mesh files (versions 1 to 7 without Draco), union assets, .rbxm/.rbxmx models with parts and unions, and OBJ files. Export any of them to OBJ.</p></div></section>
    ${f ? '' : `<div class="card">${dropZone('vdrop', 'Drop a mesh, union or model', '.mesh, .rbxm, .rbxmx, .obj, or Roblox files with no extension')}<div class="pad"><p class="note">Files you drop here also appear in the asset inspector.</p></div></div>`}
    ${f ? `<div class="vwrap">
      <div class="card vcard"><div class="vbar">
        <select id="vfile" aria-label="File">${withGeo.map(x => `<option value="${x.id}"${x.id === f.id ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}</select>
        <div class="seg" role="group" aria-label="View options">
          <button type="button" data-t="solid" aria-pressed="true">Solid</button><button type="button" data-t="wire" aria-pressed="false">Wireframe</button><button type="button" data-t="showGrid" aria-pressed="true">Grid</button><button type="button" data-t="auto" aria-pressed="false">Spin</button><button type="button" data-t="fly" aria-pressed="false">Fly</button>
        </div>
        <span class="grow"></span><button class="btn sec sm" id="vfit">Fit</button><button class="btn sec sm" id="vpng">Save PNG</button><button class="btn sm" id="vobj">Export OBJ</button></div>
        <div class="vcanvas"><canvas id="vc" aria-label="3D view"></canvas><div class="vhelp" id="vhelp">Drag to orbit · right-drag or Shift-drag to pan · scroll to zoom</div></div>
      </div>
      <div class="stack">
        <div class="card"><div class="ch"><h3>Model</h3><small id="vsize"></small></div><div class="pad">${infoFor(f)}</div></div>
        ${f.draw.length > 1 ? `<div class="card"><div class="ch"><h3>Parts</h3><small>${f.draw.length}</small></div><div class="pad"><div class="btns" style="margin-bottom:8px"><button class="btn sec sm" id="vall">Show all</button><button class="btn sec sm" id="vnone">Hide all</button></div><ul class="checks one plist">${f.draw.slice(0, 400).map((it, i) => `<label><input type="checkbox" data-i="${i}"${it.hidden ? '' : ' checked'}>${esc(it.name)} <small>${esc(it.cls || '')}</small></label>`).join('')}</ul></div></div>` : ''}
        <div class="card"><div class="ch"><h3>Add more</h3></div>${dropZone('vdrop', 'Drop files', 'They open here and in the inspector')}<div class="pad"></div></div>
      </div></div>` : ''}`;
    wireDrop('vdrop');
    if (!f) return;
    let v;
    try { v = V3D.create($('vc')); } catch (e) { $('vc').parentElement.innerHTML = UI.errBox(e); return; }
    v.set(f.draw);
    const sz = v.frame().size; $('vsize').textContent = sz.map(x => +x.toFixed(2)).join(' × ') + ' studs';
    $('vfile').addEventListener('change', e => { viewerSel = +e.target.value; App.route('viewer'); });
    root.querySelectorAll('[data-t]').forEach(b => b.addEventListener('click', () => {
      const on = b.getAttribute('aria-pressed') !== 'true'; b.setAttribute('aria-pressed', String(on)); v.opt(b.dataset.t, on);
      if (b.dataset.t === 'fly') $('vhelp').textContent = on ? 'Click the view, then W A S D to move, Q / E down / up, drag to look, Shift to go faster' : 'Drag to orbit · right-drag or Shift-drag to pan · scroll to zoom';
    }));
    $('vfit').addEventListener('click', () => v.frame());
    $('vpng').addEventListener('click', async () => { try { await UI.save(baseName(f) + '.png', await v.png()); toast('Saved', 'ok'); } catch (e) { toast(e.message, 'bad'); } });
    $('vobj').addEventListener('click', async () => { try { await UI.save(baseName(f) + '.obj', new Blob([MESH.toObj(f.draw.filter(i => !i.hidden && !i.negate), f.name)], { type: 'text/plain' })); toast('Saved OBJ', 'ok'); } catch (e) { toast(e.message, 'bad'); } });
    root.querySelectorAll('.plist input').forEach(c => c.addEventListener('change', () => { f.draw[+c.dataset.i].hidden = !c.checked; v.invalidate(); }));
    const all = (h) => { f.draw.forEach(i => i.hidden = h); root.querySelectorAll('.plist input').forEach(c => c.checked = !h); v.invalidate(); };
    if ($('vall')) { $('vall').addEventListener('click', () => all(false)); $('vnone').addEventListener('click', () => all(true)); }
  }
  function infoFor(f) {
    if (f.geom) { const i = f.geom.info; return `<dl class="kv"><dt>Format</dt><dd>${esc(i.format)} ${esc(i.version || '')}</dd><dt>Vertices</dt><dd>${UI.num(i.vertices)}</dd><dt>Triangles</dt><dd>${UI.num(i.triangles)}</dd>${i.lods ? `<dt>Extra LODs</dt><dd>${i.lods} (showing the full-detail one)</dd>` : ''}${i.bones ? `<dt>Bones</dt><dd>${i.bones}</dd>` : ''}</dl>`; }
    const tris = f.draw.reduce((s, i) => s + i.mesh.indices.length / 3, 0);
    const unions = f.draw.filter(i => /Operation/.test(i.cls || '')).length;
    return `<dl class="kv"><dt>Drawn</dt><dd>${f.draw.length} object${f.draw.length > 1 ? 's' : ''}${unions ? ` (${unions} union${unions > 1 ? 's' : ''})` : ''}</dd><dt>Triangles</dt><dd>${UI.num(tris)}</dd>${Object.entries(f.skipped || {}).map(([k, n]) => `<dt>Not drawn</dt><dd>${n} ${esc(k)}</dd>`).join('')}</dl>`;
  }

  // =====================================================================
  // Animation viewer
  // =====================================================================
  function animView(root) {
    const list = files.flatMap(f => (f.anims || []).map((a, i) => ({ key: f.id + ':' + i, f, a })));
    const cur = list.find(x => x.key === animSel) || list[0];
    root.innerHTML = `<section class="vh"><div><h1>Animation viewer</h1><p>Play KeyframeSequence animations (.rbxm / .rbxmx) on an R6 or R15 block character. Scrub the timeline, change speed, and check every keyframe.</p></div></section>
    ${cur ? '' : `<div class="card">${dropZone('adrop', 'Drop an animation file', 'A KeyframeSequence saved from Studio or downloaded from Roblox')}<div class="pad"><p class="note">Curve animations (CurveAnimation) aren't supported yet. Animation assets downloaded by ID are KeyframeSequences and work.</p></div></div>`}
    ${cur ? `<div class="vwrap">
      <div class="card vcard"><div class="vbar">
        <select id="asel" aria-label="Animation">${list.map(x => `<option value="${x.key}"${x.key === cur.key ? ' selected' : ''}>${esc(x.a.name)} · ${esc(x.f.name)}</option>`).join('')}</select>
        <select id="arig" aria-label="Rig"><option value="auto">Rig: automatic</option><option value="R6">R6</option><option value="R15">R15</option></select>
        <select id="aspeed" aria-label="Speed">${[0.25, 0.5, 1, 1.5, 2].map(s => `<option value="${s}"${s === 1 ? ' selected' : ''}>${s}× speed</option>`).join('')}</select>
        <span class="grow"></span><button class="btn sec sm" id="apng">Save PNG</button></div>
        <div class="vcanvas"><canvas id="ac" aria-label="Animation preview"></canvas></div>
        <div class="tl"><button class="btn sm" id="aplay" aria-label="Pause">❚❚</button><input type="range" id="atime" min="0" max="1000" value="0" aria-label="Time"><output id="aout" class="mono">0.00 s</output><label class="tlchk"><input type="checkbox" id="aloop"> Loop</label></div>
        <div class="kfbar" id="kfbar"></div>
      </div>
      <div class="stack">
        <div class="card"><div class="ch"><h3>${esc(cur.a.name)}</h3><small id="arigname"></small></div><div class="pad"><dl class="kv"><dt>Length</dt><dd>${cur.a.length.toFixed(3)} s</dd><dt>Keyframes</dt><dd>${cur.a.keyframes.length}</dd><dt>Looped</dt><dd>${cur.a.loop ? 'yes' : 'no'}</dd><dt>Priority</dt><dd>${esc(['Idle', 'Movement', 'Action', 'Core', 'Action2', 'Action3', 'Action4'][cur.a.priority] || (cur.a.priority ?? '—'))}</dd><dt>Easing used</dt><dd>${esc(cur.a.styles.join(', ') || '—')}</dd><dt>Animated parts</dt><dd>${cur.a.parts.filter(p => p !== 'HumanoidRootPart').length}</dd></dl><p class="hint" id="aunmatched"></p></div></div>
        <div class="card"><div class="ch"><h3>Keyframes</h3></div><div class="pad"><ul class="rows" id="kflist">${cur.a.keyframes.map((k, i) => `<li><button class="t" data-kt="${k.time}"><b>${esc(k.name)}${k.markers.length ? ` <span class="chip">${esc(k.markers.join(', '))}</span>` : ''}</b><span>${Object.keys(k.poses).length} poses</span></button><div class="n">${k.time.toFixed(3)} s</div></li>`).join('')}</ul></div></div>
      </div></div>` : ''}`;
    wireDrop('adrop');
    if (!cur) return;
    const a = cur.a;
    let rigName = ANIM.guessRig(a), rig = ANIM.RIGS[rigName], h = ANIM.restHeight(rig), t = 0, playing = true, speed = 1, loop = a.loop;
    $('aloop').checked = loop;
    let v;
    try { v = V3D.create($('ac')); } catch (e) { $('ac').parentElement.innerHTML = UI.errBox(e); return; }
    const pose = () => { const items = ANIM.items(rig, ANIM.solve(rig, ANIM.sample(a, t), ANIM.CF(0, h, 0))); return items; };
    const setRig = n => {
      rigName = n === 'auto' ? ANIM.guessRig(a) : n; rig = ANIM.RIGS[rigName]; h = ANIM.restHeight(rig);
      $('arigname').textContent = rigName + ' rig';
      const miss = a.parts.filter(p => p !== 'HumanoidRootPart' && !rig.parts[p]);
      $('aunmatched').textContent = miss.length ? `Not on the ${rigName} rig, so not shown: ${miss.join(', ')}` : '';
      v.set(pose()); v.frame(); v.setGround(0);
    };
    setRig('auto');
    $('kfbar').innerHTML = a.keyframes.map(k => `<i style="left:${a.length ? k.time / a.length * 100 : 0}%" title="${esc(k.name)} · ${k.time.toFixed(3)} s"></i>`).join('');
    const ui = () => { $('atime').value = a.length ? Math.round(t / a.length * 1000) : 0; $('aout').textContent = t.toFixed(2) + ' s'; };
    v.onFrame(dt => {
      if (!playing || !a.length) return false;
      t += dt * speed;
      if (t > a.length) { if (loop) t %= a.length; else { t = a.length; playing = false; $('aplay').textContent = '▶'; $('aplay').setAttribute('aria-label', 'Play'); } }
      v.set(pose(), false); ui(); return true;
    });
    $('aplay').addEventListener('click', () => { playing = !playing; if (playing && t >= a.length) t = 0; $('aplay').textContent = playing ? '❚❚' : '▶'; $('aplay').setAttribute('aria-label', playing ? 'Pause' : 'Play'); });
    $('atime').addEventListener('input', e => { t = e.target.value / 1000 * a.length; playing = false; $('aplay').textContent = '▶'; v.set(pose(), false); ui(); });
    $('aspeed').addEventListener('change', e => { speed = +e.target.value; });
    $('aloop').addEventListener('change', e => { loop = e.target.checked; });
    $('arig').addEventListener('change', e => setRig(e.target.value));
    $('asel').addEventListener('change', e => { animSel = e.target.value; App.route('anim'); });
    $('apng').addEventListener('click', async () => { try { await UI.save(a.name + '.png', await v.png()); toast('Saved', 'ok'); } catch (e) { toast(e.message, 'bad'); } });
    root.querySelectorAll('[data-kt]').forEach(b => b.addEventListener('click', () => { t = +b.dataset.kt; playing = false; $('aplay').textContent = '▶'; v.set(pose(), false); ui(); }));
  }

  // Files dropped anywhere while on one of these views (or non-model files anywhere).
  const isInspectable = f => !/\.(txt|csv|log|md)$/i.test(f.name);
  return { inspectView, viewerView, animView, add, addBytes, isInspectable, files: () => files, sniff };
})();
