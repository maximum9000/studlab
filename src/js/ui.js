// Studlab UI helpers shared by every view.
const UI = (() => {
  const $ = (id, root = document) => root.getElementById ? root.getElementById(id) : root.querySelector('#' + id);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const nf = new Intl.NumberFormat();
  const num = n => n == null || Number.isNaN(n) ? '—' : nf.format(n);
  const compact = n => {
    if (n == null || Number.isNaN(n)) return '—';
    const a = Math.abs(n);
    if (a >= 1e9) return (n / 1e9).toFixed(a >= 1e10 ? 1 : 2).replace(/\.0+$/, '') + 'B';
    if (a >= 1e6) return (n / 1e6).toFixed(a >= 1e7 ? 1 : 2).replace(/\.0+$/, '') + 'M';
    if (a >= 1e4) return (n / 1e3).toFixed(1).replace(/\.0$/, '') + 'K';
    return nf.format(n);
  };
  const robux = n => n == null ? 'Off sale' : n === 0 ? 'Free' : 'R$ ' + nf.format(n);
  const robuxC = n => n == null ? 'Off sale' : n === 0 ? 'Free' : 'R$ ' + compact(n);
  const dateS = d => d ? new Date(d).toLocaleDateString(undefined, { year: 'numeric', month: 'short' }) : '—';
  const date = d => d ? new Date(d).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) : '—';
  const ago = d => {
    if (!d) return '';
    const s = (Date.now() - new Date(d).getTime()) / 1000;
    const units = [[31536000, 'year'], [2592000, 'month'], [86400, 'day'], [3600, 'hour'], [60, 'minute']];
    for (const [sec, u] of units) if (s >= sec) { const v = Math.floor(s / sec); return `${v} ${u}${v > 1 ? 's' : ''} ago`; }
    return 'just now';
  };
  const age = d => { if (!d) return ''; const days = Math.floor((Date.now() - new Date(d)) / 864e5); const y = Math.floor(days / 365.25); return y >= 1 ? `${y} year${y > 1 ? 's' : ''}, ${Math.floor(days - y * 365.25)} days` : `${days} days`; };
  const kb = n => n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(1) + ' KB' : (n / 1048576).toFixed(2) + ' MB';
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
  };
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  function toast(msg, cls) {
    const t = document.createElement('div');
    t.className = 'toast ' + (cls || ''); t.textContent = msg;
    $('toasts').appendChild(t); setTimeout(() => t.remove(), 4500);
  }
  async function copy(text, okMsg) {
    try { await navigator.clipboard.writeText(text); toast(okMsg || 'Copied', 'ok'); }
    catch (e) { toast('Clipboard blocked here; select the text and copy it by hand.', 'bad'); }
  }

  // Images: Roblox CDN URLs only (values from the API are data, never markup).
  const safeUrl = u => (typeof u === 'string' && /^https:\/\/[a-z0-9.-]*rbxcdn\.com\//i.test(u)) ? u : '';
  const img = (u, alt = '') => safeUrl(u) ? `<img src="${esc(safeUrl(u))}" alt="${esc(alt)}" loading="lazy" decoding="async" referrerpolicy="no-referrer">` : '';
  const verified = ok => ok ? '<svg class="verified" viewBox="0 0 24 24" aria-label="Verified"><path fill="currentColor" d="M12 1.5 14.6 4l3.6-.4.8 3.5 3 2.1-1.5 3.3 1.5 3.3-3 2.1-.8 3.5-3.6-.4L12 22.5 9.4 20l-3.6.4-.8-3.5-3-2.1L3.5 11.5 2 8.2l3-2.1.8-3.5 3.6.4Z"/><path d="m8 12 3 3 5-6" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>' : '';

  // ---------- saving files ----------
  let downloads = null, framed = true;
  try { framed = window.top !== window; } catch (e) {}
  const getDownloads = async () => {
    if (downloads) return downloads;
    const c = window.claude;
    if (c && typeof c.use === 'function') { try { downloads = await c.use('downloads'); } catch (e) {} }
    return downloads;
  };
  setTimeout(getDownloads, 0);
  function linkSave(name, data, type) {
    const url = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type: type || 'application/octet-stream' }));
    const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }
  // Save one file. In the Claude viewer only some types are allowed, so .rbxm goes inside a zip there.
  async function save(name, data, opts = {}) {
    const dl = await getDownloads();
    if (!dl && !framed) { linkSave(name, data, opts.type); return 'saved'; }
    if (!dl) throw new Error('Saving is not available in this view. Open the website in a browser on a computer.');
    let fname = name, payload = data;
    if (!/\.(png|jpg|jpeg|webp|json|csv|txt|zip|md|svg)$/i.test(name)) {
      const bytes = data instanceof Blob ? new Uint8Array(await data.arrayBuffer()) : data;
      payload = RBX.zip([{ name, data: bytes }]); fname = name.replace(/\.[^.]+$/, '') + '.zip';
    }
    await dl.save({ filename: fname, data: payload });
    return 'saved';
  }
  async function saveImage(url, name) {
    const u = safeUrl(url);
    if (!u) { toast('No image to save.', 'bad'); return; }
    try {
      const r = await fetch(u); if (!r.ok) throw new Error('HTTP ' + r.status);
      const blob = await r.blob();
      const ext = /jpe?g/i.test(blob.type) ? 'jpg' : /webp/i.test(blob.type) ? 'webp' : 'png';
      await save(`${name}.${ext}`, blob);
      toast(`Saved ${name}.${ext}`, 'ok');
    } catch (e) { toast('Could not save the image: ' + (e.message || e), 'bad'); }
  }
  async function saveJson(obj, name) {
    try { await save(name + '.json', new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' })); toast(`Saved ${name}.json`, 'ok'); }
    catch (e) { toast(e.message || String(e), 'bad'); }
  }

  // ---------- recents & pins ----------
  const recent = () => store.get('studlab-recent', []);
  const pins = () => store.get('studlab-pins', []);
  function remember(entry) {
    const list = recent().filter(x => !(x.type === entry.type && String(x.id) === String(entry.id)));
    list.unshift({ ...entry, at: Date.now() });
    store.set('studlab-recent', list.slice(0, 16));
  }
  const isPinned = (type, id) => pins().some(x => x.type === type && String(x.id) === String(id));
  function togglePin(entry) {
    let list = pins();
    if (isPinned(entry.type, entry.id)) list = list.filter(x => !(x.type === entry.type && String(x.id) === String(entry.id)));
    else list.unshift(entry);
    store.set('studlab-pins', list.slice(0, 60));
    return isPinned(entry.type, entry.id);
  }

  const errBox = e => `<div class="err" role="alert">${esc((e && e.message) || e || 'Something went wrong.')}</div>`;
  // Plain text with working links: Roblox links open in Studlab, other web links open in a new tab.
  const rich = t => String(t || '').split(/(https?:\/\/[^\s<>"'()\[\]{}]+|\b(?:www\.)?roblox\.com\/[^\s<>"'()\[\]{}]+)/gi).map((x, i) => {
    if (i % 2 === 0) return esc(x);
    const m = x.match(/^(.*?)([.,!?;:]*)$/), u = m[1], full = /^https?:/i.test(u) ? u : 'https://' + u; let host = ''; try { host = new URL(full).hostname; } catch (e) { return esc(x); }
    const p = /(^|\.)roblox\.com$/i.test(host) ? API.parseLink(u) : {}, v = { profile: 'profile', game: 'game', item: 'item', bundle: 'item', group: 'group' }[p.type];
    if (v) { const q = p.type === 'bundle' ? 'https://www.roblox.com/bundles/' + p.id : p.id; return `<a href="?q=${encodeURIComponent(q)}#${v}" data-go="${v}" data-q="${esc(q)}">${esc(u)}</a>${esc(m[2])}`; }
    return `<a href="${esc(full)}" target="_blank" rel="noopener nofollow ugc">${esc(u)}</a>${esc(m[2])}`;
  }).join('');
  const section = (title, sub, body, extra = '') => `<div class="card"><div class="ch"><h3>${esc(title)}</h3>${extra || (sub ? `<small>${esc(sub)}</small>` : '')}</div><div class="pad">${body}</div></div>`;
  const stat = (label, value, note, title) => `<div class="stat"${title ? ` title="${esc(title)}"` : ''}><span>${esc(label)}</span><b>${esc(value)}</b>${note ? `<em>${esc(note)}</em>` : ''}</div>`;
  const skeleton = () => `<div class="subject"><div class="pic sk"></div><div><div class="sk" style="height:30px;width:55%"></div><div class="sk" style="height:16px;width:35%;margin-top:10px"></div></div></div><div class="stats">${'<div class="stat"><div class="sk" style="height:46px"></div></div>'.repeat(5)}</div><div class="sk" style="height:260px"></div>`;

  // ---------- inputs that size to their text ----------
  // Modern Chromium does this in CSS (field-sizing: content); elsewhere this fallback measures the text.
  const FIT = '.qform input, textarea.big, input.filter';
  const nativeFit = !!(window.CSS && CSS.supports && CSS.supports('field-sizing', 'content'));
  let ctx2d = null;
  function fit(el) {
    if (nativeFit || !el || !el.isConnected) return;
    if (el.tagName === 'TEXTAREA') {
      el.style.height = 'auto';
      el.style.height = Math.min(el.scrollHeight + 2, Math.round(innerHeight * 0.6)) + 'px';
      return;
    }
    const cs = getComputedStyle(el);
    ctx2d = ctx2d || document.createElement('canvas').getContext('2d');
    ctx2d.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    const text = el.value || el.placeholder || '';
    const pad = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight) + parseFloat(cs.borderLeftWidth) + parseFloat(cs.borderRightWidth) + 26;
    const max = el.parentElement ? el.parentElement.clientWidth : innerWidth;
    el.style.width = Math.min(Math.ceil(ctx2d.measureText(text).width + pad), max) + 'px';
  }
  function fitAll(root = document) { if (!nativeFit) root.querySelectorAll(FIT).forEach(fit); }
  document.addEventListener('input', e => { if (!nativeFit && e.target.matches && e.target.matches(FIT)) fit(e.target); });
  addEventListener('resize', () => fitAll());

  // ---------- confirm dialog (for anything that changes or deletes data) ----------
  function confirm(title, body, ok = 'Continue', danger = true) {
    return new Promise(res => {
      const d = document.createElement('dialog'); d.className = 'dlg';
      d.innerHTML = `<form method="dialog"><h3>${esc(title)}</h3><div class="dlgb">${body}</div><div class="btns" style="justify-content:flex-end"><button class="btn sec sm" value="no">Cancel</button><button class="btn sm${danger ? ' danger' : ''}" value="yes">${esc(ok)}</button></div></form>`;
      document.body.appendChild(d);
      d.addEventListener('close', () => { res(d.returnValue === 'yes'); d.remove(); });
      d.showModal(); d.querySelector('[value=no]').focus();
    });
  }

  return { confirm, fit, fitAll, $, esc, num, compact, robux, robuxC, dateS, date, ago, age, kb, store, sleep, toast, copy, img, safeUrl, verified, save, saveImage, saveJson, linkSave, getDownloads, framed: () => framed, recent, pins, remember, isPinned, togglePin, errBox, rich, section, stat, skeleton };
})();
