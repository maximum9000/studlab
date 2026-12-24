// Studlab data layer: public Roblox web APIs through CORS proxies (RoProxy, then RoTunnel).
// Every function returns plain objects; views never touch raw responses.
const API = (() => {
  const PROXIES = {
    roproxy: sub => `https://${sub}.roproxy.com`,
    rotunnel: sub => `https://${sub}.rotunnel.com`,
  };
  let mode = 'auto', custom = '';
  try { mode = localStorage.getItem('studlab-proxy') || 'auto'; custom = localStorage.getItem('studlab-proxy-custom') || ''; } catch (e) {}
  const bases = () => {
    if (mode === 'custom' && /\{sub\}/.test(custom)) return [sub => custom.replace('{sub}', sub).replace(/\/$/, '')];
    if (mode === 'roproxy') return [PROXIES.roproxy, PROXIES.rotunnel];
    if (mode === 'rotunnel') return [PROXIES.rotunnel, PROXIES.roproxy];
    return [PROXIES.roproxy, PROXIES.rotunnel];
  };
  function setProxy(m, c) { mode = m; custom = c || ''; cache.clear(); try { localStorage.setItem('studlab-proxy', m); localStorage.setItem('studlab-proxy-custom', custom); } catch (e) {} }

  class ApiError extends Error { constructor(msg, kind, status) { super(msg); this.kind = kind; this.status = status; } }
  const cache = new Map();
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  // Any request (any method) to a public Roblox API through the proxies, for the API console.
  async function send(sub, path, { method = 'GET', body, ct } = {}) {
    let last = null;
    for (const base of bases()) {
      const t0 = performance.now(); let r;
      try { r = await fetch(base(sub) + path, { method, body, headers: ct ? { 'content-type': ct } : {} }); }
      catch (e) { last = new ApiError('The proxy refused or could not reach this request. Some public APIs only accept requests from a browser on roblox.com.', 'network'); continue; }
      const text = await r.text(); let data = null;
      try { if (/^\s*[{[]/.test(text)) data = JSON.parse(text); } catch (e) {}
      if (r.status === 429) { last = new ApiError('Roblox is rate-limiting this proxy right now. Try again in a minute.', 'rate', 429); continue; }
      if (!r.ok && data === null && /blocked|<html|<!doctype/i.test(text)) { last = new ApiError('The proxy refused this request.', 'blocked', r.status); continue; }
      return { status: r.status, ok: r.ok, data, text, ms: Math.round(performance.now() - t0), headers: [...r.headers.entries()], via: base(sub) };
    }
    throw last || new ApiError('No proxy available.', 'network');
  }

  async function get(sub, path, o = {}) {
    const key = sub + path;
    if (!o.fresh && cache.has(key)) return cache.get(key);
    const p = (async () => {
      let last = null;
      const list = bases();
      for (const [bi, base] of list.entries()) {
        const lastProxy = bi === list.length - 1;
        for (let attempt = 0; attempt < 2; attempt++) {
          let r, text;
          try { r = await fetch(base(sub) + path); text = await r.text(); }
          catch (e) { last = new ApiError('The proxy could not be reached. Check your connection, or switch proxy in Settings.', 'network'); break; }
          const looksJson = /^\s*([{[]|null|true|false|\d)/.test(text);
          if (r.ok && looksJson) { try { return JSON.parse(text); } catch (e) { last = new ApiError('Bad reply from the proxy.', 'bad'); break; } }
          if (r.status === 429) { last = new ApiError('Roblox is rate-limiting this proxy right now. Try again in a minute.', 'rate', 429); if (!attempt && lastProxy) { await sleep(900); continue; } break; }
          if (!looksJson) { last = new ApiError('The proxy refused this request.', 'blocked', r.status); break; }
          let msg = ''; try { const j = JSON.parse(text); msg = (j.errors && j.errors[0] && j.errors[0].message) || j.message || ''; } catch (e) {}
          if (!lastProxy && /disabled|blocked|not allowed/i.test(msg)) { last = new ApiError('The proxy refused this request.', 'blocked', r.status); break; }
          if (r.status === 401 || /authentication|authorized/i.test(msg)) throw new ApiError('Roblox only shows this to signed-in users, so a website can’t read it.', 'auth', r.status);
          if (r.status === 403 && /permission/i.test(msg)) throw new ApiError('This is private on Roblox.', 'private', 403);
          if (r.status === 404 || r.status === 400) throw new ApiError(msg || 'Not found on Roblox.', 'notfound', r.status);
          last = new ApiError(msg || `Roblox answered ${r.status}.`, 'http', r.status); break;
        }
      }
      throw last || new ApiError('No proxy available.', 'network');
    })();
    cache.set(key, p);
    p.catch(() => setTimeout(() => cache.delete(key), 15000));
    setTimeout(() => cache.delete(key), 5 * 60 * 1000);
    return p;
  }
  // POST with a JSON body through the proxies (cached like get). Some POST endpoints only work on one proxy.
  async function post(sub, path, body) {
    const key = 'POST ' + sub + path + JSON.stringify(body);
    if (cache.has(key)) return cache.get(key);
    const p = (async () => {
      const r = await send(sub, path, { method: 'POST', body: JSON.stringify(body), ct: 'application/json' });
      if (r.ok && r.data) return r.data;
      const msg = r.data && ((r.data.errors && r.data.errors[0] && r.data.errors[0].message) || r.data.message);
      throw new ApiError(msg || `Roblox answered ${r.status}.`, r.status === 401 ? 'auth' : 'http', r.status);
    })();
    cache.set(key, p); p.catch(() => setTimeout(() => cache.delete(key), 15000)); setTimeout(() => cache.delete(key), 60 * 1000);
    return p;
  }
  const opt = p => p.then(v => v, e => ({ __error: e }));
  const isErr = v => v && v.__error;

  // ---------- thumbnails ----------
  async function thumbs(kind, ids, size) {
    ids = [...new Set(ids.filter(Boolean).map(String))];
    const out = {};
    const paths = {
      headshot: q => `/v1/users/avatar-headshot?userIds=${q}&size=${size || '150x150'}&format=Png`,
      avatar: q => `/v1/users/avatar?userIds=${q}&size=${size || '720x720'}&format=Png`,
      asset: q => `/v1/assets?assetIds=${q}&size=${size || '150x150'}&format=Png`,
      game: q => `/v1/games/icons?universeIds=${q}&size=${size || '150x150'}&format=Png`,
      group: q => `/v1/groups/icons?groupIds=${q}&size=${size || '150x150'}&format=Png`,
      place: q => `/v1/places/gameicons?placeIds=${q}&size=${size || '150x150'}&format=Png`,
      pass: q => `/v1/game-passes?gamePassIds=${q}&size=${size || '150x150'}&format=Png`,
      badge: q => `/v1/badges/icons?badgeIds=${q}&size=${size || '150x150'}&format=Png`,
      bundle: q => `/v1/bundles/thumbnails?bundleIds=${q}&size=${size || '150x150'}&format=Png`,
      outfit: q => `/v1/users/outfits?userOutfitIds=${q}&size=${size || '150x150'}&format=Png`,
    };
    for (let i = 0; i < ids.length; i += 100) {
      const chunk = ids.slice(i, i + 100).join(',');
      try { const j = await get('thumbnails', paths[kind](chunk)); for (const t of j.data || []) if (t.imageUrl) out[t.targetId] = t.imageUrl; } catch (e) {}
    }
    return out;
  }

  // ---------- input parsing ----------
  const LINK_RULES = [
    [/roblox\.com\/(?:[a-z-]+\/)?users\/(\d+)/i, 'profile'],
    [/roblox\.com\/(?:[a-z-]+\/)?games\/(\d+)/i, 'game'],
    [/roblox\.com\/(?:[a-z-]+\/)?(?:catalog|library)\/(\d+)/i, 'item'],
    [/create\.roblox\.com\/store\/asset\/(\d+)/i, 'item'],
    [/roblox\.com\/(?:[a-z-]+\/)?bundles\/(\d+)/i, 'bundle'],
    [/roblox\.com\/(?:[a-z-]+\/)?(?:groups|communities)\/(\d+)/i, 'group'],
    [/roblox\.com\/(?:[a-z-]+\/)?game-pass\/(\d+)/i, 'pass'],
    [/roblox\.com\/(?:[a-z-]+\/)?badges\/(\d+)/i, 'badge'],
    [/rbxassetid:\/\/(\d+)/i, 'item'],
    [/[?&]id=(\d+)/i, 'item'],
  ];
  function parseLink(s) {
    s = String(s || '').trim();
    for (const [re, type] of LINK_RULES) { const m = s.match(re); if (m) return { type, id: m[1] }; }
    if (/^\d+$/.test(s)) return { type: 'number', id: s };
    return { type: 'text', text: s };
  }
  function extractAll(text) {
    const found = [], seen = new Set();
    const re = /(https?:\/\/[^\s"'<>]+|rbxassetid:\/\/\d+|\b\d{3,}\b)/gi;
    let m;
    while ((m = re.exec(text))) {
      const p = parseLink(m[1]);
      if (!p.id) continue;
      const type = p.type === 'number' ? 'id' : p.type, key = type + ':' + p.id;
      if (!seen.has(key)) { seen.add(key); found.push({ type, id: p.id, source: m[1] }); }
    }
    return found;
  }

  // ---------- profiles ----------
  async function findUser(q) {
    const p = parseLink(q);
    if (p.type === 'profile' || p.type === 'number') return { id: p.id };
    const name = q.replace(/^@/, '').trim();
    if (/^[A-Za-z0-9_]{3,20}$/.test(name)) {
      try { const x = await post('users', '/v1/usernames/users', { usernames: [name], excludeBannedUsers: false }); const hit = (x.data || [])[0]; if (hit) return { id: hit.id }; } catch (e) { }
    }
    const j = await get('users', `/v1/users/search?keyword=${encodeURIComponent(name)}&limit=10`);
    const list = (j.data || []).map(u => ({ id: u.id, name: u.name, displayName: u.displayName, verified: u.hasVerifiedBadge }));
    const exact = list.find(u => u.name.toLowerCase() === name.toLowerCase());
    return exact ? { id: exact.id } : { candidates: list };
  }

  const isDeleted = name => /^\[ Content Deleted( \d+)? \]$/.test(name || '');
  // Live details for many universes at once (Roblox takes 50 per request).
  async function liveGames(ids) {
    const parts = []; for (let i = 0; i < ids.length; i += 50) parts.push(ids.slice(i, i + 50));
    const rs = await Promise.all(parts.map(p => opt(get('games', `/v1/games?universeIds=${p.join(',')}`))));
    const out = {}; for (const r of rs) if (!isErr(r)) for (const g of r.data || []) out[g.id] = g;
    return out;
  }
  async function profile(id) {
    let user;
    try { user = await get('users', `/v1/users/${id}`); }
    catch (e) {
      // Erased accounts are gone from the users API, but Roblox's profile service can still know the name.
      if (e.kind !== 'notfound') throw e;
      const alt = await opt(post('apis', '/user-profile-api/v1/user/profiles/get-profiles', { userIds: [Number(id)], fields: ['names.combinedName', 'isVerified', 'names.username'] }));
      const n = !isErr(alt) && (alt.profileDetails || [])[0];
      if (!n || !n.names || !n.names.username) throw e;
      user = { id: Number(id), name: n.names.username, displayName: n.names.combinedName || n.names.username, isBanned: true, hasVerifiedBadge: !!n.isVerified, erased: true };
    }
    const [friends, followers, followings, history, groups, games, avatar, outfits, inv, favs, head, body] = await Promise.all([
      opt(get('friends', `/v1/users/${id}/friends/count`)),
      opt(get('friends', `/v1/users/${id}/followers/count`)),
      opt(get('friends', `/v1/users/${id}/followings/count`)),
      opt(get('users', `/v1/users/${id}/username-history?limit=50&sortOrder=Desc`)),
      opt(get('groups', `/v1/users/${id}/groups/roles?includeLocked=true`)),
      opt(get('games', `/v2/users/${id}/games?accessFilter=2&limit=50&sortOrder=Desc`)),
      opt(get('avatar', `/v2/avatar/users/${id}/avatar`)),
      opt(get('avatar', `/v2/avatar/users/${id}/outfits?outfitType=1&page=1&itemsPerPage=50&isEditable=true`)),
      opt(get('inventory', `/v1/users/${id}/can-view-inventory`)),
      opt(get('games', `/v2/users/${id}/favorite/games?limit=100&sortOrder=Desc`)),
      thumbs('headshot', [id], '420x420'),
      thumbs('avatar', [id], '720x720'),
    ]);
    const r = {
      id: user.id, name: user.name, displayName: user.displayName, description: user.description || '',
      created: user.created, banned: !!user.isBanned, erased: !!user.erased, verified: !!user.hasVerifiedBadge,
      headshot: head[id], avatarImage: body[id],
      friends: isErr(friends) ? friends.__error : friends.count,
      followers: isErr(followers) ? followers.__error : followers.count,
      followings: isErr(followings) ? followings.__error : followings.count,
      pastNames: isErr(history) ? history.__error : (history.data || []).map(x => x.name),
      inventoryPublic: isErr(inv) ? null : !!inv.canView,
    };
    if (isErr(groups)) r.groups = groups.__error;
    else {
      const gs = (groups.data || []).map(x => ({ id: x.group.id, name: x.group.name, members: x.group.memberCount, verified: x.group.hasVerifiedBadge, role: x.role.name, rank: x.role.rank, owner: x.group.owner && x.group.owner.userId === user.id, primary: !!x.isPrimaryGroup }));
      const icons = await thumbs('group', gs.map(g => g.id));
      gs.forEach(g => g.icon = icons[g.id]);
      r.groups = gs;
    }
    if (isErr(games)) r.games = games.__error;
    else {
      const gs = (games.data || []).map(g => ({ id: g.id, name: g.name, placeId: g.rootPlace && g.rootPlace.id, visits: g.placeVisits || 0, created: g.created, updated: g.updated, deleted: isDeleted(g.name) }));
      if (gs.length) {
        const [icons, live] = await Promise.all([thumbs('game', gs.map(g => g.id)), liveGames(gs.map(g => g.id))]);
        gs.forEach(g => { g.icon = icons[g.id]; g.playing = (live[g.id] && live[g.id].playing) || 0; });
      }
      r.games = gs;
    }
    if (isErr(avatar)) r.avatar = avatar.__error;
    else {
      const assets = (avatar.assets || []).map(a => ({ id: a.id, name: a.name, type: a.assetType && a.assetType.name }));
      const icons = await thumbs('asset', assets.map(a => a.id));
      assets.forEach(a => a.icon = icons[a.id]);
      r.avatar = { type: avatar.playerAvatarType, colors: avatar.bodyColor3s || {}, scales: avatar.scales || {}, assets, emotes: (avatar.emotes || []).length };
    }
    if (isErr(outfits)) r.outfits = outfits.__error;
    else {
      const os = (outfits.data || []).map(o => ({ id: o.id, name: o.name }));
      const icons = await thumbs('outfit', os.map(o => o.id));
      os.forEach(o => o.icon = icons[o.id]);
      r.outfits = os;
    }
    if (isErr(favs)) r.favorites = favs.__error;
    else {
      const fs = (favs.data || []).map(g => ({ id: g.id, name: g.name, placeId: g.rootPlace && g.rootPlace.id, visits: g.placeVisits || 0, creator: (g.creator && g.creator.name) || '', deleted: isDeleted(g.name) }));
      const [icons, live] = await Promise.all([thumbs('game', fs.map(g => g.id)), liveGames(fs.map(g => g.id))]);
      fs.forEach(g => { g.icon = icons[g.id]; const l = live[g.id]; if (l) { g.playing = l.playing || 0; g.creator = (l.creator && l.creator.name) || g.creator; } });
      r.favorites = fs;
    }
    return r;
  }

  // ---------- experiences ----------
  async function findGame(q) {
    const p = parseLink(q);
    if (p.type === 'game') return { placeId: p.id };
    if (p.type === 'number') return { placeId: p.id, maybeUniverse: true };
    const j = await get('apis', `/search-api/omni-search?searchQuery=${encodeURIComponent(q)}&sessionId=studlab&pageType=all`);
    const list = [];
    for (const grp of j.searchResults || []) if (grp.contentGroupType === 'Game') for (const c of grp.contents || []) list.push({ universeId: c.universeId, placeId: c.rootPlaceId, name: c.name, playing: c.playerCount });
    const icons = await thumbs('game', list.map(g => g.universeId));
    list.forEach(g => g.icon = icons[g.universeId]);
    return { candidates: list.slice(0, 24) };
  }
  async function universeOf(placeId, maybeUniverse) {
    try { const j = await get('apis', `/universes/v1/places/${placeId}/universe`); if (j && j.universeId) return j.universeId; } catch (e) { if (!maybeUniverse) throw e; }
    if (maybeUniverse) return Number(placeId);
    throw new ApiError('No experience with that place ID.', 'notfound');
  }
  async function pages(sub, path, key, limit = 400) {
    let out = [], cursor = '', n = 0;
    do {
      const j = await get(sub, path + (cursor ? (path.includes('?') ? '&' : '?') + (key === 'gamePasses' ? 'pageToken=' : 'cursor=') + encodeURIComponent(cursor) : ''));
      out = out.concat(j[key] || j.data || []);
      cursor = j.nextPageCursor || j.nextPageToken || '';
      n++;
    } while (cursor && out.length < limit && n < 10);
    return out;
  }
  async function game(found) {
    const u = found.universeId || await universeOf(found.placeId, found.maybeUniverse);
    const det = await get('games', `/v1/games?universeIds=${u}`);
    const d = (det.data || [])[0];
    if (!d) throw new ApiError('No experience found.', 'notfound');
    const [votes, favs, icon, shots, passes, products, badges, places] = await Promise.all([
      opt(get('games', `/v1/games/votes?universeIds=${u}`)),
      opt(get('games', `/v1/games/${u}/favorites/count`)),
      thumbs('game', [u], '512x512'),
      opt(get('thumbnails', `/v1/games/multiget/thumbnails?universeIds=${u}&size=768x432&format=Png&countPerUniverse=12`)),
      opt(pages('apis', `/game-passes/v1/universes/${u}/game-passes?passView=Full&pageSize=100`, 'gamePasses')),
      opt(pages('apis', `/developer-products/v2/universes/${u}/developerproducts?limit=200`, 'developerProducts')),
      opt(pages('badges', `/v1/universes/${u}/badges?limit=100&sortOrder=Asc`, 'data')),
      opt(pages('develop', `/v2/universes/${u}/places?limit=100`, 'data')),
    ]);
    const v = !isErr(votes) && (votes.data || [])[0];
    const r = {
      universeId: u, placeId: d.rootPlaceId, name: d.name, description: d.description || '',
      creator: { id: d.creator.id, name: d.creator.name, type: d.creator.type, verified: d.creator.hasVerifiedBadge },
      playing: d.playing, visits: d.visits, maxPlayers: d.maxPlayers, created: d.created, updated: d.updated,
      genre: [d.genre_l1, d.genre_l2].filter(Boolean).join(' · ') || d.genre, price: d.price, copyingAllowed: d.copyingAllowed,
      avatarType: d.universeAvatarType, privateServers: d.createVipServersAllowed,
      up: v ? v.upVotes : null, down: v ? v.downVotes : null,
      favorites: isErr(favs) ? (d.favoritedCount ?? null) : favs.favoritesCount,
      icon: icon[u],
      screenshots: isErr(shots) ? [] : (((shots.data || [])[0] || {}).thumbnails || []).map(t => t.imageUrl).filter(Boolean),
    };
    if (isErr(passes)) r.passes = passes.__error;
    else {
      const ps = passes.map(p => ({ id: p.id, name: p.displayName || p.name, price: p.price, forSale: p.isForSale, description: p.displayDescription || '', created: p.created }));
      const icons = await thumbs('pass', ps.map(p => p.id));
      ps.forEach(p => p.icon = icons[p.id]);
      r.passes = ps;
    }
    if (isErr(products)) r.products = products.__error;
    else {
      const ps = products.map(p => ({ id: p.DeveloperProductId || p.TargetId, productId: p.ProductId, name: p.DisplayName || p.Name, price: p.PriceInRobux, forSale: p.IsForSale, iconAsset: p.DisplayIconImageAssetId || p.IconImageAssetId, created: p.Created }));
      const icons = await thumbs('asset', ps.map(p => p.iconAsset));
      ps.forEach(p => p.icon = icons[p.iconAsset]);
      r.products = ps;
    }
    if (isErr(badges)) r.badges = badges.__error;
    else {
      const bs = badges.map(b => ({ id: b.id, name: b.displayName || b.name, description: b.displayDescription || '', enabled: b.enabled, created: b.created, awarded: (b.statistics || {}).awardedCount || 0, yesterday: (b.statistics || {}).pastDayAwardedCount || 0, rarity: (b.statistics || {}).winRatePercentage || 0 }));
      const icons = await thumbs('badge', bs.map(b => b.id));
      bs.forEach(b => b.icon = icons[b.id]);
      r.badges = bs;
    }
    r.places = isErr(places) ? places.__error : places.map(p => ({ id: p.id, name: p.name, root: p.isRootPlace, created: p.created, updated: p.updated }));
    if (!isErr(places)) { const ic = await thumbs('place', r.places.map(p => p.id)); r.places.forEach(p => { p.icon = ic[p.id]; }); }
    return r;
  }

  // ---------- items ----------
  const ASSET_TYPES = { 1: 'Image', 2: 'T-Shirt', 3: 'Audio', 4: 'Mesh', 5: 'Lua', 8: 'Hat', 9: 'Place', 10: 'Model', 11: 'Shirt', 12: 'Pants', 13: 'Decal', 17: 'Head', 18: 'Face', 19: 'Gear', 21: 'Badge', 24: 'Animation', 27: 'Torso', 28: 'Right Arm', 29: 'Left Arm', 30: 'Left Leg', 31: 'Right Leg', 32: 'Package', 34: 'Game Pass', 38: 'Plugin', 39: 'SolidModel (union)', 40: 'MeshPart', 41: 'Hair', 42: 'Face Accessory', 43: 'Neck', 44: 'Shoulder', 45: 'Front', 46: 'Back', 47: 'Waist', 48: 'Climb Animation', 49: 'Death Animation', 50: 'Fall Animation', 51: 'Idle Animation', 52: 'Jump Animation', 53: 'Run Animation', 54: 'Swim Animation', 55: 'Walk Animation', 56: 'Pose Animation', 57: 'Ear', 58: 'Eye', 61: 'Emote', 62: 'Video', 64: 'T-Shirt (layered)', 65: 'Shirt (layered)', 66: 'Pants (layered)', 67: 'Jacket', 68: 'Sweater', 69: 'Shorts', 70: 'Left Shoe', 71: 'Right Shoe', 72: 'Dress / Skirt', 73: 'Font Family', 76: 'Eyebrow', 77: 'Eyelash', 78: 'Mood', 79: 'Dynamic Head' };
  async function findItem(q) {
    const p = parseLink(q);
    if (p.type === 'item' || p.type === 'number') return { assetId: p.id, maybeBundle: p.type === 'number' };
    if (p.type === 'bundle') return { bundleId: p.id };
    const j = await get('catalog', `/v2/search/items/details?Keyword=${encodeURIComponent(q)}&limit=30`);
    const list = (j.data || []).map(x => ({ id: x.id, type: x.itemType, name: x.name, price: x.price ?? x.lowestPrice, creator: x.creatorName }));
    const [a, b] = await Promise.all([thumbs('asset', list.filter(x => x.type === 'Asset').map(x => x.id)), thumbs('bundle', list.filter(x => x.type === 'Bundle').map(x => x.id))]);
    list.forEach(x => x.icon = (x.type === 'Bundle' ? b : a)[x.id]);
    return { candidates: list };
  }
  async function item(found) {
    if (found.bundleId) return bundle(found.bundleId);
    let e;
    try { e = await get('economy', `/v2/assets/${found.assetId}/details`); }
    catch (err) { if (found.maybeBundle && err.kind === 'notfound') return bundle(found.assetId); throw err; }
    if (!e || !e.Name) { if (found.maybeBundle) return bundle(found.assetId); throw new ApiError('No item with that ID.', 'notfound'); }
    const id = found.assetId;
    const [cat, resale, img] = await Promise.all([
      opt(get('catalog', `/v1/catalog/items/${id}/details?itemType=Asset`)),
      // The per-collectible endpoint is current; the old per-asset one stopped updating in January 2025, so it is only a fallback.
      e.CollectibleItemId ? opt(get('apis', `/marketplace-sales/v1/item/${e.CollectibleItemId}/resale-data`)) : e.IsLimited || e.IsLimitedUnique ? opt(get('economy', `/v1/assets/${id}/resale-data`)) : Promise.resolve(null),
      thumbs('asset', [id], '420x420'),
    ]);
    const c = isErr(cat) ? {} : cat;
    const r = {
      kind: 'asset', id: Number(id), name: e.Name, description: e.Description || '', type: ASSET_TYPES[e.AssetTypeId] || `Type ${e.AssetTypeId}`, typeId: e.AssetTypeId,
      creator: { id: e.Creator.CreatorTargetId, name: e.Creator.Name, type: e.Creator.CreatorType, verified: e.Creator.HasVerifiedBadge },
      price: e.PriceInRobux, forSale: e.IsForSale, limited: e.IsLimited, limitedU: e.IsLimitedUnique, collectible: !!e.CollectibleItemId,
      created: e.Created, updated: e.Updated, sales: e.Sales, remaining: e.Remaining,
      favorites: c.favoriteCount, lowest: c.lowestResalePrice || c.lowestPrice || (e.CollectiblesItemDetails || {}).CollectibleLowestResalePrice, quantity: c.totalQuantity,
      restrictions: c.itemRestrictions || [], image: img[id], saleWhere: ({ ShopAndAllExperiences: 'In the marketplace and in experiences', ShopOnly: 'Only in the marketplace', ExperiencesDevApiOnly: 'Only inside certain experiences', MyExperiencesOnly: 'Only in the creator’s experiences' })[c.saleLocationType] || '',
    };
    if (resale && !isErr(resale)) r.resale = { rap: resale.recentAveragePrice, original: resale.originalPrice || e.PriceInRobux || null, sales: resale.sales, stock: resale.assetStock, remaining: resale.numberRemaining, prices: (resale.priceDataPoints || []).map(p => ({ t: Date.parse(p.date), v: p.value })).reverse(), volume: (resale.volumeDataPoints || []).map(p => ({ t: Date.parse(p.date), v: p.value })).reverse() };
    else if (resale && isErr(resale) && resale.__error.kind !== 'notfound') r.resale = resale.__error;
    return r;
  }
  async function bundle(id) {
    const b = await get('catalog', `/v1/bundles/${id}/details`);
    const [img, icons] = await Promise.all([thumbs('bundle', [id], '420x420'), thumbs('asset', (b.items || []).filter(i => i.type === 'Asset').map(i => i.id))]);
    return {
      kind: 'bundle', id: b.id, name: b.name, description: b.description || '', type: b.bundleType === 'BodyParts' ? 'Body bundle' : (b.bundleType || 'Bundle'),
      creator: { id: b.creator.id, name: b.creator.name, type: b.creator.type, verified: b.creator.hasVerifiedBadge },
      price: (b.product || {}).priceInRobux, forSale: (b.product || {}).isForSale, image: img[b.id],
      lowest: (b.collectibleItemDetail || {}).lowestResalePrice || null,
      items: (b.items || []).map(i => ({ id: i.id, name: i.name, type: i.type === 'Asset' ? (ASSET_TYPES[i.assetType] || 'Asset') : i.type, icon: icons[i.id], isAsset: i.type === 'Asset' })),
    };
  }

  // ---------- communities ----------
  async function findGroup(q) {
    const p = parseLink(q);
    if (p.type === 'group' || p.type === 'number') return { id: p.id };
    const j = await get('groups', `/v1/groups/search?keyword=${encodeURIComponent(q)}&limit=25`);
    const list = (j.data || []).map(g => ({ id: g.id, name: g.name, members: g.memberCount, verified: g.hasVerifiedBadge }));
    const exact = list.find(g => g.name.toLowerCase() === q.trim().toLowerCase());
    if (exact) return { id: exact.id };
    const icons = await thumbs('group', list.map(g => g.id));
    list.forEach(g => g.icon = icons[g.id]);
    return { candidates: list };
  }
  async function group(id) {
    const g = await get('groups', `/v1/groups/${id}`);
    const [roles, games, icon] = await Promise.all([
      opt(get('groups', `/v1/groups/${id}/roles`)),
      opt(pages('games', `/v2/groups/${id}/gamesV2?accessFilter=2&limit=100&sortOrder=Desc`, 'data', 300)),
      thumbs('group', [id], '420x420'),
    ]);
    const r = {
      id: g.id, name: g.name, description: g.description || '', members: g.memberCount, verified: g.hasVerifiedBadge,
      owner: g.owner ? { id: g.owner.userId, name: g.owner.username, displayName: g.owner.displayName, verified: g.owner.hasVerifiedBadge } : null,
      shout: g.shout ? { body: g.shout.body, by: g.shout.poster && g.shout.poster.username, at: g.shout.updated } : null,
      locked: !!g.isLocked, open: !!g.publicEntryAllowed, icon: icon[id],
      roles: isErr(roles) ? roles.__error : (roles.roles || []).map(x => ({ name: x.name, rank: x.rank, members: x.memberCount || 0 })).sort((a, b) => b.rank - a.rank),
    };
    if (isErr(games)) r.games = games.__error;
    else {
      const gs = games.map(x => ({ id: x.id, name: x.name, placeId: x.rootPlace && x.rootPlace.id, visits: x.placeVisits || 0, updated: x.updated }));
      const icons = await thumbs('game', gs.slice(0, 100).map(x => x.id));
      gs.forEach(x => x.icon = icons[x.id]);
      r.games = gs;
    }
    return r;
  }

  async function ping() {
    const out = [];
    for (const [name, base] of Object.entries(PROXIES)) {
      const t0 = performance.now();
      try { const r = await fetch(base('users') + '/v1/users/1'); out.push({ name, ok: r.ok, ms: Math.round(performance.now() - t0) }); }
      catch (e) { out.push({ name, ok: false, ms: null }); }
    }
    if (mode === 'custom' && /\{sub\}/.test(custom)) {
      const t0 = performance.now();
      try { const r = await fetch(custom.replace('{sub}', 'users').replace(/\/$/, '') + '/v1/users/1'); out.push({ name: 'custom', ok: r.ok, ms: Math.round(performance.now() - t0) }); }
      catch (e) { out.push({ name: 'custom', ok: false, ms: null }); }
    }
    return out;
  }

  return { liveGames, get, send, post, opt, isErr, pages, thumbs, universeOf, parseLink, extractAll, findUser, profile, findGame, game, findItem, item, findGroup, group, ping, setProxy, proxyMode: () => ({ mode, custom }), ApiError, ASSET_TYPES };
})();
