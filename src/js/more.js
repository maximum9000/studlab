// More on every lookup page: notes, changes since last visit, events, server tools, members, ownership, prices.
// Feature ideas from RoValra, written from scratch on public Roblox APIs and this browser's own storage.
const More = (() => {
  const { esc, num, compact, robux, img, ago, date, section, errBox, store, toast } = UI;
  const isE = v => v instanceof Error, arr = v => Array.isArray(v) ? v : [];
  const go = (view, q, inner, cls = 't') => `<a class="${cls}" href="?q=${encodeURIComponent(q)}#${view}" data-go="${view}" data-q="${esc(String(q))}">${inner}</a>`;
  const bind = el => { Lookups.bindGo(el); Lookups.bindCopies(el); };
  async function each(xs, n, fn) { const q = [...xs.entries()], out = []; await Promise.all(Array.from({ length: n }, async () => { for (let e; (e = q.shift());) out[e[0]] = await fn(e[1]); })); return out; }

  // ---------- notes and "since your last visit" (saved in this browser only) ----------
  const key = (type, d) => type + ':' + (type === 'item' && d.kind === 'bundle' ? 'b' : '') + (type === 'game' ? d.universeId : d.id);
  function snap(type, d) {
    const n = v => typeof v === 'number' ? v : null, s = v => v == null ? null : String(v).slice(0, 100);
    if (type === 'profile') return { 'Display name': s(d.displayName), Username: s(d.name), Friends: n(d.friends), Followers: n(d.followers), Following: n(d.followings), Communities: Array.isArray(d.groups) ? d.groups.length : null, Experiences: Array.isArray(d.games) ? d.games.length : null, 'Creation visits': Array.isArray(d.games) ? d.games.reduce((a, g) => a + g.visits, 0) : null, Status: d.banned ? 'Banned' : 'Active' };
    if (type === 'game') return { Name: s(d.name), Visits: n(d.visits), Favorites: n(d.favorites), Likes: n(d.up), Dislikes: n(d.down), 'Game passes': Array.isArray(d.passes) ? d.passes.length : null, Badges: Array.isArray(d.badges) ? d.badges.length : null, Places: Array.isArray(d.places) ? d.places.length : null, 'Server size': n(d.maxPlayers), Updated: d.updated ? date(d.updated) : null };
    if (type === 'item') return { Name: s(d.name), Price: d.forSale ? n(d.price) : null, 'On sale': d.forSale ? 'Yes' : 'No', 'Lowest resale': n(d.lowest), 'Average price': d.resale && !isE(d.resale) ? n(d.resale.rap) : null, Favorites: n(d.favorites), Sales: n(d.sales) || null };
    return { Name: s(d.name), Members: n(d.members), Owner: d.owner ? s('@' + d.owner.name) : 'No owner', Experiences: Array.isArray(d.games) ? d.games.length : null, Joining: d.open ? 'Open to anyone' : 'Approval needed' };
  }
  const cleanGood = new Set(['Price', 'Lowest resale']); // rising is not "good" for these
  function plate(type, d) {
    const host = document.getElementById('platex'); if (!host) return;
    const k = key(type, d), now = snap(type, d), seen = store.get('studlab-seen', {}), old = seen[k];
    if (old && old.d) {
      const ch = Object.keys(now).filter(f => now[f] != null && old.d[f] != null && now[f] !== old.d[f]).map(f => { const a = old.d[f], b = now[f], up = b > a; return `<dt>${esc(f)}</dt><dd>${typeof a === 'number' && typeof b === 'number' ? `<span class="${cleanGood.has(f) ? '' : up ? 'up' : 'down'}">${up ? '+' : '−'}${compact(Math.abs(b - a))}</span>` : `${esc(b)} <span class="note">was ${esc(a)}</span>`}</dd>`; });
      const el = document.createElement('div'); el.innerHTML = section('Since you last looked', ago(old.t), ch.length ? `<dl class="kv">${ch.join('')}</dl>` : '<p class="empty">Nothing changed.</p>'); host.prepend(el);
    }
    if (!old || Date.now() - old.t > 10 * 6e4) { seen[k] = { t: Date.now(), d: now }; const ks = Object.keys(seen); if (ks.length > 250) ks.sort((a, b) => seen[a].t - seen[b].t).slice(0, ks.length - 250).forEach(x => delete seen[x]); store.set('studlab-seen', seen); }
    const notes = store.get('studlab-notes', {}), el = document.createElement('div');
    el.innerHTML = section('Your note', 'only in this browser', `<textarea class="field notebox" rows="2" maxlength="2000" placeholder="Write something to remember" aria-label="Your note">${esc(notes[k] || '')}</textarea>`); host.append(el);
    el.querySelector('textarea').addEventListener('input', e => { const n = store.get('studlab-notes', {}), v = e.target.value; if (v.trim()) n[k] = v; else delete n[k]; store.set('studlab-notes', n); });
  }

  // ---------- filter and sort for long lists ----------
  function listTools(card, sorts) {
    const list = card && card.querySelector('.rows'); if (!list || list.children.length < 8) return;
    const items = [...list.children], bar = document.createElement('div'); bar.className = 'toolbar wrapl';
    bar.innerHTML = `<input class="filter" type="search" placeholder="Filter" aria-label="Filter the list"><select class="filter" aria-label="Sort the list">${sorts.map((s, i) => `<option value="${i}">${s[0]}</option>`).join('')}</select>`;
    const [f, s] = bar.children;
    const run = () => { const more = list.parentElement.querySelector('.showall'); if (more) more.remove(); const q = f.value.trim().toLowerCase(); const c = sorts[+s.value][1]; (c ? [...items].sort(c) : items).forEach(x => { x.hidden = !!q && !x.textContent.toLowerCase().includes(q); list.append(x); }); };
    f.addEventListener('input', run); s.addEventListener('change', run); list.before(bar);
  }
  const cardOf = t => [...document.querySelectorAll('.sheet .card')].find(c => (c.querySelector('h3') || {}).textContent === t);

  // ---------- what an avatar or outfit costs ----------
  async function price(ids) {
    const rs = await each(ids.slice(0, 40), 4, id => API.opt(API.get('economy', `/v2/assets/${id}/details`)));
    return rs.map((e, i) => { if (!e || API.isErr(e)) return { id: ids[i], name: 'Item ' + ids[i], v: null }; const lim = e.IsLimited || e.IsLimitedUnique, res = (e.CollectiblesItemDetails || {}).CollectibleLowestResalePrice; return { id: ids[i], name: e.Name, v: e.IsForSale && !lim ? e.PriceInRobux || 0 : res || null, off: !e.IsForSale && !res }; });
  }
  async function costHtml(ids) {
    const xs = await price(ids), ic = await API.thumbs('asset', ids), sum = xs.reduce((s, x) => s + (x.v || 0), 0), un = xs.filter(x => x.v == null).length;
    const off = `${un} item${un > 1 ? 's have' : ' has'} no price right now`;
    return `<p>${un === xs.length ? `<span class="note">None of these items has a price right now.</span>` : `<b>${robux(sum)}</b>${un ? ` <span class="note">(${off})</span>` : ''}`}</p><ul class="rows">${xs.sort((a, b) => (b.v || 0) - (a.v || 0)).map(x => `<li><div class="ic">${img(ic[x.id], '')}</div>${go('item', x.id, `<b>${esc(x.name)}</b>`)}<div class="n">${x.v == null ? '—' : robux(x.v)}</div></li>`).join('')}</ul>`;
  }
  async function outfit(id, name) {
    const box = document.createElement('dialog'); box.className = 'dlg wide'; box.innerHTML = `<form method="dialog"><h3>${esc(name)}</h3><div class="dlgb"><div class="sk" style="height:160px"></div></div><div class="btns" style="justify-content:flex-end"><button class="btn sec sm">Close</button></div></form>`;
    document.body.appendChild(box); box.addEventListener('close', () => box.remove()); box.showModal(); const b = box.querySelector('.dlgb');
    try { const d = await API.get('avatar', `/v3/outfits/${id}/details`), ids = (d.assets || []).map(a => a.id); b.innerHTML = ids.length ? await costHtml(ids) : '<p class="empty">This outfit has no items.</p>'; bind(b); b.querySelectorAll('[data-go]').forEach(a => a.addEventListener('click', () => box.close())); }
    catch (e) { b.innerHTML = errBox(e); }
  }

  // ---------- profiles ----------
  const OFFICIAL = { 1200769: 'Roblox staff', 4199740: 'Video Star', 2868472: 'Roblox intern', 9420522: 'Creator Events' };
  const NAMECOL = ['#fd2943', '#01a2ff', '#02b857', '#6b327c', '#da8541', '#f5cd30', '#e8bac8', '#d7c59a'];
  // The colour Roblox's in-experience chat gives a username.
  function chatColor(n) { let v = 0; for (let i = 0; i < n.length; i++) { let r = n.length - i; if (n.length % 2) r--; v += (r % 4 >= 2 ? -1 : 1) * n.charCodeAt(i); } return NAMECOL[((v % 8) + 8) % 8]; }
  const CATS = [['Clothing', /shirt|pants|jacket|sweater|shorts|shoe|dress/i], ['Accessories', /hat|hair|accessory|neck|shoulder|front|back|waist|ear|eye|gear/i], ['Animations and emotes', /animation|emote|mood/i], ['Body', /./]];
  function profile(host, d, x) {
    const chips = document.querySelector('.subject .chips');
    for (const g of arr(d.groups)) if (OFFICIAL[g.id]) chips.insertAdjacentHTML('beforeend', `<span class="chip star" title="Member of ${esc(g.name)}">${OFFICIAL[g.id]}</span>`);
    chips.insertAdjacentHTML('beforeend', `<span class="chip" title="The color of this username in Roblox chat"><i class="cdot" style="background:${chatColor(d.name)}"></i>Chat color</span>`);
    listTools(cardOf('Communities'), [['Highest rank', null], ['Most members', (a, b) => +b.dataset.m - +a.dataset.m], ['Name', (a, b) => a.textContent.localeCompare(b.textContent)], ['Owned first', (a, b) => +b.dataset.o - +a.dataset.o]]);
    document.querySelectorAll('[data-outfit]').forEach(b => b.addEventListener('click', () => outfit(b.dataset.outfit, b.dataset.name)));
    // Worn items by kind, plus the price of the whole avatar
    const worn = cardOf(d.banned ? 'Last worn' : 'Wearing'), as = d.avatar && !isE(d.avatar) ? d.avatar.assets : [];
    if (worn && as.length) {
      const pad = worn.querySelector('.pad'), tiles = [...worn.querySelectorAll('.tile')]; if (as.length > 5) { const sm = pad.querySelector('.showall'); if (sm) sm.remove(); const by = CATS.map(([n]) => [n, []]); tiles.forEach((t, i) => { t.hidden = false; by[CATS.findIndex(([, r]) => r.test(String((as[i] || {}).type)))][1].push(t); }); if (by.filter(b => b[1].length).length > 1) { pad.innerHTML = ''; for (const [n, ts] of by) if (ts.length) { const h = document.createElement('h4'); h.className = 'xh'; h.textContent = n; const g = document.createElement('div'); g.className = 'tiles small'; g.append(...ts); pad.append(h, g); } } }
      const b = document.createElement('button'); b.className = 'btn sec sm'; b.style.marginTop = '14px'; b.textContent = 'What does this avatar cost?'; pad.append(b);
      b.addEventListener('click', async () => { b.disabled = true; b.textContent = 'Adding it up…'; try { const o = document.createElement('div'); o.style.marginTop = '14px'; o.innerHTML = await costHtml(as.map(a => a.id)); bind(o); b.replaceWith(o); Lookups.clip(document); } catch (e) { b.disabled = false; b.textContent = 'What does this avatar cost?'; toast(e.message, 'bad'); } });
    }
    // Creator stats
    if (arr(d.games).length) x.fill(x.slot(host, 'm-creator'), async () => {
      const gs = d.games, ids = gs.map(g => g.id), [live, votes] = await Promise.all([API.liveGames(ids), API.opt(API.get('games', `/v1/games/votes?universeIds=${ids.slice(0, 100).join(',')}`))]);
      const V = API.isErr(votes) ? [] : votes.data || [], up = V.reduce((s, v) => s + v.upVotes, 0), dn = V.reduce((s, v) => s + v.downVotes, 0), fav = Object.values(live).reduce((s, g) => s + (g.favoritedCount || 0), 0), top = [...gs].sort((a, b) => b.visits - a.visits)[0], first = gs.map(g => g.created).filter(Boolean).sort()[0];
      return section('Creator stats', '', `<dl class="kv big">${[['Total visits', num(gs.reduce((s, g) => s + g.visits, 0))], ['Playing now', num(gs.reduce((s, g) => s + (g.playing || 0), 0))], ['Favorites', num(fav)], ['Average rating', up + dn ? Math.round(up / (up + dn) * 100) + '% liked' : 'No votes yet'], ['First experience', date(first)]].map(([a, b]) => `<dt>${a}</dt><dd>${esc(b)}</dd>`).join('')}<dt>Most visited</dt><dd>${top.deleted ? 'Name removed by Roblox' : go('game', top.placeId || top.id, esc(top.name), '')}</dd></dl>`);
    });
    // Does this account own...
    if (d.inventoryPublic) { const el = x.slot(host, 'm-owns'); el.innerHTML = section('Do they own it?', '', '<form class="addrow"><input class="field" type="search" placeholder="Item, bundle, game pass or badge: ID or link" aria-label="Item to check"><button class="btn sm" type="submit">Check</button></form><div class="found" aria-live="polite" style="margin-top:12px"></div>');
      el.querySelector('form').addEventListener('submit', async e => { e.preventDefault(); const o = el.querySelector('.found'), p = API.parseLink(el.querySelector('input').value); if (!p.id) { o.innerHTML = errBox('Enter an ID or a Roblox link.'); return; } o.innerHTML = '<div class="sk" style="height:32px"></div>';
        const kinds = { item: [[0, 'item']], bundle: [[3, 'bundle']], pass: [[1, 'game pass']], badge: [[2, 'badge']] }[p.type] || [[0, 'item'], [1, 'game pass'], [2, 'badge'], [3, 'bundle']];
        const rs = await Promise.all(kinds.map(([t]) => API.opt(API.get('inventory', `/v1/users/${d.id}/items/${t}/${p.id}/is-owned`)))), hit = kinds.filter((_, i) => rs[i] === true).map(k => k[1]);
        o.innerHTML = hit.length ? `<p class="yes"><b>Yes.</b> They own the ${hit.join(' and ')} with ID ${esc(p.id)}.</p>` : rs.every(API.isErr) ? errBox(rs[0].__error) : `<p><b>No.</b> They don’t own ${kinds.length > 1 ? 'an item, game pass, badge or bundle' : 'the ' + kinds[0][1]} with ID ${esc(p.id)}.</p>`; }); }
  }

  // ---------- experiences ----------
  const find = (o, k, n = 0) => { if (!o || typeof o !== 'object' || n > 14) return undefined; if (k in o) return o[k]; for (const v of Object.values(o)) { const r = find(v, k, n + 1); if (r !== undefined) return r; } };
  function game(host, d, x) {
    x.fill(x.slot(host, 'm-events'), async () => {
      const base = `/virtual-events/v1/universes/${d.universeId}/virtual-events`; let r = await API.get('apis', `${base}?fromUtc=${encodeURIComponent(new Date(Math.floor(Date.now() / 864e5) * 864e5 - 45 * 864e5).toISOString())}`); if (!(r.data || []).length) r = await API.get('apis', base);
      const now = Date.now(), T = e => [Date.parse((e.eventTime || {}).startUtc), Date.parse((e.eventTime || {}).endUtc)];
      const xs = (r.data || []).filter(e => e.eventStatus !== 'cancelled'); if (!xs.length) return '';
      const st = e => { const [a, b] = T(e); return a > now ? 'Upcoming' : b > now ? 'On now' : 'Past'; }, rank = { 'On now': 0, Upcoming: 1, Past: 2 };
      xs.sort((a, b) => rank[st(a)] - rank[st(b)] || (st(a) === 'Upcoming' ? T(a)[0] - T(b)[0] : T(b)[0] - T(a)[0]));
      const m = e => ((e.thumbnails || [])[0] || {}).mediaId, ic = await API.thumbs('asset', xs.slice(0, 30).map(m)), live = xs.filter(e => st(e) !== 'Past').length;
      return section('Events', live ? `${live} on now or coming up` : `${xs.length} past`, `<ul class="rows">${xs.slice(0, 30).map(e => `<li><div class="ic">${img(ic[m(e)], '')}</div><a class="t" href="https://www.roblox.com/events/${encodeURIComponent(e.id)}" target="_blank" rel="noopener"><b>${esc(e.displayTitle || e.title)}${st(e) === 'Past' ? '' : `<span class="chip ok">${st(e)}</span>`}</b><span>${esc(e.displaySubtitle || e.displayDescription || '')}</span></a><div class="n">${esc(date((e.eventTime || {}).startUtc))}<small>to ${esc(date((e.eventTime || {}).endUtc))}</small></div></li>`).join('')}</ul>`);
    });
    const chips = document.querySelector('.subject .chips');
    API.opt(API.get('apis', `/experience-details-api/v1/get-experience-details?universeId=${d.universeId}`)).then(r => { if (API.isErr(r) || !chips.isConnected) return; const a = find(r, 'ageRecommendation'); if (a && a.displayName) chips.insertAdjacentHTML('beforeend', `<span class="chip">${esc(a.displayNameWithHeaderShort || 'Maturity: ' + a.displayName)}</span>`); });
    x.fill(x.slot(host, 'm-media'), async () => {
      const r = await API.get('games', `/v2/games/${d.universeId}/media`), xs = r.data || [], vid = xs.filter(v => v.videoId || v.videoHash), alt = xs.filter(v => v.altText);
      if (!vid.length && !alt.length) return ''; const ic = await API.thumbs('asset', [...vid, ...alt].map(v => v.imageId));
      return section('Trailers and image descriptions', '', `<ul class="rows">${vid.map(v => `<li><div class="ic">${img(ic[v.imageId], '')}</div><div class="t"><b>${esc(v.videoTitle || 'Preview video')}</b><span>${v.videoHash ? 'on YouTube' : 'plays on the Roblox page'}</span></div><a class="btn sec sm" href="${v.videoHash ? 'https://www.youtube.com/watch?v=' + encodeURIComponent(v.videoHash) : 'https://www.roblox.com/games/' + d.placeId}" target="_blank" rel="noopener">Watch</a></li>`).join('')}${alt.map(v => `<li><div class="ic">${img(ic[v.imageId], '')}</div><div class="t wraptext"><b>Image description</b><span>${esc(v.altText)}</span></div></li>`).join('')}</ul>`);
    });
  }
  // Recently joined servers, saved when you press Join
  const joined = place => arr(store.get('studlab-servers', [])).filter(s => String(s.p) === String(place));
  const join = (place, id) => { const l = arr(store.get('studlab-servers', [])).filter(s => s.i !== id); l.unshift({ p: place, i: id, t: Date.now() }); store.set('studlab-servers', l.slice(0, 40)); };

  // ---------- items ----------
  function item(host, d, x) {
    const rows = [], rs = d.resale && !isE(d.resale) ? d.resale : null;
    if (d.limited || d.limitedU) rows.push(['Tradable', 'Yes, with accounts that can trade']); else if (d.collectible) rows.push(['Resellable', 'Yes, as a collectible']);
    if (d.saleWhere) rows.push(['Sold', d.saleWhere]); if (d.quantity) rows.push(['Copies made', num(d.quantity)]); if (d.typeId) rows.push(['Asset type', `${d.type} (${d.typeId})`]);
    if (rs) { const c = Date.now() - 30 * 864e5, sold = (rs.volume || []).filter(p => p.t >= c).reduce((s, p) => s + p.v, 0); rows.push(['Sold in 30 days', num(sold)]); if (rs.original) rows.push(['Since release', (rs.rap >= rs.original ? '+' : '−') + num(Math.abs(Math.round((rs.rap / rs.original - 1) * 100))) + '%']); if (d.lowest && rs.rap) rows.push(['Lowest seller vs. average', (d.lowest >= rs.rap ? '+' : '−') + Math.abs(Math.round((d.lowest / rs.rap - 1) * 100)) + '%']); }
    const pl = document.getElementById('platex');
    if (rows.length) pl.insertAdjacentHTML('afterbegin', `<div>${section('Attributes', '', `<dl class="kv">${rows.map(([a, b]) => `<dt>${a}</dt><dd>${esc(b)}</dd>`).join('')}</dl>${rs && Explore.inflated(rs) ? '<p class="err" style="margin-top:10px">The average price is well above this item’s usual price. Someone may have bought it high to inflate it.</p>' : ''}`)}</div>`);
    const el = x.slot(host, 'm-owner'); el.innerHTML = section('Does someone own this?', '', '<form class="addrow"><input class="field" type="search" placeholder="Username or ID" aria-label="Username or ID"><button class="btn sm" type="submit">Check</button></form><div class="found" aria-live="polite" style="margin-top:12px"></div>');
    el.querySelector('form').addEventListener('submit', async e => { e.preventDefault(); const o = el.querySelector('.found'), q = el.querySelector('input').value.trim(); if (!q) return; o.innerHTML = '<div class="sk" style="height:32px"></div>';
      try { const u = await API.findUser(q); if (!u.id) throw new Error('No account has that name.'); const r = await API.get('inventory', `/v1/users/${u.id}/items/${d.kind === 'bundle' ? 3 : 0}/${d.id}/is-owned`); o.innerHTML = r === true ? `<p class="yes"><b>Yes.</b> ${go('profile', u.id, esc(q), '')} owns it.</p>` : `<p><b>No.</b> ${go('profile', u.id, esc(q), '')} doesn’t own it.</p>`; bind(o); } catch (x2) { o.innerHTML = errBox(x2); } });
    if (d.creator && d.creator.id) x.fill(x.slot(host, 'm-by'), async () => { const r = await API.get('catalog', `/v1/search/items/details?Category=1&CreatorTargetId=${d.creator.id}&CreatorType=${d.creator.type === 'Group' ? 'Group' : 'User'}&Limit=30&SortType=1`), xs = (r.data || []).filter(i => i.id !== d.id).slice(0, 24); if (!xs.length) return ''; const ic = await Explore.icons(xs); xs.forEach(i => { i.icon = ic[i.itemType + i.id]; }); return section('More from this creator', '', `<div class="tiles">${xs.map(Explore.itemTile).join('')}</div>`); });
  }

  // ---------- communities ----------
  function group(host, d, x) {
    API.opt(API.get('groups', `/v2/groups?groupIds=${d.id}`)).then(r => { const c = !API.isErr(r) && ((r.data || [])[0] || {}).created, st = document.querySelector('.plate .stats'); if (c && st) st.insertAdjacentHTML('beforeend', UI.stat('Created', UI.dateS(c), ago(c), new Date(c).toLocaleString())); });
    API.opt(API.get('groups', `/v1/groups/${d.id}/name-history?limit=50`)).then(r => { const xs = !API.isErr(r) && r.data || [], pl = document.getElementById('platex'); if (xs.length && pl) { pl.insertAdjacentHTML('afterbegin', `<div>${section('Past names', `${xs.length}`, `<div class="chips">${xs.map(n => `<span class="chip" title="${esc(date(n.created))}">${esc(n.name)}</span>`).join('')}</div>`)}</div>`); } });
    x.fill(x.slot(host, 'm-store'), async () => { const r = await API.get('catalog', `/v1/search/items/details?Category=1&CreatorTargetId=${d.id}&CreatorType=Group&Limit=30`), xs = r.data || []; if (!xs.length) return ''; const ic = await Explore.icons(xs); xs.forEach(i => { i.icon = ic[i.itemType + i.id]; }); return section('Items for sale', `${xs.length}${r.nextPageCursor ? '+' : ''}`, `<div class="tiles">${xs.map(Explore.itemTile).join('')}</div>`); });
    // Members, with a check for groups of accounts wearing exactly the same avatar
    const el = x.slot(host, 'm-members'); let list = [], cursor = '', role = '', busy = false, my = 0;
    API.opt(API.get('groups', `/v1/groups/${d.id}/roles`)).then(r => {
      const roles = API.isErr(r) ? [] : (r.roles || []).filter(z => z.rank > 0 && z.memberCount);
      el.innerHTML = section('Members', `${num(d.members)}`, `<div class="toolbar wrapl"><select class="filter" id="m-role" aria-label="Role"><option value="">Every role</option>${roles.map(z => `<option value="${z.id}">${esc(z.name)} (${compact(z.memberCount)})</option>`).join('')}</select><select class="filter" id="m-ord" aria-label="Order"><option value="Desc">Newest first</option><option value="Asc">Oldest first</option></select></div><div id="m-list"></div>`);
      const box = el.querySelector('#m-list');
      const draw = () => { const by = {}; list.forEach(m => { if (m.pic) (by[m.pic] = by[m.pic] || []).push(m); }); const same = Object.values(by).filter(g => g.length > 2), odd = new Set(same.flat());
        box.innerHTML = (same.length ? `<p class="err" style="margin-bottom:12px">${odd.size} of these ${list.length} members share an identical avatar with at least two others. That can mean bots, but new accounts with a default avatar look the same too.</p>` : '') + (list.length ? `<ul class="rows cols2">${[...list].sort((a, b) => odd.has(b) - odd.has(a)).map(m => `<li><div class="ic round">${img(m.pic, '')}</div>${go('profile', m.id, `<b>${esc(m.dn)}${odd.has(m) ? '<span class="chip warn">same avatar</span>' : ''}</b><span>@${esc(m.n)}${m.r ? ', ' + esc(m.r) : ''}</span>`)}</li>`).join('')}</ul>` : '<p class="empty">Nobody has this role, or Roblox hides it.</p>') + (cursor ? '<div class="btns" style="margin-top:14px"><button class="btn sec sm" id="m-next">Load 100 more</button></div>' : ''); Lookups.bindGo(box); Lookups.clip(document); const n = box.querySelector('#m-next'); if (n) n.addEventListener('click', () => { n.disabled = true; n.textContent = 'Loading…'; load(false); }); };
      const load = async fresh => { if (busy && !fresh) return; busy = true; const n = ++my; if (fresh) { list = []; cursor = ''; box.innerHTML = '<div class="sk" style="height:140px"></div>'; }
        try { role = el.querySelector('#m-role').value; const j = await API.get('groups', `/v1/groups/${d.id}/${role ? `roles/${role}/users` : 'users'}?limit=100&sortOrder=${el.querySelector('#m-ord').value}${cursor ? '&cursor=' + encodeURIComponent(cursor) : ''}`); const got = (j.data || []).map(m => { const u = m.user || m; return { id: u.userId, n: u.username, dn: u.displayName || u.username, r: m.role && m.role.name }; }); const pics = await API.thumbs('headshot', got.map(m => m.id)); got.forEach(m => { m.pic = pics[m.id]; }); if (n !== my) return; cursor = j.nextPageCursor || ''; list = list.concat(got); draw(); }
        catch (e) { if (n === my) { if (list.length) { toast(e.message, 'bad'); draw(); } else box.innerHTML = errBox(e); } } finally { if (n === my) busy = false; } };
      el.querySelectorAll('select').forEach(s => s.addEventListener('change', () => load(true))); load(true);
    });
  }
  return { plate, profile, game, item, group, joined, join, chatColor };
})();
