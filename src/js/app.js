// Studlab app shell: routing, navigation, themes, home, settings, global search / paste / drop.
const App = (() => {
  const { $, esc, img, toast, store, compact } = UI;
  const ICON = {
    home: '<path d="M3 11 12 4l9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1Z"/>',
    profile: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4.5-6 8-6s7 2 8 6"/>',
    game: '<rect x="3" y="7" width="18" height="11" rx="4"/><path d="M8 11v3M6.5 12.5h3M15.5 12h.01M18 13.5h.01"/>',
    item: '<path d="M4 9c0-3 3.5-5 8-5s8 2 8 5H4Z"/><path d="M2 9h20M7 9v2a5 5 0 0 0 10 0V9"/>',
    group: '<circle cx="9" cy="8" r="3"/><circle cx="17" cy="9" r="2.5"/><path d="M3 20c.6-3.4 3-5 6-5s5.4 1.6 6 5M15 15.5c2.6-.4 5 1 5.8 4.5"/>',
    convert: '<path d="M12 2 21 7v10l-9 5-9-5V7Z"/><path d="M3 7l9 5 9-5M12 12v10"/>',
    bulk: '<path d="M12 3v12M7 10l5 5 5-5M4 21h16"/>',
    places: '<path d="M3 21h18M5 21V9l7-5 7 5v12"/><path d="M12 11v6M9.5 14.5 12 17l2.5-2.5"/>',
    links: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
    inspect: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4M8 11h6M11 8v6"/>',
    viewer: '<path d="M12 2 21 7v10l-9 5-9-5V7Z"/><path d="m3 7 9 5 9-5M12 12v10"/><circle cx="12" cy="12" r="1.5"/>',
    anim: '<circle cx="12" cy="5" r="2.2"/><path d="M12 8v6l-3 7M12 14l3 7M7 10l5-1 5 3"/>',
    cloud: '<path d="M7 18a5 5 0 0 1-.6-9.96A6 6 0 0 1 18 9a4.5 4.5 0 0 1-.5 9Z"/>',
    datastores: '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>',
    servers: '<rect x="3" y="4" width="18" height="7" rx="2"/><rect x="3" y="13" width="18" height="7" rx="2"/><path d="M7 7.5h.01M7 16.5h.01"/>',
    moderation: '<path d="M12 3 4 6v6c0 4.5 3.4 8.3 8 9 4.6-.7 8-4.5 8-9V6Z"/><path d="m9 9 6 6M15 9l-6 6"/>',
    assets: '<path d="M12 16V4M7 9l5-5 5 5M4 20h16"/>',
    console: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="m7 9 3 3-3 3M13 15h4"/>',
    charts: '<path d="M4 20V10M10 20V4M16 20v-8M22 20H2"/>',
    catalog: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4M8 9h6M8 13h4"/>',
    compare: '<path d="M8 4v16M16 4v16M3 8h5M16 8h5M3 16h5M16 16h5"/>',
    trade: '<path d="M4 8h15l-4-4M20 16H5l4 4"/>',
    robux: '<path d="M12 2 20.5 7v10L12 22 3.5 17V7Z"/><path d="M9 9h6v6H9Z"/>',
    status: '<path d="M2 12h5l3-8 4 16 3-8h5"/>',
    themes: '<path d="M12 3a9 9 0 1 0 0 18c1.6 0 2-1 1.6-2.2-.5-1.6.6-2.8 2-2.8H18a3 3 0 0 0 3-3c0-5.5-4-10-9-10Z"/><path d="M7.5 12h.01M10 7.5h.01M15 7.5h.01"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z"/>',
  };
  const svg = k => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[k]}</svg>`;
  // Five areas, each with its own brick colour.
  const AREAS = [
    ['look', 'Look up', 'profile', [['profile', 'Profiles'], ['game', 'Experiences'], ['item', 'Items'], ['group', 'Communities']]],
    ['find', 'Explore', 'charts', [['charts', 'Charts'], ['catalog', 'Catalog search'], ['compare', 'Compare'], ['trade', 'Trade calculator'], ['robux', 'Robux calculator'], ['status', 'Roblox status']]],
    ['files', 'Files', 'convert', [['convert', 'Union converter'], ['bulk', 'Bulk download'], ['places', 'Place downloader'], ['links', 'Link toolkit']]],
    ['inspect', 'Inspect', 'inspect', [['inspect', 'Asset inspector'], ['viewer', '3D viewer'], ['anim', 'Animation viewer']]],
    ['cloud', 'Open Cloud', 'cloud', [['cloud', 'Connect'], ['datastores', 'Data stores'], ['servers', 'Servers & Luau'], ['moderation', 'Bans'], ['assets', 'Assets & places'], ['console', 'API console']]],
  ];
  const TITLES = Object.fromEntries([['home', 'Home'], ['settings', 'Settings'], ['themes', 'Appearance'], ...AREAS.flatMap(a => a[3])]);
  const areaOf = view => (AREAS.find(a => a[3].some(x => x[0] === view)) || ['none'])[0];
  let current = 'home';

  // ---------- navigation ----------
  function nav() {
    const link = ([k, t, first]) => `<a href="#${first}" data-nav="${first}" data-area="${k}">${t}</a>`;
    $('areas').innerHTML = AREAS.map(link).join('');
    $('dock').innerHTML = `<a href="#home" data-nav="home" data-area="none">${svg('home')}Home</a>` + AREAS.map(([k, t, first]) => `<a href="#${first}" data-nav="${first}" data-area="${k}">${svg(first)}${k === 'cloud' ? 'Cloud' : t}</a>`).join('');
    $('rail').innerHTML = `<a href="#home" data-nav="home" data-view="home">${svg('home')}<span>Home</span></a>` + AREAS.map(([k, t, , xs]) => `<h2 class="r-${k}">${t}</h2>${xs.map(([v, n]) => `<a href="#${v}" data-nav="${v}" data-view="${v}" class="r-${k}">${svg(v)}<span>${n}</span></a>`).join('')}`).join('') + `<h2>Studlab</h2><a href="#themes" data-nav="themes" data-view="themes">${svg('themes')}<span>Appearance</span></a><a href="#settings" data-nav="settings" data-view="settings">${svg('settings')}<span>Settings</span></a>`;
    $('setbtn').innerHTML = svg('settings'); $('setbtn').dataset.nav = 'settings';
    document.querySelectorAll('[data-nav]').forEach(a => a.addEventListener('click', e => { e.preventDefault(); go(a.dataset.nav, ''); }));
  }
  function subnav(view, area) {
    const a = AREAS.find(x => x[0] === area), el = $('sub');
    el.hidden = !a; if (!a) return;
    if (el.dataset.area !== area) {
      el.dataset.area = area;
      el.innerHTML = `<div>${a[3].map(([k, t]) => `<a href="#${k}" data-view="${k}">${t}</a>`).join('')}</div>`;
      el.querySelectorAll('a').forEach(x => x.addEventListener('click', e => { e.preventDefault(); go(x.dataset.view, ''); }));
    }
    el.querySelectorAll('a').forEach(x => { const on = x.dataset.view === view; x.classList.toggle('on', on); on ? x.setAttribute('aria-current', 'page') : x.removeAttribute('aria-current'); if (on) x.scrollIntoView({ inline: 'center', block: 'nearest' }); });
  }
  function urlFor(view, q) { return location.pathname + (q ? '?q=' + encodeURIComponent(q) : '') + '#' + view; }
  function go(view, q) {
    try { history.pushState(null, '', urlFor(view, q)); } catch (e) { location.hash = view; }
    route(view, q);
    window.scrollTo({ top: 0 });
  }
  function setQuery(q) { try { history.replaceState(null, '', urlFor(current, q)); } catch (e) {} }
  function route(view, q) {
    view = view || (location.hash.slice(1) || 'home');
    if (!TITLES[view]) view = 'home';
    if (q === undefined) { try { q = new URLSearchParams(location.search).get('q') || ''; } catch (e) { q = ''; } }
    current = view;
    const area = areaOf(view);
    document.body.dataset.area = area;
    document.querySelectorAll('#areas a,#dock a').forEach(a => a.classList.toggle('on', area === 'none' ? a.dataset.nav === view : a.dataset.area === area));
    subnav(view, area);
    document.querySelectorAll('#rail a').forEach(a => { const on = a.dataset.view === view; a.classList.toggle('on', on); on ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'); });
    document.title = (view === 'home' ? 'Studlab · Roblox toolbench' : TITLES[view] + ' · Studlab');
    const root = $('view');
    const views = { home, settings, themes: r => Themes.view(r), charts: r => Explore.charts(r), catalog: (r, x) => Explore.catalog(r, x), compare: (r, x) => Explore.compare(r, x), trade: r => Explore.trade(r), robux: r => Explore.robux(r), status: r => Explore.status(r), profile: (r, x) => Lookups.profile.render(r, x), game: (r, x) => Lookups.game.render(r, x), item: (r, x) => Lookups.item.render(r, x), group: (r, x) => Lookups.group.render(r, x), convert: r => Tools.convertView(r), bulk: r => Tools.bulkView(r), links: r => Tools.linksView(r), places: (r, x) => Places.view(r, x),
      inspect: r => Inspect.inspectView(r), viewer: r => Inspect.viewerView(r), anim: r => Inspect.animView(r),
      cloud: r => CLOUD.connectView(r), datastores: r => CLOUD.datastoresView(r), servers: r => CLOUD.serversView(r), moderation: r => CLOUD.moderationView(r), assets: r => CLOUD.assetsView(r), console: (r, x) => CLOUD.consoleView(r, x) };
    root.innerHTML = '';
    const body = document.createElement('div'); body.className = 'page';
    root.appendChild(body);
    views[view](body, q);
    root.insertAdjacentHTML('beforeend', `<footer class="foot"><p>Studlab is fan-made and not affiliated with or endorsed by Roblox Corporation. Lookups go through community proxies; Open Cloud goes only through your own relay.</p><a href="#settings" data-go="settings">Settings and credits</a></footer>`);
    Lookups.bindGo(root.querySelector('footer'));
    UI.fitAll(root);
  }
  // ---------- smart open ----------
  function smartOpen(q) {
    q = String(q || '').trim(); if (!q) return;
    const p = API.parseLink(q);
    const map = { profile: 'profile', game: 'game', item: 'item', bundle: 'item', group: 'group' };
    if (map[p.type]) return go(map[p.type], p.type === 'bundle' ? 'https://www.roblox.com/bundles/' + p.id : p.id);
    if (p.type === 'pass') { window.open(`https://www.roblox.com/game-pass/${p.id}`, '_blank', 'noopener'); return; }
    if (p.type === 'badge') { window.open(`https://www.roblox.com/badges/${p.id}`, '_blank', 'noopener'); return; }
    const many = API.extractAll(q);
    if (many.length > 1 || /\|\s*SolidModel\s*\|/i.test(q)) return Tools.loadIdText(q);
    if (/^@?[A-Za-z0-9_]{3,20}$/.test(q) && !/^\d+$/.test(q)) return go('profile', q.replace(/^@/, ''));
    go('home', q);
  }

  // ---------- home: every tool is a brick in one wall ----------
  const WALL = {
    profile: 'Friends, creations, favorites, limiteds. Banned accounts too.', game: 'Live servers, passes, badges, places.', item: 'Prices and resale history.', group: 'Roles, members, experiences.',
    charts: 'Trending now, hidden gems, or a random pick.', catalog: 'Every filter, off-sale items too.', compare: 'Two accounts, side by side.', trade: 'Is this trade fair?', robux: 'Fees and cash-out.', status: 'Is Roblox down?',
    convert: 'Turn stored union files back into UnionOperations.', bulk: 'Open every download in a pasted list.', places: 'Any version of an uncopylocked place.', links: 'Pull IDs out of any text.',
    inspect: 'See what a file is, read its instances and scripts.', viewer: 'Orbit meshes, unions and models. Export OBJ.', anim: 'Play animations on R6 and R15.',
    cloud: 'Add your key', datastores: 'Read and edit saves', servers: 'Restart, message, run', moderation: 'Ban and unban', assets: 'Upload and publish', console: 'Every endpoint',
  };
  function home(root, q) {
    const pins = UI.pins(), recent = UI.recent().filter(r => !UI.isPinned(r.type, r.id));
    const entry = (e, pinned) => `<li><a href="?q=${encodeURIComponent(e.id)}#${e.type}" data-go="${e.type}" data-q="${esc(e.id)}"><span class="ic">${img(e.icon, '')}</span><span class="t"><b>${esc(e.name)}</b><small>${esc(TITLES[e.type] || e.type)}${e.sub ? ', ' + esc(e.sub) : ''}</small></span></a>${pinned ? `<button class="ib" data-unpin='${esc(JSON.stringify({ type: e.type, id: e.id }))}' aria-label="Unpin ${esc(e.name)}">✕</button>` : ''}</li>`;
    const choose = q ? (() => {
      const p = API.parseLink(q), n = p.type === 'number';
      const opts = n ? [['profile', 'User'], ['game', 'Experience'], ['item', 'Item'], ['group', 'Community']] : [['profile', 'Users'], ['game', 'Experiences'], ['item', 'Items'], ['group', 'Communities']];
      return `<section class="choose"><h2>${n ? `What is ${esc(p.id)}?` : `Search “${esc(q)}” in`}</h2><div class="btns">${opts.map(([v, t]) => `<a class="btn" href="?q=${encodeURIComponent(p.id || q)}#${v}" data-go="${v}" data-q="${esc(p.id || q)}">${t}</a>`).join('')}</div></section>`;
    })() : '';
    root.classList.add('homepage');
    root.innerHTML = `${UI.framed() ? '<div class="banner"><b>Preview.</b> Lookups only work on the published website. File tools work here too.</div>' : ''}
    <section class="wall">
      <h1>Look up anything on Roblox, then take it apart</h1>
      <div class="course first"><form class="brick search" id="hq"><input id="hqi" type="search" placeholder="Username, ID or any Roblox link" aria-label="Username, ID or any Roblox link" value="${esc(q || '')}"><button class="btn" type="submit">Look up</button></form></div>
      ${choose}
      ${AREAS.map(([k, t, , xs]) => `<nav class="course c-${k}" aria-label="${esc(t)}">${xs.map(([v, n]) => `<a class="brick" href="#${v}" data-go="${v}" data-q=""><b>${n}</b><span>${WALL[v]}</span></a>`).join('')}</nav>`).join('')}
    </section>
    <section class="popular" id="popular"></section>
    ${pins.length || recent.length ? `<div class="shelf">${pins.length ? `<section><div class="sh"><h2>Pinned</h2></div><ul class="entries">${pins.map(e => entry(e, true)).join('')}</ul></section>` : ''}${recent.length ? `<section><div class="sh"><h2>Recent</h2><button class="linkish" id="clearrecent">Clear</button></div><ul class="entries">${recent.slice(0, 9).map(e => entry(e)).join('')}</ul></section>` : ''}</div>` : ''}`;
    if (!UI.framed()) Explore.popular(UI.$('popular'));
    UI.$('hq').addEventListener('submit', e => { e.preventDefault(); smartOpen(UI.$('hqi').value); });
    root.querySelectorAll('[data-unpin]').forEach(b => b.addEventListener('click', () => { UI.togglePin(JSON.parse(b.dataset.unpin)); route('home', q); }));
    const cr = UI.$('clearrecent'); if (cr) cr.addEventListener('click', () => { store.set('studlab-recent', []); route('home', q); });
    Lookups.bindGo(root);
  }

  // ---------- settings ----------
  function settings(root) {
    const { mode, custom } = API.proxyMode();
    root.innerHTML = `<section class="vh"><h1>Settings</h1></section>
    <div class="grid2"><div class="stack">
      <div class="card"><div class="ch"><h3>Appearance</h3></div><div class="pad stack g12"><p class="note">You are using <b>${esc(Themes.name())}</b>. Change colors, design, layout, font, background and effects.</p><div class="btns"><a class="btn sm" href="#themes" data-go="themes" data-q="">Open appearance</a></div></div></div>
      <div class="card"><div class="ch"><h3>Data source</h3><small>for live lookups</small></div><div class="pad stack g12">
        <p class="note">Browsers don't let websites read Roblox's APIs directly, so Studlab asks a public proxy that forwards the request. If one is slow or blocked, the other is tried automatically.</p>
        <div class="checks one" role="radiogroup" aria-label="Proxy">${[['auto', 'Automatic: RoProxy, then RoTunnel'], ['roproxy', 'Prefer RoProxy'], ['rotunnel', 'Prefer RoTunnel'], ['custom', 'My own proxy']].map(([k, t]) => `<label><input type="radio" name="px" value="${k}"${mode === k ? ' checked' : ''}>${t}</label>`).join('')}</div>
        <div class="f"><label for="pxc">Custom proxy address</label><input class="field" type="text" id="pxc" placeholder="https://{sub}.myproxy.com" value="${esc(custom)}"><p class="hint">{sub} becomes the Roblox API name (users, games, catalog…). The proxy must allow cross-origin requests.</p></div>
        <div class="btns"><button class="btn sm" id="pxsave">Save</button><button class="btn sec sm" id="pxtest">Test proxies</button></div>
        <div id="pxout"></div>
      </div></div>
    </div><div class="stack">
      <div class="card"><div class="ch"><h3>Saved in this browser</h3></div><div class="pad stack g12">
        <dl class="kv"><dt>Pinned</dt><dd>${UI.pins().length}</dd><dt>Notes</dt><dd>${Object.keys(store.get('studlab-notes', {})).length}</dd><dt>Recent lookups</dt><dd>${UI.recent().length}</dd><dt>Bulk downloads opened</dt><dd>${store.get('studlab-got', []).length}</dd></dl>
        <div class="btns"><button class="btn sec sm" data-clear="studlab-pins">Clear pins</button><button class="btn sec sm" data-clear="studlab-recent">Clear recent</button><button class="btn sec sm" data-clear="studlab-got">Reset opened marks</button><button class="btn sec sm" data-clear="studlab-notes" data-empty="{}">Delete my notes</button><button class="btn sec sm" data-clear="studlab-seen" data-empty="{}">Forget last visits</button><button class="btn sec sm" data-clear="studlab-servers">Clear joined servers</button></div>
        <p class="note">Nothing leaves your browser except the lookups themselves, which go to Roblox through the proxy.</p>
      </div></div>
      <div class="card"><div class="ch"><h3>About & credits</h3></div><div class="pad stack g10">
        <p class="note">Studlab grew out of union-converter. Many features, including the banned-account view, charts, trade calculator and server tools, are inspired by features of <a href="https://github.com/NotValra/RoValra" target="_blank" rel="noopener">RoValra</a> by Valra, rebuilt from scratch for the open web; Studlab is not affiliated with RoValra and does not use its API.</p>
        <p class="note">Live data: Roblox's public web APIs via <a href="https://roproxy.com" target="_blank" rel="noopener">RoProxy</a> and RoTunnel. Union meshes are read using the format documented by <a href="https://github.com/krakow10/rbx_mesh" target="_blank" rel="noopener">rbx_mesh</a>; Zstandard decoding by <a href="https://github.com/101arrowz/fzstd" target="_blank" rel="noopener">fzstd</a>.</p>
        <p class="note">The asset inspector, 3D viewer and animation viewer are inspired by the cache viewer of <a href="https://github.com/fleasion/fleasion" target="_blank" rel="noopener">Fleasion</a>, rebuilt for files you open yourself. Studlab doesn't intercept or modify the Roblox client. The place downloader is based on <a href="https://gevcreates.com/rblxplacedl/" target="_blank" rel="noopener">Gev's Uncopylocked Place Downloader</a>. The API console is generated from Roblox's own Open Cloud reference (<a href="https://github.com/Roblox/creator-docs" target="_blank" rel="noopener">creator-docs</a>).</p>
        <p class="note">Fan-made and not affiliated with or endorsed by Roblox Corporation. Roblox is a trademark of Roblox Corporation.</p>
      </div></div>
    </div></div>`;
    Lookups.bindGo(root);
    UI.$('pxsave').addEventListener('click', () => {
      const m = (root.querySelector('input[name=px]:checked') || {}).value || 'auto', c = UI.$('pxc').value.trim();
      if (m === 'custom' && !/^https:\/\/.*\{sub\}/.test(c)) { toast('A custom proxy needs an https address containing {sub}.', 'bad'); return; }
      API.setProxy(m, c); toast('Saved. New lookups use this setting.', 'ok');
    });
    UI.$('pxtest').addEventListener('click', async () => {
      UI.$('pxout').innerHTML = '<p class="note">Testing…</p>';
      const rs = await API.ping();
      UI.$('pxout').innerHTML = `<ul class="rows">${rs.map(r => `<li><div class="t"><b>${esc(r.name)}</b><span>${r.ok ? 'working' : 'not reachable from here'}</span></div><div class="n">${r.ms == null ? '—' : r.ms + ' ms'}</div></li>`).join('')}</ul>`;
    });
    root.querySelectorAll('[data-clear]').forEach(b => b.addEventListener('click', async () => { if (b.dataset.clear === 'studlab-notes' && !await UI.confirm('Delete all your notes?', '<p>This removes every note you wrote on profiles, experiences, items and communities. It can’t be undone.</p>', 'Delete notes')) return; store.set(b.dataset.clear, b.dataset.empty ? {} : []); toast('Cleared', 'ok'); route('settings'); }));
  }

  // ---------- command box: type to look up, or pick a tool or recent lookup ----------
  function commands() {
    const inp = $('cmdq'), box = $('cmdlist'); let at = -1, rows = [];
    const close = () => { box.classList.remove('open'); inp.setAttribute('aria-expanded', 'false'); inp.removeAttribute('aria-activedescendant'); at = -1; };
    const done = () => { inp.value = ''; close(); inp.blur(); };
    const draw = () => {
      const q = inp.value.trim().toLowerCase(), hit = t => !q || t.toLowerCase().includes(q);
      const tools = AREAS.flatMap(([a, , , xs]) => xs.map(([v, t]) => ({ v, t, a }))).concat({ v: 'themes', t: 'Appearance and themes', a: 'none' }, { v: 'settings', t: 'Settings', a: 'none' }).filter(x => hit(x.t));
      const seen = [...UI.pins(), ...UI.recent()].filter((e, i, all) => all.findIndex(x => x.type === e.type && String(x.id) === String(e.id)) === i && hit(e.name + ' ' + (e.sub || '')));
      const themes = q.length > 1 ? Themes.LIST.filter(t => t[1].toLowerCase().includes(q)).slice(0, 3).map(t => ({ skin: t[0], t: 'Theme: ' + t[1] })) : [];
      const known = new Set(seen.slice(0, 5).map(e => e.type + e.id));
      rows = [...(q ? [{ q: inp.value.trim() }] : []), ...seen.slice(0, 5), ...(live.q === q ? live.rows.filter(e => !known.has(e.type + e.id)) : []), ...tools.slice(0, q ? 6 : 26), ...themes]; at = -1;
      box.innerHTML = rows.map((r, i) => `<button type="button" role="option" id="cmd-${i}" data-i="${i}" tabindex="-1">${r.skin ? `${svg('themes')}<span>${esc(r.t)}</span>` : r.q ? `${svg('inspect')}<span>Look up “${esc(r.q)}”</span>` : r.v ? `<i class="pip p-${r.a}"></i><span>${esc(r.t)}</span>` : `<span class="ic">${img(r.icon, '')}</span><span>${esc(r.name)}</span><small>${esc(TITLES[r.type] || '')}</small>`}</button>`).join('');
      box.classList.add('open'); inp.setAttribute('aria-expanded', 'true');
    };
    const pick = r => { done(); if (r.skin) { Themes.set({ skin: r.skin }); Themes.mark(); toast(Themes.name() + ' theme on', 'ok'); } else if (r.q) smartOpen(r.q); else if (r.v) go(r.v, ''); else go(r.type, String(r.id)); };
    // Live suggestions: the account with exactly this name, and matching experiences.
    let live = { q: '', rows: [] }, timer = 0;
    const suggest = () => {
      clearTimeout(timer); const raw = inp.value.trim(), q = raw.toLowerCase(); if (raw.length < 3 || UI.framed() || API.parseLink(raw).type !== 'text' || live.q === q) return;
      timer = setTimeout(async () => {
        const name = raw.replace(/^@/, ''), isName = /^[A-Za-z0-9_]{3,20}$/.test(name);
        const [u, g] = await Promise.all([isName ? API.opt(API.findUser(name).then(async f => f.id ? { ...await API.get('users', '/v1/users/' + f.id), icon: (await API.thumbs('headshot', [f.id]))[f.id] } : null)) : null, API.opt(API.findGame(raw))]);
        if (inp.value.trim().toLowerCase() !== q || !box.classList.contains('open')) return;
        const add = []; if (u && !API.isErr(u)) add.push({ type: 'profile', id: u.id, name: `${u.displayName} (@${u.name})`, icon: u.icon });
        if (g && !API.isErr(g)) for (const x of (g.candidates || []).slice(0, 4)) add.push({ type: 'game', id: x.placeId, name: x.name, icon: x.icon });
        live = { q, rows: add }; if (add.length && at < 0) draw();
      }, 350);
    };
    inp.addEventListener('focus', () => draw()); inp.addEventListener('input', () => { draw(); suggest(); });
    inp.addEventListener('keydown', e => {
      if (e.key === 'Escape') { close(); return; }
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      e.preventDefault(); if (!rows.length) return;
      at = (at + (e.key === 'ArrowDown' ? 1 : at < 0 ? 0 : -1) + rows.length) % rows.length;
      box.querySelectorAll('button').forEach((b, i) => { b.classList.toggle('on', i === at); if (i === at) b.scrollIntoView({ block: 'nearest' }); });
      inp.setAttribute('aria-activedescendant', 'cmd-' + at);
    });
    box.addEventListener('pointerdown', e => { const b = e.target.closest('button'); if (b) { e.preventDefault(); pick(rows[+b.dataset.i]); } });
    inp.addEventListener('blur', close);
    $('cmd').addEventListener('submit', e => { e.preventDefault(); if (at >= 0) return pick(rows[at]); const q = inp.value; done(); smartOpen(q); });
  }

  // ---------- boot ----------
  function boot() {
    Themes.apply();
    const menu = $('thememenu'), label = () => { $('themename').textContent = 'Theme: ' + Themes.name(); }; label();
    document.addEventListener('studlab-theme', label);
    $('themebtn').addEventListener('click', e => { e.stopPropagation(); if (!menu.classList.contains('open')) Themes.menu(menu); const o = menu.classList.toggle('open'); $('themebtn').setAttribute('aria-expanded', String(o)); });
    menu.addEventListener('click', e => { if (e.target.closest('[data-all]')) { menu.classList.remove('open'); $('themebtn').setAttribute('aria-expanded', 'false'); go('themes', ''); } });
    document.addEventListener('click', e => { if (!e.target.closest('.tright')) menu.classList.remove('open'); });
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape') menu.classList.remove('open');
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); $('cmdq').focus(); }
      if (e.key === '/' && !e.target.closest('input,textarea,select,[contenteditable]')) { e.preventDefault(); $('cmdq').focus(); }
    });
    commands();
    document.querySelector('.brand').addEventListener('click', e => { e.preventDefault(); go('home'); });
    nav();
    addEventListener('popstate', () => route());
    addEventListener('hashchange', () => route());
    // page-wide drop and paste
    let depth = 0;
    addEventListener('dragenter', e => { if ([...(e.dataTransfer?.types || [])].includes('Files')) { depth++; $('veil').classList.add('on'); } });
    addEventListener('dragleave', () => { if (--depth <= 0) { depth = 0; $('veil').classList.remove('on'); } });
    addEventListener('dragover', e => e.preventDefault());
    addEventListener('drop', e => {
      e.preventDefault(); depth = 0; $('veil').classList.remove('on');
      if (!e.dataTransfer || !e.dataTransfer.files.length) return;
      const items = [...(e.dataTransfer.items || [])].map(i => i.webkitGetAsEntry ? i.webkitGetAsEntry() : null);
      const fake = { items: items.map(en => ({ webkitGetAsEntry: () => en })), files: [...e.dataTransfer.files] };
      const list = [...e.dataTransfer.files];
      const allText = list.every(f => /\.(txt|csv|log|md)$/i.test(f.name));
      const isDir = items.some(en => en && en.isDirectory);
      const modelish = f => /\.(rbxm|rbxmx)$/i.test(f.name) || !/\.[a-z0-9]{1,5}$/i.test(f.name);
      if (!isDir && !allText && (['inspect', 'viewer', 'anim', 'places'].includes(current) || !list.every(modelish))) {
        Inspect.add(list.filter(Inspect.isInspectable)).then(() => { if (!['inspect', 'viewer', 'anim'].includes(current)) go('inspect'); }).catch(err => toast('Could not read what was dropped: ' + (err.message || err), 'bad'));
        return;
      }
      if (current !== 'convert' && !allText) go('convert');
      Tools.dropped(fake).catch(err => toast('Could not read what was dropped: ' + (err.message || err), 'bad'));
    });
    document.addEventListener('paste', e => {
      if (e.target.closest && e.target.closest('input,textarea,select,[contenteditable]')) return;
      const t = e.clipboardData && e.clipboardData.getData('text');
      if (!t || !t.trim()) return;
      e.preventDefault(); smartOpen(t);
    });
    route();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
  return { go, setQuery, route, view: () => current, smartOpen, icon: svg };
})();
