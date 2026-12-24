// Extras: more data on every lookup page, loaded after the page appears so it stays fast.
// Public sections use Roblox's public APIs through the proxies; Open Cloud sections use the
// user's own key through their relay and appear only when Open Cloud is connected.
const Extras = (() => {
  const { esc, num, compact, robux, img, ago, date, section, errBox } = UI;
  const go = (view, q, inner, cls = 't') => `<a class="${cls}" href="?q=${encodeURIComponent(q)}#${view}" data-go="${view}" data-q="${esc(String(q))}">${inner}</a>`;
  const ext = (url, text) => `<a href="${esc(url)}" target="_blank" rel="noopener">${esc(text)}</a>`;
  const ocNote = what => `<div class="card"><div class="pad ocnote"><b>Open Cloud adds more here:</b> ${what}. <a href="#cloud" data-go="cloud">Connect Open Cloud</a></div></div>`;

  // Fill one slot with an async section; never let one failure break the others.
  function slot(host, id) { const d = document.createElement('div'); d.id = id; d.className = 'xslot'; host.appendChild(d); return d; }
  async function fill(el, fn) {
    el.innerHTML = `<div class="card"><div class="pad"><div class="sk" style="height:18px;width:40%"></div><div class="sk" style="height:56px;margin-top:12px"></div></div></div>`;
    try { const html = await fn(); el.innerHTML = html || ''; Lookups.bindGo(el); bindCopy(el); Lookups.clip(document); }
    catch (e) { el.innerHTML = ''; console.warn('extra failed', el.id, e); }
  }
  const bindCopy = el => el.querySelectorAll('[data-copy]').forEach(b => { if (b.dataset.bound) return; b.dataset.bound = 1; b.addEventListener('click', () => UI.copy(b.dataset.copy, b.dataset.msg || 'Copied')); });
  async function names(ids) {
    ids = [...new Set(ids.filter(Boolean).map(Number))]; const out = {};
    for (let i = 0; i < ids.length; i += 100) {
      try { const r = await API.post('users', '/v1/users', { userIds: ids.slice(i, i + 100), excludeBannedUsers: false }); for (const u of r.data || []) out[u.id] = u; } catch (e) { }
    }
    return out;
  }
  async function allPages(sub, path, max = 500) {
    let out = [], cursor = '', n = 0;
    do {
      const j = await API.get(sub, path + (cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''));
      out = out.concat(j.data || []); cursor = j.nextPageCursor || ''; n++;
    } while (cursor && out.length < max && n < 10);
    return { items: out, more: !!cursor };
  }

  // =====================================================================
  // Profiles
  // =====================================================================
  const PRESENCE = ['Offline', 'Online on the website', 'In an experience', 'In Studio', 'Invisible'];
  function profile(host, d) {
    const hook = document.createElement('div'); hook.className = 'morehost'; queueMicrotask(() => { host.append(hook); try { More.profile(hook, d, { slot, fill }); } catch (e) { console.warn(e); } });
    const id = d.id;
    // Right now + links
    const plate = document.getElementById('platex') || host;
    fill(slot(plate, 'x-status'), async () => {
      const [pres, promo] = await Promise.all([
        API.opt(API.post('presence', '/v1/presence/users', { userIds: [id] })),
        API.opt(API.get('accountinformation', `/v1/users/${id}/promotion-channels`)),
      ]);
      const rows = [];
      const p = !API.isErr(pres) && (pres.userPresences || [])[0];
      if (p) {
        const t = p.userPresenceType;
        let where = esc(PRESENCE[t] || 'Unknown');
        if (t === 2 && p.rootPlaceId) where = `In ${go('game', p.rootPlaceId, esc(p.lastLocation || 'an experience'), '')}`;
        else if (t === 2) where = 'In an experience (hidden by their privacy settings)';
        else if (t === 3 && p.lastLocation) where = `In Studio: ${esc(p.lastLocation)}`;
        rows.push(`<dt>Status</dt><dd><span class="dot d${t}"></span>${where}</dd>`);
      }
      const links = [];
      if (!API.isErr(promo)) for (const [k, v] of Object.entries(promo)) if (v && typeof v === 'string') links.push(/^https?:\/\//i.test(v) ? ext(v, k[0].toUpperCase() + k.slice(1)) : `<span class="chip">${esc(k)}: ${esc(v)}</span>`);
      if (links.length) rows.push(`<dt>Social links</dt><dd class="chips">${links.join(' ')}</dd>`);
      rows.push(`<dt>Verified badge</dt><dd>${d.verified ? 'Yes' : 'No'}</dd>`);
      rows.push(`<dt>ID / age check</dt><dd id="x-age">${CLOUD.ready() ? '<span class="hint">Checking with Open Cloud…</span>' : 'Not public. <a href="#cloud" data-go="cloud">Connect Open Cloud</a> to check it with your key.'}</dd>`);
      return section('Right now', '', `<dl class="kv">${rows.join('')}</dl>`);
    }).then(() => { if (CLOUD.ready()) ocUser(id); });
    // Items this account sells (what RoValra calls the store); Roblox keeps these listed after a ban.
    fill(slot(host, 'x-store'), async () => {
      const r = await API.get('catalog', `/v1/search/items/details?Category=1&CreatorTargetId=${id}&CreatorType=User&Limit=30`);
      const items = r.data || []; if (!items.length) return '';
      const [a, b] = await Promise.all([API.thumbs('asset', items.filter(x => x.itemType !== 'Bundle').map(x => x.id)), API.thumbs('bundle', items.filter(x => x.itemType === 'Bundle').map(x => x.id))]);
      return section('Items for sale', `${items.length}${r.nextPageCursor ? '+' : ''}`, `<div class="tiles">${items.map(x => { const bun = x.itemType === 'Bundle', q = bun ? 'https://www.roblox.com/bundles/' + x.id : x.id; return `<a class="tile" href="?q=${encodeURIComponent(q)}#item" data-go="item" data-q="${esc(String(q))}"><div class="th">${img((bun ? b : a)[x.id], x.name)}</div><div class="tb"><b>${esc(x.name)}</b><span>${robux(x.price ?? x.lowestPrice)}</span></div></a>`; }).join('')}</div>`);
    });
    // Limiteds
    if (d.inventoryPublic) fill(slot(host, 'x-limiteds'), async () => {
      const { items, more } = await allPages('inventory', `/v1/users/${id}/assets/collectibles?limit=100&sortOrder=Desc`, 1000);
      if (!items.length) return section('Limited items', '0', '<p class="empty">No limited items.</p>');
      const rap = items.reduce((s, x) => s + (x.recentAveragePrice || 0), 0);
      items.sort((a, b) => (b.recentAveragePrice || 0) - (a.recentAveragePrice || 0));
      const icons = await API.thumbs('asset', items.slice(0, 60).map(x => x.assetId));
      return section('Limited items', `${num(items.length)}${more ? '+' : ''} · RAP ${robux(rap)}`, `<ul class="rows">${items.slice(0, 60).map(x => `<li><div class="ic">${img(icons[x.assetId], x.name)}</div>${go('item', x.assetId, `<b>${esc(x.name)}</b><span>${x.serialNumber ? '#' + num(x.serialNumber) + ' · ' : ''}${x.originalPrice ? 'original ' + robux(x.originalPrice) : 'limited'}</span>`)}<div class="n">${robux(x.recentAveragePrice || 0)}<small>RAP</small></div></li>`).join('')}</ul>${items.length > 60 ? `<p class="hint">Showing the 60 most valuable of ${num(items.length)}.</p>` : ''}`);
    });
    // Inventory browser
    if (d.inventoryPublic) fill(slot(host, 'x-inventory'), async () => {
      const cats = await API.get('inventory', `/v1/users/${id}/categories`);
      const opts = (cats.categories || []).flatMap(c => (c.items || []).filter(i => i.type === 'AssetType').map(i => [i.id, `${c.displayName} · ${i.displayName}`]));
      if (!opts.length) return '';
      setTimeout(() => {
        const sel = document.getElementById('x-invsel'), box = document.getElementById('x-invbox'); if (!sel) return;
        const load = async () => {
          box.innerHTML = '<div class="sk" style="height:120px"></div>';
          try {
            const { items, more } = await allPages('inventory', `/v2/users/${id}/inventory/${sel.value}?limit=100&sortOrder=Desc`, 200);
            const icons = await API.thumbs('asset', items.map(x => x.assetId));
            box.innerHTML = items.length ? `<div class="tiles">${items.map(x => `<a class="tile" href="?q=${x.assetId}#item" data-go="item" data-q="${x.assetId}"><div class="th">${img(icons[x.assetId], x.assetName)}</div><div class="tb"><b>${esc(x.assetName)}</b><span>${esc(ago(x.created))}</span></div></a>`).join('')}</div>${more ? '<p class="hint">Showing the newest 200.</p>' : ''}` : '<p class="empty">Nothing of this type.</p>';
            Lookups.bindGo(box); Lookups.clip(document);
          } catch (e) { box.innerHTML = errBox(e); }
        };
        sel.addEventListener('change', load); load();
      });
      return section('Inventory', `${opts.length} types`, `<select class="field" id="x-invsel" aria-label="Item type" style="max-width:100%;margin-bottom:12px">${opts.map(([v, l]) => `<option value="${v}"${v === 8 ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select><div id="x-invbox"></div>`);
    });
    // Bundles
    fill(slot(host, 'x-bundles'), async () => {
      const { items, more } = await allPages('catalog', `/v1/users/${id}/bundles?limit=100&sortOrder=Desc`, 200);
      if (!items.length) return '';
      const icons = await API.thumbs('bundle', items.map(b => b.id));
      return section('Bundles owned', `${items.length}${more ? '+' : ''}`, `<div class="tiles">${items.map(b => `<a class="tile" href="?q=${encodeURIComponent('https://www.roblox.com/bundles/' + b.id)}#item" data-go="item" data-q="https://www.roblox.com/bundles/${b.id}"><div class="th">${img(icons[b.id], b.name)}</div><div class="tb"><b>${esc(b.name)}</b><span>${esc(b.bundleType || '')}</span></div></a>`).join('')}</div>`);
    });
    // Open Cloud badges
    if (CLOUD.ready()) fill(slot(host, 'x-badges'), async () => {
      const r = await CLOUD.call({ host: 'badges', path: `/v1/users/${id}/badges`, query: { limit: 100, sortOrder: 'Desc' }, scopes: ['badge:read'], allowError: true });
      if (!r.ok) return section('Badges', 'Open Cloud', `<p class="note">${esc(r.status === 400 && /relay/.test(r.text) ? 'Your relay is an older version that can’t reach badges.roblox.com. Paste the latest relay code into Cloudflare (Open Cloud → Connect) and deploy it.' : (r.data && r.data.message) || 'Roblox didn’t share this user’s badges with your key. Badges need the badge:read permission.')}</p>`);
      const bs = (r.data && r.data.data) || [];
      if (!bs.length) return section('Badges', '0', '<p class="empty">No badges.</p>');
      const icons = await API.thumbs('badge', bs.map(b => b.id));
      return section('Badges', `${bs.length}${r.data.nextPageCursor ? '+' : ''} · newest first`, `<div class="tiles">${bs.map(b => `<div class="tile"><div class="th">${img(icons[b.id], b.name)}</div><div class="tb"><b>${esc(b.displayName || b.name)}</b><span>${b.awarder && b.awarder.id ? go('game', b.awarder.id, 'from experience', '') : ''}${b.statistics ? ' · ' + (b.statistics.winRatePercentage * 100).toFixed(1) + '% have it' : ''}</span></div></div>`).join('')}</div>`);
    });
    else host.appendChild(Object.assign(document.createElement('div'), { innerHTML: ocNote('ID and age-check status, Premium, language and badges for this account') }));
  }
  async function ocUser(id) {
    const el = document.getElementById('x-age'); if (!el) return;
    try {
      const u = await CLOUD.v2(`/users/${id}`, { scopes: ['user.advanced:read'] });
      const bits = [];
      if (typeof u.idVerified === 'boolean') bits.push(u.idVerified ? '<span class="chip ok">Verified</span> Roblox reports this account as identity-verified (for example a phone number or government ID).' : '<span class="chip">Not verified</span>');
      else bits.push('Roblox didn’t share this with your key. It needs the user.advanced:read permission, and Roblox may only share it for some accounts.');
      el.innerHTML = bits.join(' ');
      const dl = el.closest('dl');
      if (dl) dl.insertAdjacentHTML('beforeend', `${typeof u.premium === 'boolean' ? `<dt>Premium</dt><dd>${u.premium ? 'Yes' : 'No'}</dd>` : ''}${u.locale ? `<dt>Language</dt><dd>${esc(u.locale)}</dd>` : ''}`);
    } catch (e) { el.innerHTML = `<span class="hint">${esc(e.message)}</span>`; }
  }


  // ---------- social links ----------
  const SOCIAL = [
    ['discord', 'Discord', /(^|\.)(discord\.gg|discord\.com|discordapp\.com)$/i],
    ['youtube', 'YouTube', /(^|\.)(youtube\.com|youtu\.be)$/i],
    ['x', 'X (Twitter)', /(^|\.)(x\.com|twitter\.com)$/i],
    ['twitch', 'Twitch', /(^|\.)twitch\.tv$/i],
    ['tiktok', 'TikTok', /(^|\.)tiktok\.com$/i],
    ['instagram', 'Instagram', /(^|\.)instagram\.com$/i],
    ['facebook', 'Facebook', /(^|\.)(facebook\.com|fb\.com)$/i],
    ['guilded', 'Guilded', /(^|\.)guilded\.gg$/i],
    ['roblox', 'Roblox', /(^|\.)roblox\.com$/i],
  ];
  function classify(url) {
    let u; try { u = new URL(url); } catch (e) { return null; }
    if (!/^https?:$/.test(u.protocol)) return null;
    const host = u.hostname.replace(/^www\./, '');
    const hit = SOCIAL.find(([, , rx]) => rx.test(host));
    const m = host.match(/roblox\.com$/) && u.pathname.match(/^\/(groups|communities)\/(\d+)/);
    return { url: u.href, key: hit ? hit[0] : 'web', label: hit ? hit[1] : host, group: m ? m[2] : null, text: host + u.pathname.replace(/\/$/, '') };
  }
  // Links written in a description. Roblox often breaks them up ("discord. gg/x"), so tidy those first.
  function linksIn(text) {
    if (!text) return [];
    const t = String(text).replace(/\b(discord|youtube|twitter|twitch|tiktok|instagram|guilded|roblox)\s*\.\s*(gg|com|tv|be)\b\s*\/\s*/gi, '$1.$2/');
    const found = new Map();
    const rx = /\b((?:https?:\/\/)?(?:www\.)?(?:discord\.gg|discord\.com\/invite|discordapp\.com\/invite|youtube\.com|youtu\.be|x\.com|twitter\.com|twitch\.tv|tiktok\.com|instagram\.com|facebook\.com|guilded\.gg|roblox\.com\/(?:groups|communities))\/[^\s<>"'()\[\]{}|]+|https?:\/\/[^\s<>"'()\[\]{}|]+)/gi;
    for (const m of t.matchAll(rx)) {
      const raw = m[1].replace(/[.,!?;:*]+$/, '');
      const c = classify(/^https?:/i.test(raw) ? raw : 'https://' + raw);
      if (c && c.key !== 'web' && (c.key !== 'roblox' || c.group) && !found.has(c.url.toLowerCase())) found.set(c.url.toLowerCase(), c);
    }
    return [...found.values()];
  }
  const ocUniverse = new Map();
  const universeOC = id => { if (!ocUniverse.has(id)) { const p = CLOUD.v2(`/universes/${id}`); ocUniverse.set(id, p); p.catch(() => setTimeout(() => ocUniverse.delete(id), 30000)); } return ocUniverse.get(id); };
  const linkRow = (c, extra) => `<li><span class="sico s-${c.key}" aria-hidden="true">${c.label[0]}</span><div class="t">${c.group ? go('group', c.group, `<b>${esc(c.label)} community</b><span>${esc(c.text)}</span>`, '') : `<a href="${esc(c.url)}" target="_blank" rel="noopener nofollow"><b>${esc(extra || c.label)}</b><span>${esc(c.text)}</span></a>`}</div></li>`;
  // =====================================================================
  // Experiences
  // =====================================================================
  function game(host, d) {
    const hook = document.createElement('div'); hook.className = 'morehost'; queueMicrotask(() => { host.append(hook); try { More.game(hook, d, { slot, fill }); } catch (e) { console.warn(e); } });
    // Social links: official ones from Open Cloud (when your key can read the experience), then links in the description.
    fill(slot(host, 'x-social'), async () => {
      const official = [];
      if (CLOUD.ready()) {
        try {
          const u = await universeOC(d.universeId);
          for (const [k, v] of Object.entries(u)) if (/SocialLink$/.test(k) && v && v.uri) { const c = classify(v.uri); if (c) official.push([c, v.title]); }
        } catch (e) { }
      }
      const seen = new Set(official.map(([c]) => c.url.toLowerCase()));
      const desc = linksIn(d.description).filter(c => !seen.has(c.url.toLowerCase()));
      if (!official.length && !desc.length) return '';
      const n = official.length + desc.length;
      return section('Social links', `${n}`, `${official.length ? `<ul class="rows slinks">${official.map(([c, t]) => linkRow(c, t)).join('')}</ul>` : ''}${desc.length ? `${official.length ? '<h4 class="xh">Also in the description</h4>' : ''}<ul class="rows slinks">${desc.map(c => linkRow(c)).join('')}</ul>${official.length ? '' : `<p class="hint">Found in the experience's description.${CLOUD.ready() ? '' : ' Roblox only shares the official social links with a signed-in account, or with Open Cloud for experiences you manage.'}</p>`}` : ''}`);
    });
    // Live servers: load, filter, sort, join
    const srv = slot(host, 'x-servers'); let servers = [], next = '', faces = {}, order = 'most', open = false, loading = false;
    const web = id => `https://www.roblox.com/games/start?placeId=${d.placeId}&gameInstanceId=${id}`, deep = id => `roblox://experiences/start?placeId=${d.placeId}&gameInstanceId=${encodeURIComponent(id)}`;
    const SORTS = { most: ['Most players', (a, b) => (b.playing || 0) - (a.playing || 0)], least: ['Fewest players', (a, b) => (a.playing || 0) - (b.playing || 0)], ping: ['Lowest ping', (a, b) => (a.ping || 1e9) - (b.ping || 1e9)], fps: ['Highest FPS', (a, b) => (b.fps || 0) - (a.fps || 0)] };
    const pickS = () => servers.filter(s => !open || s.playing < s.maxPlayers).sort(SORTS[order][1]);
    async function loadFaces(list) {
      const reqs = list.filter(s => !faces[s.id]).slice(0, 20).flatMap(s => (s.playerTokens || []).slice(0, 5).map((t, i) => ({ requestId: `${s.id}:${i}`, token: t, type: 'AvatarHeadShot', size: '48x48', format: 'png', isCircular: true }))); if (!reqs.length) return;
      const t = await API.post('thumbnails', '/v1/batch', reqs); for (const x of t.data || []) if (x.imageUrl) { const k = x.requestId.split(':')[0]; (faces[k] = faces[k] || []).push(x.imageUrl); }
    }
    function drawServers() {
      const xs = pickS(), shown = xs.slice(0, 40), players = servers.reduce((s, x) => s + (x.playing || 0), 0), past = More.joined(d.placeId).slice(0, 5), alive = new Set(servers.map(s => s.id));
      const row = s => `<li><div class="t"><b>${s.playing ?? '?'} / ${s.maxPlayers} players${s.playing >= s.maxPlayers ? ' <span class="chip warn">full</span>' : ''}</b><span>${s.fps ? Math.round(s.fps) + ' FPS, ' : ''}${s.ping ? s.ping + ' ms ping, ' : ''}<span class="mono">${esc(s.id.slice(0, 8))}</span></span>${faces[s.id] ? `<span class="faces">${faces[s.id].map(u => img(u, '')).join('')}</span>` : ''}</div><a class="btn sm" data-join="${esc(s.id)}" href="${esc(deep(s.id))}">Join</a><button class="ib" data-copy="${esc(web(s.id))}" data-msg="Join link copied" title="Copy join link" aria-label="Copy join link">⧉</button></li>`;
      srv.innerHTML = section('Live servers', `${num(servers.length)}${next ? '+' : ''} servers, ${num(players)} players`, servers.length ? `<div class="toolbar wrapl"><select class="filter" data-s-ord aria-label="Sort servers">${Object.entries(SORTS).map(([k, v]) => `<option value="${k}"${k === order ? ' selected' : ''}>${v[0]}</option>`).join('')}</select><label class="tick"><input type="checkbox" data-s-open${open ? ' checked' : ''}> Hide full servers</label><button class="btn sec sm" data-s-small>Join the emptiest</button><button class="btn sec sm" data-s-rand>Join a random one</button></div>
        <ul class="rows">${shown.map(row).join('') || '<li><p class="empty">Every loaded server is full.</p></li>'}</ul>${xs.length > 40 ? `<p class="hint">Showing 40 of ${num(xs.length)} loaded servers.</p>` : ''}
        <div class="btns" style="margin-top:12px"><button class="btn sec sm" data-s-re>Refresh</button>${next ? '<button class="btn sec sm" data-s-all>Load more servers</button>' : ''}</div>${past.length ? `<h4 class="xh">Servers you joined from here</h4><ul class="rows">${past.map(p => `<li><div class="t"><b class="mono">${esc(String(p.i).slice(0, 8))}${alive.has(p.i) ? '<span class="chip ok">still running</span>' : ''}</b><span>joined ${esc(ago(p.t))}</span></div><a class="btn sec sm" data-join="${esc(p.i)}" href="${esc(deep(p.i))}">Rejoin</a></li>`).join('')}</ul>` : ''}<p class="hint">Join opens the Roblox app. Roblox doesn’t publish server regions, so they can’t be shown.</p>` : '<p class="empty">No public servers running right now.</p><div class="btns"><button class="btn sec sm" data-s-re>Refresh</button></div>');
      bindCopy(srv); Lookups.clip(document); const on = (k, ev, fn) => { const e = srv.querySelector(`[data-s-${k}]`); if (e) e.addEventListener(ev, fn); };
      srv.querySelectorAll('[data-join]').forEach(a => a.addEventListener('click', () => More.join(d.placeId, a.dataset.join)));
      const jump = s => { if (!s) return UI.toast('No server with a free spot is loaded.', 'bad'); More.join(d.placeId, s.id); location.href = deep(s.id); };
      const free = () => servers.filter(s => s.playing < s.maxPlayers);
      on('ord', 'change', e => { order = e.target.value; drawServers(); }); on('open', 'change', e => { open = e.target.checked; drawServers(); });
      on('small', 'click', () => jump(free().sort(SORTS.least[1])[0])); on('rand', 'click', () => { const f = free(); jump(f[Math.floor(Math.random() * f.length)]); });
      on('re', 'click', () => getServers(true)); on('all', 'click', e => { e.target.disabled = true; e.target.textContent = 'Loading…'; getServers(false, 5); });
    }
    async function getServers(fresh, n = 1) {
      if (loading) return; loading = true;
      if (fresh) { srv.innerHTML = section('Live servers', '', '<div class="sk" style="height:90px"></div>'); servers = []; next = ''; }
      let err = null;
      try { do { const r = await API.get('games', `/v1/games/${d.placeId}/servers/0?limit=100&sortOrder=Desc&excludeFullGames=false${next ? '&cursor=' + encodeURIComponent(next) : ''}`, { fresh }); const has = new Set(servers.map(s => s.id)); servers = servers.concat((r.data || []).filter(s => !has.has(s.id))); next = r.nextPageCursor || ''; } while (--n && next && srv.isConnected); } catch (e) { err = e; }
      loading = false; if (!srv.isConnected) return;
      if (err && !servers.length) { srv.innerHTML = section('Live servers', '', (/disabled|refused|not allowed/i.test(err.message) ? '<p class="note">The public proxies are blocking Roblox’s server list right now, so it can’t be shown here. A proxy of your own (Settings) can still load it.</p>' : errBox(err)) + `<div class="btns" style="margin-top:12px"><button class="btn sec sm" data-s-re>Try again</button><a class="btn sec sm" href="https://www.roblox.com/games/${d.placeId}#!/game-instances" target="_blank" rel="noopener">See servers on Roblox</a></div>`); srv.querySelector('button').addEventListener('click', () => getServers(true)); return; }
      if (err) UI.toast(err.message, 'bad'); drawServers(); try { await loadFaces(pickS().slice(0, 40)); if (srv.isConnected) drawServers(); } catch (e) { }
    }
    getServers(true);
    // More details
    fill(slot(document.getElementById('platex') || host, 'x-details'), async () => {
      const [dev, prod, recs] = await Promise.all([
        API.opt(API.get('develop', `/v1/universes/${d.universeId}`)),
        API.opt(API.get('games', `/v1/games/games-product-info?universeIds=${d.universeId}`)),
        API.opt(API.get('games', `/v1/games/recommendations/game/${d.universeId}?maxRows=12`)),
      ]);
      const rows = [];
      if (!API.isErr(dev)) { rows.push(`<dt>Status</dt><dd>${dev.isArchived ? '<span class="chip warn">Archived</span>' : dev.isActive === false ? 'Inactive' : 'Active'}</dd>`); if (dev.privacyType) rows.push(`<dt>Access</dt><dd>${esc(dev.privacyType)}</dd>`); }
      const p = !API.isErr(prod) && (prod.data || [])[0];
      if (p) rows.push(`<dt>Paid access</dt><dd>${p.isForSale && p.price ? robux(p.price) : 'Free'}</dd>`);
      if (typeof d.privateServers === 'boolean') rows.push(`<dt>Private servers</dt><dd>${d.privateServers ? 'Allowed' : 'Not allowed'}</dd>`);
      rows.push(`<dt>Copying</dt><dd>${d.copyingAllowed ? `Uncopylocked · ${go('places', d.placeId, 'download it', '')}` : 'Copylocked'}</dd>`);
      let recHtml = '';
      const g = !API.isErr(recs) && recs.games || [];
      if (g.length) {
        const icons = await API.thumbs('game', g.map(x => x.universeId));
        recHtml = `<div class="tiles games">${g.map(x => `<a class="tile" href="?q=${x.placeId}#game" data-go="game" data-q="${x.placeId}"><div class="th">${img(icons[x.universeId], x.name)}</div><div class="tb"><b>${esc(x.name)}</b><span>${compact(x.playerCount || 0)} playing</span></div></a>`).join('')}</div>`;
      }
      if (recHtml) { const el = slot(host, 'x-similar'); el.innerHTML = section('Similar experiences', `${g.length}`, recHtml); Lookups.bindGo(el); Lookups.clip(document); }
      return section('Details', '', `<dl class="kv">${rows.join('')}</dl>`);
    });
    // Open Cloud owner panel
    if (CLOUD.ready()) fill(slot(host, 'x-owner'), async () => {
      let u;
      try { u = await universeOC(d.universeId); }
      catch (e) { return section('Open Cloud', '', `<p class="note">Your key can't manage this experience${e.status === 403 || e.status === 401 ? '' : ': ' + esc(e.message)}. Owner tools appear here for experiences your key has permissions for.</p>`); }
      const [ds, bans] = await Promise.all([
        CLOUD.v2(`/universes/${d.universeId}/data-stores`, { query: { maxPageSize: 100 } }).catch(e => e),
        CLOUD.v2(`/universes/${d.universeId}/user-restrictions`, { query: { maxPageSize: 100 } }).catch(e => e),
      ]);
      const cnt = (x, k) => x instanceof Error ? '—' : `${(x[k] || []).length}${x.nextPageToken ? '+' : ''}`;
      const plat = ['desktop', 'mobile', 'tablet', 'console', 'vr'].filter(k => u[k + 'Enabled']).map(k => k === 'vr' ? 'VR' : k[0].toUpperCase() + k.slice(1));
      const age = u.ageRating ? String(u.ageRating).replace(/^AGE_RATING_/, '').replace(/_/g, ' ').replace(/(\d+) PLUS/, '$1+').replace(/^ALL$/, 'All ages').replace('UNSPECIFIED', 'Not set') : '—';
      const ex = { universeId: String(d.universeId), placeId: String(d.placeId), name: d.name };
      setTimeout(() => document.querySelectorAll('[data-ocgo]').forEach(b => b.addEventListener('click', e => { e.preventDefault(); try { localStorage.setItem('studlab-oc-exp', JSON.stringify(ex)); } catch (x) { } App.go(b.dataset.ocgo); })));
      return section('Your experience · Open Cloud', 'owner tools', `<dl class="kv"><dt>Age rating</dt><dd>${esc(age)}</dd><dt>Visibility</dt><dd>${esc(u.visibility || '—')}</dd><dt>Devices</dt><dd>${esc(plat.join(', ') || '—')}</dd><dt>Voice chat</dt><dd>${u.voiceChatEnabled ? 'On' : 'Off'}</dd>${u.privateServerPriceRobux != null ? `<dt>Private server price</dt><dd>${robux(u.privateServerPriceRobux)}</dd>` : ''}<dt>Data stores</dt><dd>${cnt(ds, 'dataStores')}</dd><dt>Ban records</dt><dd>${cnt(bans, 'userRestrictions')}</dd></dl>
        <div class="btns" style="margin-top:12px"><button class="btn sm" data-ocgo="datastores">Data stores</button><button class="btn sec sm" data-ocgo="servers">Servers &amp; Luau</button><button class="btn sec sm" data-ocgo="moderation">Bans</button><button class="btn sec sm" data-ocgo="assets">Assets &amp; places</button></div>`);
    });
    else host.appendChild(Object.assign(document.createElement('div'), { innerHTML: ocNote('for your own experiences: age rating, devices, data stores, bans and one-click owner tools') }));
  }

  // =====================================================================
  // Items
  // =====================================================================
  function item(host, d) {
    const hook = document.createElement('div'); hook.className = 'morehost'; queueMicrotask(() => { host.append(hook); try { More.item(hook, d, { slot, fill }); } catch (e) { console.warn(e); } });
    if (d.kind === 'asset') {
      if (d.limited || d.limitedU || d.collectible) fill(slot(host, 'x-owners'), async () => {
        const r = await API.get('inventory', `/v2/assets/${d.id}/owners?limit=50&sortOrder=Desc`);
        const list = (r.data || []).filter(x => x.owner && x.owner.id);
        if (!list.length) return '';
        const who = await names(list.map(x => x.owner.id));
        return section('Owners', `${list.length} visible, newest first`, `<ul class="rows">${list.map(x => { const o = x.owner && who[x.owner.id]; return `<li><div class="t">${o ? go('profile', o.id, `<b>${esc(o.displayName)}</b><span>@${esc(o.name)}</span>`, '') : '<b>Hidden</b><span>private inventory</span>'}</div><div class="n">${x.serialNumber ? '#' + num(x.serialNumber) : ''}<small>${esc(ago(x.updated))}</small></div></li>`; }).join('')}</ul>`);
      });
      fill(slot(host, 'x-inbundles'), async () => {
        const r = await API.get('catalog', `/v1/assets/${d.id}/bundles?limit=25&sortOrder=Desc`);
        const list = r.data || []; if (!list.length) return '';
        const icons = await API.thumbs('bundle', list.map(b => b.id));
        return section('Part of these bundles', `${list.length}`, `<div class="tiles">${list.map(b => `<a class="tile" href="?q=${encodeURIComponent('https://www.roblox.com/bundles/' + b.id)}#item" data-go="item" data-q="https://www.roblox.com/bundles/${b.id}"><div class="th">${img(icons[b.id], b.name)}</div><div class="tb"><b>${esc(b.name)}</b><span>${esc(b.bundleType || '')}</span></div></a>`).join('')}</div>`);
      });
      fill(slot(host, 'x-file'), async () => {
        const place = d.typeId === 9;
        const can = CLOUD.ready();
        setTimeout(() => { const b = document.getElementById('x-inspect'); if (b) b.addEventListener('click', async () => { b.disabled = true; b.textContent = 'Downloading…'; try { const { bytes } = await CLOUD.download(d.id); await Inspect.addBytes(`${d.name}`, bytes, 'open cloud'); App.go('inspect'); } catch (e) { b.disabled = false; b.textContent = 'Download & inspect'; UI.toast(e.message, 'bad'); } }); });
        return section('The file', '', `<p class="note">${place ? 'This is a place. Download any of its versions with the place downloader.' : can ? 'Download the asset file with your Open Cloud key and open it in the inspector, 3D viewer or animation viewer.' : 'Connect Open Cloud to download this asset’s file and open it in the inspector, 3D viewer or animation viewer.'}</p><div class="btns">${place ? `<a class="btn sm" href="?q=${d.id}#places" data-go="places" data-q="${d.id}">Place downloader</a>` : can ? '<button class="btn sm" id="x-inspect">Download &amp; inspect</button>' : '<a class="btn sec sm" href="#cloud" data-go="cloud">Connect Open Cloud</a>'}<button class="btn sec sm" data-copy="rbxassetid://${d.id}" data-msg="Copied">Copy rbxassetid://${d.id}</button></div>`);
      });
    } else {
      fill(slot(host, 'x-recs'), async () => {
        const [fav, rec] = await Promise.all([API.opt(API.get('catalog', `/v1/favorites/bundles/${d.id}/count`)), API.opt(API.get('catalog', `/v1/bundles/${d.id}/recommendations?numItems=12`))]);
        const list = !API.isErr(rec) && rec.data || [];
        const icons = list.length ? await API.thumbs('bundle', list.map(b => b.id)) : {};
        return section('More', API.isErr(fav) ? '' : `${num(+fav)} favorites`, list.length ? `<h4 class="xh" style="margin-top:0">Similar bundles</h4><div class="tiles">${list.map(b => `<a class="tile" href="?q=${encodeURIComponent('https://www.roblox.com/bundles/' + b.id)}#item" data-go="item" data-q="https://www.roblox.com/bundles/${b.id}"><div class="th">${img(icons[b.id], b.name)}</div><div class="tb"><b>${esc(b.name)}</b><span>${b.product && b.product.priceInRobux ? robux(b.product.priceInRobux) : ''}</span></div></a>`).join('')}</div>` : '<p class="empty">No similar bundles.</p>');
      });
    }
  }

  // =====================================================================
  // Communities
  // =====================================================================
  function group(host, d) {
    const hook = document.createElement('div'); hook.className = 'morehost'; queueMicrotask(() => { host.append(hook); try { More.group(hook, d, { slot, fill }); } catch (e) { console.warn(e); } });
    fill(slot(host, 'x-rel'), async () => {
      const [al, en] = await Promise.all(['allies', 'enemies'].map(t => API.opt(API.get('groups', `/v1/groups/${d.id}/relationships/${t}?model.startRowIndex=0&model.maxRows=50`))));
      const A = API.isErr(al) ? [] : al.relatedGroups || [], E = API.isErr(en) ? [] : en.relatedGroups || [];
      if (!A.length && !E.length) return '';
      const icons = await API.thumbs('group', [...A, ...E].map(g => g.id));
      const list = gs => `<ul class="rows">${gs.map(g => `<li><div class="ic">${img(icons[g.id], g.name)}</div>${go('group', g.id, `<b>${esc(g.name)}</b><span>${compact(g.memberCount || 0)} members</span>`)}</li>`).join('')}</ul>`;
      return section('Allies & enemies', `${A.length} allies · ${E.length} enemies`, `${A.length ? `<h4 class="xh" style="margin-top:0">Allies</h4>${list(A)}` : ''}${E.length ? `<h4 class="xh">Enemies</h4>${list(E)}` : ''}`);
    });
    if (CLOUD.ready()) fill(slot(host, 'x-members'), async () => {
      let m, roles;
      try { [m, roles] = await Promise.all([CLOUD.v2(`/groups/${d.id}/memberships`, { query: { maxPageSize: 100 } }), CLOUD.v2(`/groups/${d.id}/roles`, { query: { maxPageSize: 20 } }).catch(() => ({}))]); }
      catch (e) { return section('Members · Open Cloud', '', `<p class="note">${esc(e.message)}</p>`); }
      const rn = {}; for (const r of roles.groupRoles || []) rn[r.path] = r.displayName;
      const list = m.groupMemberships || [];
      const who = await names(list.map(x => String(x.user).split('/').pop()));
      return section('Members · Open Cloud', `${list.length}${m.nextPageToken ? '+' : ''} shown`, `<ul class="rows">${list.map(x => { const id = String(x.user).split('/').pop(), u = who[id]; return `<li><div class="t">${go('profile', id, `<b>${esc(u ? u.displayName : id)}</b><span>${u ? '@' + esc(u.name) : ''}</span>`, '')}</div><div class="n">${esc(rn[x.role] || String(x.role || '').split('/').pop())}<small>role</small></div></li>`; }).join('')}</ul>`);
    });
    else host.appendChild(Object.assign(document.createElement('div'), { innerHTML: ocNote('the member list with everyone’s roles') }));
  }

  return { profile, game, item, group, linksIn };
})();
