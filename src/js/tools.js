// Studlab tools: union converter, bulk download, link toolkit.
const Tools = (() => {
  const { $, esc, kb, toast, store, sleep } = UI;
  const zstd = async b => fzstd.decompress(b);
  const fmt = v => v.map(x => +x.toFixed(3)).join(' × ');
  const safe = s => (String(s).replace(/[^\p{L}\p{N} ._-]+/gu, ' ').replace(/\s+/g, ' ').trim() || 'model');
  const hexRgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const FOLDER_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M3 6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/></svg>';

  // =====================================================================
  // Union converter
  // =====================================================================
  const MATERIALS = [['Plastic',256],['SmoothPlastic',272],['Neon',288],['Wood',512],['WoodPlanks',528],['Marble',784],['Basalt',788],['Slate',800],['CrackedLava',804],['Concrete',816],['Limestone',820],['Granite',832],['Pavement',836],['Brick',848],['Pebble',864],['Cobblestone',880],['Rock',896],['Sandstone',912],['CorrodedMetal',1040],['DiamondPlate',1056],['Foil',1072],['Metal',1088],['Grass',1280],['LeafyGrass',1284],['Sand',1296],['Fabric',1312],['Snow',1328],['Mud',1344],['Ground',1360],['Asphalt',1376],['Salt',1392],['Ice',1536],['Glacier',1552],['Glass',1568],['ForceField',1584]];
  const PRESETS = [['Medium stone grey','#a3a2a5'],['Institutional white','#f8f8f8'],['Black','#1b2a35'],['Really red','#ff0000'],['Bright blue','#0d69ac'],['Lime green','#00ff00'],['New Yeller','#ffff00'],['Reddish brown','#694028']];
  const FIELDS = ['name','sx','sy','sz','usefile','color','material','tr','cf','rf','anch','coll','shad','upc','mname','o-phys','o-parts','o-lz','pk-sep','pk-one'];
  const DEFAULTS = { name: '', sx: '1', sy: '2.5', sz: '2.5', usefile: true, color: '#a3a2a5', material: '272', tr: '0', cf: '0', rf: '1', anch: true, coll: true, shad: true, upc: false, mname: 'Unions', 'o-phys': true, 'o-parts': false, 'o-lz': true, 'pk-sep': true, 'pk-one': false };
  const files = []; let uid = 0, outDir = null, folderName = '';
  const ready = () => files.filter(f => f.asset && !f.error && !f.skip);
  const meshSig = m => {
    const s = new TextDecoder('latin1').decode(m.subarray(0, 6));
    if (s === 'CSGMDL' && m.length >= 10) return 'CSGMDL v' + new DataView(m.buffer, m.byteOffset).getUint32(6, true);
    if (m[0] === 0x15 && m[1] === 0x7d && m[2] === 0x29 && m[3] === 0x15 && m[4] === 0x75 && m[5] === 0x6c) return 'CSGMDL v' + (m[6] ^ 48);
    return /^[\x20-\x7e]{4,6}$/.test(s) ? s : 'unrecognised';
  };
  const setStatus = (msg, cls) => { const s = $('cstatus'); if (s) { s.textContent = msg; s.className = 'status ' + (cls || ''); } };
  const v = id => { const el = $(id); return el ? (el.type === 'checkbox' || el.type === 'radio' ? el.checked : el.value) : (DEFAULTS[id]); };

  function convertView(root) {
    root.innerHTML = `<section class="vh"><div><h1>Union converter</h1><p>Turn PartOperationAsset files (SolidModel assets) back into real UnionOperations, with their exact size measured from the mesh, collision data and source parts. Everything stays in your browser.</p></div></section>
    <div class="cols">
      <div class="card">
        <div class="ch"><h3>Files</h3><small id="qcount">none loaded</small></div>
        <label class="drop" id="drop"><input type="file" id="pick" multiple><strong>Drop PartOperationAsset files</strong><span>.rbxm, files saved straight from Roblox, or a whole folder. Drop anywhere on the page.</span></label>
        <div class="pickrow"><label class="btn sec sm" for="pick">Add files</label><button class="btn sec sm" type="button" id="openfolder">Convert a folder…</button><button class="btn sec sm" type="button" id="clearfiles" hidden>Clear files</button><input type="file" id="pickdir" webkitdirectory multiple hidden></div>
        <div class="folderbar" id="folderbar" hidden>${FOLDER_SVG}<span id="foldertext"></span><button class="ib" id="folderclear" type="button">Stop using folder</button></div>
        <ul class="queue" id="queue"></ul>
        <div class="key" id="key" hidden><span><i style="background:var(--lz)"></i>LZ4</span><span><i style="background:var(--zs)"></i>Zstandard</span><span><i style="background:var(--raw)"></i>uncompressed</span><span>chunk width = decoded bytes</span></div>
      </div>
      <div class="stack">
        <div class="card"><div class="ch"><h3>Union properties</h3><small>for every file</small></div>
          <form class="opts" id="opts" autocomplete="off">
            <div class="f"><label for="name">Name</label><input type="text" id="name" placeholder="Keep each file's own name"><p class="hint">A name typed on a file in the list wins over this.</p></div>
            <fieldset class="f"><legend>Size and InitialSize (studs)</legend>
              <div class="three"><span><em>X</em><input type="number" id="sx" step="any" aria-label="Size X"></span><span><em>Y</em><input type="number" id="sy" step="any" aria-label="Size Y"></span><span><em>Z</em><input type="number" id="sz" step="any" aria-label="Size Z"></span></div>
              <div class="checks one"><label><input type="checkbox" id="usefile">Use the real size: stored, or measured from the mesh</label></div></fieldset>
            <div class="f"><label for="color">Color</label><div class="sws" id="sws">${PRESETS.map(([n, c]) => `<button type="button" class="sw" data-c="${c}" title="${n}" aria-label="${n}" style="background:${c}"></button>`).join('')}<input type="color" id="color" aria-label="Custom color"><output id="colorv"></output></div></div>
            <div class="two"><div class="f"><label for="material">Material</label><select id="material">${MATERIALS.map(([n, val]) => `<option value="${val}">${n}</option>`).join('')}</select></div>
              <div class="f"><label for="tr">Transparency <output id="trv">0.00</output></label><input type="range" id="tr" min="0" max="1" step="0.05"></div></div>
            <div class="two"><div class="f"><label for="cf">CollisionFidelity</label><select id="cf"><option value="0">Default</option><option value="1">Hull</option><option value="2">Box</option><option value="3">PreciseConvexDecomposition</option></select></div>
              <div class="f"><label for="rf">RenderFidelity</label><select id="rf"><option value="0">Automatic</option><option value="1">Precise</option><option value="2">Performance</option></select></div></div>
            <div class="checks"><label><input type="checkbox" id="anch">Anchored</label><label><input type="checkbox" id="coll">CanCollide</label><label><input type="checkbox" id="shad">CastShadow</label><label><input type="checkbox" id="upc">UsePartColor</label></div>
          </form></div>
        <div class="card"><div class="ch"><h3>Output</h3><small>how files come out</small></div>
          <form class="opts" id="outopts" autocomplete="off">
            <div class="pack" role="radiogroup" aria-label="Packaging"><label><input type="radio" name="pack" id="pk-sep">Separate files</label><label><input type="radio" name="pack" id="pk-one">One model</label></div>
            <div class="f" id="modelrow" hidden><label for="mname">Model name</label><input type="text" id="mname"><p class="hint">Every union goes inside this Model, lined up along X so none overlap.</p></div>
            <div class="checks one"><label><input type="checkbox" id="o-phys">Keep collision data when the asset has it</label><label><input type="checkbox" id="o-parts">Also save source parts (ChildData)</label><label><input type="checkbox" id="o-lz">Compress with LZ4 (smaller files)</label></div>
          </form>
          <div class="go"><button class="btn" id="convertbtn" disabled>Convert</button><div class="row2"><span id="cstatus" class="status" role="status">Add a file to start.</span><button class="ib" id="reset" type="button">Reset properties</button></div></div>
        </div>
      </div>
    </div>`;
    loadOpts(store.get('studlab-conv', store.get('unionconv3', {})));
    ['opts', 'outopts'].forEach(id => { $(id).addEventListener('input', () => { sync(); saveOpts(); }); $(id).addEventListener('submit', e => e.preventDefault()); });
    $('sws').addEventListener('click', e => { const b = e.target.closest('.sw'); if (!b) return; $('color').value = b.dataset.c; sync(); saveOpts(); });
    $('reset').addEventListener('click', () => { loadOpts(DEFAULTS); saveOpts(); toast('Properties reset to defaults'); });
    $('pick').addEventListener('change', e => { addFiles([...e.target.files]); e.target.value = ''; });
    $('openfolder').addEventListener('click', openFolder);
    $('pickdir').addEventListener('change', e => {
      const all = [...e.target.files]; e.target.value = '';
      if (!all.length) return;
      const name = (all[0].webkitRelativePath || '').split('/')[0] || 'folder';
      takeFolder(name, all.filter(f => (f.webkitRelativePath || f.name).split('/').length <= 2), null);
    });
    $('folderclear').addEventListener('click', () => { outDir = null; folderName = ''; folderBar(); toast('Results will download normally again'); });
    $('clearfiles').addEventListener('click', () => { files.length = 0; renderQueue(); setStatus('Add a file to start.'); });
    $('queue').addEventListener('input', e => { const i = e.target.closest('.nm'); if (!i) return; const f = files.find(x => x.id === +i.dataset.id); if (f) f.rename = i.value; });
    $('queue').addEventListener('click', e => {
      const b = e.target.closest('.ib'); if (!b) return;
      const i = files.findIndex(f => f.id === +b.dataset.id); if (i < 0) return;
      if (b.classList.contains('x')) { files.splice(i, 1); renderQueue(); if (!files.length) setStatus('Add a file to start.'); }
      else convert([files[i]], true);
    });
    $('convertbtn').addEventListener('click', () => convert(files, false));
    folderBar(); renderQueue();
    if (files.length) setStatus(`${files.length} file${files.length === 1 ? '' : 's'} in the list.`);
  }
  function sync() {
    if (!$('colorv')) return;
    $('colorv').textContent = hexRgb($('color').value).join(', ');
    $('trv').textContent = (+$('tr').value).toFixed(2);
    document.querySelectorAll('.sw').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.c === $('color').value.toLowerCase())));
    $('modelrow').hidden = !$('pk-one').checked;
    renderQueue();
  }
  function saveOpts() { const o = {}; FIELDS.forEach(k => { o[k] = v(k); }); store.set('studlab-conv', o); }
  function loadOpts(o) { o = { ...DEFAULTS, ...o }; FIELDS.forEach(k => { const el = $(k); if (!el) return; if (el.type === 'checkbox' || el.type === 'radio') el.checked = !!o[k]; else el.value = o[k]; }); if (!$('pk-one').checked) $('pk-sep').checked = true; sync(); }
  function unionOf(f) {
    const a = f.asset, n = (id, d) => { const x = parseFloat(v(id)); return Number.isFinite(x) ? x : d; };
    const known = a.initialSize || a.meshSize || a.partsSize;
    const size = v('usefile') && known ? known : [n('sx', 1), n('sy', 2.5), n('sz', 2.5)];
    return {
      meshData: a.meshData, childData: a.childData, name: (f.rename || '').trim() || String(v('name') || '').trim() || a.name, size,
      color: hexRgb(v('color') || '#a3a2a5'), material: +v('material'), transparency: +v('tr'),
      collisionFidelity: +v('cf'), renderFidelity: +v('rf'),
      anchored: !!v('anch'), canCollide: !!v('coll'), castShadow: !!v('shad'), usePartColor: !!v('upc'),
      physics: v('o-phys') ? a.physics : null,
    };
  }
  function renderQueue() {
    const q = $('queue'); if (!q) return;
    const r = ready();
    $('key').hidden = !files.some(f => f.asset); $('clearfiles').hidden = !files.length;
    $('qcount').textContent = files.length ? `${r.length} ready · ${kb(r.reduce((s, f) => s + f.asset.meshData.length, 0))} of mesh` : 'none loaded';
    $('convertbtn').disabled = !r.length;
    $('convertbtn').textContent = !r.length ? 'Convert' : $('pk-one').checked && r.length > 1 ? `Pack ${r.length} unions into one model` : r.length > 1 ? `Convert all ${r.length}` : 'Convert';
    if (!files.length) { q.innerHTML = '<li class="empty" style="padding:16px 0">No files yet. Add files, pick a folder, or drop them anywhere on the page.</li>'; return; }
    q.innerHTML = files.map(f => {
      const a = f.asset; let body = '';
      if (f.error) body = `<div class="err">${esc(f.error)}</div>`;
      else if (!a) body = `<div class="facts">Reading…</div>`;
      else {
        const total = a.sizes.reduce((s, c) => s + c.n, 0) || 1;
        const parts = a.parts ? Object.entries(a.parts.classes).map(([k, n]) => `${k} ×${n}`).join(', ') : '';
        body = `<div class="facts"><span>Class <b>${esc(a.className || '?')}</b></span><span>MeshData <b>${kb(a.meshData.length)}</b> <b>${esc(a.meshData.length ? meshSig(a.meshData) : '')}</b></span><span>ChildData <b>${kb(a.childData.length)}</b></span><span>Size <b>${a.initialSize ? esc(fmt(a.initialSize)) + ' (stored)' : a.meshSize ? esc(fmt(a.meshSize)) + ' (measured from mesh)' : a.partsSize ? esc(fmt(a.partsSize)) + ' (from source parts)' : 'unknown'}</b></span></div>
        ${a.physics || a.parts ? `<div class="chips">${a.physics ? `<span class="chip ok" title="From ${esc(a.physicsFrom)}">Collision data · ${kb(a.physics.length)}</span>` : ''}${a.parts ? `<span class="chip ok">Source parts · ${esc(parts)}</span>` : ''}</div>` : ''}
        <div class="strip">${a.sizes.map(c => `<i class="${c.codec}" style="flex:${Math.max(c.n / total, .004)}" title="${esc(c.name)} · ${c.codec} · ${kb(c.n)}"></i>`).join('')}</div>`
          + (a.className && a.className !== 'PartOperationAsset' ? `<div class="warn">The first instance is a ${esc(a.className)}, not a PartOperationAsset; it still converts if it carries MeshData.</div>` : '')
          + (f.skip ? `<div class="warn">No MeshData found, so this file is skipped.</div>` : '');
      }
      const title = f.rename ?? (a ? a.name : f.file.name);
      return `<li class="item"><div>${a && !f.error ? `<input class="nm" value="${esc(title)}" aria-label="Union name for ${esc(f.file.name)}" data-id="${f.id}">` : `<h3 style="font-size:17px;overflow-wrap:anywhere">${esc(title)}</h3>`}<div class="src">${esc(f.file.name)} · ${kb(f.file.size)}</div></div>
        <div class="acts2">${a && !f.error && !f.skip ? `<button class="ib one" data-id="${f.id}" title="Convert just this file">Save</button>` : ''}<button class="ib x" data-id="${f.id}" aria-label="Remove ${esc(f.file.name)}">✕</button></div>${body}</li>`;
    }).join('');
  }
  async function addFiles(list) {
    let added = 0;
    for (const file of list) {
      if (/\.(txt|csv|log|md)$/i.test(file.name)) { loadIdText(await file.text()); continue; }
      const f = { id: ++uid, file }; files.push(f); renderQueue(); added++;
      try {
        let buf = new Uint8Array(await file.arrayBuffer());
        if (buf[0] === 0x1f && buf[1] === 0x8b && typeof DecompressionStream === 'function')
          buf = new Uint8Array(await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
        f.asset = await RBX.parseAsset(buf, zstd);
        if (!f.asset.meshData.length) f.skip = true;
      } catch (e) { f.error = e.message || String(e); }
      renderQueue();
    }
    if (added) setStatus(`${files.length} file${files.length === 1 ? '' : 's'} in the list.`);
  }
  const isOutput = n => /_(union|parts)( \d+)?\.rbxm$/i.test(n);
  async function looksLikeModel(file) {
    try { const h = new Uint8Array(await file.slice(0, 14).arrayBuffer()); return RBX.hasMagic(h) || (h[0] === 0x1f && h[1] === 0x8b); } catch (e) { return false; }
  }
  function folderBar() {
    if (!$('folderbar')) return;
    $('folderbar').hidden = !folderName;
    if (folderName) $('foldertext').innerHTML = outDir
      ? `Folder <b>${esc(folderName)}</b> · converted files go into <b>${esc(folderName)}/converted</b>`
      : `Folder <b>${esc(folderName)}</b> · results download as <b>${esc(safe(folderName))}_converted.zip</b>, which unzips into a new folder`;
  }
  async function takeFolder(name, list, dirHandle) {
    const models = []; let other = 0;
    for (const f of list) { if (!isOutput(f.name) && await looksLikeModel(f)) models.push(f); else other++; }
    if (!models.length) { toast(`No Roblox model files in "${name}"${other ? ` (${other} other file${other === 1 ? '' : 's'})` : ''}.`, 'bad'); return; }
    outDir = dirHandle || null; folderName = name; folderBar();
    toast(`Found ${models.length} model file${models.length === 1 ? '' : 's'} in "${name}"${other ? `; skipped ${other} other file${other === 1 ? '' : 's'}` : ''}`, 'ok');
    await addFiles(models);
  }
  async function openFolder() {
    const canPick = typeof window.showDirectoryPicker === 'function' && !UI.framed();
    if (!canPick) { $('pickdir') && $('pickdir').click(); return; }
    let dir;
    try { dir = await window.showDirectoryPicker({ id: 'studlab', mode: 'readwrite' }); }
    catch (e) { if (e && e.name === 'AbortError') return; $('pickdir').click(); return; }
    const list = [];
    for await (const h of dir.values()) if (h.kind === 'file') { try { list.push(await h.getFile()); } catch (e) {} }
    await takeFolder(dir.name, list, dir);
  }
  async function readDir(dirEntry) {
    const reader = dirEntry.createReader(), out = [];
    for (;;) {
      const batch = await new Promise((res, rej) => reader.readEntries(res, rej));
      if (!batch.length) break;
      for (const en of batch) if (en.isFile) out.push(await new Promise((res, rej) => en.file(res, rej)));
    }
    return out;
  }
  // Global drop handler (any view): folders go through takeFolder, files are added.
  async function dropped(dt) {
    const entries = [...(dt.items || [])].map(i => i.webkitGetAsEntry ? i.webkitGetAsEntry() : null);
    const plain = [...dt.files];
    if (!entries.some(x => x && x.isDirectory)) { if (plain.length) await addFiles(plain); return; }
    const loose = [];
    for (const en of entries) {
      if (!en) continue;
      if (en.isDirectory) await takeFolder(en.name, await readDir(en), null);
      else loose.push(await new Promise((res, rej) => en.file(res, rej)));
    }
    if (loose.length) await addFiles(loose);
  }
  function outName(f) {
    const stem = f.file.name.replace(/\.[a-z0-9]{1,6}$/i, '');
    const nm = (f.rename || '').trim() || f.asset.name;
    if (f.rename) return nm;
    if (/^\d+$/.test(stem)) return `${nm} ${stem}`;
    if (/^[0-9a-f]{24,}$/i.test(stem)) return `${nm} ${stem.slice(0, 8)}`;
    return /^asset( \(\d+\))?$/i.test(stem) ? nm : stem;
  }
  async function convert(list, single) {
    const r = list.filter(f => f.asset && !f.error && !f.skip);
    if (!r.length) { setStatus('Nothing to convert: every file has a problem.', 'bad'); return; }
    const z = { compress: !!v('o-lz'), physics: !!v('o-phys') };
    const used = new Set(), uniq = b => { let n = b, i = 2; while (used.has(n)) n = `${b} ${i++}`; used.add(n); return n; };
    const out = [];
    if (v('pk-one') && !single && r.length > 1) {
      const mn = String(v('mname') || '').trim() || 'Unions';
      out.push({ name: uniq(safe(mn)) + '.rbxm', data: RBX.buildModel(r.map(unionOf), { ...z, model: mn }) });
    } else r.forEach(f => out.push({ name: uniq(safe(outName(f)) + '_union') + '.rbxm', data: RBX.buildModel([unionOf(f)], z) }));
    if (v('o-parts')) r.forEach(f => { if (RBX.hasMagic(f.asset.childData)) out.push({ name: uniq(safe(outName(f)) + '_parts') + '.rbxm', data: f.asset.childData }); });
    const label = `${out.length} file${out.length > 1 ? 's' : ''} (${kb(out.reduce((s, f) => s + f.data.length, 0))})`;
    if (outDir) {
      try {
        const sub = await outDir.getDirectoryHandle('converted', { create: true });
        for (const f of out) { const fh = await sub.getFileHandle(f.name, { create: true }); const w = await fh.createWritable(); await w.write(f.data); await w.close(); }
        setStatus(`Saved ${label} into ${folderName}/converted.`, 'ok'); toast(`Saved ${label} into ${folderName}/converted`, 'ok'); return;
      } catch (e) { toast('Could not write into the folder (' + ((e && e.message) || e) + '), so downloading instead.', 'bad'); }
    }
    const zipBase = folderName ? safe(folderName) + '_converted' : '';
    const zipped = zipBase ? out.map(f => ({ name: zipBase + '/' + f.name, data: f.data })) : out;
    try {
      const dl = await UI.getDownloads();
      if (!dl && !UI.framed()) { out.length === 1 && !zipBase ? UI.linkSave(out[0].name, out[0].data) : UI.linkSave(zipBase ? zipBase + '.zip' : 'unions.zip', RBX.zip(zipped)); setStatus(`Saved ${label}.`, 'ok'); toast(`Saved ${label}`, 'ok'); return; }
      if (!dl) { setStatus('Saving is not available in this view. Open the website in a browser on a computer.', 'bad'); return; }
      const zipName = zipBase ? zipBase + '.zip' : out.length === 1 ? out[0].name.replace(/\.rbxm$/, '.zip') : 'unions.zip';
      const res = await dl.save({ filename: zipName, data: RBX.zip(zipped) });
      setStatus(res && res.status === 'delivered' ? `Sent ${label}.` : `Saved ${label} in ${zipName}.`, 'ok'); toast(`Saved ${zipName}. Unzip it, then Insert from File in Studio.`, 'ok');
    } catch (e) {
      const code = e && e.code;
      const msg = code === 'declined' ? 'Download cancelled.' : code === 'rate_limited' ? 'A save prompt is already open; try again in a moment.' : code === 'host_unavailable' ? 'This app cannot save files. Open the website in a browser on a computer.' : 'Could not save: ' + ((e && e.message) || e);
      setStatus(msg, 'bad'); toast(msg, 'bad');
    }
  }

  // =====================================================================
  // Bulk download
  // =====================================================================
  const got = new Set(store.get('studlab-got', store.get('unionconv-got', [])));
  let idText = store.get('studlab-bulk', ''), idRows = [], busy = false;
  const assetUrl = id => `https://assetdelivery.roblox.com/v1/asset/?id=${id}`;
  function parseIds(text) {
    const rows = [], seen = new Set(); let deleted = 0, other = 0;
    for (const line of text.replace(/\]\s*\[/g, ']\n[').split(/\r?\n/)) {
      const m = line.match(/\[?\s*(\d{5,})\s*\|([^|\]]*)\|[^|\]]*\|([^|\]]*)\|([^\]]*)\]?/);
      if (m) {
        const [, id, type, date, name] = m;
        if (/content deleted/i.test(name)) { deleted++; continue; }
        if (type.trim().toLowerCase() !== 'solidmodel') { other++; continue; }
        if (!seen.has(id)) { seen.add(id); rows.push({ id, date: date.trim(), name: name.trim() }); }
        continue;
      }
      for (const id of line.match(/\d{5,}/g) || []) if (!seen.has(id)) { seen.add(id); rows.push({ id, date: '', name: '' }); }
    }
    return { rows, deleted, other };
  }
  const glyph = id => {
    let h = 0; for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    const hue = h % 360, k = (h >> 9) % 3;
    const shape = k === 0 ? `<circle cx="66" cy="62" r="22" fill="hsl(${(hue + 40) % 360} 85% 60%)"/>` : k === 1 ? `<path d="M50 30h34v34H50Z" fill="hsl(${(hue + 40) % 360} 80% 58%)"/>` : `<path d="M44 66 66 24l22 42Z" fill="hsl(${(hue + 40) % 360} 85% 60%)"/>`;
    return `<svg viewBox="0 0 100 100" aria-hidden="true" style="width:62%"><path d="M44 22 74 38v34L44 88 14 72V38Z" fill="hsl(${hue} 60% 50%)"/><path d="M44 22 74 38 44 54 14 38Z" fill="hsl(${hue} 70% 66%)"/><path d="M44 54v34L14 72V38Z" fill="hsl(${hue} 55% 36%)"/>${shape}</svg>`;
  };
  function bulkView(root) {
    root.innerHTML = `<section class="vh"><div><h1>Bulk download</h1><p>Paste asset IDs, asset links or a whole asset list. Union (SolidModel) assets are kept; deleted and other assets are skipped. Downloads go through your own Roblox login, so stay signed in to roblox.com in this browser.</p></div></section>
    <div class="grid2">
      <div class="card"><div class="ch"><h3>Assets</h3><small id="idbadge">none yet</small></div><div class="pad stack g12">
        <textarea class="big" id="idtext" spellcheck="false" aria-label="Asset IDs, links or asset list" placeholder="8418226035 8418226089&#10;https://create.roblox.com/store/asset/8418226141&#10;[8418226195|SolidModel|creator|2022-01-01|SolidModel]"></textarea>
        <div class="note" id="idsum">Nothing pasted yet.</div>
        <div class="meter" id="idmeter" hidden><i style="width:0"></i></div>
        <div class="btns"><button class="btn sm" id="dlall" disabled>Download all</button><button class="btn sec sm" id="dlnext" disabled>Next 10</button><button class="btn sec sm" id="idcopy" disabled>Copy links</button><button class="btn sec sm" id="idclear" disabled>Clear</button></div>
        <p class="note">"Download all" opens each asset in a new tab; the first time, allow pop-ups for this site when your browser asks, then press it again. Every download lands in your Downloads folder: when they finish, use <a href="#convert" data-go="convert">Convert a folder</a> on Downloads.</p>
      </div></div>
      <div class="card"><div class="ch"><h3>Fully automatic</h3><small>download + convert in one go</small></div><div class="pad stack g12">
        <p class="note">Web pages can't fetch Roblox assets themselves, so the hands-off route is <a href="https://github.com/maximum9000/studlab/blob/main/union_tool.py" target="_blank" rel="noopener">union_tool.py</a>. With a Roblox Open Cloud API key (scope <code>legacy-asset:manage</code>) it downloads every asset in the list into one folder and converts them.</p>
        <pre class="cli" id="cli">python union_tool.py fetch assets.txt --convert</pre>
        <div class="btns"><button class="btn sec sm" id="clicopy">Copy command</button></div>
        <p class="note">Set the key once with <code>set ROBLOX_API_KEY=…</code> (Windows) or <code>export ROBLOX_API_KEY=…</code>, or run the script with no arguments for a menu that asks for it.</p>
      </div></div>
    </div>
    <div class="tiles" id="tiles"></div>`;
    $('idtext').value = idText;
    $('idtext').addEventListener('input', () => { idText = $('idtext').value; store.set('studlab-bulk', idText.slice(0, 200000)); renderIds(); });
    $('tiles').addEventListener('click', e => { const a = e.target.closest('a.dl'); if (!a) return; markGot(a.closest('.tile').dataset.id); setTimeout(renderIds, 60); });
    $('dlall').addEventListener('click', () => openMany(Infinity));
    $('dlnext').addEventListener('click', () => openMany(10));
    $('idcopy').addEventListener('click', () => UI.copy(idRows.map(r => assetUrl(r.id)).join('\n'), `Copied ${idRows.length} links`));
    $('clicopy').addEventListener('click', () => UI.copy($('cli').textContent, 'Command copied'));
    $('idclear').addEventListener('click', () => { idText = ''; $('idtext').value = ''; UI.fit($('idtext')); store.set('studlab-bulk', ''); renderIds(); });
    Lookups.bindGo(root);
    renderIds();
  }
  function renderIds() {
    const p = parseIds(idText); idRows = p.rows;
    if (!$('idtext')) return;
    const n = idRows.filter(r => got.has(r.id)).length, has = !!idText.trim();
    ['dlall', 'dlnext', 'idcopy'].forEach(id => $(id).disabled = !idRows.length || busy); $('idclear').disabled = !has;
    $('idmeter').hidden = !idRows.length; $('idmeter').firstElementChild.style.width = idRows.length ? (100 * n / idRows.length) + '%' : '0';
    $('idbadge').textContent = idRows.length ? `${n} of ${idRows.length} opened` : 'none yet';
    $('idsum').innerHTML = !has ? 'Nothing pasted yet.' : `<b>${idRows.length}</b> union asset${idRows.length === 1 ? '' : 's'}` + (p.deleted ? ` · ${p.deleted} deleted skipped` : '') + (p.other ? ` · ${p.other} other types skipped` : '');
    $('cli').textContent = idRows.length && idRows.length <= 40 ? `python union_tool.py fetch "${idRows.map(r => r.id).join(' ')}" --convert` : 'python union_tool.py fetch assets.txt --convert';
    const show = idRows.slice(0, 240);
    $('tiles').innerHTML = show.map(r => `<div class="tile" data-id="${r.id}"><div class="th">${glyph(r.id)}${got.has(r.id) ? '<span class="badge">Opened</span>' : ''}</div><div class="tb"><b class="mono">${r.id}</b><span>${esc(r.name && !/^solidmodel$/i.test(r.name) ? r.name : 'SolidModel')}${r.date ? ' · ' + esc(r.date) : ''}</span><a class="dl" href="${assetUrl(r.id)}" target="_blank" rel="noopener">Download</a></div></div>`).join('')
      + (idRows.length > show.length ? `<div class="more">and ${idRows.length - show.length} more; Download all covers every one.</div>` : '');
  }
  function markGot(id) { got.add(id); store.set('studlab-got', [...got].slice(-5000)); }
  function loadIdText(t) { idText = t; store.set('studlab-bulk', t.slice(0, 200000)); if (App.view() !== 'bulk') App.go('bulk'); else { $('idtext').value = t; UI.fit($('idtext')); renderIds(); } toast(`Found ${parseIds(t).rows.length} union asset${parseIds(t).rows.length === 1 ? '' : 's'} in the list`); }
  async function openMany(limit) {
    const todo = idRows.filter(r => !got.has(r.id)).slice(0, limit);
    if (!todo.length) { toast('Every asset in the list has been opened. Clear the list or paste new IDs.'); return; }
    busy = true; renderIds(); let opened = 0;
    for (const r of todo) {
      let w = null; try { w = window.open(assetUrl(r.id), '_blank'); if (w) w.opener = null; } catch (e) {}
      if (!w) { toast(UI.framed() ? 'Opening tabs is blocked in this view. Use the published site, or click each tile.' : 'Your browser blocked the pop-ups. Allow pop-ups for this site (icon in the address bar), then press again.', 'bad'); break; }
      markGot(r.id); opened++; renderIds(); await sleep(900);
    }
    busy = false; renderIds();
    if (opened) toast(`Opened ${opened} download${opened === 1 ? '' : 's'}. When they finish, convert your Downloads folder.`, 'ok');
  }

  // =====================================================================
  // Link toolkit
  // =====================================================================
  const TYPE_LABEL = { profile: 'Profile', game: 'Experience', item: 'Item', bundle: 'Bundle', group: 'Community', pass: 'Game pass', badge: 'Badge', id: 'Number' };
  const ROBLOX_URL = { profile: id => `users/${id}/profile`, game: id => `games/${id}`, item: id => `catalog/${id}`, bundle: id => `bundles/${id}`, group: id => `communities/${id}`, pass: id => `game-pass/${id}`, badge: id => `badges/${id}` };
  const STUDLAB_VIEW = { profile: 'profile', game: 'game', item: 'item', bundle: 'item', group: 'group' };
  let linkText = store.get('studlab-links', '');
  function linksView(root) {
    root.innerHTML = `<section class="vh"><div><h1>Link toolkit</h1><p>Paste any text: chat logs, scripts, lists of links. Every Roblox link, rbxassetid and long number is pulled out and sorted by type, ready to open, copy or convert.</p></div></section>
    <div class="card"><div class="pad stack g12">
      <textarea class="big" id="ltext" spellcheck="false" aria-label="Text containing Roblox links or IDs" placeholder="https://www.roblox.com/games/920587237/Adopt-Me&#10;rbxassetid://1029025&#10;https://www.roblox.com/users/156/profile"></textarea>
      <div class="btns"><button class="btn sec sm" id="lcopyids" disabled>Copy IDs</button><button class="btn sec sm" id="lcopyrbx" disabled>Copy as rbxassetid://</button><button class="btn sec sm" id="lcopylinks" disabled>Copy as Roblox links</button><button class="btn sec sm" id="lcsv" disabled>Save CSV</button><button class="btn sec sm" id="lbulk" disabled>Send to Bulk download</button></div>
    </div></div>
    <div id="lout"></div>`;
    $('ltext').value = linkText;
    $('ltext').addEventListener('input', () => { linkText = $('ltext').value; store.set('studlab-links', linkText.slice(0, 200000)); drawLinks(); });
    const list = () => API.extractAll(linkText);
    $('lcopyids').addEventListener('click', () => UI.copy(list().map(x => x.id).join('\n'), 'IDs copied'));
    $('lcopyrbx').addEventListener('click', () => UI.copy(list().filter(x => ['item', 'id'].includes(x.type)).map(x => 'rbxassetid://' + x.id).join('\n'), 'rbxassetid list copied'));
    $('lcopylinks').addEventListener('click', () => UI.copy(list().filter(x => ROBLOX_URL[x.type]).map(x => 'https://www.roblox.com/' + ROBLOX_URL[x.type](x.id)).join('\n'), 'Links copied'));
    $('lcsv').addEventListener('click', async () => { try { await UI.save('roblox-ids.csv', new Blob(['type,id,source\n' + list().map(x => [x.type, x.id, '"' + x.source.replace(/"/g, '""') + '"'].join(',')).join('\n')], { type: 'text/csv' })); toast('Saved roblox-ids.csv', 'ok'); } catch (e) { toast(e.message || String(e), 'bad'); } });
    $('lbulk').addEventListener('click', () => loadIdText(list().filter(x => ['item', 'id'].includes(x.type)).map(x => x.id).join('\n')));
    drawLinks();
  }
  function drawLinks() {
    const xs = API.extractAll(linkText);
    ['lcopyids', 'lcopyrbx', 'lcopylinks', 'lcsv', 'lbulk'].forEach(id => $(id).disabled = !xs.length);
    const counts = {}; xs.forEach(x => counts[x.type] = (counts[x.type] || 0) + 1);
    $('lout').innerHTML = !linkText.trim() ? '' : !xs.length ? '<div class="card pad"><p class="empty">No Roblox links or IDs found.</p></div>'
      : `<div class="card"><div class="ch"><h3>${xs.length} found</h3><div class="chips">${Object.entries(counts).map(([k, n]) => `<span class="chip">${TYPE_LABEL[k] || k} ${n}</span>`).join('')}</div></div>
        <div class="scroll"><table class="tbl stack-t"><thead><tr><th>Type</th><th>ID</th><th>Found as</th><th></th></tr></thead><tbody>${xs.slice(0, 1000).map(x => `<tr><td data-l="Type">${TYPE_LABEL[x.type] || x.type}</td><td data-l="ID" class="mono">${x.id}</td><td data-l="Found as" style="max-width:420px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--mute)">${esc(x.source)}</td><td data-l="" style="white-space:nowrap">${STUDLAB_VIEW[x.type] ? `<a class="ib" href="?q=${encodeURIComponent(x.type === 'bundle' ? 'https://www.roblox.com/bundles/' + x.id : x.id)}#${STUDLAB_VIEW[x.type]}" data-go="${STUDLAB_VIEW[x.type]}" data-q="${esc(x.type === 'bundle' ? 'https://www.roblox.com/bundles/' + x.id : x.id)}">Look up</a>` : x.type === 'id' ? ['profile', 'game', 'item', 'group'].map(t => `<a class="ib" href="?q=${x.id}#${t}" data-go="${t}" data-q="${x.id}" title="Look up as ${t}">${{ profile: 'User', game: 'Game', item: 'Item', group: 'Group' }[t]}</a>`).join('') : ''}${ROBLOX_URL[x.type] ? `<a class="ib" href="https://www.roblox.com/${ROBLOX_URL[x.type](x.id)}" target="_blank" rel="noopener">Roblox</a>` : ''}<button class="ib" data-copy="${x.id}" data-msg="ID copied">Copy</button></td></tr>`).join('')}</tbody></table></div></div>`;
    Lookups.bindGo($('lout')); Lookups.bindCopies($('lout'));
  }

  const stats = () => ({ files: files.length, ready: ready().length, mesh: ready().reduce((s, f) => s + f.asset.meshData.length, 0), listed: parseIds(idText).rows.length, opened: parseIds(idText).rows.filter(r => got.has(r.id)).length });
  return { convertView, bulkView, linksView, dropped, addFiles, loadIdText, stats, parseIds };
})();
