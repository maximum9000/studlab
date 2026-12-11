// Studlab relay: a tiny Cloudflare Worker that lets the Studlab website call Roblox Open Cloud.
//
// Browsers refuse to let a website call apis.roblox.com directly. This worker sits in between:
// the website sends the request here, the worker forwards it to Roblox and hands the reply back.
// It only ever talks to Roblox (*.roblox.com API hosts and the rbxcdn download servers), and only
// answers websites listed in ALLOWED_ORIGINS, so nobody can use it as a general-purpose proxy.
//
// Setup (free): Cloudflare dashboard → Workers & Pages → Create → "Hello World" worker → Edit code →
// paste this whole file → Deploy. Then copy the worker's address (https://NAME.SUBDOMAIN.workers.dev)
// into Studlab → Open Cloud → Connect.
//
// Settings (Worker → Settings → Variables and Secrets), all optional:
//   ALLOWED_ORIGINS  comma-separated websites allowed to use this relay.
//                    Default: https://maximum9000.github.io
//   ROBLOX_API_KEY   (secret) keep your Open Cloud key on Cloudflare instead of in the browser.
//   RELAY_TOKEN      (secret) required when ROBLOX_API_KEY is set: a password the website must send
//                    (x-relay-token header) before the stored key is used.

const RELAY_VERSION = 2;
const API_HOSTS = new Set(['apis', 'badges', 'catalog', 'gameinternationalization', 'groups', 'inventory',
  'itemconfiguration', 'locale', 'localizationtables', 'thumbnails', 'translationroles']);
const PASS_HEADERS = ['content-type', 'content-md5', 'accept', 'accept-encoding', 'roblox-entry-userids',
  'roblox-entry-attributes', 'roblox-place-id', 'assettype', 'assetformat', 'roblox-assetformat',
  'roblox-usage-context', 'if-match', 'idempotency-key'];

export default {
  async fetch(request, env) {
    const allowed = (env.ALLOWED_ORIGINS || 'https://maximum9000.github.io').split(',').map(s => s.trim().replace(/\/$/, '')).filter(Boolean);
    const origin = request.headers.get('Origin') || '';
    const originOk = allowed.includes('*') || allowed.includes(origin);
    const cors = {
      'Access-Control-Allow-Origin': originOk && origin ? origin : allowed[0] || '',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': ['x-api-key', 'x-relay-token', ...PASS_HEADERS].join(', '),
      'Access-Control-Expose-Headers': '*',
      'Access-Control-Max-Age': '86400',
      'Vary': 'Origin',
    };
    const reply = (status, message, extra) => new Response(JSON.stringify({ relay: true, message, ...extra }), { status, headers: { ...cors, 'content-type': 'application/json' } });

    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (!originOk) return reply(403, `This relay does not accept requests from ${origin || 'this page'}. Add it to ALLOWED_ORIGINS.`);

    const url = new URL(request.url);
    if (url.pathname === '/' || url.pathname === '/health') {
      return reply(200, `Studlab relay is running${env.ROBLOX_API_KEY ? ' (with a stored API key)' : ''}.`, { version: RELAY_VERSION });
    }

    // Downloads from Roblox's CDN (asset files). Never send the API key there.
    if (url.pathname === '/cdn') {
      let target;
      try { target = new URL(url.searchParams.get('u') || ''); } catch (e) { return reply(400, 'Bad download address.'); }
      if (target.protocol !== 'https:' || !/(^|\.)rbxcdn\.com$/i.test(target.hostname)) return reply(400, 'Only Roblox CDN downloads are allowed.');
      const r = await fetch(target.toString(), { headers: { 'accept-encoding': 'gzip' } });
      const h = new Headers(r.headers); h.delete('set-cookie');
      for (const [k, v] of Object.entries(cors)) h.set(k, v);
      return new Response(r.body, { status: r.status, headers: h });
    }

    // /_h/<host>/path → https://<host>.roblox.com/path; anything else → https://apis.roblox.com/path
    let host = 'apis', path = url.pathname;
    const m = path.match(/^\/_h\/([a-z0-9-]+)(\/.*)$/);
    if (m) { host = m[1]; path = m[2]; }
    if (!API_HOSTS.has(host)) return reply(400, `The relay does not forward to ${host}.roblox.com.`);
    const target = `https://${host}.roblox.com${path}${url.search}`;

    const headers = new Headers();
    for (const k of PASS_HEADERS) { const v = request.headers.get(k); if (v) headers.set(k, v); }
    let key = request.headers.get('x-api-key');
    if (!key && env.ROBLOX_API_KEY) {
      if (!env.RELAY_TOKEN) return reply(500, 'ROBLOX_API_KEY is set but RELAY_TOKEN is not. Add a RELAY_TOKEN secret so only you can use the stored key.');
      if (request.headers.get('x-relay-token') !== env.RELAY_TOKEN) return reply(401, 'Wrong or missing relay password.');
      key = env.ROBLOX_API_KEY;
    }
    if (!key) return reply(401, 'No API key was sent. Add your Open Cloud key in Studlab → Open Cloud → Connect.');
    headers.set('x-api-key', key);

    const init = { method: request.method, headers, redirect: 'manual' };
    if (!['GET', 'HEAD'].includes(request.method)) init.body = await request.arrayBuffer();
    let r;
    try { r = await fetch(target, init); }
    catch (e) { return reply(502, 'Could not reach Roblox: ' + (e && e.message || e)); }
    const h = new Headers(r.headers);
    h.delete('set-cookie');
    for (const [k, v] of Object.entries(cors)) h.set(k, v);
    return new Response(r.body, { status: r.status, statusText: r.statusText, headers: h });
  },
};
