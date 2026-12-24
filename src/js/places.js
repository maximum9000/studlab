// Place downloader: download any version of an uncopylocked place (or one you can edit), like Gev's
// Uncopylocked Place Downloader, plus place details, copylock status and, with Open Cloud, properly named
// .rbxl files and a version count.
const Places = (() => {
  const { $, esc, toast, store } = UI;
  const DL = (id, v) => `https://assetdelivery.roblox.com/v1/asset?id=${id}${v ? '&version=' + v : ''}`;
  const safe = s => (String(s).replace(/[^\p{L}\p{N} ._-]+/gu, ' ').replace(/\s+/g, ' ').trim() || 'place');
  let cur = null; // { placeId, name, creator, universeId, game, copying, created, updated, versions }

  async function lookup(q) {
    q = String(q || '').trim();
    const p = API.parseLink(q);
    const placeId = p.type === 'game' || p.type === 'number' ? p.id : null;
    if (!placeId) throw new Error('Type a place ID or paste a game link.');
    const [asset, universeId] = await Promise.all([
      API.get('economy', `/v2/assets/${placeId}/details`).catch(() => null),
      API.universeOf(placeId).catch(() => null),
    ]);
    if (asset && asset.AssetTypeId && asset.AssetTypeId !== 9) throw new Error(`${placeId} is an asset (${asset.Name}), not a place.`);
    let game = null;
    if (universeId) { try { const g = await API.get('games', `/v1/games?universeIds=${universeId}`); game = g.data && g.data[0]; } catch (e) { } }
    if (!asset && !game) throw new Error(`No place with ID ${placeId} was found.`);
    return {
      placeId: String(placeId), name: (asset && asset.Name) || (game && game.name) || 'Place ' + placeId,
      creator: (asset && asset.Creator && asset.Creator.Name) || (game && game.creator && game.creator.name) || '',
      universeId: universeId ? String(universeId) : '', game,
      root: game ? String(game.rootPlaceId) === String(placeId) : null,
      copying: game ? !!game.copyingAllowed : null,
      created: (asset && asset.Created) || (game && game.created), updated: (asset && asset.Updated) || (game && game.updated),
      versions: null,
    };
  }

  function view(root, q) {
    const recent = store.get('studlab-places', []);
    root.innerHTML = `<section class="vh"><div><h1>Place downloader</h1><p>Download any version of an uncopylocked place, or of a place you can edit, as a .rbxl file. Older versions can bring back lost builds of classic games. Based on Gev's Uncopylocked Place Downloader.</p></div></section>
    <div class="card"><div class="pad stack g12">
      <form class="qform" id="plf" style="margin:0"><input id="plq" placeholder="Place ID or game link" aria-label="Place ID or game link" value="${esc(q || (cur && cur.placeId) || '')}"><button class="btn" type="submit">Look up</button></form>
      ${recent.length ? `<div class="chips">${recent.map(r => `<button class="chip" data-pl="${esc(r.id)}">${esc(r.name)}</button>`).join('')}</div>` : ''}
    </div></div>
    <div id="plbody" class="stack"></div>
    <div class="grid2"><div class="card"><div class="ch"><h3>How it works</h3></div><div class="pad stack g8">
      <p class="note">The download buttons open Roblox's own download link in a new tab. Your browser downloads the place with your Roblox sign-in, so it works for uncopylocked places and for places you're allowed to edit. Copylocked places can't be downloaded.</p>
      <p class="note">Roblox names these files with a random string and no extension. Rename the file to end in <b>.rbxl</b>, or drop it on this page: Studlab recognizes it and can save it with a proper name.</p>
      <p class="note">Versions go back to about 2008, so places last updated in 2006 or 2007 only have their later versions. Roblox doesn't publish how many versions a place has; with Open Cloud connected, Studlab can count them for you.</p>
    </div></div>
    <div class="card"><div class="ch"><h3>With Open Cloud</h3>${CLOUD.ready() ? '<span class="chip ok">connected</span>' : '<span class="chip">not connected</span>'}</div><div class="pad stack g8">
      <p class="note">If you've connected Open Cloud with a key that has the <span class="mono">legacy-asset:manage</span> permission, Studlab can download places itself: files come out named like <span class="mono">Crossroads v12.rbxl</span>, can open straight in the asset inspector and 3D viewer, and the number of versions can be found.</p>
      ${CLOUD.ready() ? '' : '<div class="btns"><a class="btn sec sm" href="#cloud" data-go="cloud">Set up Open Cloud</a></div>'}
    </div></div></div>`;
    Lookups.bindGo(root);
    const go = async v => {
      const out = $('plbody'); out.innerHTML = '<div class="card"><div class="pad"><p class="hint">Looking up…</p></div></div>';
      try {
        cur = await lookup(v);
        App.setQuery(cur.placeId);
        const list = store.get('studlab-places', []).filter(r => r.id !== cur.placeId); list.unshift({ id: cur.placeId, name: cur.name }); store.set('studlab-places', list.slice(0, 10));
        render();
      } catch (e) { out.innerHTML = UI.errBox(e); }
    };
    $('plf').addEventListener('submit', e => { e.preventDefault(); go($('plq').value); });
    root.querySelectorAll('[data-pl]').forEach(b => b.addEventListener('click', () => { $('plq').value = b.dataset.pl; go(b.dataset.pl); }));
    if (q) go(q); else if (cur) render();
  }

  function render() {
    const c = cur, out = $('plbody'); if (!out) return;
    const lock = c.copying === true ? '<span class="chip ok">uncopylocked</span>' : c.copying === false ? '<span class="chip warn">copylocked</span>' : '';
    out.innerHTML = `<div class="card"><div class="ch"><h3>${esc(c.name)}</h3><div class="chips">${lock}</div></div><div class="pad stack g14">
      <dl class="kv"><dt>Place</dt><dd class="mono">${esc(c.placeId)}</dd>${c.creator ? `<dt>Creator</dt><dd>${esc(c.creator)}</dd>` : ''}${c.game ? `<dt>Experience</dt><dd><a href="?q=${esc(c.placeId)}#game" data-go="game" data-q="${esc(c.placeId)}">${esc(c.game.name)}</a>${c.root ? ' (start place)' : ' (a sub-place)'}</dd>` : ''}<dt>Created</dt><dd>${esc(UI.date(c.created))}</dd><dt>Last updated</dt><dd>${esc(UI.date(c.updated))}</dd>${c.versions ? `<dt>Versions</dt><dd>${UI.num(c.versions)}</dd>` : ''}</dl>
      ${c.copying === false ? `<p class="note warnbox">This experience is copylocked, so Roblox only lets its owner and people with edit access download it. If that's you, the buttons below work while you're signed in.</p>` : ''}
      <div class="two"><div class="f"><label class="xl" for="plv">Version (blank = latest)</label><input class="field" id="plv" inputmode="numeric" placeholder="${c.versions ? '1 to ' + c.versions : 'e.g. 1'}"></div>
        <div class="f"><label class="xl">&nbsp;</label><div class="btns"><button class="btn sm" id="pldl">Download</button><button class="btn sec sm" id="plcopy">Copy link</button></div></div></div>
      <div class="btns"><button class="btn sec sm" id="pldlatest">Download latest</button><button class="btn sec sm" id="plclatest">Copy latest link</button><a class="btn sec sm" href="https://www.roblox.com/games/${esc(c.placeId)}" target="_blank" rel="noopener">Open on Roblox</a></div>
      <fieldset class="f"><legend>Several versions</legend><div class="row2 wrap"><input class="filter" id="plfrom" inputmode="numeric" placeholder="From" aria-label="From version"><input class="filter" id="plto" inputmode="numeric" placeholder="To" aria-label="To version"><button class="btn sec sm" id="plrange">Open downloads</button></div><p class="hint">Opens up to 25 downloads, one tab each. Allow pop-ups for this site if your browser blocks them.</p></fieldset>
      ${CLOUD.ready() ? `<fieldset class="f"><legend>Open Cloud</legend><div class="btns"><button class="btn sm" id="ocdl">Download as .rbxl</button><button class="btn sec sm" id="ocinspect">Open in the inspector</button><button class="btn sec sm" id="occount">Count versions</button></div><div id="ocout"></div></fieldset>` : ''}
    </div></div>`;
    Lookups.bindGo(out);
    const ver = () => { const v = $('plv').value.trim(); if (v && !/^\d+$/.test(v)) { toast('The version is a whole number.', 'bad'); return null; } return v; };
    const open = url => { let w = null; try { w = window.open(url, '_blank'); if (w) w.opener = null; } catch (e) { } if (!w) toast(UI.framed() ? 'Opening tabs is blocked in this preview. Use the published site, or copy the link.' : 'Your browser blocked the pop-up. Allow pop-ups for this site, then press again.', 'bad'); return !!w; };
    $('pldl').addEventListener('click', () => { const v = ver(); if (v === null) return; open(DL(c.placeId, v)); });
    $('plcopy').addEventListener('click', () => { const v = ver(); if (v === null) return; UI.copy(DL(c.placeId, v), 'Download link copied'); });
    $('pldlatest').addEventListener('click', () => open(DL(c.placeId)));
    $('plclatest').addEventListener('click', () => UI.copy(DL(c.placeId), 'Download link copied'));
    $('plrange').addEventListener('click', async () => {
      const a = parseInt($('plfrom').value, 10), b = parseInt($('plto').value, 10);
      if (!(a >= 1) || !(b >= a)) { toast('Type a version range like 1 to 10.', 'bad'); return; }
      const top = Math.min(b, a + 24);
      for (let v = a; v <= top; v++) { if (!open(DL(c.placeId, v))) break; await UI.sleep(900); }
      if (b > top) toast(`Opened versions ${a} to ${top}. Run it again from ${top + 1} for the rest.`, 'ok');
    });
    if (!CLOUD.ready()) return;
    const getBytes = async () => { const v = ver(); if (v === null) throw new Error('Fix the version first.'); const { bytes } = await CLOUD.download(c.placeId, v || undefined); return { bytes, v }; };
    const fname = v => `${safe(c.name)}${v ? ' v' + v : ''}.rbxl`;
    $('ocdl').addEventListener('click', async e => { const b = e.currentTarget; b.disabled = true; try { const { bytes, v } = await getBytes(); await UI.save(fname(v), bytes); toast('Saved ' + fname(v), 'ok'); } catch (x) { $('ocout').innerHTML = UI.errBox(x); } finally { b.disabled = false; } });
    $('ocinspect').addEventListener('click', async e => { const b = e.currentTarget; b.disabled = true; try { const { bytes, v } = await getBytes(); await Inspect.addBytes(fname(v), bytes, 'open cloud'); App.go('inspect'); } catch (x) { $('ocout').innerHTML = UI.errBox(x); } finally { b.disabled = false; } });
    $('occount').addEventListener('click', async e => {
      const b = e.currentTarget; b.disabled = true; $('ocout').innerHTML = '<p class="hint">Checking versions…</p>';
      try { const n = await CLOUD.countVersions(c.placeId, k => { $('ocout').innerHTML = `<p class="hint">Checking versions… (${k} checks)</p>`; }); c.versions = n; render(); toast(`${c.name} has ${n} version${n === 1 ? '' : 's'}.`, 'ok'); }
      catch (x) { $('ocout').innerHTML = UI.errBox(x); b.disabled = false; }
    });
  }
  return { view };
})();
