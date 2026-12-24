// Studlab "Explore" area: charts, catalog search, compare, trade and Robux calculators, Roblox status.
// Inspired by RoValra features, written from scratch on Roblox's public APIs.
const Explore = (() => {
  const { $, esc, num, compact, robux, img, ago, date, errBox, section, store, toast } = UI;
  const isE = v => v instanceof Error;
  const head = (t, p) => `<section class="vh"><h1>${t}</h1><p>${p}</p></section>`;
  const wait = h => `<div class="sk" style="height:${h}px"></div>`;
  const link = (view, q, inner, cls = '') => `<a class="${cls}" href="?q=${encodeURIComponent(q)}#${view}" data-go="${view}" data-q="${esc(String(q))}">${inner}</a>`;
  const opts = (xs, v) => xs.map(([k, n]) => `<option value="${esc(k)}"${String(k) === String(v) ? ' selected' : ''}>${esc(n)}</option>`).join('');
  const alive = el => el && el.isConnected;

  // ---------- charts ----------
  const rate = g => { const t = (g.totalUpVotes || 0) + (g.totalDownVotes || 0); return t ? Math.round(g.totalUpVotes / t * 100) : null; };
  const chartTile = (g, icons, i) => `<a class="tile" href="?q=${g.rootPlaceId}#game" data-go="game" data-q="${g.rootPlaceId}"><div class="th">${img(icons[g.universeId], g.name)}${i ? `<span class="rank">${i}</span>` : ''}</div><div class="tb"><b>${esc(g.name)}</b><span>${compact(g.playerCount || 0)} playing</span><span>${rate(g) == null ? 'No votes yet' : rate(g) + '% liked'}</span></div></a>`;
  async function sorts(device, country, token) {
    const j = await API.get('apis', `/explore-api/v1/get-sorts?sessionId=studlab&device=${encodeURIComponent(device)}&country=${encodeURIComponent(country)}${token ? '&sortsPageToken=' + encodeURIComponent(token) : ''}`);
    return { next: j.nextSortsPageToken || '', sorts: (j.sorts || []).filter(s => s.contentType === 'Games' && (s.games || []).length), filters: ((j.sorts || []).find(s => s.contentType === 'Filters') || {}).filters || [] };
  }
  function charts(root) {
    let device = 'computer', country = 'all', open = null, data = null, icons = {}, my = 0, more = '';
    root.innerHTML = head('Charts', 'What people are playing right now, straight from Roblox’s own charts.') + `
      <div class="toolbar wrapl"><select class="filter" id="c-dev" aria-label="Device"><option value="computer">Computer</option></select><select class="filter" id="c-cty" aria-label="Location"><option value="all">All locations</option></select><input class="filter" id="c-f" type="search" placeholder="Filter by name or genre" aria-label="Filter by name or genre"><select class="filter" id="c-mat" aria-label="Maturity"><option value="">Any maturity</option><option value="minimal">Minimal</option><option value="mild">Mild</option><option value="moderate">Moderate</option></select><button class="btn sm" id="c-roll">Random experience</button></div><div id="c-out">${wait(320)}</div>`;
    const all = () => { const m = new Map(); (data || []).forEach(s => s.games.forEach(g => m.set(g.universeId, g))); return [...m.values()]; };
    const keep = g => { const f = $('c-f').value.trim().toLowerCase(), m = $('c-mat').value; return (!f || (g.name + ' ' + (g.genreL1 || '')).toLowerCase().includes(f)) && (!m || g.contentMaturity === m); };
    // Well-liked but quiet: our own rule, computed from the charts that are loaded.
    const gems = () => all().filter(g => g.playerCount < 3000 && (g.totalUpVotes + g.totalDownVotes) >= 200 && rate(g) >= 90).sort((a, b) => rate(b) - rate(a) || a.playerCount - b.playerCount);
    async function draw() {
      const out = $('c-out'); if (!alive(out) || !data) return; const n = ++my;
      let lists = data.map(s => ({ id: s.sortId, name: s.sortDisplayName, info: (s.topicLayoutData || {}).infoText || '', games: s.games.filter(keep) }));
      const gm = gems().filter(keep); if (gm.length) lists.push({ id: '_gems', name: 'Hidden gems', info: 'From the charts on this page: at least 90% liked, with fewer than 3,000 people playing.', games: gm });
      if (open) lists = lists.filter(l => l.id === open);
      lists = lists.filter(l => l.games.length);
      const show = l => open ? l.games : l.games.slice(0, 12);
      const need = [...new Set(lists.flatMap(l => show(l).map(g => g.universeId)))].filter(id => !icons[id]);
      const paint = () => { out.innerHTML = lists.length ? lists.map(l => `<section class="chartrow"><div class="sh"><div><h2>${esc(l.name)}</h2>${l.info ? `<p>${esc(l.info)}</p>` : ''}</div>${open ? '<button class="btn sec sm" data-open="">Back to all charts</button>' : l.games.length > 12 ? `<button class="btn sec sm" data-open="${esc(l.id)}">Show all ${l.games.length}</button>` : ''}</div><div class="tiles games${open ? '' : ' strip1'}">${show(l).map((g, i) => chartTile(g, icons, i + 1)).join('')}</div></section>`).join('') + (more && !open ? '<div class="btns"><button class="btn sec" id="c-more">Load more charts</button></div>' : '') : '<div class="card pad"><p class="empty">Nothing in the charts matches that filter.</p></div>';
        Lookups.bindGo(out); out.querySelectorAll('[data-open]').forEach(b => b.addEventListener('click', () => { open = b.dataset.open || null; draw(); scrollTo({ top: 0 }); }));
        const mb = $('c-more'); if (mb) mb.addEventListener('click', async () => { mb.disabled = true; try { const r = await sorts(device, country, more); more = r.next; data = data.concat(r.sorts.filter(s => !data.some(x => x.sortId === s.sortId))); draw(); } catch (e) { mb.disabled = false; toast(e.message, 'bad'); } }); };
      paint(); if (need.length) { Object.assign(icons, await API.thumbs('game', need)); if (n === my && alive(out)) paint(); }
    }
    async function load() {
      const n = ++my; $('c-out').innerHTML = wait(320); open = null;
      try {
        const r = await sorts(device, country); if (n !== my || !alive($('c-out'))) return;
        data = r.sorts; more = r.next;
        for (const f of r.filters) { const el = f.filterType === 'device' ? $('c-dev') : f.filterType === 'country' ? $('c-cty') : null; if (el) el.innerHTML = opts((f.filterOptions || []).map(o => [o.optionId, o.optionDisplayName]), f.filterType === 'device' ? device : country); }
        draw();
      } catch (e) { if (n === my && alive($('c-out'))) $('c-out').innerHTML = `<div class="card pad">${errBox(e)}</div>`; }
    }
    $('c-dev').addEventListener('change', e => { device = e.target.value; load(); }); $('c-cty').addEventListener('change', e => { country = e.target.value; load(); });
    $('c-f').addEventListener('input', draw); $('c-mat').addEventListener('change', draw);
    $('c-roll').addEventListener('click', () => { const xs = all().filter(keep); if (!xs.length) return toast('No experience to pick from yet.', 'bad'); App.go('game', String(xs[Math.floor(Math.random() * xs.length)].rootPlaceId)); });
    load();
  }
  // Small strip for the home page
  async function popular(el) {
    try {
      const r = await sorts('computer', 'all'), s = r.sorts.find(x => /playing/i.test(x.sortId)) || r.sorts[0]; if (!s) return;
      const gs = s.games.slice(0, 8), ic = await API.thumbs('game', gs.map(g => g.universeId)); if (!alive(el)) return;
      el.innerHTML = `<div class="sh"><h2>${esc(s.sortDisplayName)}</h2>${link('charts', '', 'All charts', 'linkish')}</div><div class="tiles games strip1">${gs.map((g, i) => chartTile(g, ic, i + 1)).join('')}</div>`; Lookups.bindGo(el);
    } catch (e) { }
  }

  // ---------- catalog ----------
  function catalog(root, q) {
    let cursor = '', items = [], my = 0, cats = null;
    root.innerHTML = head('Catalog search', 'Search the whole marketplace with every filter, including items that are off sale.') + `
      <form class="card pad catform" id="k-f"><input class="field wide" id="k-q" type="search" placeholder="Item name" aria-label="Item name" value="${esc(q || '')}">
        <select class="field" id="k-cat" aria-label="Category"><option value="1">All items</option></select><select class="field" id="k-sub" aria-label="Subcategory" disabled><option value="">Every type</option></select>
        <select class="field" id="k-sort" aria-label="Sort by">${opts([[0, 'Most relevant'], [1, 'Most favorited'], [2, 'Best selling'], [3, 'Newest'], [4, 'Price: low to high'], [5, 'Price: high to low']], 0)}</select>
        <select class="field" id="k-sale" aria-label="Item kind">${opts([['1', 'Limited or not'], ['2', 'Limited only']], '1')}</select>
        <input class="field" id="k-by" type="search" placeholder="Creator name" aria-label="Creator name"><input class="field" id="k-min" type="number" min="0" placeholder="Lowest price" aria-label="Lowest price"><input class="field" id="k-max" type="number" min="0" placeholder="Highest price" aria-label="Highest price">
        <label class="tick"><input type="checkbox" id="k-off"> Include off-sale items</label><button class="btn" type="submit">Search</button></form><div id="k-out"></div>`;
    API.get('catalog', '/v1/categories').then(c => {
      if (!Array.isArray(c) || !alive($('k-cat'))) return; cats = c.filter(x => x.categoryId != null);
      $('k-cat').innerHTML = opts(cats.map(x => [x.categoryId, x.name || x.category]), 1);
    }).catch(() => { });
    $('k-cat').addEventListener('change', () => { const c = (cats || []).find(x => String(x.categoryId) === $('k-cat').value), s = (c && c.subcategories || []).filter(x => x.subcategoryId != null); $('k-sub').innerHTML = opts([['', 'Every type'], ...s.map(x => [x.subcategoryId, x.name || x.subcategory])], ''); $('k-sub').disabled = !s.length; });
    const path = () => {
      const p = new URLSearchParams({ Category: $('k-cat').value || '1', Limit: '30', SortType: $('k-sort').value, SalesTypeFilter: $('k-sale').value });
      for (const [k, id] of [['Keyword', 'k-q'], ['Subcategory', 'k-sub'], ['CreatorName', 'k-by'], ['MinPrice', 'k-min'], ['MaxPrice', 'k-max']]) { const v = $(id).value.trim(); if (v) p.set(k, v); }
      if ($('k-off').checked) p.set('IncludeNotForSale', 'true'); if (cursor) p.set('Cursor', cursor); return '/v2/search/items/details?' + p;
    };
    async function run(fresh) {
      const n = ++my, out = $('k-out'); if (fresh) { cursor = ''; items = []; out.innerHTML = wait(260); }
      try {
        const j = await API.get('catalog', path()); const got = (j.data || []); if (n !== my || !alive(out)) return;
        const ic = await icons(got); got.forEach(x => { x.icon = ic[x.itemType + x.id]; }); if (n !== my || !alive(out)) return;
        items = items.concat(got); cursor = j.nextPageCursor || '';
        out.innerHTML = items.length ? `<div class="card pad"><div class="tiles">${items.map(itemTile).join('')}</div>${cursor ? '<div class="btns" style="margin-top:18px"><button class="btn sec" id="k-more">Load more</button></div>' : ''}</div>` : '<div class="card pad"><p class="empty">No items match. Try fewer filters.</p></div>';
        Lookups.bindGo(out); const m = $('k-more'); if (m) m.addEventListener('click', () => { m.disabled = true; m.textContent = 'Loading…'; run(false); });
      } catch (e) { if (n === my && alive(out)) { if (fresh) out.innerHTML = `<div class="card pad">${errBox(e)}</div>`; else { toast(e.message, 'bad'); const m = $('k-more'); if (m) { m.disabled = false; m.textContent = 'Load more'; } } } }
    }
    $('k-f').addEventListener('submit', e => { e.preventDefault(); App.setQuery($('k-q').value.trim()); run(true); });
    run(true);
  }
  async function icons(items) {
    const [a, b] = await Promise.all([API.thumbs('asset', items.filter(x => x.itemType !== 'Bundle').map(x => x.id)), API.thumbs('bundle', items.filter(x => x.itemType === 'Bundle').map(x => x.id))]);
    const o = {}; for (const x of items) o[x.itemType + x.id] = (x.itemType === 'Bundle' ? b : a)[x.id]; return o;
  }
  const onSale = x => !(x.priceStatus && /off sale/i.test(x.priceStatus));
  const itemTile = x => { const bun = x.itemType === 'Bundle', q = bun ? 'https://www.roblox.com/bundles/' + x.id : String(x.id), lim = (x.itemRestrictions || []).some(r => /limited|collectible/i.test(r)); const p = x.hasResellers && x.lowestResalePrice ? x.lowestResalePrice : x.price ?? x.lowestPrice;
    return `<a class="tile" href="?q=${encodeURIComponent(q)}#item" data-go="item" data-q="${esc(q)}"><div class="th">${img(x.icon, x.name)}${lim ? '<span class="badge">Limited</span>' : ''}</div><div class="tb"><b>${esc(x.name)}</b><span>${onSale(x) ? robux(p) : 'Off sale'}</span><span>${esc(x.creatorName ? 'by ' + x.creatorName : '')}</span></div></a>`; };

  // ---------- compare two accounts ----------
  function compare(root, q) {
    const [a0, b0] = String(q || '').split('|');
    root.innerHTML = head('Compare accounts', 'Put two accounts side by side and see what they have in common.') + `<form class="card pad catform" id="v-f"><input class="field" id="v-a" type="search" placeholder="First username or ID" aria-label="First username or ID" value="${esc(a0 || '')}"><input class="field" id="v-b" type="search" placeholder="Second username or ID" aria-label="Second username or ID" value="${esc(b0 || '')}"><button class="btn" type="submit">Compare</button></form><div id="v-out"></div>`;
    let my = 0;
    async function run() {
      const n = ++my, A = $('v-a').value.trim(), B = $('v-b').value.trim(), out = $('v-out'); if (!A || !B) return; App.setQuery(A + '|' + B); out.innerHTML = wait(300);
      try {
        const one = async x => { const f = await API.findUser(x); if (!f.id) throw new Error(`No account is called “${x}”.`); return API.profile(f.id); };
        const [a, b] = await Promise.all([one(A), one(B)]); if (n !== my || !alive(out)) return;
        const arr = v => Array.isArray(v) ? v : [], sum = d => Array.isArray(d.games) ? d.games.reduce((s, g) => s + g.visits, 0) : null;
        const val = v => typeof v === 'number' ? v : null, cnt = v => Array.isArray(v) ? v.length : null;
        const row = (t, x, y, f = compact) => `<tr><th scope="row">${t}</th>${[[x, y], [y, x]].map(([p, o]) => `<td${p != null && o != null && p > o ? ' class="win"' : ''}>${p == null ? '—' : esc(f(p))}</td>`).join('')}</tr>`;
        const both = (x, y) => { const s = new Set(arr(y).map(g => g.id)); return arr(x).filter(g => s.has(g.id)); };
        const gr = both(a.groups, b.groups), fv = both(a.favorites, b.favorites), wr = both((a.avatar || {}).assets, (b.avatar || {}).assets);
        const face = d => `<th scope="col">${link('profile', d.id, `<span class="cface">${img(d.headshot, '')}</span><b>${esc(d.displayName)}</b><small>@${esc(d.name)}</small>`)}</th>`;
        out.innerHTML = `<div class="sheet"><div class="card"><div class="pad tscroll"><table class="cmp"><thead><tr><td></td>${face(a)}${face(b)}</tr></thead><tbody>
          ${row('Account age', a.created && Date.now() - new Date(a.created), b.created && Date.now() - new Date(b.created), v => UI.age(Date.now() - v))}${row('Friends', val(a.friends), val(b.friends))}${row('Followers', val(a.followers), val(b.followers))}${row('Following', val(a.followings), val(b.followings))}${row('Experiences', cnt(a.games), cnt(b.games))}${row('Creation visits', sum(a), sum(b))}${row('Communities', cnt(a.groups), cnt(b.groups))}${row('Favorites', cnt(a.favorites), cnt(b.favorites))}${row('Past usernames', cnt(a.pastNames), cnt(b.pastNames))}</tbody></table></div></div>
          ${section('Shared communities', `${gr.length}`, gr.length ? `<ul class="rows cols2">${gr.map(g => { const o = arr(b.groups).find(x => x.id === g.id); return `<li><div class="ic">${img(g.icon, '')}</div>${link('group', g.id, `<b>${esc(g.name)}</b><span>${esc(g.role)} and ${esc(o.role)}</span>`, 't')}</li>`; }).join('')}</ul>` : '<p class="empty">None.</p>')}
          ${section('Shared favorite experiences', `${fv.length}`, fv.length ? `<div class="tiles games">${fv.map(g => link('game', g.placeId || g.id, `<div class="th">${img(g.icon, '')}</div><div class="tb"><b>${esc(g.name)}</b></div>`, 'tile')).join('')}</div>` : '<p class="empty">None in the 100 newest favorites of each.</p>')}
          ${wr.length ? section('Both are wearing', `${wr.length}`, `<div class="tiles small">${wr.map(x => link('item', x.id, `<div class="th">${img(x.icon, '')}</div><div class="tb"><b>${esc(x.name)}</b></div>`, 'tile')).join('')}</div>`) : ''}</div><p class="note" style="margin-top:12px">Roblox only shows friend lists to signed-in people, so mutual friends can’t be listed here.</p>`;
        Lookups.bindGo(out); Lookups.clip(out);
      } catch (e) { if (n === my && alive(out)) out.innerHTML = `<div class="card pad">${errBox(e)}</div>`; }
    }
    $('v-f').addEventListener('submit', e => { e.preventDefault(); run(); }); if (a0 && b0) run();
  }

  // ---------- trade calculator ----------
  function trade(root) {
    const sv = store.get('studlab-trade', null), sides = sv && Array.isArray(sv) && sv.length === 2 ? sv : [{ items: [], robux: 0 }, { items: [], robux: 0 }];
    root.innerHTML = head('Trade calculator', 'Compare both sides of a trade by recent average price (RAP) before you send it.') + `<div class="trade">${['You give', 'You get'].map((t, i) => `<section class="card pad stack g12" data-side="${i}"><h2>${t}</h2><form class="addrow"><input class="field" type="search" placeholder="Limited item: ID, link or name" aria-label="Add an item to ${t}"><button class="btn sm" type="submit">Add</button></form><div class="found"></div><ul class="rows titems"></ul><label class="rbx">Robux added<input class="field" type="number" min="0" step="1" value="${+sides[i].robux || ''}" placeholder="0"></label><button class="linkish" type="button" data-load>Pick from an account’s limiteds</button></section>`).join('')}</div><section class="card pad" id="t-sum" aria-live="polite"></section>`;
    const tot = s => s.items.reduce((n, x) => n + (x.rap || 0), 0) + Math.floor((+s.robux || 0) * .7);
    function draw() {
      store.set('studlab-trade', sides);
      sides.forEach((s, i) => { const el = root.querySelector(`[data-side="${i}"]`); el.querySelector('.titems').innerHTML = s.items.map((x, k) => `<li><div class="ic">${img(x.icon, '')}</div>${link('item', x.id, `<b>${esc(x.name)}</b><span>${x.hot ? 'RAP looks inflated' : x.lowest ? 'lowest seller ' + robux(x.lowest) : 'RAP'}</span>`, 't')}<div class="n">${robux(x.rap || 0)}</div><button class="ib" data-rm="${k}" aria-label="Remove ${esc(x.name)}">✕</button></li>`).join(''); Lookups.bindGo(el.querySelector('.titems')); el.querySelectorAll('[data-rm]').forEach(b => b.addEventListener('click', () => { s.items.splice(+b.dataset.rm, 1); draw(); })); });
      const [g, r] = sides.map(tot), d = r - g, pc = g ? Math.round(d / g * 100) : 0, hot = sides[1].items.some(x => x.hot);
      $('t-sum').innerHTML = !g && !r ? '<p class="empty">Add items to both sides to see the difference.</p>' : `<div class="verdict ${d > 0 ? 'up' : d < 0 ? 'down' : ''}"><b>${d === 0 ? 'Even trade' : `You ${d > 0 ? 'gain' : 'lose'} ${robux(Math.abs(d))}`}</b><span>${robux(g)} for ${robux(r)}${g && d ? `, ${d > 0 ? '+' : '−'}${Math.abs(pc)}%` : ''}</span></div>${hot ? '<p class="err" style="margin-top:12px">An item you would get has a RAP well above its usual price. Check its price history before you accept.</p>' : ''}<p class="note" style="margin-top:12px">Added Robux count at 70%, because Roblox takes a 30% fee. RAP is Roblox’s own average, not a trading site’s value: rare items often trade far from it.</p>`;
    }
    const add = (i, x) => { if (sides[i].items.length >= 4) return toast('Roblox allows up to 4 items on each side.', 'bad'); sides[i].items.push(x); draw(); };
    root.querySelectorAll('[data-side]').forEach(el => {
      const i = +el.dataset.side, box = el.querySelector('.found'), inp = el.querySelector('.addrow input');
      const put = async f => { box.innerHTML = wait(44); try { const d = await API.item(f); if (!d.resale || isE(d.resale) || !d.resale.rap) throw new Error(`${d.name} has no resale data, so it can’t be valued.`); box.innerHTML = ''; inp.value = ''; add(i, { id: d.id, name: d.name, icon: d.image, rap: d.resale.rap, lowest: d.lowest || 0, hot: inflated(d.resale) }); } catch (e) { box.innerHTML = errBox(e); } };
      el.querySelector('.addrow').addEventListener('submit', async e => { e.preventDefault(); const v = inp.value.trim(); if (!v) return; box.innerHTML = wait(44);
        try { const p = API.parseLink(v); if (p.id) return put({ assetId: p.id }); const j = await API.get('catalog', `/v2/search/items/details?Keyword=${encodeURIComponent(v)}&Category=1&SalesTypeFilter=2&IncludeNotForSale=true&Limit=10`), xs = (j.data || []).filter(x => x.itemType === 'Asset').slice(0, 5); if (!xs.length) throw new Error('No limited item matches that name.');
          const ic = await icons(xs); box.innerHTML = `<ul class="rows">${xs.map(x => `<li><div class="ic">${img(ic['Asset' + x.id], '')}</div><div class="t"><b>${esc(x.name)}</b></div><button type="button" class="btn sec sm" data-add="${x.id}">Add</button></li>`).join('')}</ul>`; box.querySelectorAll('[data-add]').forEach(b => b.addEventListener('click', () => put({ assetId: b.dataset.add }))); } catch (x) { box.innerHTML = errBox(x); } });
      el.querySelector('.rbx input').addEventListener('input', e => { sides[i].robux = Math.max(0, Math.floor(+e.target.value || 0)); draw(); });
      el.querySelector('[data-load]').addEventListener('click', () => { box.innerHTML = '<form class="addrow"><input class="field" type="search" placeholder="Username or ID" aria-label="Username or ID"><button class="btn sm" type="submit">Load</button></form><div></div>'; const f = box.querySelector('form'), o = f.nextElementSibling; f.querySelector('input').focus();
        f.addEventListener('submit', async e => { e.preventDefault(); o.innerHTML = wait(80); try { const u = await API.findUser(f.querySelector('input').value.trim()); if (!u.id) throw new Error('No account has that name.'); const xs = (await API.pages('inventory', `/v1/users/${u.id}/assets/collectibles?limit=100&sortOrder=Desc`, 'data', 500)).sort((a, b) => (b.recentAveragePrice || 0) - (a.recentAveragePrice || 0)).slice(0, 40); if (!xs.length) throw new Error('This account has no limited items, or its inventory is private.'); const ic = await API.thumbs('asset', xs.map(x => x.assetId));
          o.innerHTML = `<ul class="rows pickl">${xs.map((x, k) => `<li><div class="ic">${img(ic[x.assetId], '')}</div><div class="t"><b>${esc(x.name)}</b><span>${robux(x.recentAveragePrice || 0)}</span></div><button type="button" class="btn sec sm" data-k="${k}">Add</button></li>`).join('')}</ul>`; o.querySelectorAll('[data-k]').forEach(b => b.addEventListener('click', async () => { const x = xs[+b.dataset.k]; b.disabled = true; let z = { id: x.assetId, name: x.name, icon: ic[x.assetId], rap: x.recentAveragePrice || 0 }; try { const d = await API.item({ assetId: x.assetId }); if (d.resale && !isE(d.resale) && d.resale.rap) z = { ...z, rap: d.resale.rap, lowest: d.lowest || 0, hot: inflated(d.resale) }; } catch (e) { } b.disabled = false; add(i, z); })); } catch (x) { o.innerHTML = errBox(x); } }); });
    });
    draw();
  }
  // RAP far above the middle price of the last 180 days usually means someone bought it once at a silly price.
  function inflated(rs) {
    const cut = Date.now() - 180 * 864e5, v = (rs.prices || []).filter(p => p.t >= cut).map(p => p.v).sort((a, b) => a - b);
    return v.length >= 8 && rs.rap > v[Math.floor(v.length / 2)] * 1.35;
  }

  // ---------- Robux calculator ----------
  function robuxCalc(root) {
    const RATES = [['0.0038', 'Standard rate, $0.0038'], ['0.0054', 'US 18+ rate, $0.0054'], ['0.0035', 'Earned before Sep 5, 2025, $0.0035']];
    root.innerHTML = head('Robux calculator', 'Prices, fees and cash-out in both directions. Change any box and the others follow.') + `<div class="trade"><section class="card pad stack g14"><h2>Selling passes and products</h2><label class="rbx">Price buyers pay<input class="field" type="number" min="0" id="r-p" value="100"></label><label class="rbx">You receive (70%)<input class="field" type="number" min="0" id="r-g"></label><p class="note" id="r-n"></p></section>
      <section class="card pad stack g14"><h2>Developer Exchange</h2><label class="rbx">Rate<select class="field" id="r-r">${opts(RATES, '0.0038')}</select></label><label class="rbx">Earned Robux<input class="field" type="number" min="0" id="r-e" value="30000"></label><label class="rbx">US dollars<input class="field" type="number" min="0" step="0.01" id="r-u"></label><p class="note" id="r-m"></p></section></div>
      <p class="note">Rates are from <a href="https://create.roblox.com/docs/production/monetization/developer-exchange" target="_blank" rel="noopener">Roblox’s Developer Exchange page</a>, checked December 2026, and can change. Payout fees, currency conversion and tax are not included.</p>`;
    const v = id => Math.max(0, +$(id).value || 0);
    const gross = g => { let p = Math.ceil(g / .7 - 1e-9); while (Math.floor(p * .7 + 1e-9) < g) p++; return p; };
    const fee = () => { $('r-n').textContent = `Roblox keeps R$ ${num(v('r-p') - v('r-g'))}. To receive R$ 1,000, charge R$ ${num(gross(1000))}.`; };
    const min = () => { const e = v('r-e'); $('r-m').textContent = e < 30000 ? `You need at least 30,000 Earned Robux to cash out: ${num(30000 - Math.floor(e))} to go.` : 'Enough to cash out, if your account meets Roblox’s other requirements.'; };
    $('r-p').addEventListener('input', () => { $('r-g').value = Math.floor(v('r-p') * .7 + 1e-9); fee(); }); $('r-g').addEventListener('input', () => { $('r-p').value = gross(v('r-g')); fee(); });
    const usd = () => { $('r-u').value = (v('r-e') * +$('r-r').value).toFixed(2); min(); }; $('r-e').addEventListener('input', usd); $('r-r').addEventListener('change', usd);
    $('r-u').addEventListener('input', () => { $('r-e').value = Math.ceil(v('r-u') / +$('r-r').value - 1e-6); min(); });
    $('r-g').value = 70; fee(); usd();
  }

  // ---------- Roblox status and builds ----------
  const outside = async (u, kind) => { const r = await fetch(u, { cache: 'no-store' }); if (!r.ok) throw new Error('Roblox answered ' + r.status + '.'); return r[kind](); };
  const text = h => { const d = new DOMParser().parseFromString(String(h || ''), 'text/html'); return d.body.textContent.trim(); };
  function status(root) {
    root.innerHTML = head('Roblox status', 'Service health, current versions and the newest builds.') + `<div class="sheet"><div id="s-a">${wait(180)}</div><div id="s-b"></div><div id="s-c"></div></div>`;
    const put = async (id, title, fn) => { let h; try { h = await fn(); } catch (e) { h = section(title, '', errBox(e)); } const el = $(id); if (alive(el)) { el.innerHTML = h; Lookups.bindCopies(el); Lookups.clip(el.parentElement); } };
    put('s-a', 'Services', async () => {
      const r = (await outside('https://4277980205320394.hostedstatus.com/1.0/status/59db90dbcdeb2f04dadcf16d', 'json')).result, o = r.status_overall || {}, ok = s => /operational/i.test(s || '');
      const inc = (r.incidents || []).map(x => `<div class="shout"><b>${esc(x.name)}</b> <span class="note">${esc(ago(x.datetime_open))}</span><p class="desc">${esc(text(((x.messages || []).slice(-1)[0] || {}).details))}</p></div>`).join('');
      const mt = [...((r.maintenance || {}).active || []), ...((r.maintenance || {}).upcoming || [])].map(x => `<div class="shout"><b>Maintenance: ${esc(x.name)}</b> <span class="note">${esc(date(x.datetime_planned_start))}</span></div>`).join('');
      return section('Services', `Roblox updated this ${ago(o.updated)}`, `<p class="health ${ok(o.status) ? 'up' : 'down'}"><span class="dot2"></span><b>${ok(o.status) ? 'Everything is working' : esc(o.status || 'Unknown')}</b></p>${inc}${mt}<div class="svc">${(r.status || []).map(g => `<div><h4>${esc(g.name)}</h4><ul>${(g.containers || [{ name: g.name, status: g.status }]).map(c => `<li><span class="dot2 ${ok(c.status) ? 'up' : 'down'}"></span>${esc(c.name)}${ok(c.status) ? '' : ` <b>${esc(c.status)}</b>`}</li>`).join('')}</ul></div>`).join('')}</div>`);
    });
    put('s-b', 'Current versions', async () => {
      const xs = [['WindowsPlayer', 'Player for Windows'], ['MacPlayer', 'Player for Mac'], ['WindowsStudio64', 'Studio for Windows'], ['MacStudio', 'Studio for Mac']], rs = await Promise.all(xs.map(([k]) => API.opt(API.get('clientsettings', `/v2/client-version/${k}`))));
      if (rs.every(API.isErr)) throw rs[0].__error;
      return section('Current versions', '', `<ul class="rows">${xs.map(([k, n], i) => API.isErr(rs[i]) ? '' : `<li><div class="t"><b>${n}</b><span class="mono">${esc(rs[i].clientVersionUpload)}</span></div><div class="n">${esc(rs[i].version)}</div><button class="ib" data-copy="${esc(rs[i].clientVersionUpload)}" data-msg="Version hash copied" aria-label="Copy version hash">⧉</button></li>`).join('')}</ul>`);
    });
    put('s-c', 'Newest builds', async () => {
      const t = await outside('https://setup.rbxcdn.com/DeployHistory.txt', 'text'), rx = /^(New|Revert) (\S+) (\S+) at (\d+)\/(\d+)\/(\d+) (\d+):(\d+):(\d+) (AM|PM)(?:.*?file ver\w*: ([\d, ]+))?/;
      const xs = t.trim().split(/\r?\n/).slice(-80).map(l => l.match(rx)).filter(Boolean).reverse().slice(0, 40); if (!xs.length) return '';
      const N = { WindowsPlayer: 'Player', Studio64: 'Studio', Studio: 'Studio (32-bit)' };
      return section('Newest builds', 'from Roblox’s deploy log', `<ul class="rows">${xs.map(m => `<li><div class="t"><b>${esc(N[m[2]] || m[2])}${m[1] === 'Revert' ? '<span class="chip warn">rolled back</span>' : ''}</b><span>${/hidden/.test(m[3]) ? 'hash not published' : esc(m[3])}</span></div><div class="n">${esc((m[11] || '').replace(/, */g, '.').replace(/[. ]+$/, ''))}<small>${esc(date(`${m[6]}-${m[4].padStart(2, '0')}-${m[5].padStart(2, '0')}T12:00:00`))}</small></div></li>`).join('')}</ul>`);
    });
  }
  return { charts, catalog, compare, trade, robux: robuxCalc, status, popular, inflated, itemTile, icons };
})();
