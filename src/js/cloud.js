// CLOUD: Roblox Open Cloud through the user's own relay (relay/worker.js). The API key stays in this
// browser (or on the relay) and is only ever sent to the relay address the user typed in.
const CLOUD = (() => {
  const { $, esc, toast, store } = UI;
  const num = UI.num;

  // ---------- settings ----------
  const KEY = 'studlab-oc-key';
  const cfg = () => ({ relay: store.get('studlab-relay', ''), token: store.get('studlab-relay-token', '') || sessionGet('studlab-relay-token'), key: sessionGet(KEY) || store.get(KEY, ''), remember: !!store.get(KEY, '') });
  function sessionGet(k) { try { const v = sessionStorage.getItem(k); return v ? JSON.parse(v) : ''; } catch (e) { return ''; } }
  function sessionSet(k, v) { try { v ? sessionStorage.setItem(k, JSON.stringify(v)) : sessionStorage.removeItem(k); } catch (e) { } }
  function saveKey(key, remember) { sessionSet(KEY, key); store.set(KEY, remember ? key : ''); }
  const ready = () => { const c = cfg(); return !!(c.relay && (c.key || c.token)); };
  const exp = () => store.get('studlab-oc-exp', null);
  const setExp = e => { store.set('studlab-oc-exp', e); const list = store.get('studlab-oc-exps', []).filter(x => x.universeId !== e.universeId); list.unshift(e); store.set('studlab-oc-exps', list.slice(0, 8)); };

  // ---------- requests ----------
  class CloudError extends Error { constructor(msg, status, data) { super(msg); this.status = status; this.data = data; } }
  const relayBase = () => cfg().relay.replace(/\/+$/, '');
  function urlFor(host, path, query) {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(query || {})) if (v !== undefined && v !== null && v !== '') (Array.isArray(v) ? v : [v]).forEach(x => qs.append(k, x));
    const q = qs.toString();
    return relayBase() + (host && host !== 'apis' ? '/_h/' + host : '') + path + (q ? '?' + q : '');
  }
  function explain(status, data, scopes) {
    const msg = (data && (data.message || (data.errors && data.errors[0] && data.errors[0].message) || data.error)) || '';
    if (data && data.relay) return msg;
    if (status === 401) return `Roblox refused the key${msg ? ` (${msg})` : ''}. Check that it's copied correctly and hasn't expired, and that Restrict IP addresses is off for it, because the relay runs on Cloudflare's servers.`;
    if (status === 403) return `The key isn't allowed to do this${msg ? ` (${msg})` : ''}. In the Creator Dashboard, give the key ${scopes && scopes.length ? 'the permission ' + scopes.join(' or ') : 'this API'} for this experience.`;
    if (status === 404) return msg ? `Not found: ${msg}` : 'Not found.';
    if (status === 429) return 'Roblox is rate-limiting this key. Wait a minute and try again.';
    if (status >= 500) return `Roblox had a server error (${status})${msg ? ': ' + msg : ''}. Try again shortly.`;
    return msg || `Request failed (HTTP ${status}).`;
  }
  // Why did a request to the relay fail? A no-cors probe tells "not reachable" apart from "reachable but no CORS".
  async function diagnose(base) {
    try { await fetch(base + '/health', { mode: 'no-cors', cache: 'no-store' }); }
    catch (e) { return `Couldn't connect to ${base}. Check the address is right. If it is, a blocker such as Brave Shields, an ad blocker or a work or school network may be blocking workers.dev; allow it for this site and try again.`; }
    return `${base} answered, but didn't allow this site to read the reply. Usually the worker is still running Cloudflare's starter code: open it in Cloudflare, check the relay code is pasted in, and press Deploy. If it is, add ${location.origin} to the worker's ALLOWED_ORIGINS variable.`;
  }
  async function call({ m = 'GET', host, path, query, headers = {}, body, ct, scopes, allowError = false, binary = false }) {
    const c = cfg();
    if (!c.relay) throw new CloudError('Set up your relay first (Open Cloud → Connect).', 0);
    const h = { ...headers };
    if (c.key) h['x-api-key'] = c.key; else if (c.token) h['x-relay-token'] = c.token;
    let payload = body;
    if (body !== undefined && !(body instanceof Blob) && !(body instanceof FormData) && !(body instanceof ArrayBuffer) && !(body instanceof Uint8Array)) { payload = JSON.stringify(body); h['content-type'] = ct || 'application/json'; }
    else if (ct) h['content-type'] = ct;
    const t0 = performance.now(); let r;
    try { r = await fetch(urlFor(host, path, query), { method: m, headers: h, body: payload }); }
    catch (e) { throw new CloudError(await diagnose(relayBase()), 0); }
    const ms = Math.round(performance.now() - t0);
    const type = r.headers.get('content-type') || '';
    let data = null, text = '', bytes = null;
    if (binary && r.ok) bytes = new Uint8Array(await r.arrayBuffer());
    else { text = await r.text(); if (/json/.test(type) || /^\s*[{[]/.test(text)) { try { data = JSON.parse(text); } catch (e) { } } }
    const res = { status: r.status, ok: r.ok, data, text, bytes, ms, headers: [...r.headers.entries()] };
    if (!r.ok && !allowError) throw new CloudError(explain(r.status, data, scopes), r.status, data);
    return res;
  }
  const v2 = (path, opt = {}) => call({ ...opt, path: '/cloud/v2' + path }).then(r => r.data || {});
  async function pageAll(path, key, opt = {}, limit = 1000, onPage) {
    let out = [], token = '';
    do {
      const d = await v2(path, { ...opt, query: { maxPageSize: 100, ...(opt.query || {}), pageToken: token || undefined } });
      out = out.concat(d[key] || []); token = d.nextPageToken || '';
      if (onPage) onPage(out.length);
    } while (token && out.length < limit);
    return { items: out, more: !!token };
  }

  // ---------- spec ----------
  let specP = null;
  function spec() {
    if (!specP) specP = (async () => {
      const bin = Uint8Array.from(atob(window.CLOUDSPEC_GZ), c => c.charCodeAt(0));
      const txt = await new Response(new Blob([bin]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
      return JSON.parse(txt);
    })();
    return specP;
  }

  // ---------- asset download (asset-delivery-api, scope legacy-asset:manage) ----------
  const dlPath = (id, version) => `/asset-delivery-api/v1/assetId/${encodeURIComponent(id)}` + (version ? `/version/${encodeURIComponent(version)}` : '');
  // Highest version number of an asset: double until a version is missing, then binary-search the gap.
  async function countVersions(id, progress) {
    let checks = 0;
    const has = async v => { checks++; progress && progress(checks); const r = await call({ path: dlPath(id, v), scopes: ['legacy-asset:manage'], allowError: true }); if (r.status === 401 || r.status === 403) throw new CloudError(explain(r.status, r.data, ['legacy-asset:manage']), r.status); const d = r.data || {}; return r.ok && !!(d.location || (d.locations && d.locations.length)); };
    if (!await has(1)) throw new CloudError('Roblox wouldn’t give any version of this place to your key. It’s probably copylocked, or the key lacks legacy-asset:manage.', 0);
    let lo = 1, hi = 2;
    while (await has(hi)) { lo = hi; hi *= 2; if (hi > 1 << 20) break; }
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (await has(mid)) lo = mid; else hi = mid; }
    return lo;
  }
  async function download(id, version) {
    const r = await call({ path: dlPath(id, version), scopes: ['legacy-asset:manage'] });
    const d = r.data || {};
    const loc = d.location || (d.locations && d.locations[0] && d.locations[0].location);
    if (!loc) throw new CloudError(d.errors ? explain(400, d) : 'Roblox gave no download location for this asset.', 0);
    let resp;
    try { resp = await fetch(relayBase() + '/cdn?u=' + encodeURIComponent(loc)); } catch (e) { resp = await fetch(loc); }
    if (!resp.ok) throw new CloudError(`The download failed (HTTP ${resp.status}).`, resp.status);
    return { bytes: new Uint8Array(await resp.arrayBuffer()), info: d };
  }

  // ---------- shared UI ----------
  const errBox = e => UI.errBox(e);
  const busy = (el, on, label) => { if (!el) return; el.disabled = on; if (on && label) { el.dataset.l = el.dataset.l || el.textContent; el.textContent = label; } else if (!on && el.dataset.l) { el.textContent = el.dataset.l; delete el.dataset.l; } };
  async function run(btn, label, fn, out) {
    busy(btn, true, label);
    try { return await fn(); }
    catch (e) { if (out) out.innerHTML = errBox(e); else toast(e.message || String(e), 'bad'); }
    finally { busy(btn, false); }
  }
  const jsonPre = (v, max = 120000) => `<pre class="code">${esc(JSON.stringify(v, null, 2).slice(0, max))}</pre>`;
  const ts = d => d ? `${UI.date(d)} ${new Date(d).toLocaleTimeString()}` : '—';
  const needSetup = () => `<div class="card"><div class="pad stack g10"><h3 style="margin:0">Connect Open Cloud first</h3><p class="note">These tools use your own Open Cloud API key through a relay you control. Setup takes about five minutes.</p><div class="btns"><a class="btn sm" href="#cloud" data-go="cloud">Set up Open Cloud</a></div></div></div>`;
  function expBar(onChange) {
    const e = exp(), list = store.get('studlab-oc-exps', []);
    return `<div class="card expbar"><div class="pad"><form class="qform sm" id="expf"><label for="expq" class="xl">Experience</label><input id="expq" placeholder="Universe ID, place ID or game link" value="${e ? esc(String(e.universeId)) : ''}" aria-label="Experience"><button class="btn sec sm" type="submit">Use</button></form>
      <div class="expinfo" id="expinfo">${e ? `<b>${esc(e.name || 'Experience')}</b><span>universe ${esc(String(e.universeId))}${e.placeId ? ` · start place ${esc(String(e.placeId))}` : ''}</span>` : '<span>Pick the experience these tools work on.</span>'}</div>
      ${list.length > 1 ? `<div class="chips" style="margin-top:8px">${list.map(x => `<button class="chip" data-exp="${esc(String(x.universeId))}">${esc(x.name || x.universeId)}</button>`).join('')}</div>` : ''}</div></div>`;
  }
  async function resolveExp(q) {
    q = String(q).trim(); if (!q) throw new Error('Type a universe ID, place ID or game link.');
    let universeId = null, placeId = null;
    const p = API.parseLink(q);
    if (p.type === 'game') { placeId = p.id; universeId = await API.universeOf(p.id); }
    else if (/^\d+$/.test(q)) { try { universeId = await API.universeOf(q); placeId = q; } catch (e) { universeId = q; } }
    else throw new Error('That doesn’t look like an experience. Use a universe ID, place ID or game link.');
    let name = '';
    try { const d = await v2(`/universes/${universeId}`); name = d.displayName || ''; if (d.rootPlace) placeId = placeId || String(d.rootPlace).split('/').pop(); }
    catch (e) { if (e.status === 403 || e.status === 401) toast(e.message, 'bad'); }
    if (!name || !placeId) { try { const g = await API.get('games', `/v1/games?universeIds=${universeId}`); const x = g.data && g.data[0]; if (x) { name = name || x.name; placeId = placeId || x.rootPlaceId; } } catch (e) { } }
    return { universeId: String(universeId), placeId: placeId ? String(placeId) : '', name };
  }
  function wireExp(root, rerender) {
    const f = $('expf'); if (!f) return;
    f.addEventListener('submit', async e => {
      e.preventDefault(); const b = f.querySelector('button');
      await run(b, 'Finding…', async () => { const x = await resolveExp($('expq').value); setExp(x); toast(`Using ${x.name || 'universe ' + x.universeId}`, 'ok'); rerender(); });
    });
    root.querySelectorAll('[data-exp]').forEach(b => b.addEventListener('click', () => { const x = store.get('studlab-oc-exps', []).find(y => y.universeId === b.dataset.exp); if (x) { setExp(x); rerender(); } }));
  }
  const U = () => { const e = exp(); if (!e) throw new Error('Pick an experience at the top first.'); return e; };
  function frame(root, title, sub, view, body, wire) {
    root.innerHTML = `<section class="vh"><div><h1>${title}</h1><p>${sub}</p></div></section>${ready() ? expBar() + body : needSetup()}`;
    Lookups.bindGo(root);
    if (!ready()) return;
    wireExp(root, () => App.route(view));
    wire();
  }
  function tabs(id, list, cur) { return `<div class="seg" role="tablist" id="${id}">${list.map(([k, t]) => `<button role="tab" data-tab="${k}" aria-selected="${k === cur}">${t}</button>`).join('')}</div>`; }

  // =====================================================================
  // Connect
  // =====================================================================
  function connectView(root) {
    const c = cfg();
    root.innerHTML = `<section class="vh"><div><h1>Open Cloud</h1><p>Use Roblox's official Open Cloud APIs from Studlab: data stores, memory stores, messaging, server restarts, Luau execution, bans, asset uploads and place publishing, plus a console with every API in Roblox's reference: all 37 features and 35 domains.</p></div></section>
    <div class="grid2"><div class="stack">
      <div class="card"><div class="ch"><h3>1 · Deploy your relay</h3><small>free, about 3 minutes</small></div><div class="pad stack g10">
        <p class="note">Browsers block websites from calling Open Cloud directly, so Studlab talks to Roblox through a tiny relay that <b>you</b> run on Cloudflare's free plan. Your key never goes through anyone else's server.</p>
        <ol class="steps"><li>Sign in at <a href="https://dash.cloudflare.com" target="_blank" rel="noopener">dash.cloudflare.com</a> (free account).</li><li>Open <b>Workers &amp; Pages</b> → <b>Create</b> → start from the <b>Hello World</b> worker, give it a name, and deploy it.</li><li>Click <b>Edit code</b>, replace everything with the relay code below, then <b>Deploy</b>.</li><li>Copy the worker's address, which looks like <span class="mono">https://name.you.workers.dev</span>.</li></ol>
        <div class="btns"><button class="btn sm" id="copyrelay">Copy relay code</button><button class="btn sec sm" id="saverelay">Save worker.js</button></div>
        <p class="hint">The relay only forwards to Roblox and only answers ${esc(location.origin.startsWith('http') ? location.origin : 'https://maximum9000.github.io')}. To use it from another site, add that site to its <span class="mono">ALLOWED_ORIGINS</span> variable.</p>
      </div></div>
      <div class="card"><div class="ch"><h3>2 · Relay address</h3></div><div class="pad stack g10">
        <form class="qform sm" id="relayf"><input id="relayq" placeholder="https://name.you.workers.dev" value="${esc(c.relay)}" aria-label="Relay address" spellcheck="false"><button class="btn sec sm" type="submit">Save &amp; test</button></form>
        <div id="relayout"></div>
      </div></div>
    </div><div class="stack">
      <div class="card"><div class="ch"><h3>3 · Your API key</h3></div><div class="pad stack g12">
        <ol class="steps"><li>Open <a href="https://create.roblox.com/dashboard/credentials" target="_blank" rel="noopener">Creator Dashboard → Open Cloud → API Keys</a> and create a key.</li><li>Under <b>Access permissions</b>, add the APIs you want and pick your experience. For example: universe-datastores, universe-messaging-service, universe.user-restriction, asset, legacy-asset (downloads), badge (profile badges) and user.advanced (ID/age check on profiles).</li><li>Under <b>Security</b>, leave <b>Restrict IP addresses</b> off. The relay runs on Cloudflare's servers, whose addresses change.</li><li>Set an expiration date, create the key, and paste it here.</li></ol>
        <div class="checks one" role="radiogroup" aria-label="Where the key lives"><label><input type="radio" name="kmode" value="browser"${c.token ? '' : ' checked'}>Keep the key in this browser</label><label><input type="radio" name="kmode" value="relay"${c.token ? ' checked' : ''}>The key is stored on my relay (ROBLOX_API_KEY + RELAY_TOKEN secrets)</label></div>
        <div class="f opts" style="padding:0" id="kbrowser"${c.token ? ' hidden' : ''}><label for="keyq">Open Cloud API key</label><input class="field" type="password" id="keyq" autocomplete="off" spellcheck="false" placeholder="${c.key ? 'Saved. Paste a new key to replace it' : 'Paste your key'}"><label class="tlchk" style="margin-top:8px"><input type="checkbox" id="keyrem"${c.remember ? ' checked' : ''}> Remember on this device (otherwise it's forgotten when you close the tab)</label></div>
        <div class="f opts" style="padding:0" id="krelay"${c.token ? '' : ' hidden'}><label for="tokq">Relay password (RELAY_TOKEN)</label><input class="field" type="password" id="tokq" autocomplete="off" placeholder="${c.token ? 'Saved' : ''}"></div>
        <div class="btns"><button class="btn sm" id="keysave">Save</button><button class="btn sec sm" id="keyforget">Forget key</button></div>
        <p class="hint">Treat the key like a password: anyone with it can do whatever its permissions allow. Studlab sends it only to the relay address above.</p>
      </div></div>
      <div class="card"><div class="ch"><h3>4 · Check it works</h3></div><div class="pad stack g10">
        <form class="qform sm" id="chkf"><input id="chkq" placeholder="Universe ID, place ID or game link" value="${exp() ? esc(String(exp().universeId)) : ''}" aria-label="Experience to test with"><button class="btn sec sm" type="submit">Test</button></form>
        <div id="chkout"></div>
      </div></div>
    </div></div>
    <section><div class="sh"><div><h2>Open Cloud tools</h2></div></div><div class="feats">${[['datastores', 'Data & memory stores', 'Browse, edit, export and delete saved data; ordered stores, sorted maps and queues.'], ['servers', 'Servers & Luau', 'Publish messages to live servers, restart servers, and run Luau in your place.'], ['moderation', 'Bans', 'Ban and unban players, with alt-account detection, and read the ban log.'], ['assets', 'Assets & places', 'Upload assets, manage versions, download by ID, and publish places.'], ['console', 'API console', 'Every operation in Roblox\'s reference, by feature and domain, with forms, examples and curl export.']].map(([k, t, d]) => `<a class="feat" href="#${k}" data-go="${k}" data-q="">${App.icon(k)}<b>${t}</b><span>${d}</span></a>`).join('')}</div></section>`;
    Lookups.bindGo(root);
    $('copyrelay').addEventListener('click', () => UI.copy(window.RELAY_SRC || '', 'Relay code copied'));
    $('saverelay').addEventListener('click', async () => { try { await UI.save('worker.js', new Blob([window.RELAY_SRC || ''], { type: 'text/plain' })); toast('Saved worker.js', 'ok'); } catch (e) { toast(e.message, 'bad'); } });
    $('relayf').addEventListener('submit', async e => {
      e.preventDefault(); let v = $('relayq').value.trim(); if (/^[\w-]+(\.[\w-]+)+(\/|$)/.test(v)) v = 'https://' + v; try { v = new URL(v).origin; } catch (x) { } $('relayq').value = v;
      if (!/^https:\/\/[^\s/]+/.test(v)) { $('relayout').innerHTML = errBox('The relay address must start with https://'); return; }
      store.set('studlab-relay', v);
      await run(e.submitter, 'Testing…', async () => {
        let r; try { r = await fetch(v + '/health', { cache: 'no-store' }); } catch (x) { throw new Error(await diagnose(v)); }
        const d = await r.json().catch(() => ({}));
        if (!r.ok || !d.relay) throw new Error(d.message || `That address answered, but it isn't the Studlab relay (HTTP ${r.status}).`);
        $('relayout').innerHTML = `<p class="okmsg">✓ ${esc(d.message)}</p>${(d.version || 1) < 2 ? '<p class="note warnbox">This relay is an older version. Paste the relay code above into Cloudflare again and deploy, so badges and catalog data work too.</p>' : ''}`;
      }, $('relayout'));
    });
    root.querySelectorAll('input[name=kmode]').forEach(r => r.addEventListener('change', () => { const rel = root.querySelector('input[name=kmode]:checked').value === 'relay'; $('kbrowser').hidden = rel; $('krelay').hidden = !rel; }));
    $('keysave').addEventListener('click', () => {
      const rel = root.querySelector('input[name=kmode]:checked').value === 'relay';
      if (rel) { const t = $('tokq').value.trim(); if (!t && !cfg().token) { toast('Type the relay password.', 'bad'); return; } if (t) { store.set('studlab-relay-token', $('keyrem').checked ? t : ''); sessionSet('studlab-relay-token', t); } saveKey('', false); }
      else { const k = $('keyq').value.trim(); if (k) saveKey(k, $('keyrem').checked); else if (cfg().key) saveKey(cfg().key, $('keyrem').checked); else { toast('Paste your API key first.', 'bad'); return; } store.set('studlab-relay-token', ''); sessionSet('studlab-relay-token', ''); }
      $('keyq').value = ''; $('tokq').value = ''; toast('Saved', 'ok'); App.route('cloud');
    });
    $('keyforget').addEventListener('click', () => { saveKey('', false); store.set('studlab-relay-token', ''); sessionSet('studlab-relay-token', ''); toast('Key forgotten on this device', 'ok'); App.route('cloud'); });
    $('chkf').addEventListener('submit', async e => {
      e.preventDefault();
      await run(e.submitter, 'Testing…', async () => {
        if (!ready()) throw new Error('Save the relay address and your key first.');
        const x = await resolveExp($('chkq').value);
        const d = await v2(`/universes/${x.universeId}`, { scopes: ['universe:read (or any permission for this experience)'] });
        setExp({ ...x, name: d.displayName || x.name });
        $('chkout').innerHTML = `<p class="okmsg">✓ Connected. Roblox accepted the key for <b>${esc(d.displayName || x.name || x.universeId)}</b>.</p><dl class="kv"><dt>Universe</dt><dd>${esc(x.universeId)}</dd><dt>Visibility</dt><dd>${esc(d.visibility || '—')}</dd><dt>Owner</dt><dd>${esc(d.user || d.group || '—')}</dd><dt>Created</dt><dd>${esc(UI.date(d.createTime))}</dd></dl>`;
      }, $('chkout'));
    });
  }

  // =====================================================================
  // Data & memory stores
  // =====================================================================
  let dsTab = 'standard', dsSel = null, dsScope = 'global';
  function datastoresView(root) {
    frame(root, 'Data &amp; memory stores', 'Browse and edit what your experience has saved. Changes are live: players see them on their next read.', 'datastores',
      `${tabs('dstabs', [['standard', 'Data stores'], ['ordered', 'Ordered data stores'], ['sorted', 'Memory sorted maps'], ['queue', 'Memory queues']], dsTab)}<div id="dsbody" class="stack" style="gap:16px;margin-top:16px"></div>`,
      () => { $('dstabs').addEventListener('click', e => { const b = e.target.closest('[data-tab]'); if (b) { dsTab = b.dataset.tab; App.route('datastores'); } }); ({ standard: dsStandard, ordered: dsOrdered, sorted: msSorted, queue: msQueue })[dsTab]($('dsbody')); });
  }
  const parseVal = s => { const t = s.trim(); if (t === '') return ''; try { return JSON.parse(t); } catch (e) { return s; } };
  function dsStandard(el) {
    el.innerHTML = `<div class="cols">
      <div class="card"><div class="ch"><h3>Data stores</h3><button class="btn sec sm" id="dsload">Load</button></div><div class="pad"><ul class="rows" id="dslist"><li class="empty">Press Load to list this experience's data stores.</li></ul></div></div>
      <div class="stack"><div class="card"><div class="ch"><h3 id="dsname">${dsSel ? esc(dsSel) : 'Entries'}</h3><small>scope</small></div><div class="pad stack g10">
        <div class="row2 wrap"><input class="filter" id="dsstore" placeholder="Data store name" value="${esc(dsSel || '')}" aria-label="Data store name"><input class="filter" id="dsscope" placeholder="Scope" value="${esc(dsScope)}" aria-label="Scope"><input class="filter" id="dsprefix" placeholder="Key starts with (optional)" aria-label="Key prefix"><button class="btn sec sm" id="dslist2">List keys</button></div>
        <ul class="rows" id="dsentries"></ul><div class="btns"><button class="btn sec sm" id="dsexport">Export all to JSON</button></div><div id="dsexpout"></div>
      </div></div>
      <div class="card"><div class="ch"><h3>Entry</h3><small id="dsetag"></small></div><div class="pad stack g10">
        <div class="row2 wrap"><input class="filter" id="dskey" placeholder="Key" aria-label="Entry key"><button class="btn sec sm" id="dsget">Open</button></div>
        <label class="xl" for="dsval">Value (JSON)</label><textarea class="big mono" id="dsval" spellcheck="false" placeholder="{}"></textarea>
        <div class="two"><div class="f"><label class="xl" for="dsusers">User IDs (GDPR tags, comma-separated)</label><input class="field" id="dsusers" placeholder="123, 456"></div><div class="f"><label class="xl" for="dsattr">Attributes (JSON)</label><input class="field mono" id="dsattr" placeholder="{}"></div></div>
        <div class="btns"><button class="btn sm" id="dssave">Save entry</button><button class="btn sec sm" id="dsinc">Increment…</button><button class="btn sec sm" id="dsrev">Revisions</button><button class="btn sec sm danger" id="dsdel">Delete</button></div>
        <div id="dsout"></div></div></div></div></div>`;
    const ids = () => { const u = U().universeId, s = $('dsstore').value.trim(), sc = $('dsscope').value.trim() || 'global'; if (!s) throw new Error('Pick or type a data store name.'); dsSel = s; dsScope = sc; return { u, s: encodeURIComponent(s), sc: encodeURIComponent(sc) }; };
    const entryPath = () => { const { u, s, sc } = ids(); const k = $('dskey').value; if (!k) throw new Error('Type an entry key.'); return `/universes/${u}/data-stores/${s}/scopes/${sc}/entries/${encodeURIComponent(k)}`; };
    $('dsload').addEventListener('click', e => run(e.currentTarget, 'Loading…', async () => {
      const { items, more } = await pageAll(`/universes/${U().universeId}/data-stores`, 'dataStores', { scopes: ['universe-datastores.control:list'] }, 500);
      $('dslist').innerHTML = items.length ? items.map(d => `<li><button class="t" data-ds="${esc(d.id)}"><b>${esc(d.id)}</b><span>created ${esc(UI.date(d.createTime))}${d.state && d.state !== 'ACTIVE' ? ' · ' + esc(d.state) : ''}</span></button></li>`).join('') + (more ? '<li class="hint">Showing the first 500.</li>' : '') : '<li class="empty">No data stores yet.</li>';
      $('dslist').querySelectorAll('[data-ds]').forEach(b => b.addEventListener('click', () => { $('dsstore').value = b.dataset.ds; $('dsname').textContent = b.dataset.ds; $('dslist2').click(); }));
    }, $('dslist')));
    $('dslist2').addEventListener('click', e => run(e.currentTarget, 'Listing…', async () => {
      const { u, s, sc } = ids(); const pre = $('dsprefix').value.trim();
      const { items, more } = await pageAll(`/universes/${u}/data-stores/${s}/scopes/${sc}/entries`, 'dataStoreEntries', { query: pre ? { filter: `id.startsWith("${pre.replace(/"/g, '\\"')}")` } : {}, scopes: ['universe-datastores.objects:list'] }, 300);
      $('dsentries').innerHTML = items.length ? items.map(x => `<li><button class="t" data-k="${esc(x.id)}"><b class="mono">${esc(x.id)}</b></button></li>`).join('') + (more ? '<li class="hint">Showing the first 300 keys. Use a prefix to narrow it down.</li>' : '') : '<li class="empty">No keys found.</li>';
      $('dsentries').querySelectorAll('[data-k]').forEach(b => b.addEventListener('click', () => { $('dskey').value = b.dataset.k; $('dsget').click(); }));
    }, $('dsentries')));
    $('dsget').addEventListener('click', e => run(e.currentTarget, 'Opening…', async () => {
      const d = await v2(entryPath(), { scopes: ['universe-datastores.objects:read'] });
      $('dsval').value = typeof d.value === 'string' ? JSON.stringify(d.value) : JSON.stringify(d.value, null, 2);
      $('dsusers').value = (d.users || []).map(x => String(x).replace('users/', '')).join(', ');
      $('dsattr').value = d.attributes && Object.keys(d.attributes).length ? JSON.stringify(d.attributes) : '';
      $('dsetag').textContent = d.revisionId ? 'revision ' + d.revisionId : '';
      $('dsout').innerHTML = `<p class="hint">Last changed ${esc(ts(d.revisionCreateTime))}.</p>`; UI.fitAll();
    }, $('dsout')));
    $('dssave').addEventListener('click', async e => {
      let p; try { p = entryPath(); } catch (x) { toast(x.message, 'bad'); return; }
      if (!await UI.confirm('Save this entry?', `<p>This overwrites <b class="mono">${esc($('dskey').value)}</b> in <b>${esc(dsSel)}</b> (scope ${esc(dsScope)}) for the live experience.</p>`, 'Save', false)) return;
      run(e.target, 'Saving…', async () => {
        const users = $('dsusers').value.split(/[\s,]+/).filter(Boolean).map(x => 'users/' + x.replace(/^users\//, ''));
        const attr = $('dsattr').value.trim() ? JSON.parse($('dsattr').value) : undefined;
        const d = await v2(p, { m: 'PATCH', query: { allowMissing: true }, body: { value: parseVal($('dsval').value), users, attributes: attr }, scopes: ['universe-datastores.objects:update', 'universe-datastores.objects:create'] });
        $('dsetag').textContent = d.revisionId ? 'revision ' + d.revisionId : ''; $('dsout').innerHTML = '<p class="okmsg">✓ Saved.</p>';
      }, $('dsout'));
    });
    $('dsinc').addEventListener('click', async e => {
      let p; try { p = entryPath(); } catch (x) { toast(x.message, 'bad'); return; }
      const amt = prompt('Increment by (whole number, can be negative):', '1'); if (amt === null) return;
      if (!/^-?\d+$/.test(amt.trim())) { toast('That isn’t a whole number.', 'bad'); return; }
      run(e.target, 'Working…', async () => { const d = await v2(p + ':increment', { m: 'POST', body: { amount: +amt }, scopes: ['universe-datastores.objects:update', 'universe-datastores.objects:create'] }); $('dsval').value = JSON.stringify(d.value); $('dsout').innerHTML = `<p class="okmsg">✓ Now ${esc(String(d.value))}.</p>`; }, $('dsout'));
    });
    $('dsrev').addEventListener('click', e => run(e.currentTarget, 'Loading…', async () => {
      const { items } = await pageAll(entryPath() + ':listRevisions', 'dataStoreEntries', { scopes: ['universe-datastores.versions:list'] }, 100);
      $('dsout').innerHTML = items.length ? `<ul class="rows">${items.map(r => `<li><div class="t"><b class="mono">${esc(r.revisionId)}</b><span>${esc(ts(r.revisionCreateTime))}${r.state === 'DELETED' ? ' · deleted' : ''}</span></div><button class="btn sec sm" data-rev="${esc(r.revisionId)}">Open</button></li>`).join('')}</ul>` : '<p class="note">No revisions.</p>';
      $('dsout').querySelectorAll('[data-rev]').forEach(b => b.addEventListener('click', () => run(b, '…', async () => { const d = await v2(entryPath() + '@' + encodeURIComponent(b.dataset.rev), { scopes: ['universe-datastores.versions:read'] }); $('dsval').value = JSON.stringify(d.value, null, 2); toast('Loaded that revision into the editor. Press Save to restore it.', 'ok'); }, $('dsout'))));
    }, $('dsout')));
    $('dsdel').addEventListener('click', async e => {
      let p; try { p = entryPath(); } catch (x) { toast(x.message, 'bad'); return; }
      if (!await UI.confirm('Delete this entry?', `<p>Deletes <b class="mono">${esc($('dskey').value)}</b> from <b>${esc(dsSel)}</b>. Roblox keeps old revisions for 30 days, so it can be restored from Revisions during that time.</p>`, 'Delete')) return;
      run(e.target, 'Deleting…', async () => { await v2(p, { m: 'DELETE', scopes: ['universe-datastores.objects:delete'] }); $('dsval').value = ''; $('dsout').innerHTML = '<p class="okmsg">✓ Deleted.</p>'; }, $('dsout'));
    });
    let stop = false;
    $('dsexport').addEventListener('click', async e => {
      const b = e.currentTarget;
      if (b.dataset.running) { stop = true; return; }
      let base; try { const { u, s, sc } = ids(); base = `/universes/${u}/data-stores/${s}/scopes/${sc}/entries`; } catch (x) { toast(x.message, 'bad'); return; }
      stop = false; b.dataset.running = '1'; b.textContent = 'Stop';
      const out = {}; let n = 0;
      try {
        const { items } = await pageAll(base, 'dataStoreEntries', { scopes: ['universe-datastores.objects:list'] }, 5000, c => { $('dsexpout').innerHTML = `<p class="hint">Listing keys… ${c}</p>`; });
        for (const x of items) {
          if (stop) break;
          try { const d = await v2(`${base}/${encodeURIComponent(x.id)}`); out[x.id] = d.value; } catch (err) { out[x.id] = { __error: err.message }; if (err.status === 429) await UI.sleep(5000); }
          n++; $('dsexpout').innerHTML = `<p class="hint">Reading ${n} of ${items.length}…</p>`;
        }
        await UI.saveJson({ universe: U().universeId, dataStore: dsSel, scope: dsScope, exported: new Date().toISOString(), complete: !stop, entries: out }, `${dsSel}-${dsScope}`);
        $('dsexpout').innerHTML = `<p class="okmsg">✓ Exported ${n} entr${n === 1 ? 'y' : 'ies'}${stop ? ' (stopped early)' : ''}.</p>`;
      } catch (err) { $('dsexpout').innerHTML = errBox(err); }
      finally { delete b.dataset.running; b.textContent = 'Export all to JSON'; }
    });
  }
  function dsOrdered(el) {
    el.innerHTML = `<div class="card"><div class="ch"><h3>Ordered data store</h3><small>leaderboards and rankings</small></div><div class="pad stack g12">
      <div class="row2 wrap"><input class="filter" id="odname" placeholder="Ordered data store name" aria-label="Ordered data store name"><input class="filter" id="odscope" placeholder="Scope" value="global" aria-label="Scope"><select id="odorder" aria-label="Order"><option value="value desc">Highest first</option><option value="">Lowest first</option></select><button class="btn sec sm" id="odlist">List</button></div>
      <div class="row2 wrap"><input class="filter" id="odkey" placeholder="Key" aria-label="Key"><input class="filter" id="odval" placeholder="Value (whole number)" inputmode="numeric" aria-label="Value"><button class="btn sm" id="odset">Set</button><button class="btn sec sm" id="odinc">Add to it</button><button class="btn sec sm danger" id="oddel">Delete</button></div>
      <div id="odout"></div></div></div>`;
    const base = () => { const n = $('odname').value.trim(); if (!n) throw new Error('Type the ordered data store name.'); return `/universes/${U().universeId}/ordered-data-stores/${encodeURIComponent(n)}/scopes/${encodeURIComponent($('odscope').value.trim() || 'global')}/entries`; };
    const key = () => { const k = $('odkey').value.trim(); if (!k) throw new Error('Type a key.'); return encodeURIComponent(k); };
    const val = () => { const v = $('odval').value.trim(); if (!/^-?\d+$/.test(v)) throw new Error('Values must be whole numbers.'); return +v; };
    $('odlist').addEventListener('click', e => run(e.currentTarget, 'Listing…', async () => {
      const { items } = await pageAll(base(), 'orderedDataStoreEntries', { query: { orderBy: $('odorder').value || undefined }, scopes: ['universe.ordered-data-store.scope.entry:read'] }, 200);
      $('odout').innerHTML = items.length ? `<table class="tbl"><thead><tr><th>#</th><th>Key</th><th>Value</th></tr></thead><tbody>${items.map((x, i) => `<tr><td>${i + 1}</td><td class="mono"><button class="linkish" data-k="${esc(x.id)}" data-v="${esc(String(x.value))}">${esc(x.id)}</button></td><td>${num(+x.value)}</td></tr>`).join('')}</tbody></table>` : '<p class="note">No entries.</p>';
      $('odout').querySelectorAll('[data-k]').forEach(b => b.addEventListener('click', () => { $('odkey').value = b.dataset.k; $('odval').value = b.dataset.v; }));
    }, $('odout')));
    $('odset').addEventListener('click', e => { let p, v; try { p = base() + '/' + key(); v = val(); } catch (x) { toast(x.message, 'bad'); return; } run(e.target, 'Saving…', async () => { await v2(p, { m: 'PATCH', query: { allowMissing: true }, body: { value: v }, scopes: ['universe.ordered-data-store.scope.entry:write'] }); toast('Saved', 'ok'); $('odlist').click(); }, $('odout')); });
    $('odinc').addEventListener('click', e => { let p, v; try { p = base() + '/' + key() + ':increment'; v = val(); } catch (x) { toast(x.message, 'bad'); return; } run(e.target, 'Working…', async () => { const d = await v2(p, { m: 'POST', body: { amount: v }, scopes: ['universe.ordered-data-store.scope.entry:write'] }); toast(`Now ${d.value}`, 'ok'); $('odlist').click(); }, $('odout')); });
    $('oddel').addEventListener('click', async e => { let p; try { p = base() + '/' + key(); } catch (x) { toast(x.message, 'bad'); return; } if (!await UI.confirm('Delete this entry?', `<p>Removes <b class="mono">${esc($('odkey').value)}</b>. Ordered data stores keep no history, so this can't be undone.</p>`, 'Delete')) return; run(e.target, 'Deleting…', async () => { await v2(p, { m: 'DELETE', scopes: ['universe.ordered-data-store.scope.entry:write'] }); toast('Deleted', 'ok'); $('odlist').click(); }, $('odout')); });
  }
  function msSorted(el) {
    el.innerHTML = `<div class="card"><div class="ch"><h3>Memory store sorted map</h3><small>short-lived shared data</small></div><div class="pad stack g12">
      <div class="row2 wrap"><input class="filter" id="smname" placeholder="Sorted map name" aria-label="Sorted map name"><select id="smorder" aria-label="Order"><option value="">Ascending</option><option value="desc">Descending</option></select><button class="btn sec sm" id="smlist">List items</button><button class="btn sec sm danger" id="smflush">Flush memory store…</button></div>
      <div class="two"><div class="f"><label class="xl" for="smkey">Item key</label><input class="field" id="smkey"></div><div class="f"><label class="xl" for="smttl">Expires after (seconds, up to 3888000)</label><input class="field" id="smttl" value="3600" inputmode="numeric"></div></div>
      <div class="f"><label class="xl" for="smval">Value (JSON)</label><textarea class="big mono" id="smval" spellcheck="false"></textarea></div>
      <div class="f"><label class="xl" for="smsort">Sort key (optional: a number, or text)</label><input class="field" id="smsort"></div>
      <div class="btns"><button class="btn sm" id="smset">Save item</button><button class="btn sec sm danger" id="smdel">Delete item</button></div>
      <div id="smout"></div></div></div>`;
    const base = () => { const n = $('smname').value.trim(); if (!n) throw new Error('Type the sorted map name.'); return `/universes/${U().universeId}/memory-store/sorted-maps/${encodeURIComponent(n)}/items`; };
    $('smlist').addEventListener('click', e => run(e.currentTarget, 'Listing…', async () => {
      const { items } = await pageAll(base(), 'memoryStoreSortedMapItems', { query: { orderBy: $('smorder').value || undefined }, scopes: ['memory-store.sorted-map:read'] }, 200);
      $('smout').innerHTML = items.length ? `<table class="tbl"><thead><tr><th>Key</th><th>Value</th><th>Sort key</th><th>Expires</th></tr></thead><tbody>${items.map(x => `<tr><td class="mono"><button class="linkish" data-i='${esc(JSON.stringify(x))}'>${esc(x.id)}</button></td><td class="mono">${esc(JSON.stringify(x.value)).slice(0, 160)}</td><td>${esc(x.numericSortKey ?? x.stringSortKey ?? '')}</td><td>${esc(ts(x.expireTime))}</td></tr>`).join('')}</tbody></table>` : '<p class="note">The map is empty.</p>';
      $('smout').querySelectorAll('[data-i]').forEach(b => b.addEventListener('click', () => { const x = JSON.parse(b.dataset.i); $('smkey').value = x.id; $('smval').value = JSON.stringify(x.value, null, 2); $('smsort').value = x.numericSortKey ?? x.stringSortKey ?? ''; UI.fitAll(); }));
    }, $('smout')));
    $('smset').addEventListener('click', e => {
      let p; try { p = base() + '/' + encodeURIComponent($('smkey').value.trim() || (() => { throw new Error('Type an item key.'); })()); } catch (x) { toast(x.message, 'bad'); return; }
      const sk = $('smsort').value.trim(), body = { value: parseVal($('smval').value), ttl: (parseInt($('smttl').value, 10) || 3600) + 's' };
      if (sk) /^-?\d+(\.\d+)?$/.test(sk) ? body.numericSortKey = +sk : body.stringSortKey = sk;
      run(e.target, 'Saving…', async () => { await v2(p, { m: 'PATCH', query: { allowMissing: true }, body, scopes: ['memory-store.sorted-map:write'] }); toast('Saved', 'ok'); $('smlist').click(); }, $('smout'));
    });
    $('smdel').addEventListener('click', async e => { let p; try { p = base() + '/' + encodeURIComponent($('smkey').value.trim()); } catch (x) { toast(x.message, 'bad'); return; } if (!$('smkey').value.trim()) { toast('Type an item key.', 'bad'); return; } if (!await UI.confirm('Delete this item?', `<p>Removes <b class="mono">${esc($('smkey').value)}</b> from the sorted map right away.</p>`, 'Delete')) return; run(e.target, 'Deleting…', async () => { await v2(p, { m: 'DELETE', scopes: ['memory-store.sorted-map:write'] }); toast('Deleted', 'ok'); $('smlist').click(); }, $('smout')); });
    $('smflush').addEventListener('click', flushMemory);
  }
  async function flushMemory(e) {
    if (!await UI.confirm('Flush the whole memory store?', '<p>This deletes <b>every</b> sorted map and queue item in this experience\'s memory store. Live servers lose that data immediately. It can\'t be undone.</p><p class="hint">Only data in the live game is flushed.</p>', 'Flush everything')) return;
    run(e.target, 'Flushing…', async () => { const d = await v2(`/universes/${U().universeId}/memory-store:flush`, { m: 'POST', query: { scope: 'LIVE' }, scopes: ['memory-store:flush'] }); toast('Flush started' + (d.path ? ': ' + d.path.split('/').pop() : ''), 'ok'); });
  }
  function msQueue(el) {
    el.innerHTML = `<div class="card"><div class="ch"><h3>Memory store queue</h3></div><div class="pad stack g12">
      <div class="row2 wrap"><input class="filter" id="mqname" placeholder="Queue name" aria-label="Queue name"></div>
      <div class="f"><label class="xl" for="mqdata">Add an item: data (JSON)</label><textarea class="big mono" id="mqdata" spellcheck="false"></textarea></div>
      <div class="row2 wrap"><input class="filter" id="mqprio" placeholder="Priority (number)" inputmode="numeric" aria-label="Priority"><input class="filter" id="mqttl" placeholder="Expires after (seconds)" value="3600" inputmode="numeric" aria-label="Time to live in seconds"><button class="btn sm" id="mqadd">Add to queue</button></div>
      <div class="row2 wrap"><input class="filter" id="mqcount" value="10" inputmode="numeric" aria-label="How many items to read"><input class="filter" id="mqinv" value="30" inputmode="numeric" aria-label="Invisibility window in seconds"><button class="btn sec sm" id="mqread">Read items</button><span class="hint">Read items are hidden from game servers for the invisibility window; discard them to remove them for good.</span></div>
      <div id="mqout"></div></div></div>`;
    const base = () => { const n = $('mqname').value.trim(); if (!n) throw new Error('Type the queue name.'); return `/universes/${U().universeId}/memory-store/queues/${encodeURIComponent(n)}/items`; };
    $('mqadd').addEventListener('click', e => { let p; try { p = base(); } catch (x) { toast(x.message, 'bad'); return; } run(e.target, 'Adding…', async () => { await v2(p, { m: 'POST', body: { data: parseVal($('mqdata').value), priority: +$('mqprio').value || 0, ttl: (parseInt($('mqttl').value, 10) || 3600) + 's' }, scopes: ['memory-store.queue:add'] }); toast('Added', 'ok'); }, $('mqout')); });
    $('mqread').addEventListener('click', e => { let p; try { p = base(); } catch (x) { toast(x.message, 'bad'); return; } run(e.target, 'Reading…', async () => {
      const d = await v2(p + ':read', { query: { count: Math.min(200, +$('mqcount').value || 1), invisibilityWindow: (+$('mqinv').value || 30) + 's' }, scopes: ['memory-store.queue:dequeue'] });
      const items = d.data || [];
      $('mqout').innerHTML = items.length ? `${jsonPre(items)}<div class="btns"><button class="btn sec sm danger" id="mqdisc">Discard these ${items.length}</button></div>` : '<p class="note">The queue is empty (or every item is currently hidden by an earlier read).</p>';
      if (items.length) $('mqdisc').addEventListener('click', ev => run(ev.target, 'Discarding…', async () => { await v2(p + ':discard', { m: 'POST', body: { readId: d.readId }, scopes: ['memory-store.queue:discard'] }); $('mqout').innerHTML = '<p class="okmsg">✓ Discarded.</p>'; }, $('mqout')));
    }, $('mqout')); });
  }

  // =====================================================================
  // Servers, messaging & Luau
  // =====================================================================
  const runs = [];
  function serversView(root) {
    const e = exp();
    frame(root, 'Servers &amp; Luau', 'Talk to your live servers: send MessagingService messages, restart servers, and run Luau scripts in your place on Roblox’s servers.', 'servers', `<div class="grid2"><div class="stack">
      <div class="card"><div class="ch"><h3>Publish a message</h3><small>MessagingService</small></div><div class="pad stack g10">
        <div class="f"><label class="xl" for="mtopic">Topic</label><input class="field" id="mtopic" placeholder="Announcements"></div>
        <div class="f"><label class="xl" for="mmsg">Message (up to 1 KB)</label><textarea class="big" id="mmsg" placeholder="Hello, every server!"></textarea></div>
        <div class="btns"><button class="btn sm" id="msend">Publish</button></div><div id="mout"></div>
        <p class="hint">In your game: <span class="mono">MessagingService:SubscribeAsync("Announcements", function(m) print(m.Data) end)</span></p></div></div>
      <div class="card"><div class="ch"><h3>Restart servers</h3></div><div class="pad stack g10">
        <div class="f"><label class="xl" for="rplaces">Only these place IDs (optional, comma-separated)</label><input class="field" id="rplaces" placeholder="All places"></div>
        <div class="checks one"><label><input type="checkbox" id="rall"> Also close servers running the current version</label><label><input type="checkbox" id="rbleed"> Let players leave gradually instead of all at once</label></div>
        <div class="f" id="rbleedrow" hidden><label class="xl" for="rmins">Over how many minutes</label><input class="field" id="rmins" value="10" inputmode="numeric"></div>
        <div class="btns"><button class="btn sm danger" id="rgo">Restart servers…</button></div><div id="rout"></div></div></div>
    </div><div class="stack">
      <div class="card"><div class="ch"><h3>Run Luau</h3><small>Luau execution</small></div><div class="pad stack g10">
        <div class="two"><div class="f"><label class="xl" for="lplace">Place ID</label><input class="field" id="lplace" value="${e ? esc(e.placeId || '') : ''}"></div><div class="f"><label class="xl" for="lver">Version (blank = latest)</label><input class="field" id="lver" inputmode="numeric"></div></div>
        <div class="f"><label class="xl" for="lsrc">Script</label><textarea class="big mono code-in" id="lsrc" spellcheck="false">-- Runs on a fresh server with your place loaded. return values come back as results.
local count = 0
for _, d in workspace:GetDescendants() do
  if d:IsA("BasePart") then count += 1 end
end
print("Parts in workspace:", count)
return count</textarea></div>
        <div class="row2 wrap"><label class="xl" for="ltime">Timeout (seconds)</label><input class="filter" id="ltime" value="60" inputmode="numeric" aria-label="Timeout in seconds"><button class="btn sm" id="lrun">Run</button></div>
        <div id="lout"></div>
        <p class="hint">The script runs in a temporary copy of the place: changes aren't saved and no players join. Data stores and HTTP calls are real, so be careful with scripts that write data.</p></div></div>
      ${runs.length ? `<div class="card"><div class="ch"><h3>Earlier runs</h3></div><div class="pad"><ul class="rows">${runs.map(r => `<li><div class="t"><b>${esc(r.state)}</b><span>${esc(ts(r.at))}</span></div><div class="n">${esc(r.summary)}</div></li>`).join('')}</ul></div></div>` : ''}
    </div></div>`, () => {
      $('rbleed').addEventListener('change', e => { $('rbleedrow').hidden = !e.target.checked; });
      $('msend').addEventListener('click', ev => run(ev.target, 'Publishing…', async () => {
        const topic = $('mtopic').value.trim(); if (!topic) throw new Error('Type a topic.');
        await v2(`/universes/${U().universeId}:publishMessage`, { m: 'POST', body: { topic, message: $('mmsg').value }, scopes: ['universe-messaging-service:publish'] });
        $('mout').innerHTML = '<p class="okmsg">✓ Sent to every live server subscribed to that topic.</p>';
      }, $('mout')));
      $('rgo').addEventListener('click', async ev => {
        const places = $('rplaces').value.split(/[\s,]+/).filter(Boolean);
        if (places.some(p => !/^\d+$/.test(p))) { toast('Place IDs must be numbers.', 'bad'); return; }
        const bleed = $('rbleed').checked, mins = +$('rmins').value || 10;
        if (!await UI.confirm('Restart servers?', `<p>Every ${places.length ? 'server of place ' + esc(places.join(', ')) : 'server'} in <b>${esc(U().name || U().universeId)}</b> ${$('rall').checked ? '' : 'running an outdated version '}will shut down${bleed ? ` over ${mins} minutes` : ' now'}, and players will be moved or disconnected.</p>`, 'Restart')) return;
        run(ev.target, 'Restarting…', async () => {
          await v2(`/universes/${U().universeId}:restartServers`, { m: 'POST', body: { placeIds: places.length ? places.map(Number) : undefined, closeAllVersions: $('rall').checked, bleedOffServers: bleed, bleedOffDurationMinutes: bleed ? mins : undefined }, scopes: ['universe:write'] });
          $('rout').innerHTML = '<p class="okmsg">✓ Restart requested.</p>';
        }, $('rout'));
      });
      $('lsrc').addEventListener('keydown', e => { if (e.key === 'Tab' && !e.shiftKey) { e.preventDefault(); const t = e.target, s = t.selectionStart; t.setRangeText('  ', s, t.selectionEnd, 'end'); } });
      $('lrun').addEventListener('click', ev => run(ev.target, 'Running…', async () => {
        const place = $('lplace').value.trim(); if (!/^\d+$/.test(place)) throw new Error('Type the place ID to run in.');
        const ver = $('lver').value.trim();
        const path = `/universes/${U().universeId}/places/${place}${ver ? '/versions/' + ver : ''}/luau-execution-session-tasks`;
        let task = await v2(path, { m: 'POST', body: { script: $('lsrc').value, timeout: (Math.min(300, +$('ltime').value || 60)) + 's' }, scopes: ['universe.place.luau-execution-session:write'] });
        const show = (msg) => { $('lout').innerHTML = `<p class="hint">${esc(msg)}</p>`; };
        const t0 = Date.now();
        while (!/COMPLETE|FAILED|CANCELLED/.test(task.state || '')) {
          show(`${task.state || 'QUEUED'} · ${Math.round((Date.now() - t0) / 1000)} s`);
          await UI.sleep(2000);
          task = await v2('/' + task.path, { scopes: ['universe.place.luau-execution-session:read'] });
          if (Date.now() - t0 > 330000) throw new Error('Still running after 5½ minutes; stopped waiting. Check the console later with this task path: ' + task.path);
        }
        let logs = [];
        try { const l = await v2('/' + task.path + '/logs', { query: { view: 'FLAT' } }); logs = (l.luauExecutionSessionTaskLogs || []).flatMap(x => x.messages || (x.structuredMessages || []).map(m => m.message)); } catch (e) { }
        const results = task.output && task.output.results;
        $('lout').innerHTML = `<p class="${task.state === 'COMPLETE' ? 'okmsg' : 'err'}">${task.state === 'COMPLETE' ? '✓ Finished' : esc(task.state)} in ${Math.round((Date.now() - t0) / 1000)} s</p>
          ${task.error ? `<div class="err">${esc(task.error.message || JSON.stringify(task.error))}</div>` : ''}
          ${results ? `<label class="xl">Returned</label>${jsonPre(results)}` : ''}
          <label class="xl">Output</label><pre class="code">${esc(logs.join('\n') || '(nothing printed)')}</pre>`;
        runs.unshift({ at: Date.now(), state: task.state, summary: results ? JSON.stringify(results).slice(0, 60) : (task.error ? 'error' : '') }); runs.splice(8);
      }, $('lout')));
    });
  }

  // =====================================================================
  // Bans (user restrictions)
  // =====================================================================
  const DUR = [['', 'Permanent'], ['3600', '1 hour'], ['86400', '1 day'], ['259200', '3 days'], ['604800', '7 days'], ['2592000', '30 days'], ['custom', 'Custom…']];
  const fmtDur = d => { if (!d) return 'permanent'; const s = parseFloat(d), pl = (n, u) => `${n} ${u}${n === 1 ? '' : 's'}`; if (s % 86400 === 0) return pl(s / 86400, 'day'); if (s % 3600 === 0) return pl(s / 3600, 'hour'); return pl(s, 'second'); };
  function moderationView(root) {
    frame(root, 'Bans', 'Ban and unban players across your experience with Roblox’s ban API. Bans can include alt accounts, and players see the reason you give.', 'moderation', `<div class="grid2"><div class="stack">
      <div class="card"><div class="ch"><h3>Ban a player</h3></div><div class="pad stack g10">
        <div class="f"><label class="xl" for="buser">Player</label><input class="field" id="buser" placeholder="Username, user ID or profile link"></div>
        <div class="two"><div class="f"><label class="xl" for="bdur">Length</label><select id="bdur">${DUR.map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select></div><div class="f" id="bcustrow" hidden><label class="xl" for="bcust">Seconds</label><input class="field" id="bcust" inputmode="numeric"></div></div>
        <div class="f"><label class="xl" for="bshow">Reason shown to the player (up to 400 characters)</label><textarea class="big" id="bshow" maxlength="400"></textarea></div>
        <div class="f"><label class="xl" for="bpriv">Private note (only you and your team see it)</label><textarea class="big" id="bpriv" maxlength="1000"></textarea></div>
        <div class="checks one"><label><input type="checkbox" id="balts" checked> Also ban their alt accounts</label></div>
        <div class="f"><label class="xl" for="bplace">Only in this place (optional)</label><input class="field" id="bplace" placeholder="Whole experience"></div>
        <div class="btns"><button class="btn sm danger" id="bgo">Ban…</button><button class="btn sec sm" id="bcheck">Check status</button></div><div id="bout"></div></div></div>
    </div><div class="stack">
      <div class="card"><div class="ch"><h3>Banned players</h3><button class="btn sec sm" id="blist">Load</button></div><div class="pad"><ul class="rows" id="bans"><li class="empty">Press Load to see current bans.</li></ul></div></div>
      <div class="card"><div class="ch"><h3>Ban log</h3><button class="btn sec sm" id="blogs">Load</button></div><div class="pad"><div id="blogout"></div></div></div>
    </div></div>`, () => {
      $('bdur').addEventListener('change', e => { $('bcustrow').hidden = e.target.value !== 'custom'; });
      const userId = async () => { const q = $('buser').value.trim(); if (!q) throw new Error('Type a username or user ID.'); const r = await API.findUser(q); if (r.id) return String(r.id); throw new Error(`No exact user named “${q}”. Try their user ID.`); };
      const rpath = (uid) => { const pl = $('bplace').value.trim(); return `/universes/${U().universeId}${pl ? '/places/' + pl : ''}/user-restrictions/${uid}`; };
      $('bgo').addEventListener('click', async ev => {
        let uid; try { uid = await userId(); } catch (x) { $('bout').innerHTML = errBox(x); return; }
        const dv = $('bdur').value, secs = dv === 'custom' ? parseInt($('bcust').value, 10) : dv ? +dv : 0;
        if (dv === 'custom' && !(secs > 0)) { toast('Type the ban length in seconds.', 'bad'); return; }
        if (!await UI.confirm('Ban this player?', `<p>User <b>${esc(uid)}</b> will be removed from ${$('bplace').value.trim() ? 'place ' + esc($('bplace').value.trim()) : '<b>' + esc(U().name || 'this experience') + '</b>'} and blocked from joining ${secs ? 'for ' + esc(fmtDur(secs + 's')) : '<b>permanently</b>'}${$('balts').checked ? ', along with their alt accounts' : ''}.</p>`, 'Ban')) return;
        run(ev.target, 'Banning…', async () => {
          const g = { active: true, privateReason: $('bpriv').value, displayReason: $('bshow').value, excludeAltAccounts: !$('balts').checked };
          if (secs) g.duration = secs + 's';
          await v2(rpath(uid), { m: 'PATCH', query: { updateMask: 'gameJoinRestriction' }, body: { gameJoinRestriction: g }, scopes: ['universe.user-restriction:write'] });
          $('bout').innerHTML = `<p class="okmsg">✓ User ${esc(uid)} is banned.</p>`;
        }, $('bout'));
      });
      $('bcheck').addEventListener('click', ev => run(ev.target, 'Checking…', async () => {
        const uid = await userId(); const d = await v2(rpath(uid), { scopes: ['universe.user-restriction:read'] }); const g = d.gameJoinRestriction || {};
        $('bout').innerHTML = g.active ? `<p><b>Banned</b> since ${esc(ts(g.startTime))}, ${esc(fmtDur(g.duration))}.</p><dl class="kv"><dt>Shown reason</dt><dd>${esc(g.displayReason || '—')}</dd><dt>Private note</dt><dd>${esc(g.privateReason || '—')}</dd><dt>Alts included</dt><dd>${g.excludeAltAccounts ? 'no' : 'yes'}</dd></dl><div class="btns"><button class="btn sec sm" id="bun1">Unban</button></div>` : `<p class="okmsg">User ${esc(uid)} isn't banned.</p>`;
        if (g.active) $('bun1').addEventListener('click', e2 => unban(e2.target, uid, $('bplace').value.trim()));
      }, $('bout')));
      async function unban(btn, uid, place) {
        if (!await UI.confirm('Unban this player?', `<p>User <b>${esc(uid)}</b> will be able to join again.</p>`, 'Unban', false)) return;
        run(btn, 'Unbanning…', async () => { await v2(`/universes/${U().universeId}${place ? '/places/' + place : ''}/user-restrictions/${uid}`, { m: 'PATCH', query: { updateMask: 'gameJoinRestriction' }, body: { gameJoinRestriction: { active: false } }, scopes: ['universe.user-restriction:write'] }); toast(`User ${uid} unbanned`, 'ok'); const li = btn.closest('li'); if (li) li.remove(); else $('bout').innerHTML = '<p class="okmsg">✓ Unbanned.</p>'; });
      }
      $('blist').addEventListener('click', ev => run(ev.target, 'Loading…', async () => {
        const { items, more } = await pageAll(`/universes/${U().universeId}/user-restrictions`, 'userRestrictions', { scopes: ['universe.user-restriction:read'] }, 500);
        const act = items.filter(x => x.gameJoinRestriction && x.gameJoinRestriction.active);
        $('bans').innerHTML = act.length ? act.map(x => { const uid = String(x.user || x.path).split('/').pop(), g = x.gameJoinRestriction; return `<li><div class="ic round" data-av="${esc(uid)}"></div><div class="t"><b><a href="?q=${uid}#profile" data-go="profile" data-q="${uid}">${esc(uid)}</a></b><span>${esc(fmtDur(g.duration))} · since ${esc(UI.date(g.startTime))}${g.displayReason ? ' · “' + esc(g.displayReason) + '”' : ''}</span></div><button class="btn sec sm" data-unban="${esc(uid)}">Unban</button></li>`; }).join('') + (more ? '<li class="hint">Showing the first 500.</li>' : '') : '<li class="empty">Nobody is banned.</li>';
        Lookups.bindGo($('bans'));
        $('bans').querySelectorAll('[data-unban]').forEach(b => b.addEventListener('click', () => unban(b, b.dataset.unban, '')));
        const ids = act.map(x => String(x.user || x.path).split('/').pop()).slice(0, 100);
        if (ids.length) API.thumbs('headshot', ids, '48x48').then(map => { for (const id of ids) { const el = $('bans').querySelector(`[data-av="${id}"]`); if (el && map[id]) el.innerHTML = UI.img(map[id], ''); } }).catch(() => { });
      }, $('bans')));
      $('blogs').addEventListener('click', ev => run(ev.target, 'Loading…', async () => {
        const { items } = await pageAll(`/universes/${U().universeId}/user-restrictions:listLogs`, 'logs', { scopes: ['universe.user-restriction:read'] }, 200);
        $('blogout').innerHTML = items.length ? `<table class="tbl"><thead><tr><th>When</th><th>User</th><th>Action</th><th>By</th></tr></thead><tbody>${items.map(l => `<tr><td>${esc(ts(l.createTime))}</td><td class="mono">${esc(String(l.user || '').split('/').pop())}</td><td>${l.active ? 'Ban' : 'Unban'}${l.duration ? ' · ' + esc(fmtDur(l.duration)) : ''}${l.displayReason ? `<br><small>${esc(l.displayReason)}</small>` : ''}</td><td class="mono">${esc(String(l.moderator && (l.moderator.robloxUser || l.moderator.gameServerScript !== undefined && 'game server') || '').split('/').pop())}</td></tr>`).join('')}</tbody></table>` : '<p class="note">No ban changes logged.</p>';
      }, $('blogout')));
    });
  }

  // =====================================================================
  // Assets & places
  // =====================================================================
  const UPLOAD_TYPES = [['Model', '.rbxm,.rbxmx,.fbx,.gltf,.glb'], ['Decal', '.png,.jpg,.jpeg,.bmp,.tga'], ['Image', '.png,.jpg,.jpeg,.bmp,.tga'], ['Audio', '.mp3,.ogg,.wav,.flac'], ['Animation', '.rbxm,.rbxmx'], ['Video', '.mp4,.mov']];
  const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', bmp: 'image/bmp', tga: 'image/tga', mp3: 'audio/mpeg', ogg: 'audio/ogg', wav: 'audio/wav', flac: 'audio/flac', fbx: 'model/fbx', glb: 'model/gltf-binary', gltf: 'model/gltf+json', rbxm: 'model/x-rbxm', rbxmx: 'model/x-rbxm', mp4: 'video/mp4', mov: 'video/mov' };
  async function waitOperation(path, show) {
    const t0 = Date.now(); let op = { path, done: false };
    while (!op.done) {
      await UI.sleep(1500);
      op = (await call({ path: '/assets/v1/' + path.replace(/^\/?(assets\/v1\/)?/, ''), scopes: ['asset:read'] })).data || {};
      show && show(Math.round((Date.now() - t0) / 1000));
      if (Date.now() - t0 > 120000) throw new Error('Roblox is still processing the upload. Check the asset later; operation: ' + path);
    }
    if (op.error) throw new Error(op.error.message || 'Roblox rejected the upload.');
    return op.response || {};
  }
  function assetsView(root) {
    const e = exp();
    frame(root, 'Assets &amp; places', 'Upload new assets, look after their versions, download any asset your key can access, and publish place files.', 'assets', `<div class="grid2"><div class="stack">
      <div class="card"><div class="ch"><h3>Upload an asset</h3></div><div class="pad stack g10">
        <div class="two"><div class="f"><label class="xl" for="utype">Type</label><select id="utype">${UPLOAD_TYPES.map(([t]) => `<option>${t}</option>`).join('')}</select></div><div class="f"><label class="xl" for="ufile">File</label><input class="field" type="file" id="ufile" accept="${UPLOAD_TYPES[0][1]}"></div></div>
        <div class="f"><label class="xl" for="uname">Name</label><input class="field" id="uname" maxlength="50"></div>
        <div class="f"><label class="xl" for="udesc">Description</label><textarea class="big" id="udesc" maxlength="1000"></textarea></div>
        <div class="two"><div class="f"><label class="xl" for="uowner">Owner</label><select id="uowner"><option value="user">My account (user ID)</option><option value="group">A community (group ID)</option></select></div><div class="f"><label class="xl" for="uoid">ID</label><input class="field" id="uoid" inputmode="numeric" value="${esc(store.get('studlab-oc-owner', ''))}"></div></div>
        <div class="btns"><button class="btn sm" id="ugo">Upload</button></div><div id="uout"></div>
        <p class="hint">Needs the asset:read and asset:write permissions. Uploads go through Roblox moderation like any other.</p></div></div>
      <div class="card"><div class="ch"><h3>Publish a place</h3></div><div class="pad stack g10">
        <div class="two"><div class="f"><label class="xl" for="pplace">Place ID</label><input class="field" id="pplace" value="${e ? esc(e.placeId || '') : ''}" inputmode="numeric"></div><div class="f"><label class="xl" for="pfile">Place file</label><input class="field" type="file" id="pfile" accept=".rbxl,.rbxlx"></div></div>
        <div class="checks one" role="radiogroup" aria-label="Publish or save"><label><input type="radio" name="ptype" value="Saved" checked> Save only (players keep the current version)</label><label><input type="radio" name="ptype" value="Published"> Publish (new servers use this version)</label></div>
        <div class="btns"><button class="btn sm" id="pgo">Upload place</button><button class="btn sec sm" id="phist">Version history</button></div><div id="pout"></div></div></div>
    </div><div class="stack">
      <div class="card"><div class="ch"><h3>An asset</h3></div><div class="pad stack g10">
        <form class="qform sm" id="af"><input id="aq" placeholder="Asset ID" inputmode="numeric" aria-label="Asset ID"><button class="btn sec sm" type="submit">Look up</button></form>
        <div id="aout"></div></div></div>
    </div></div>`, () => {
      $('utype').addEventListener('change', ev => { $('ufile').accept = UPLOAD_TYPES.find(x => x[0] === ev.target.value)[1]; });
      $('ufile').addEventListener('change', () => { const f = $('ufile').files[0]; if (f && !$('uname').value) $('uname').value = f.name.replace(/\.[^.]+$/, '').slice(0, 50); });
      $('ugo').addEventListener('click', ev => run(ev.target, 'Uploading…', async () => {
        const f = $('ufile').files[0]; if (!f) throw new Error('Choose a file.');
        const oid = $('uoid').value.trim(); if (!/^\d+$/.test(oid)) throw new Error('Type the owner’s user or group ID.');
        store.set('studlab-oc-owner', oid);
        const ext = (f.name.split('.').pop() || '').toLowerCase();
        const req = { assetType: $('utype').value, displayName: $('uname').value.trim() || f.name, description: $('udesc').value, creationContext: { creator: $('uowner').value === 'group' ? { groupId: oid } : { userId: oid } } };
        const fd = new FormData(); fd.append('request', JSON.stringify(req)); fd.append('fileContent', new Blob([f], { type: MIME[ext] || f.type || 'application/octet-stream' }), f.name);
        const r = await call({ m: 'POST', path: '/assets/v1/assets', body: fd, scopes: ['asset:write'] });
        const op = r.data || {};
        const res = op.done ? op.response || {} : await waitOperation(op.path || op.operationId, s => { $('uout').innerHTML = `<p class="hint">Roblox is processing the file… ${s} s</p>`; });
        const id = res.assetId;
        $('uout').innerHTML = `<p class="okmsg">✓ Uploaded${id ? ` as asset <b>${esc(id)}</b>` : ''}.</p>${id ? `<div class="btns"><button class="btn sec sm" id="ucopy">Copy rbxassetid://${esc(id)}</button><a class="btn sec sm" href="https://create.roblox.com/store/asset/${esc(id)}" target="_blank" rel="noopener">Open on Roblox</a></div>` : ''}${res.moderationResult ? `<p class="hint">Moderation: ${esc(res.moderationResult.moderationState || '')}</p>` : ''}`;
        if (id) $('ucopy').addEventListener('click', () => UI.copy('rbxassetid://' + id));
      }, $('uout')));
      $('pgo').addEventListener('click', async ev => {
        const f = $('pfile').files[0], place = $('pplace').value.trim(), type = root.querySelector('input[name=ptype]:checked').value;
        if (!f || !/^\d+$/.test(place)) { toast('Choose a place file and type the place ID.', 'bad'); return; }
        if (type === 'Published' && !await UI.confirm('Publish this place?', `<p><b>${esc(f.name)}</b> becomes the live version of place ${esc(place)}. New servers will run it right away.</p>`, 'Publish')) return;
        run(ev.target, 'Uploading…', async () => {
          const r = await call({ m: 'POST', path: `/universes/v1/${U().universeId}/places/${place}/versions`, query: { versionType: type }, body: f, ct: /\.rbxlx$/i.test(f.name) ? 'application/xml' : 'application/octet-stream', scopes: ['universe-places:write'] });
          $('pout').innerHTML = `<p class="okmsg">✓ ${type === 'Published' ? 'Published' : 'Saved'} as version ${esc(String((r.data || {}).versionNumber ?? '?'))}.</p>`;
        }, $('pout'));
      });
      $('phist').addEventListener('click', ev => run(ev.target, 'Loading…', async () => {
        const place = $('pplace').value.trim(); if (!/^\d+$/.test(place)) throw new Error('Type the place ID.');
        const d = (await call({ path: `/place-version-history-api/v1/${place}/history`, query: { pageSize: 50 }, scopes: ['universe.place:read'] })).data || {};
        const list = d.placeVersions || d.versions || d.data || [];
        $('pout').innerHTML = list.length ? `<table class="tbl"><thead><tr><th>Version</th><th>When</th><th>Type</th></tr></thead><tbody>${list.map(v => `<tr><td>${esc(String(v.versionNumber ?? v.version ?? ''))}</td><td>${esc(ts(v.createdTime || v.created || v.createTime))}</td><td>${v.isPublished ? 'published' : 'saved'}${v.notes && v.notes.title ? ' · ' + esc(v.notes.title) : ''}</td></tr>`).join('')}</tbody></table>` : jsonPre(d);
      }, $('pout')));
      $('af').addEventListener('submit', ev => { ev.preventDefault(); const id = $('aq').value.trim(); if (!/^\d+$/.test(id)) { toast('Type a numeric asset ID.', 'bad'); return; } assetCard(id); });
    });
  }
  async function assetCard(id) {
    const out = $('aout'); out.innerHTML = '<p class="hint">Loading…</p>';
    try {
      const a = (await call({ path: `/assets/v1/assets/${id}`, query: { readMask: 'description,displayName,icon,creationContext,moderationResult,state,revisionId,revisionCreateTime' }, scopes: ['asset:read'] })).data || {};
      out.innerHTML = `<dl class="kv"><dt>Name</dt><dd>${esc(a.displayName || '—')}</dd><dt>Type</dt><dd>${esc(a.assetType || '—')}</dd><dt>Owner</dt><dd>${esc(a.creationContext && a.creationContext.creator ? Object.entries(a.creationContext.creator).map(([k, v]) => `${k.replace('Id', '')} ${v}`).join('') : '—')}</dd><dt>State</dt><dd>${esc(a.state || '—')}${a.moderationResult ? ' · ' + esc(a.moderationResult.moderationState || '') : ''}</dd><dt>Latest version</dt><dd>${esc(a.revisionId || '—')} · ${esc(ts(a.revisionCreateTime))}</dd></dl>
        ${a.description ? `<p class="note">${esc(a.description)}</p>` : ''}
        <div class="btns"><button class="btn sm" id="adl">Download &amp; inspect</button><button class="btn sec sm" id="avers">Versions</button><button class="btn sec sm" id="aarch">${a.state === 'Archived' ? 'Restore' : 'Archive'}…</button></div><div id="aextra"></div>`;
    } catch (e) {
      out.innerHTML = errBox(e) + `<div class="btns" style="margin-top:10px"><button class="btn sec sm" id="adl">Try downloading anyway</button></div><div id="aextra"></div>`;
    }
    const x = $('aextra');
    $('adl').addEventListener('click', ev => run(ev.target, 'Downloading…', async () => { const { bytes } = await download(id); await Inspect.addBytes(String(id), bytes, 'open cloud'); App.go('inspect'); }, x));
    const vb = $('avers'); if (vb) vb.addEventListener('click', ev => run(ev.target, 'Loading…', async () => {
      const d = (await call({ path: `/assets/v1/assets/${id}/versions`, query: { maxPageSize: 50 }, scopes: ['asset:read'] })).data || {};
      const list = d.assetVersions || [];
      x.innerHTML = list.length ? `<ul class="rows">${list.map(v => { const n = String(v.path).split('/').pop(); return `<li><div class="t"><b>Version ${esc(n)}</b><span>${esc(ts(v.createTime))}${v.published ? ' · published' : ''}${v.moderationResult ? ' · ' + esc(v.moderationResult.moderationState || '') : ''}</span></div><button class="btn sec sm" data-rb="${esc(v.path)}">Roll back to this</button></li>`; }).join('')}</ul>` : '<p class="note">No versions listed.</p>';
      x.querySelectorAll('[data-rb]').forEach(b => b.addEventListener('click', async () => {
        if (!await UI.confirm('Roll back this asset?', `<p>Creates a new version of asset ${esc(id)} that's a copy of <b>${esc(b.dataset.rb.split('/').pop())}</b>. Places using the asset pick it up on their next load.</p>`, 'Roll back')) return;
        run(b, 'Rolling back…', async () => { await call({ m: 'POST', path: `/assets/v1/assets/${id}/versions:rollback`, body: { assetVersion: b.dataset.rb }, scopes: ['asset:write'] }); toast('Rolled back', 'ok'); }, x);
      }));
    }, x));
    const ab = $('aarch'); if (ab) ab.addEventListener('click', async ev => {
      const restore = /Restore/.test(ab.textContent);
      if (!await UI.confirm(restore ? 'Restore this asset?' : 'Archive this asset?', restore ? '<p>The asset becomes usable again.</p>' : '<p>Archived assets stop loading in experiences and disappear from the Creator Store until restored.</p>', restore ? 'Restore' : 'Archive', !restore)) return;
      run(ev.target, '…', async () => { await call({ m: 'POST', path: `/assets/v1/assets/${id}:${restore ? 'restore' : 'archive'}`, scopes: ['asset:write'] }); toast(restore ? 'Restored' : 'Archived', 'ok'); assetCard(id); }, x);
    });
  }

  // =====================================================================
  // API console (every API-key operation from Roblox's OpenAPI spec)
  // =====================================================================
  let conSel = null, conQ = '', conBy = 'tags', conSendable = false;
  const STAB = { S: ['stable', 'ok'], B: ['beta', 'warn'], E: ['experimental', 'bad'] };
  const AUTH = {
    k: ['API key', 'ok', 'Uses your Open Cloud API key, through your relay.'],
    n: ['public', 'ok', 'Needs no sign-in. Studlab sends it through the public proxies it uses for lookups.'],
    c: ['sign-in only', 'warn', 'Roblox only accepts this from a signed-in account (the .ROBLOSECURITY cookie), not an API key.'],
    o: ['OAuth only', 'warn', 'Needs an OAuth 2.0 app token.'],
  };
  const sendable = o => (o.a === 'k' || o.a === 'n') && o.h !== 'auth';
  const cleanPath = p => p.replace(/#.*$/, '');
  function consoleView(root, q) {
    root.innerHTML = `<section class="vh"><div><h1>API console</h1><p>Every API in Roblox's Open Cloud reference, organized like the official docs by feature and by domain. Fill in a form and send it, or copy it as a command.</p></div></section>
      ${ready() ? '' : `<div class="banner"><b>Open Cloud isn't connected:</b>&nbsp;public APIs work now; API-key ones need <a href="#cloud" data-go="cloud">Connect</a>.</div>`}
      <div class="con"><div class="card conlist"><div class="pad stack" style="gap:8px;padding-bottom:6px">
        <div class="seg" role="tablist" aria-label="Group by"><button role="tab" data-by="tags" aria-selected="${conBy === 'tags'}">Features</button><button role="tab" data-by="hosts" aria-selected="${conBy === 'hosts'}">Domains</button></div>
        <input class="filter" id="conq" placeholder="Search operations, paths, permissions" aria-label="Search operations" value="${esc(q || conQ)}" style="width:100%">
        <label class="tlchk"><input type="checkbox" id="consend"${conSendable ? ' checked' : ''}> Only ones Studlab can send</label>
        <p class="hint" id="concount"></p></div><div id="conops" class="conops"><p class="hint" style="padding:0 18px">Loading the API list…</p></div></div><div id="condetail" class="stack"></div></div>`;
    Lookups.bindGo(root);
    spec().then(sp => {
      const draw = () => {
        const s = $('conq').value.trim().toLowerCase(); conQ = s; conSendable = $('consend').checked;
        const words = s.split(/\s+/).filter(Boolean);
        const hit = o => { if (conSendable && !sendable(o)) return false; if (!words.length) return true; const hay = (o.s + ' ' + o.p + ' ' + o.i + ' ' + (o.sc || []).join(' ') + ' ' + o.t + ' ' + o.m + ' ' + (o.h || 'apis') + '.roblox.com').toLowerCase(); return words.every(w => hay.includes(w)); };
        const keyOf = o => conBy === 'tags' ? o.t : (o.h || 'apis');
        const label = g => conBy === 'tags' ? g : g + '.roblox.com';
        const groups = sp[conBy].map(g => [g, sp.ops.filter(o => keyOf(o) === g && hit(o))]).filter(([, l]) => l.length);
        const n = groups.reduce((a, [, l]) => a + l.length, 0);
        $('concount').textContent = `${n.toLocaleString()} operation${n === 1 ? '' : 's'} in ${groups.length} ${conBy === 'tags' ? 'feature' : 'domain'}${groups.length === 1 ? '' : 's'}`;
        $('conops').innerHTML = groups.map(([g, l]) => `<details${s || groups.length < 3 ? ' open' : ''}><summary>${esc(label(g))} <small>${l.length}</small></summary>${l.map(o => `<button class="conop${conSel === o.i ? ' on' : ''}" data-op="${esc(o.i)}"><i class="m m-${o.m.toLowerCase()}">${o.m}</i><span>${esc(o.s)}</span><b class="au au-${o.a}${o.h === 'auth' ? ' au-c' : ''}" title="${esc(AUTH[o.a][0])}"></b></button>`).join('')}</details>`).join('') || '<p class="note" style="padding:0 18px">No operations match.</p>';
        $('conops').querySelectorAll('[data-op]').forEach(b => b.addEventListener('click', () => { conSel = b.dataset.op; $('conops').querySelectorAll('.conop.on').forEach(x => x.classList.remove('on')); b.classList.add('on'); opDetail(sp.ops.find(o => o.i === conSel)); }));
      };
      $('conq').addEventListener('input', draw); $('consend').addEventListener('change', draw);
      root.querySelectorAll('[data-by]').forEach(b => b.addEventListener('click', () => { conBy = b.dataset.by; root.querySelectorAll('[data-by]').forEach(x => x.setAttribute('aria-selected', String(x === b))); draw(); }));
      draw();
      const o = sp.ops.find(x => x.i === conSel);
      if (o) opDetail(o);
      else {
        const c = { k: 0, n: 0, c: 0, o: 0 }; sp.ops.forEach(x => c[x.a]++);
        $('condetail').innerHTML = `<div class="card"><div class="pad stack g10"><h3 style="margin:0">${sp.ops.length.toLocaleString()} operations · ${sp.tags.length} features · ${sp.hosts.length} domains</h3>
          <p class="note">Compiled from Roblox's API reference on ${esc(sp.built)}. Experimental and beta APIs can change without notice. Experience IDs are filled in from the experience you picked in the other Open Cloud tools.</p>
          <dl class="kv"><dt><b class="au au-k"></b> API key</dt><dd>${c.k} operations, sent with your key through your relay</dd><dt><b class="au au-n"></b> Public</dt><dd>${c.n} operations that need no sign-in, sent through the public proxies (except sign-in endpoints on auth.roblox.com)</dd><dt><b class="au au-c"></b> Sign-in only</dt><dd>${c.c} operations Roblox accepts only from a signed-in account. You can browse them and copy them as curl, but Studlab won't send them: that would mean pasting your account cookie into a web page, which hands over your whole account.</dd></dl></div></div>`;
      }
    }).catch(e => { $('conops').innerHTML = errBox(e); });
  }
  function opDetail(o) {
    const e = exp();
    const autofill = n => { const k = n.toLowerCase().replace(/_/g, ''); if (!e) return ''; if (k === 'universeid') return e.universeId; if (k === 'placeid') return e.placeId || ''; return ''; };
    const params = (o.q || []).filter(p => !/^(x-csrf-token|cookie)$/i.test(p[0]));
    const field = p => { const [n, where, req, type, desc, en] = p; const id = 'cp-' + n.replace(/[^\w]/g, '_'); const lab = `<label class="xl" for="${id}">${esc(n)} <small>${where === 'p' ? 'path' : where === 'q' ? 'query' : 'header'} · ${esc(type)}${req ? ' · required' : ''}</small></label>`;
      const input = en ? `<select class="field" id="${id}" data-p="${esc(n)}"><option value=""></option>${en.map(x => `<option>${esc(x)}</option>`).join('')}</select>` : type === 'boolean' ? `<select class="field" id="${id}" data-p="${esc(n)}"><option value=""></option><option>true</option><option>false</option></select>` : `<input class="field" id="${id}" data-p="${esc(n)}" value="${esc(autofill(n))}"${type === 'integer' ? ' inputmode="numeric"' : ''}>`;
      return `<div class="f">${lab}${input}${desc ? `<p class="hint">${esc(desc)}</p>` : ''}</div>`; };
    const b = o.b;
    const bodyUi = !b ? '' : b.ct === 'multipart/form-data' ? `<fieldset class="f"><legend>Body (multipart form)</legend>${(b.mp || []).map(([n, k]) => k === 'file' ? `<div class="f"><label class="xl">${esc(n)} <small>file</small></label><input class="field" type="file" data-mp="${esc(n)}"></div>` : `<div class="f"><label class="xl">${esc(n)} <small>JSON</small></label><textarea class="big mono" data-mp="${esc(n)}" spellcheck="false">${esc(b.ex && b.ex[n] !== undefined ? JSON.stringify(b.ex[n], null, 2) : '')}</textarea></div>`).join('')}</fieldset>`
      : /octet-stream|xml/.test(b.ct) ? `<div class="f"><label class="xl">Body <small>${esc(b.ct)} file</small></label><input class="field" type="file" id="cbodyfile"></div>`
        : `<div class="f"><label class="xl" for="cbody">Body <small>${esc(b.ct)}${b.req ? ' · required' : ''}</small></label><textarea class="big mono" id="cbody" spellcheck="false">${esc(b.ex !== undefined ? JSON.stringify(b.ex, null, 2) : '')}</textarea><p class="hint">Example filled in from Roblox's schema. Remove fields you don't want to send.</p></div>`;
    const st = STAB[o.st], au = AUTH[o.a], host = (o.h || 'apis') + '.roblox.com';
    const canSend = sendable(o);
    const why = o.h === 'auth' ? 'This is a sign-in or account-security endpoint on auth.roblox.com, so Studlab only shows it for reference.' : o.a === 'c' ? 'Roblox accepts this only from a signed-in account. Studlab won\'t send it, because that would need your account cookie, which gives full control of your account. Copy it as curl to run it yourself, or do the same thing on roblox.com.' : '';
    $('condetail').innerHTML = `<div class="card"><div class="ch"><h3>${esc(o.s)}</h3><div class="chips"><span class="chip ${au[1]}">${au[0]}</span>${st ? `<span class="chip ${st[1]}">${st[0]}</span>` : ''}</div></div><div class="pad stack g12">
      <p class="mono path"><i class="m m-${o.m.toLowerCase()}">${o.m}</i> ${esc(host)}${esc(cleanPath(o.p))}</p>
      ${o.d && o.d !== o.s ? `<p class="note">${esc(o.d)}</p>` : ''}
      <dl class="kv"><dt>Feature</dt><dd>${esc(o.t)}</dd><dt>Sign-in</dt><dd>${esc(au[2])}</dd>${o.sc ? `<dt>Permission</dt><dd class="mono">${esc(o.sc.join(', '))}</dd>` : ''}<dt>Operation</dt><dd class="mono">${esc(o.i)}</dd>${o.hs ? '<dt>In-game</dt><dd>Also callable from HttpService with an API key</dd>' : ''}</dl>
      ${o.u ? `<p><a href="https://create.roblox.com/docs/${esc(o.u)}" target="_blank" rel="noopener">Roblox documentation ↗</a></p>` : ''}
      ${params.length ? `<fieldset class="f"><legend>Parameters</legend><div class="pgrid">${params.map(field).join('')}</div></fieldset>` : ''}
      ${bodyUi}
      ${why ? `<p class="note warnbox">${esc(why)}</p>` : ''}
      <div class="btns">${canSend ? '<button class="btn sm" id="csend">Send</button>' : ''}<button class="btn sec sm" id="ccurl">Copy as curl</button>${o.a === 'k' || (o.a === 'n' && o.h !== 'auth') ? '<button class="btn sec sm" id="ccli">Copy as union_tool.py</button>' : ''}</div>
      <div id="cres"></div></div></div>`;
    UI.fitAll($('condetail'));
    const collect = () => {
      let path = cleanPath(o.p); const query = {}, headers = {};
      for (const p of params) {
        const el = document.querySelector(`[data-p="${CSS.escape(p[0])}"]`); const v = el ? el.value.trim() : '';
        if (!v) { if (p[2]) throw new Error(`${p[0]} is required.`); continue; }
        if (p[1] === 'p') path = path.replace(`{${p[0]}}`, encodeURIComponent(v)); else if (p[1] === 'q') query[p[0]] = p[3] === 'list' ? v.split(/\s*,\s*/) : v; else headers[p[0]] = v;
      }
      let body, ct;
      if (b && b.ct === 'multipart/form-data') { const fd = new FormData(); let any = false; document.querySelectorAll('[data-mp]').forEach(el => { if (el.type === 'file') { if (el.files[0]) { fd.append(el.dataset.mp, el.files[0], el.files[0].name); any = true; } } else if (el.value.trim()) { fd.append(el.dataset.mp, JSON.stringify(JSON.parse(el.value))); any = true; } }); if (any) body = fd; }
      else if (b && /octet-stream|xml/.test(b.ct)) { const f = $('cbodyfile').files[0]; if (f) { body = f; ct = b.ct; } else if (b.req) throw new Error('Choose a file for the body.'); }
      else if (b) { const t = $('cbody').value.trim(); if (t) { try { body = JSON.parse(t); } catch (e) { throw new Error('The body isn’t valid JSON: ' + e.message); } ct = /json/.test(b.ct) ? 'application/json' : b.ct; } else if (b.req) throw new Error('This operation needs a body.'); }
      return { path, query, headers, body, ct };
    };
    const qsOf = query => { const qs = new URLSearchParams(); for (const [k, v] of Object.entries(query)) (Array.isArray(v) ? v : [v]).forEach(x => qs.append(k, x)); const t = qs.toString(); return t ? '?' + t : ''; };
    const showRes = r => {
      const isJson = r.data !== null && r.data !== undefined;
      $('cres').innerHTML = `<div class="resp ${r.ok ? 'ok' : 'bad'}"><b>${r.status}</b> <span>${r.ok ? 'OK' : esc(o.a === 'k' ? explain(r.status, r.data, o.sc) : (r.data && ((r.data.errors && r.data.errors[0] && r.data.errors[0].message) || r.data.message)) || 'Request failed')}</span><em>${r.ms} ms${r.via ? ' · via ' + esc(r.via.replace(/^https:\/\/[^.]+\./, '')) : ''}</em></div>
        ${isJson ? jsonPre(r.data) : `<pre class="code">${esc((r.text || '').slice(0, 100000)) || '(empty reply)'}</pre>`}
        <details><summary class="hint">Response headers</summary><pre class="code">${esc(r.headers.map(([k, v]) => k + ': ' + v).join('\n'))}</pre></details>
        ${isJson ? '<div class="btns"><button class="btn sec sm" id="csave">Save JSON</button><button class="btn sec sm" id="ccopy">Copy JSON</button></div>' : ''}`;
      if (isJson) { $('csave').addEventListener('click', () => UI.saveJson(r.data, o.i.replace(/[^\w-]+/g, '_'))); $('ccopy').addEventListener('click', () => UI.copy(JSON.stringify(r.data, null, 2))); }
    };
    if (canSend) $('csend').addEventListener('click', async ev => {
      let req; try { req = collect(); } catch (x) { $('cres').innerHTML = errBox(x); return; }
      if (o.a === 'k' && !ready()) { $('cres').innerHTML = errBox('This one needs your API key. Set it up under Open Cloud → Connect.'); return; }
      if (o.m !== 'GET' && !await UI.confirm(`Send this ${o.m} request?`, `<p class="mono" style="overflow-wrap:anywhere">${esc(o.m)} ${esc(host + req.path)}</p><p>${o.m === 'DELETE' ? 'This deletes data.' : 'This may change data on Roblox.'}${o.a === 'k' ? " It runs with your key's permissions." : ''}</p>`, 'Send', o.m === 'DELETE')) return;
      run(ev.target, 'Sending…', async () => {
        if (o.a === 'k') showRes(await call({ m: o.m, host: o.h, path: req.path, query: req.query, headers: req.headers, body: req.body, ct: req.ct, scopes: o.sc, allowError: true }));
        else {
          let body = req.body, ct = req.ct;
          if (body !== undefined && !(body instanceof Blob) && !(body instanceof FormData)) { body = JSON.stringify(body); ct = ct || 'application/json'; }
          showRes(await API.send(o.h || 'apis', req.path + qsOf(req.query), { method: o.m, body, ct }));
        }
      }, $('cres'));
    });
    const sq = s => "'" + String(s).replace(/'/g, "'\\''") + "'";
    $('ccurl').addEventListener('click', () => {
      let req; try { req = collect(); } catch (x) { toast(x.message, 'bad'); return; }
      const url = `https://${host}${req.path}${qsOf(req.query)}`;
      const auth = o.a === 'k' ? [`-H "x-api-key: $ROBLOX_API_KEY"`] : o.a === 'c' ? [`-b ".ROBLOSECURITY=$ROBLOSECURITY"`, ...(o.m !== 'GET' ? [`-H "x-csrf-token: $CSRF_TOKEN"`] : [])] : [];
      const parts = [`curl -X ${o.m} ${sq(url)}`, ...auth, ...Object.entries(req.headers).map(([k, v]) => `-H ${sq(k + ': ' + v)}`)];
      if (req.body instanceof FormData) for (const [k, v] of req.body.entries()) parts.push(v instanceof File ? `-F ${sq(k + '=@' + v.name)}` : `-F ${sq(k + '=' + v)}`);
      else if (req.body instanceof Blob) parts.push(`-H ${sq('content-type: ' + req.ct)}`, `--data-binary ${sq('@' + (req.body.name || 'file'))}`);
      else if (req.body !== undefined) parts.push(`-H 'content-type: application/json'`, `-d ${sq(JSON.stringify(req.body))}`);
      UI.copy(parts.join(' \\\n  '), o.a === 'c' ? 'curl copied. Roblox answers POSTs with 403 and an x-csrf-token header the first time; send it again with that token.' : o.a === 'k' ? 'curl command copied (the key comes from $ROBLOX_API_KEY)' : 'curl command copied');
    });
    const cli = $('ccli');
    if (cli) cli.addEventListener('click', () => {
      let req; try { req = collect(); } catch (x) { toast(x.message, 'bad'); return; }
      const args = [`python union_tool.py cloud call ${sq(o.i)}`];
      for (const p of params) { const el = document.querySelector(`[data-p="${CSS.escape(p[0])}"]`); if (el && el.value.trim()) args.push(sq(`${p[0]}=${el.value.trim()}`)); }
      if (req.body !== undefined && !(req.body instanceof Blob) && !(req.body instanceof FormData)) args.push('--body ' + sq(JSON.stringify(req.body)));
      if (req.body instanceof Blob) args.push('--file ' + sq(req.body.name || 'file'));
      UI.copy(args.join(' '), 'Command copied');
    });
  }

  return { ready, cfg, call, v2, download, countVersions, spec, exp, connectView, datastoresView, serversView, moderationView, assetsView, consoleView };
})();
