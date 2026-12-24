// Studlab lookup views: profiles, experiences, items, communities.
const Lookups = (() => {
  const { esc, num, compact, robux, robuxC, dateS, date, ago, age, img, verified, errBox, section, stat, skeleton } = UI;
  const isE = v => v instanceof API.ApiError || (v instanceof Error);
  const when = t => t ? new Date(t).toLocaleString(undefined, { dateStyle: 'full', timeStyle: 'medium' }) : '';
  const link = (view, q, text, cls = '') => `<a class="${cls}" href="?q=${encodeURIComponent(q)}#${view}" data-go="${view}" data-q="${esc(q)}">${text}</a>`;
  const rbx = (path, text, cls = 'btn sec sm') => `<a class="${cls}" href="https://www.roblox.com/${path}" target="_blank" rel="noopener">${text}</a>`;
  const I = {
    pin: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9Z"/></svg>',
    copy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/></svg>',
    ext: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>',
    dl: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 4v11M7 10l5 5 5-5M5 20h14"/></svg>',
    play: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M7 4v16l13-8Z"/></svg>',
    json: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M8 4c-2 0-2 2-2 4s-2 4-2 4 2 2 2 4 0 4 2 4M16 4c2 0 2 2 2 4s2 4 2 4-2 2-2 4 0 4-2 4"/></svg>',
  };
  const pinBtn = (entry) => `<button class="btn sec sm" data-pin='${esc(JSON.stringify(entry))}' aria-pressed="${UI.isPinned(entry.type, entry.id)}">${I.pin}<span>${UI.isPinned(entry.type, entry.id) ? 'Pinned' : 'Pin'}</span></button>`;
  const copyBtn = (text, label, msg) => `<button class="btn sec sm" data-copy="${esc(text)}" data-msg="${esc(msg || 'Copied')}">${I.copy}${esc(label)}</button>`;

  // ---------- page layout: identity plate on the left, one sheet of sections on the right ----------
  const OPEN = '<div class="look"><aside class="plate">';
  const MID = '<div id="platex"></div></aside><div class="sheet"><nav class="jump" id="jump" aria-label="On this page"></nav>';
  // Long lists start short; the button shows the rest.
  function clip(root) {
    root.querySelectorAll('.sheet .tiles, .sheet .rows, .sheet .bars').forEach(list => {
      const n = list.classList.contains('tiles') ? 12 : 8;
      if (list.dataset.clipped || list.children.length <= n + 2) return;
      list.dataset.clipped = '1';
      const rest = [...list.children].slice(n); rest.forEach(x => { x.hidden = true; });
      const b = document.createElement('button'); b.type = 'button'; b.className = 'showall'; b.textContent = `Show all ${list.children.length}`;
      b.addEventListener('click', () => { rest.forEach(x => { x.hidden = false; }); b.remove(); });
      list.after(b);
    });
  }
  function jumps(root) {
    const nav = root.querySelector('#jump'); if (!nav) return;
    const heads = [...root.querySelectorAll('.sheet .card > .ch h3')];
    const key = heads.map(h => h.textContent).join('|'); if (nav.dataset.key === key) return;
    nav.dataset.key = key; nav.innerHTML = '';
    for (const h of heads) {
      const b = document.createElement('button'); b.type = 'button'; b.textContent = h.textContent;
      b.addEventListener('click', () => h.closest('.card').scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' }));
      nav.appendChild(b);
    }
  }
  const tidy = root => { clip(root); jumps(root); };

  // ---------- shared lookup scaffold ----------
  function lookupView(cfg) {
    let token = 0, current = null;
    function render(root, q) {
      root.innerHTML = `<section class="finder"><h1>${esc(cfg.title)}</h1>
          <form class="qform" id="lq"><input id="lqi" type="search" placeholder="${esc(cfg.placeholder)}" aria-label="${esc(cfg.placeholder)}" value="${esc(q || '')}"><button class="btn" type="submit">Look up</button></form></section>
        <div class="intro" id="lhint"><p>${cfg.blurb}</p><div class="chips">${cfg.examples.map(([l, v]) => `<button class="chip" type="button" data-ex="${esc(v)}">${esc(l)}</button>`).join('')}</div></div>
        <div id="res"></div>`;
      UI.$('lq').addEventListener('submit', e => { e.preventDefault(); const v = UI.$('lqi').value.trim(); if (v) { App.setQuery(v); run(v); } });
      root.querySelectorAll('[data-ex]').forEach(b => b.addEventListener('click', () => { UI.$('lqi').value = b.dataset.ex; UI.fit(UI.$('lqi')); App.setQuery(b.dataset.ex); run(b.dataset.ex); }));
      if (q) run(q); else UI.$('res').innerHTML = cfg.intro ? cfg.intro() : '';
    }
    async function run(q) {
      const my = ++token, res = UI.$('res');
      if (!res) return;
      UI.$('lhint').hidden = true;
      res.innerHTML = skeleton();
      try {
        const found = await cfg.find(q);
        if (my !== token) return;
        if (found.candidates) {
          res.innerHTML = found.candidates.length
            ? `<div class="sh"><div><h2>Pick one</h2><p>${found.candidates.length} match${found.candidates.length === 1 ? '' : 'es'} for “${esc(q)}”.</p></div></div><div class="tiles">${found.candidates.map(cfg.candidate).join('')}</div>`
            : `<div class="card pad"><p class="empty">Nothing on Roblox matches “${esc(q)}”.</p></div>`;
          bindGo(res);
          return;
        }
        const data = await cfg.load(found);
        if (my !== token) return;
        current = data;
        res.innerHTML = cfg.view(data) + '<div class="xhost" id="xhost"></div></div></div>';
        cfg.after && cfg.after(res, data);
        if (cfg.extras) { try { cfg.extras(UI.$('xhost'), data); } catch (e) { console.warn(e); } }
        try { More.plate(cfg.entry(data).type, data); } catch (e) { console.warn(e); }
        tidy(res);
        new MutationObserver(() => jumps(res)).observe(UI.$('xhost'), { childList: true, subtree: true });
        const entry = cfg.entry(data);
        UI.remember(entry);
        document.title = `${entry.name} · Studlab`;
      } catch (e) {
        if (my !== token) return;
        res.innerHTML = `<div class="card pad">${errBox(e)}</div>`;
      }
    }
    return { render, run, current: () => current };
  }

  // ---------- profiles ----------
  const profile = lookupView({
    title: 'Profiles', placeholder: 'Username, user ID or profile link',
    blurb: 'See an account’s experiences, favorites, avatar, communities, limiteds and past usernames. Banned accounts work too.',
    examples: [['builderman', 'builderman'], ['Roblox (ID 1)', '1'], ['John Doe', 'John Doe']],
    find: API.findUser,
    load: f => API.profile(f.id),
    candidate: u => `<button class="tile" data-go="profile" data-q="${u.id}"><div class="th">${img(u.icon)}</div><div class="tb"><b>${esc(u.displayName)}${verified(u.verified)}</b><span>@${esc(u.name)}</span></div></button>`,
    entry: d => ({ type: 'profile', id: d.id, name: d.displayName, sub: '@' + d.name, icon: d.headshot }),
    view: d => {
      const visits = Array.isArray(d.games) ? d.games.reduce((s, g) => s + g.visits, 0) : null;
      const playing = Array.isArray(d.games) ? d.games.reduce((s, g) => s + (g.playing || 0), 0) : null;
      const owned = Array.isArray(d.groups) ? d.groups.filter(g => g.owner).length : 0;
      const n = v => isE(v) ? '—' : compact(v);
      const gone = d.banned; // banned accounts: skip what Roblox no longer has instead of listing errors
      const err = (t, v) => gone ? '' : section(t, '', errBox(v));
      const parts = {
        about: section('About', '', `${d.description ? `<p class="desc">${UI.rich(d.description)}</p>` : '<p class="empty">No description.</p>'}${isE(d.pastNames) || !d.pastNames.length ? '' : `<h4 class="xh">Past usernames</h4><div class="chips">${d.pastNames.map(x => `<button class="chip" data-copy="${esc(x)}" data-msg="Username copied">${esc(x)}</button>`).join('')}</div>`}`),
        games: isE(d.games) ? err('Experiences', d.games) : d.games.length ? section('Experiences', `${d.games.length} made by this account`, gameTiles(d.games, g => `${compact(g.visits)} visits`, g => g.playing ? `${compact(g.playing)} playing` : `Updated ${ago(g.updated)}`)) : section('Experiences', '', '<p class="empty">No public experiences.</p>'),
        favs: isE(d.favorites) ? err('Favorite experiences', d.favorites) : d.favorites.length ? section('Favorite experiences', `${d.favorites.length}`, gameTiles(d.favorites, g => g.creator ? 'by ' + g.creator : '', g => g.playing ? `${compact(g.playing)} playing` : `${compact(g.visits)} visits`)) : gone ? section('Favorite experiences', '', '<p class="empty">No favorites left on this account.</p>') : '',
        avatar: isE(d.avatar) ? err('Avatar', d.avatar) : avatarCard(d),
        wearing: isE(d.avatar) ? '' : section(gone ? 'Last worn' : 'Wearing', `${d.avatar.assets.length} items`, d.avatar.assets.length ? `<div class="tiles small">${d.avatar.assets.map(a => `<a class="tile" href="?q=${a.id}#item" data-go="item" data-q="${a.id}"><div class="th">${img(a.icon, a.name)}</div><div class="tb"><b>${esc(a.name)}</b><span>${esc(String(a.type || '').replace(/([a-z])([A-Z])/g, '$1 $2'))}</span></div></a>`).join('')}</div>` : '<p class="empty">Nothing equipped.</p>'),
        groups: isE(d.groups) ? err('Communities', d.groups) : d.groups.length ? section('Communities', `${d.groups.length}`, `<ul class="rows cols2">${d.groups.sort((a, b) => b.rank - a.rank).map(g => `<li data-m="${+g.members || 0}" data-o="${+!!g.owner}"><div class="ic">${img(g.icon, g.name)}</div>${link('group', String(g.id), `<b>${esc(g.name)}${verified(g.verified)}</b><span>${esc(g.role)}${g.owner && !/owner/i.test(g.role) ? ', owner' : ''}${g.primary ? ', primary' : ''}</span>`, 't')}<div class="n">${compact(g.members)}<small>members</small></div></li>`).join('')}</ul>`) : gone ? '' : section('Communities', '', '<p class="empty">Not in any communities.</p>'),
        outfits: isE(d.outfits) ? err('Outfits', d.outfits) : d.outfits.length ? section('Outfits', `${d.outfits.length}`, `<div class="tiles small">${d.outfits.map(o => `<button type="button" class="tile" data-outfit="${o.id}" data-name="${esc(o.name)}"><div class="th">${img(o.icon, o.name)}</div><div class="tb"><b>${esc(o.name)}</b></div></button>`).join('')}</div>`) : '',
      };
      const order = gone ? ['games', 'favs', 'wearing', 'groups', 'about', 'avatar', 'outfits'] : ['about', 'games', 'favs', 'wearing', 'avatar', 'groups', 'outfits'];
      const entry = { type: 'profile', id: d.id, name: d.displayName, sub: '@' + d.name, icon: d.headshot };
      return `${OPEN}<section class="subject">
        <div class="pic${gone ? ' gone' : ''}">${img(d.avatarImage || d.headshot, d.name)}</div>
        <div><h1>${esc(d.displayName)}${verified(d.verified)}</h1><div class="sub">@${esc(d.name)}<br>ID <span class="mono">${d.id}</span></div>
          <div class="chips">${d.banned ? '<span class="chip bad">Banned</span>' : '<span class="chip ok">Active</span>'}${d.inventoryPublic === null ? '' : d.inventoryPublic ? '<span class="chip ok">Inventory public</span>' : '<span class="chip warn">Inventory private</span>'}${d.avatar && !isE(d.avatar) ? `<span class="chip">${esc(d.avatar.type)} avatar</span>` : ''}${Array.isArray(d.pastNames) && d.pastNames.length ? `<span class="chip">${d.pastNames.length} past name${d.pastNames.length > 1 ? 's' : ''}</span>` : ''}</div></div>
        <div class="sa">${pinBtn(entry)}${copyBtn(d.id, 'ID', 'User ID copied')}${(gone ? '' : rbx(`users/${d.id}/profile`, I.ext + 'Roblox'))}<button class="btn sec sm" data-json>${I.json}JSON</button></div>
      </section>
      <div class="stats">
        ${stat('Friends', n(d.friends))}${stat('Followers', n(d.followers))}${stat('Following', n(d.followings))}
        ${stat('Joined', dateS(d.created), age(d.created), when(d.created))}
        ${stat('Communities', Array.isArray(d.groups) ? d.groups.length : '—', owned ? `owns ${owned}` : '')}
        ${stat('Creation visits', visits == null ? '—' : compact(visits), playing ? `${compact(playing)} playing now` : 'across public games', visits == null ? '' : num(visits))}
      </div>
      ${MID}
        ${d.banned ? bannedNote(d) : ''}
        ${order.map(k => parts[k]).join('')}`;
    },
    extras: (h, d) => Extras.profile(h, d),
    after: (root, d) => wire(root, d, `profile-${d.name}`, d.avatarImage ? () => UI.saveImage(d.avatarImage, `${d.name}-avatar`) : null),
  });
  const gameTiles = (gs, a, b) => `<div class="tiles games">${gs.map(g => `<a class="tile${g.deleted ? ' del' : ''}" href="?q=${g.placeId || g.id}#game" data-go="game" data-q="${g.placeId || g.id}"><div class="th">${img(g.icon, g.name)}</div><div class="tb"><b>${esc(g.deleted ? 'Name removed by Roblox' : g.name)}</b><span>${esc(a(g))}</span><span>${esc(b(g))}</span></div></a>`).join('')}</div>`;
  // What a ban leaves behind. The "still follows people" hint is RoValra's rule of thumb.
  function bannedNote(d) {
    const has = (v, one, many) => Array.isArray(v) && v.length ? `${v.length} ${v.length === 1 ? one : many}` : '';
    const left = [has(d.games, 'experience', 'experiences'), has(d.favorites, 'favorite', 'favorites'), has(d.groups, 'community', 'communities'), !isE(d.avatar) && d.avatar.assets.length ? `${d.avatar.assets.length} worn items` : ''].filter(Boolean);
    const list = left.length > 1 ? left.slice(0, -1).join(', ') + ' and ' + left[left.length - 1] : left[0];
    const last = Array.isArray(d.games) ? d.games.map(g => g.updated).filter(Boolean).sort().pop() : null;
    return `<div class="banned" role="note"><b>${d.erased ? 'This account was erased' : 'This account is banned'}</b><p>${left.length ? `Roblox hides its profile page, but still has ${esc(list)}.` : 'Roblox hides its profile page and kept no experiences or favorites.'}${last ? ` It last updated an experience on ${esc(date(last))}.` : ''}</p>${!d.erased && typeof d.followings === 'number' && d.followings > 0 ? `<p>It still follows ${num(d.followings)} ${d.followings === 1 ? 'person' : 'people'}. Banned accounts usually lose that list, so the owner may have deactivated it themselves.</p>` : ''}</div>`;
  }
  function avatarCard(d) {
    if (isE(d.avatar)) return section('Avatar', '', errBox(d.avatar));
    const parts = [['headColor3', 'Head'], ['torsoColor3', 'Torso'], ['leftArmColor3', 'Left arm'], ['rightArmColor3', 'Right arm'], ['leftLegColor3', 'Left leg'], ['rightLegColor3', 'Right leg']];
    const sc = d.avatar.scales || {};
    return section('Avatar', d.avatar.type, `<div class="avwrap">
      <div class="avbox">${img(d.avatarImage, d.name + ' avatar')}</div>
      <div class="stack g12"><div class="swatches">${parts.map(([k, l]) => d.avatar.colors[k] ? `<div><i style="background:#${/^[0-9a-f]{6}$/i.test(d.avatar.colors[k]) ? d.avatar.colors[k] : '000'}" title="#${esc(d.avatar.colors[k])}"></i>${l}</div>` : '').join('')}</div>
      <dl class="kv"><dt>Height</dt><dd>${Math.round((sc.height ?? 1) * 100)}%</dd><dt>Width</dt><dd>${Math.round((sc.width ?? 1) * 100)}%</dd><dt>Head</dt><dd>${Math.round((sc.head ?? 1) * 100)}%</dd><dt>Body type</dt><dd>${Math.round((sc.bodyType ?? 0) * 100)}%</dd><dt>Proportions</dt><dd>${Math.round((sc.proportion ?? 0) * 100)}%</dd><dt>Emotes</dt><dd>${d.avatar.emotes}</dd></dl>
      <button class="btn sec sm" data-saveimg>${I.dl}Save avatar PNG</button></div></div>`);
  }

  // ---------- experiences ----------
  const gameTabs = ['passes', 'products', 'badges', 'places'];
  const game = lookupView({
    title: 'Experiences', placeholder: 'Place ID, universe ID, game link or name',
    blurb: 'See live players and servers, passes, products, badges and every place in an experience.',
    examples: [['Adopt Me!', '920587237'], ['Crossroads', '1818'], ['Search “obby”', 'obby']],
    find: API.findGame,
    load: API.game,
    candidate: g => `<button class="tile" data-go="game" data-q="${g.placeId}"><div class="th">${img(g.icon)}</div><div class="tb"><b>${esc(g.name)}</b><span>${compact(g.playing || 0)} playing</span></div></button>`,
    entry: d => ({ type: 'game', id: d.placeId, name: d.name, sub: compact(d.visits) + ' visits', icon: d.icon }),
    view: d => {
      const total = d.up + d.down, like = total ? Math.round(d.up / total * 100) : null;
      const entry = { type: 'game', id: d.placeId, name: d.name, sub: compact(d.visits) + ' visits', icon: d.icon };
      const creator = d.creator.type === 'Group' ? link('group', String(d.creator.id), esc(d.creator.name)) : link('profile', String(d.creator.id), esc(d.creator.name));
      const count = k => Array.isArray(d[k]) ? d[k].length : '!';
      return `${OPEN}<section class="subject">
        <div class="pic sq">${img(d.icon, d.name)}</div>
        <div><h1>${esc(d.name)}</h1><div class="sub">by ${creator}${verified(d.creator.verified)}<br>Place <span class="mono">${d.placeId}</span><br>Universe <span class="mono">${d.universeId}</span></div>
          <div class="chips">${d.genre ? `<span class="chip">${esc(d.genre)}</span>` : ''}${d.avatarType ? `<span class="chip">${esc(String(d.avatarType).replace('MorphTo', 'Forces '))}</span>` : ''}${d.copyingAllowed ? '<span class="chip ok">Copying allowed</span>' : ''}${d.privateServers ? '<span class="chip">Private servers</span>' : ''}${d.price ? `<span class="chip warn">Paid access ${robux(d.price)}</span>` : ''}</div></div>
        <div class="sa"><a class="btn sm" href="https://www.roblox.com/games/start?placeId=${d.placeId}" target="_blank" rel="noopener">${I.play}Play</a><a class="btn sec sm" href="?q=${d.placeId}#places" data-go="places" data-q="${d.placeId}">Download place</a>${pinBtn(entry)}${copyBtn(d.placeId, 'Place ID', 'Place ID copied')}${rbx(`games/${d.placeId}`, I.ext + 'Roblox')}<button class="btn sec sm" data-json>${I.json}JSON</button></div>
      </section>
      <div class="stats">
        ${stat('Playing now', compact(d.playing), '', num(d.playing))}${stat('Visits', compact(d.visits), '', num(d.visits))}${stat('Favorites', compact(d.favorites), '', num(d.favorites))}
        ${stat('Rating', like == null ? '—' : like + '%', total ? `${compact(d.up)} up · ${compact(d.down)} down` : '')}
        ${stat('Server size', d.maxPlayers, 'players')}${stat('Created', dateS(d.created), ago(d.created), when(d.created))}${stat('Updated', ago(d.updated), when(d.updated))}
      </div>
      ${MID}${d.screenshots.length ? `<div class="scroller" aria-label="Thumbnails">${d.screenshots.map((s, i) => `<button class="ib" style="padding:0;height:auto;border:0" data-shot="${i}" title="Save this thumbnail">${img(s, d.name + ' thumbnail ' + (i + 1))}</button>`).join('')}</div>` : ''}
      <div class="card"><div class="ch"><h3>Store and places</h3><input class="filter" id="gfilter" type="search" placeholder="Filter" aria-label="Filter the list"></div><div class="pad tabrow"><div class="seg" role="tablist">${gameTabs.map((k, i) => `<button role="tab" data-tab="${k}" aria-selected="${i === 0}">${{ passes: 'Game passes', products: 'Dev products', badges: 'Badges', places: 'Places' }[k]}<span>${count(k)}</span></button>`).join('')}</div></div><div class="pad" id="gtab"></div></div>
      ${section('Description', '', d.description ? `<p class="desc">${UI.rich(d.description)}</p>` : '<p class="empty">No description.</p>')}`;
    },
    extras: (h, d) => Extras.game(h, d),
    after: (root, d) => {
      wire(root, d, `game-${d.placeId}`);
      root.querySelectorAll('[data-shot]').forEach(b => b.addEventListener('click', () => UI.saveImage(d.screenshots[+b.dataset.shot], `${d.placeId}-thumb-${+b.dataset.shot + 1}`)));
      let tab = 'passes', sort = {};
      const draw = () => { UI.$('gtab').innerHTML = gameTab(d, tab, (UI.$('gfilter').value || '').toLowerCase(), sort[tab]); bindSort(); bindCopies(UI.$('gtab')); bindGo(UI.$('gtab')); clip(root); };
      const bindSort = () => UI.$('gtab').querySelectorAll('[data-sort]').forEach(s => s.addEventListener('change', () => { sort[tab] = s.value; draw(); }));
      root.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => { tab = b.dataset.tab; root.querySelectorAll('[data-tab]').forEach(x => x.setAttribute('aria-selected', String(x === b))); draw(); }));
      UI.$('gfilter').addEventListener('input', draw);
      UI.fit(UI.$('gfilter'));
      draw();
    },
  });
  function gameTab(d, tab, f, sort) {
    const list = d[tab];
    if (isE(list)) return errBox(list);
    const match = x => !f || (x.name || '').toLowerCase().includes(f) || String(x.id).includes(f);
    let xs = list.filter(match);
    if (tab === 'passes') {
      if (sort === 'sale') xs = xs.filter(p => p.forSale);
      const sale = list.filter(p => p.forSale && p.price);
      const sorted = sort === 'price' ? xs.sort((a, b) => (b.price || 0) - (a.price || 0)) : sort === 'new' ? xs.sort((a, b) => new Date(b.created) - new Date(a.created)) : xs;
      return `<div class="toolbar"><p class="note">${sale.length} on sale · buying every one costs <b>${robux(sale.reduce((s, p) => s + p.price, 0))}</b></p><select class="filter" data-sort aria-label="Sort passes"><option value="">Default order</option><option value="price"${sort === 'price' ? ' selected' : ''}>Highest price</option><option value="new"${sort === 'new' ? ' selected' : ''}>Newest</option><option value="sale"${sort === 'sale' ? ' selected' : ''}>On sale only</option></select></div>`
        + (sorted.length ? `<ul class="rows">${sorted.map(p => `<li><div class="ic">${img(p.icon, p.name)}</div><a class="t" href="https://www.roblox.com/game-pass/${p.id}" target="_blank" rel="noopener"><b>${esc(p.name)}</b><span>${esc(p.description || 'ID ' + p.id)}</span></a><div class="n">${p.forSale ? robux(p.price) : 'Off sale'}<small>${date(p.created)}</small></div><button class="ib" data-copy="${p.id}" data-msg="Pass ID copied" title="Copy ID">${I.copy}</button></li>`).join('')}</ul>` : '<p class="empty">No game passes.</p>');
    }
    if (tab === 'products') {
      if (sort === 'sale') xs = xs.filter(p => p.forSale);
      const sorted = sort === 'price' ? xs.sort((a, b) => (b.price || 0) - (a.price || 0)) : xs;
      return `<div class="toolbar"><p class="note">${list.length}${list.length >= 400 ? '+' : ''} developer products${list.length >= 400 ? ' (first 400 shown)' : ''}</p><select class="filter" data-sort aria-label="Sort products"><option value="">Default order</option><option value="price"${sort === 'price' ? ' selected' : ''}>Highest price</option><option value="sale"${sort === 'sale' ? ' selected' : ''}>On sale only</option></select></div>`
        + (sorted.length ? `<ul class="rows">${sorted.slice(0, 400).map(p => `<li><div class="ic">${img(p.icon, p.name)}</div><div class="t"><b>${esc(p.name)}</b><span>Product <span class="mono">${p.id}</span></span></div><div class="n">${p.price == null ? '—' : robux(p.price)}<small>${p.forSale ? 'on sale' : 'off sale'}</small></div><button class="ib" data-copy="${p.id}" data-msg="Product ID copied" title="Copy ID">${I.copy}</button></li>`).join('')}</ul>` : '<p class="empty">No developer products.</p>');
    }
    if (tab === 'badges') {
      const by = { rare: (a, b) => a.rarity - b.rarity, common: (a, b) => b.rarity - a.rarity, awarded: (a, b) => b.awarded - a.awarded, new: (a, b) => new Date(b.created) - new Date(a.created) };
      const sorted = sort === 'off' ? xs.filter(b => !b.enabled) : sort && by[sort] ? xs.sort(by[sort]) : xs;
      const off = list.filter(b => !b.enabled).length;
      return `<div class="toolbar"><p class="note">${list.length} badges${off ? ` · ${off} disabled` : ''} · ${compact(list.reduce((s, b) => s + b.awarded, 0))} awarded in total</p><select class="filter" data-sort aria-label="Sort badges"><option value="">Oldest first</option><option value="new"${sort === 'new' ? ' selected' : ''}>Newest first</option><option value="rare"${sort === 'rare' ? ' selected' : ''}>Rarest first</option><option value="common"${sort === 'common' ? ' selected' : ''}>Most common first</option><option value="awarded"${sort === 'awarded' ? ' selected' : ''}>Most awarded</option><option value="off"${sort === 'off' ? ' selected' : ''}>Disabled only</option></select></div>`
        + (sorted.length ? `<ul class="rows">${sorted.map(b => `<li><div class="ic round">${img(b.icon, b.name)}</div><a class="t" href="https://www.roblox.com/badges/${b.id}" target="_blank" rel="noopener"><b>${esc(b.name)}${b.enabled ? '' : '<span class="chip bad">disabled</span>'}</b><span>${esc(b.description || 'Created ' + date(b.created))}</span></a><div class="n">${b.rarity < 0.1 && b.awarded ? '&lt;0.1' : (+b.rarity.toFixed(1))}%<small>${compact(b.awarded)} won · ${compact(b.yesterday)} yesterday</small></div></li>`).join('')}</ul>` : '<p class="empty">No badges.</p>');
    }
    xs.sort((a, b) => (b.root - a.root) || new Date(b.updated) - new Date(a.updated));
    return xs.length ? `<ul class="rows">${xs.map(p => `<li><div class="ic">${img(p.icon, '')}</div><div class="t"><b>${esc(p.name)}${p.root ? '<span class="chip">start place</span>' : ''}</b><span>Place <span class="mono">${p.id}</span> · updated ${esc(ago(p.updated))}</span></div><a class="ib" href="?q=${p.id}#places" data-go="places" data-q="${p.id}" title="Download this place" aria-label="Download place ${p.id}">⤓</a><a class="ib" href="https://www.roblox.com/games/${p.id}" target="_blank" rel="noopener" title="Open on Roblox">${I.ext}</a><button class="ib" data-copy="${p.id}" data-msg="Place ID copied" title="Copy ID">${I.copy}</button></li>`).join('')}</ul>` : '<p class="empty">No places.</p>';
  }

  // ---------- items ----------
  const item = lookupView({
    title: 'Items', placeholder: 'Asset ID, bundle link, catalog link or item name',
    blurb: 'See an item’s price, resale history, favorites and what’s inside a bundle.',
    examples: [['Classic Fedora', '1029025'], ['Korblox bundle', 'https://www.roblox.com/bundles/192'], ['Search “valk”', 'valkyrie']],
    find: API.findItem,
    load: API.item,
    candidate: x => `<button class="tile" data-go="item" data-q="${x.type === 'Bundle' ? 'https://www.roblox.com/bundles/' + x.id : x.id}"><div class="th">${img(x.icon)}</div><div class="tb"><b>${esc(x.name)}</b><span>${x.type === 'Bundle' ? 'Bundle · ' : ''}${robux(x.price)}</span></div></button>`,
    entry: d => ({ type: 'item', id: d.kind === 'bundle' ? 'https://www.roblox.com/bundles/' + d.id : d.id, name: d.name, sub: d.type, icon: d.image }),
    view: d => {
      const entry = { type: 'item', id: d.kind === 'bundle' ? 'https://www.roblox.com/bundles/' + d.id : d.id, name: d.name, sub: d.type, icon: d.image };
      const creator = d.creator.type === 'Group' ? link('group', String(d.creator.id), esc(d.creator.name)) : link('profile', String(d.creator.id), esc(d.creator.name));
      const rs = d.resale && !isE(d.resale) ? d.resale : null;
      return `${OPEN}<section class="subject">
        <div class="pic sq">${img(d.image, d.name)}</div>
        <div><h1>${esc(d.name)}</h1><div class="sub">by ${creator}${verified(d.creator.verified)}<br>${esc(d.type)}<br>ID <span class="mono">${d.id}</span></div>
          <div class="chips">${d.forSale ? '<span class="chip ok">On sale</span>' : '<span class="chip warn">Off sale</span>'}${d.limitedU ? '<span class="chip">Limited U</span>' : d.limited ? '<span class="chip">Limited</span>' : ''}${d.collectible && !d.limited && !d.limitedU ? '<span class="chip">Collectible</span>' : ''}${(d.restrictions || []).filter(r => !/limited/i.test(r)).map(r => `<span class="chip">${esc(r)}</span>`).join('')}</div></div>
        <div class="sa">${pinBtn(entry)}${copyBtn(d.id, 'ID', 'ID copied')}${d.kind === 'asset' ? copyBtn('rbxassetid://' + d.id, 'rbxassetid', 'rbxassetid copied') : ''}${rbx(d.kind === 'bundle' ? `bundles/${d.id}` : `catalog/${d.id}`, I.ext + 'Roblox')}<button class="btn sec sm" data-saveimg>${I.dl}Image</button><button class="btn sec sm" data-json>${I.json}JSON</button></div>
      </section>
      <div class="stats">
        ${stat('Price', robuxC(d.forSale ? d.price : null), d.forSale ? '' : (d.price ? 'was ' + robux(d.price) : ''), d.forSale ? robux(d.price) : '')}
        ${d.lowest ? stat('Lowest resale', robuxC(d.lowest), '', robux(d.lowest)) : ''}
        ${rs ? stat('Recent average', robuxC(rs.rap), 'RAP · ' + robux(rs.rap), robux(rs.rap)) : ''}
        ${rs ? stat('Sales', compact(rs.sales), rs.original ? 'original ' + robux(rs.original) : '') : d.sales ? stat('Sales', compact(d.sales)) : ''}
        ${d.quantity ? stat('Copies', compact(d.quantity)) : rs && rs.stock ? stat('Copies', compact(rs.stock), rs.remaining ? `${compact(rs.remaining)} left` : '') : ''}
        ${d.favorites != null ? stat('Favorites', compact(d.favorites), '', num(d.favorites)) : ''}
        ${d.created ? stat('Created', dateS(d.created), ago(d.created), when(d.created)) : ''}${d.updated ? stat('Updated', dateS(d.updated), ago(d.updated), when(d.updated)) : ''}
      </div>
      ${MID}${rs && rs.prices.length > 1 ? `<div class="card"><div class="ch"><h3>Resale price history</h3><div class="seg" id="chartr" role="tablist">${RANGES.map(([n, t]) => `<button type="button" role="tab" data-r="${n}" aria-selected="${n === 180}">${t}</button>`).join('')}</div></div><div class="pad"><div class="fig" id="chart"><svg role="img" aria-label="Resale price chart"></svg></div></div></div>` : ''}
      ${d.resale && isE(d.resale) ? section('Resale price history', '', errBox(d.resale)) : ''}
      ${d.kind === 'bundle' ? section('In this bundle', `${d.items.length} items`, `<ul class="rows">${d.items.map(x => `<li><div class="ic">${img(x.icon, x.name)}</div>${x.isAsset ? link('item', String(x.id), `<b>${esc(x.name)}</b><span>${esc(x.type)}</span>`, 't') : `<div class="t"><b>${esc(x.name)}</b><span>${esc(x.type)}</span></div>`}<button class="ib" data-copy="${x.id}" data-msg="ID copied" title="Copy ID">${I.copy}</button></li>`).join('')}</ul>`) : ''}
      ${section('Description', '', d.description ? `<p class="desc">${UI.rich(d.description)}</p>` : '<p class="empty">No description.</p>')}`;
    },
    extras: (h, d) => Extras.item(h, d),
    after: (root, d) => {
      wire(root, d, `item-${d.id}`, d.image ? () => UI.saveImage(d.image, `${d.kind}-${d.id}`) : null);
      const fig = UI.$('chart');
      if (fig) { const s = fig.querySelector('svg'); let days = 180; const draw = () => chart(s, d.resale.prices, d.resale.volume, days); new ResizeObserver(draw).observe(fig); root.querySelectorAll('[data-r]').forEach(b => b.addEventListener('click', () => { days = +b.dataset.r; root.querySelectorAll('[data-r]').forEach(x => x.setAttribute('aria-selected', String(x === b))); draw(); })); }
    },
  });
  const RANGES = [[30, '30 days'], [90, '90 days'], [180, '6 months'], [0, 'All']];
  function chart(svg, all, volume, days) {
    const W = svg.clientWidth, H = svg.clientHeight; if (!W || !H) return;
    const last = all[all.length - 1].t, cut = days ? last - days * 864e5 : 0; let pts = all.filter(p => p.t >= cut); if (pts.length < 2) pts = all.slice(-2);
    const x0 = pts[0].t, x1 = pts[pts.length - 1].t, vol = (volume || []).filter(p => p.t >= x0 && p.t <= x1);
    const narrow = W < 520, L = narrow ? 8 : 64, R = 12, T = 26, B = 26, VH = vol.length ? 46 : 0, P = H - B - VH;
    const ys = pts.map(p => p.v), y1 = Math.max(...ys) * 1.06, low = Math.min(...ys), y0 = days ? Math.max(0, low - (y1 - low) * .25) : 0, vm = Math.max(1, ...vol.map(p => p.v));
    const X = t => L + (t - x0) / Math.max(1, x1 - x0) * (W - L - R), Y = v => T + (1 - (v - y0) / Math.max(1, y1 - y0)) * (P - T);
    const line = pts.map((p, i) => `${i ? 'L' : 'M'}${X(p.t).toFixed(1)},${Y(p.v).toFixed(1)}`).join(''), bw = Math.max(1, (W - L - R) / Math.max(1, (x1 - x0) / 864e5) - 1);
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.innerHTML = `${[0, .25, .5, .75, 1].map(f => y0 + f * (y1 - y0)).map(v => `<line x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--line)"/>${narrow ? '' : `<text x="${L - 8}" y="${Y(v) + 4}" text-anchor="end">${UI.compact(Math.round(v))}</text>`}`).join('')}
      ${vol.map(p => `<rect x="${(X(p.t) - bw / 2).toFixed(1)}" y="${(H - B - p.v / vm * (VH - 8)).toFixed(1)}" width="${bw.toFixed(1)}" height="${(p.v / vm * (VH - 8)).toFixed(1)}" fill="var(--find)"/>`).join('')}
      <path d="${line}L${X(x1)},${Y(y0)}L${X(x0)},${Y(y0)}Z" fill="var(--acc)" opacity=".16"/><path d="${line}" fill="none" stroke="var(--acc)" stroke-width="2" stroke-linejoin="round"/>
      <g class="hoverdot" hidden><line y1="${T}" y2="${H - B}" stroke="var(--mute)" stroke-dasharray="3 3"/><circle r="5" fill="var(--acc)" stroke="var(--card)" stroke-width="2"/></g>
      <text class="read" x="${L}" y="14" style="fill:var(--ink);font-weight:600"></text><text x="${L}" y="${H - 6}">${UI.date(x0)}</text><text x="${W - R}" y="${H - 6}" text-anchor="end">${UI.date(x1)}</text>`;
    const g = svg.querySelector('.hoverdot'), read = svg.querySelector('.read'), mx = Math.max(...ys);
    const base = () => { g.setAttribute('visibility', 'hidden'); read.textContent = `Highest ${UI.robux(mx)}, lowest ${UI.robux(low)}`; }; base();
    svg.onpointermove = e => { const t = x0 + (e.clientX - svg.getBoundingClientRect().left - L) / (W - L - R) * (x1 - x0), p = pts.reduce((a, b) => Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a), v = vol.find(q => Math.abs(q.t - p.t) < 432e5); g.removeAttribute('hidden'); g.setAttribute('visibility', 'visible'); g.children[0].setAttribute('x1', X(p.t)); g.children[0].setAttribute('x2', X(p.t)); g.children[1].setAttribute('cx', X(p.t)); g.children[1].setAttribute('cy', Y(p.v)); read.textContent = `${UI.date(p.t)}: ${UI.robux(p.v)}${v ? `, ${UI.num(v.v)} sold` : ''}`; };
    svg.onpointerleave = base;
  }

  // ---------- communities ----------
  const group = lookupView({
    title: 'Communities', placeholder: 'Community ID, link or name',
    blurb: 'See a community’s owner, members per role, shout and experiences.',
    examples: [['Roblox (7)', '7'], ['Uplift Games', 'Uplift Games'], ['Link', 'https://www.roblox.com/communities/2868472']],
    find: API.findGroup,
    load: f => API.group(f.id),
    candidate: g => `<button class="tile" data-go="group" data-q="${g.id}"><div class="th">${img(g.icon)}</div><div class="tb"><b>${esc(g.name)}${verified(g.verified)}</b><span>${compact(g.members)} members</span></div></button>`,
    entry: d => ({ type: 'group', id: d.id, name: d.name, sub: compact(d.members) + ' members', icon: d.icon }),
    view: d => {
      const entry = { type: 'group', id: d.id, name: d.name, sub: compact(d.members) + ' members', icon: d.icon };
      const visits = Array.isArray(d.games) ? d.games.reduce((s, g) => s + g.visits, 0) : null;
      const top = Array.isArray(d.games) && d.games.length ? [...d.games].sort((a, b) => b.visits - a.visits)[0] : null;
      const maxRole = Array.isArray(d.roles) ? Math.max(1, ...d.roles.map(r => r.members)) : 1;
      return `${OPEN}<section class="subject">
        <div class="pic sq">${img(d.icon, d.name)}</div>
        <div><h1>${esc(d.name)}${verified(d.verified)}</h1><div class="sub">${d.owner ? `Owned by ${link('profile', String(d.owner.id), '@' + esc(d.owner.name))}${verified(d.owner.verified)}` : 'No owner'}<br>ID <span class="mono">${d.id}</span></div>
          <div class="chips">${d.open ? '<span class="chip ok">Anyone can join</span>' : '<span class="chip warn">Approval needed</span>'}${d.locked ? '<span class="chip bad">Locked</span>' : ''}</div></div>
        <div class="sa">${pinBtn(entry)}${copyBtn(d.id, 'ID', 'Community ID copied')}${rbx(`communities/${d.id}`, I.ext + 'Roblox')}<button class="btn sec sm" data-saveimg>${I.dl}Emblem</button><button class="btn sec sm" data-json>${I.json}JSON</button></div>
      </section>
      <div class="stats">${stat('Members', compact(d.members), '', num(d.members))}${stat('Roles', Array.isArray(d.roles) ? d.roles.length : '—')}${stat('Experiences', Array.isArray(d.games) ? d.games.length : '—', 'public')}${stat('Total visits', visits == null ? '—' : compact(visits), '', visits == null ? '' : num(visits))}${top ? stat('Top experience', top.name, compact(top.visits) + ' visits') : ''}</div>
      ${MID}
          ${section('About', '', `${d.description ? `<p class="desc">${UI.rich(d.description)}</p>` : '<p class="empty">No description.</p>'}${d.shout && d.shout.body ? `<div class="shout"><b>Shout${d.shout.by ? ' by @' + esc(d.shout.by) : ''}</b> <span class="note">${esc(ago(d.shout.at))}</span><p class="desc">${esc(d.shout.body)}</p></div>` : ''}`)}
          ${isE(d.roles) ? section('Roles', '', errBox(d.roles)) : section('Roles', `${d.roles.length}`, `<div class="bars">${d.roles.map(r => `<div class="bar"><span><b>${esc(r.name)}</b> <span class="note">rank ${r.rank}</span></span><span>${num(r.members)}</span><i><b style="width:${(r.members / maxRole * 100).toFixed(2)}%"></b></i></div>`).join('')}</div>`)}
        ${isE(d.games) ? section('Experiences', '', errBox(d.games)) : section('Experiences', `${d.games.length} public`, d.games.length ? gameTiles([...d.games].sort((a, b) => b.visits - a.visits), g => `${compact(g.visits)} visits`, g => `Updated ${ago(g.updated)}`) : '<p class="empty">No public experiences.</p>')}`;
    },
    extras: (h, d) => Extras.group(h, d),
    after: (root, d) => wire(root, d, `community-${d.id}`, d.icon ? () => UI.saveImage(d.icon, `community-${d.id}`) : null),
  });

  // ---------- wiring ----------
  function bindCopies(root) { root.querySelectorAll('[data-copy]').forEach(b => b.addEventListener('click', () => UI.copy(b.dataset.copy, b.dataset.msg))); }
  function bindGo(root) { root.querySelectorAll('[data-go]').forEach(a => a.addEventListener('click', e => { if (e.ctrlKey || e.metaKey || e.shiftKey || e.button) return; e.preventDefault(); App.go(a.dataset.go, a.dataset.q); })); }
  function wire(root, data, jsonName, saveImg) {
    bindCopies(root); bindGo(root);
    root.querySelectorAll('[data-pin]').forEach(b => b.addEventListener('click', () => {
      const on = UI.togglePin(JSON.parse(b.dataset.pin));
      b.setAttribute('aria-pressed', String(on)); b.querySelector('span').textContent = on ? 'Pinned' : 'Pin';
      UI.toast(on ? 'Pinned to Home' : 'Unpinned', on ? 'ok' : '');
    }));
    root.querySelectorAll('[data-json]').forEach(b => b.addEventListener('click', () => UI.saveJson(data, jsonName)));
    if (saveImg) root.querySelectorAll('[data-saveimg]').forEach(b => b.addEventListener('click', saveImg));
  }

  return { profile, game, item, group, bindGo, bindCopies, clip };
})();
