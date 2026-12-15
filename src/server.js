// A local proxy in front of the preview: every page passes through untouched, plus one script tag.
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import tls from 'node:tls';
import zlib from 'node:zlib';
import { Invalid, openStore } from './store.js';

const PREFIX = '/__clickbrief/'; const COOKIE = 'clickbrief_key';
const ASSETS = Object.fromEntries(['overlay.js', 'icons.js'].map((f) => [f, readFileSync(new URL(f, import.meta.url))]));
// Policies of the real site would block the overlay or stick to localhost after the meeting.
const DROPPED = new Set(['content-security-policy', 'content-security-policy-report-only', 'strict-transport-security', 'alt-svc', 'connection', 'keep-alive', 'transfer-encoding', 'upgrade', 'proxy-authenticate', 'trailer']);
const same = (a, b) => { const x = Buffer.from(String(a ?? '')); const y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };
const cookieOf = (header, name) => (header ?? '').split(/;\s*/).find((c) => c.startsWith(`${name}=`))?.slice(name.length + 1);
const withoutOurs = (header) => (header ?? '').split(/;\s*/).filter((c) => c && !c.startsWith(`${COOKIE}=`)).join('; ');

export function inject(html, lang) {
  const tag = `<script type="module" src="${PREFIX}overlay.js" data-lang="${lang ?? ''}"></script>`;
  const open = html.replace(/<meta[^>]+http-equiv\s*=\s*["']?content-security-policy[^>]*>/gi, '');
  const at = /<head(?:\s[^>]*)?>/i.exec(open) ?? /<html(?:\s[^>]*)?>/i.exec(open) ?? /<!doctype[^>]*>/i.exec(open);
  return at ? open.slice(0, at.index + at[0].length) + tag + open.slice(at.index + at[0].length) : tag + open;
}

/**
 * Sent in place of the preview's service worker. A real one would answer before Clickbrief does, keep old copies of pages
 * without the bar, and still be there for the next preview opened on the same port. This one removes itself and
 * reloads only the pages an earlier worker was holding.
 */
const NO_WORKER = `self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const name of await caches.keys()) await caches.delete(name);
  const held = await self.clients.matchAll({ type: 'window' });
  await self.registration.unregister();
  for (const c of held) c.navigate(c.url).catch(() => {});
})()));
`;

/** The requested path, always on the preview's own origin. "//other.site/" and full addresses would otherwise lead the proxy elsewhere. */
function onPreview(path, origin) {
  if (!path?.startsWith('/')) return null;
  try { const u = new URL(origin + path); return u.origin === origin ? u : null; } catch { return null; }
}

export function createClickbrief({ target, out, lang, promptLang = lang ?? 'en', key = null, hosts = [], settle, token = randomBytes(24).toString('base64url') }) {
  const to = new URL(target); if (!['http:', 'https:'].includes(to.protocol)) throw new Error('The preview address must start with http:// or https://');
  const store = openStore(out, { target: to.origin, lang: promptLang }); const client = to.protocol === 'https:' ? https : http;
  const allowed = new Set(['localhost', '127.0.0.1', '[::1]', ...hosts]);
  const knownHost = (req) => { try { return allowed.has(new URL(`http://${req.headers.host}`).hostname); } catch { return false; } };
  /** The computer Clickbrief runs on. Only from here can an agent take comments, and a comment be passed on to it. */
  const isOwner = (req) => /^(?:::1|(?:::ffff:)?127\.\d+\.\d+\.\d+)$/.test(req.socket.remoteAddress ?? '');
  let waiting = 0; let agent = null; let lastSeen = 0;
  const present = () => (agent && (waiting > 0 || Date.now() - lastSeen < 15000 || store.list().some((c) => c.status === 'working')) ? agent : null);
  const admitted = (req) => !key || same(cookieOf(req.headers.cookie, COOKIE), key);

  /** Request headers as the preview expects them: its own host, origin and referer. */
  function forward(req) {
    const h = { ...req.headers, host: to.host }; const mine = `http://${req.headers.host}`;
    for (const k of ['origin', 'referer']) if (h[k]?.startsWith(mine)) h[k] = to.origin + h[k].slice(mine.length);
    const cookies = withoutOurs(h.cookie); if (cookies) h.cookie = cookies; else delete h.cookie;
    return h;
  }
  function backward(headers) {
    const h = Object.fromEntries(Object.entries(headers).filter(([k]) => !DROPPED.has(k)));
    if (h.location) { try { const l = new URL(h.location, to); if (l.origin === to.origin) h.location = l.pathname.replace(/^\/{2,}/, '/') + l.search + l.hash; } catch { /* leave it */ } }
    if (h['set-cookie']) h['set-cookie'] = h['set-cookie'].map((c) => c.replace(/;\s*(?:secure|partitioned|domain=[^;]*)(?=;|$)/gi, '').replace(/;\s*samesite=none/gi, '; SameSite=Lax'));
    return h;
  }

  async function ours(req, res, url) {
    const name = url.pathname.slice(PREFIX.length); const send = (code, body, type = 'application/json; charset=utf-8') => { res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }); res.end(type.startsWith('application/json') ? JSON.stringify(body) : body); };
    if (req.method === 'GET' && ASSETS[name]) return send(200, ASSETS[name], 'text/javascript; charset=utf-8');
    // A custom header cannot be sent by another site without permission, so other open tabs cannot read or write comments.
    if (req.headers['x-clickbrief'] !== '1') return send(403, { error: 'forbidden' });
    if (req.method === 'GET' && name === 'comments') return send(200, store.list());
    if (req.method === 'GET' && name === 'state') return send(200, { agent: present(), owner: isOwner(req), comments: store.list() });
    // The token is only in the file of this computer's user: scripts of the previewed page cannot take comments or answer them.
    if (['wait', 'reply'].includes(name) && !(isOwner(req) && same(req.headers['x-clickbrief-agent'], token))) return send(403, { error: 'only for an agent on this computer' });
    if (req.method === 'GET' && name === 'wait') {
      agent = (url.searchParams.get('name') || 'agent').slice(0, 40); const end = Date.now() + Math.min(30000, Number(url.searchParams.get('ms')) || 0); waiting += 1;
      try { for (;;) { if (res.destroyed) return; const got = store.take(agent, settle); if (got || Date.now() >= end) return send(200, got ?? { numbers: [] }); await new Promise((ok) => setTimeout(ok, 300)); } } finally { waiting -= 1; lastSeen = Date.now(); }
    }
    if (req.method === 'GET' && name === 'prompt') return send(200, { prompt: store.prompt() });
    const one = /^comments(?:\/(\d+))?$/.exec(name);
    if ((name === 'reply' && req.method === 'POST') || (one && ((req.method === 'POST' && !one[1]) || (req.method === 'PATCH' && one[1])))) {
      const parts = []; let length = 0;
      for await (const p of req) { length += p.length; if (length > 200_000) return send(413, { error: 'too long' }); parts.push(p); }
      try {
        const input = JSON.parse(Buffer.concat(parts).toString() || '{}'); const who = { owner: isOwner(req) };
        if (!one) lastSeen = Date.now(); const c = !one ? store.reply(input.n, input) : one[1] ? store.update(Number(one[1]), input, who) : store.add(input, who);
        return c ? send(200, c) : send(404, { error: 'not found' });
      } catch (e) { if (e instanceof Invalid || e instanceof SyntaxError) return send(400, { error: e.message }); throw e; }
    }
    return send(404, { error: 'not found' });
  }

  const server = http.createServer((req, res) => {
    const fail = (code, words) => { if (!res.headersSent) res.writeHead(code, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(words); };
    if (!knownHost(req)) return fail(403, 'Clickbrief: unknown address.');
    const url = onPreview(req.url, to.origin); if (!url) return fail(400, 'Clickbrief: bad address.');
    if (key && same(url.searchParams.get('key'), key)) {
      url.searchParams.delete('key');
      res.writeHead(302, { 'Set-Cookie': `${COOKIE}=${key}; Path=/; HttpOnly; SameSite=Lax`, Location: url.pathname.replace(/^\/{2,}/, '/') + url.search, 'Cache-Control': 'no-store' }); return res.end();
    }
    // An agent asks for this before it shows the key: only the Clickbrief that wrote the file can answer.
    if (url.pathname === `${PREFIX}proof` && isOwner(req)) { res.writeHead(200, { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' }); return res.end(createHmac('sha256', token).update(url.searchParams.get('of') ?? '').digest('hex')); }
    if (!admitted(req)) return fail(403, 'Clickbrief: open the complete link shown in the terminal.');
    if (url.pathname.startsWith(PREFIX)) return ours(req, res, url).catch((e) => { console.error(e); fail(500, 'Error.'); });

    if (req.headers['service-worker'] === 'script' || req.headers['sec-fetch-dest'] === 'serviceworker') { res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-store', 'Service-Worker-Allowed': '/' }); return res.end(NO_WORKER); }

    // Safari calls a page that went through a service worker "empty", like data; the mode still says it is a page.
    const dest = req.headers['sec-fetch-mode'] === 'navigate' && req.headers['sec-fetch-dest'] === 'empty' ? 'document' : req.headers['sec-fetch-dest'] ?? '';
    // Frames are part of a page, not a page: only top-level documents get the overlay.
    const page = req.method === 'GET' && /text\/html/.test(req.headers.accept ?? '') && !/^(?:iframe|frame|embed|object|empty|script|style|image)$/.test(dest); const headers = forward(req);
    if (page) { headers['accept-encoding'] = 'identity'; delete headers['if-none-match']; delete headers['if-modified-since']; delete headers.range; }
    const up = client.request(url, { method: req.method, headers }, (r) => {
      const h = backward(r.headers); const html = page && /^text\/html|^application\/xhtml/.test(r.headers['content-type'] ?? '') && ![204, 304].includes(r.statusCode);
      if (!html) { res.writeHead(r.statusCode, h); r.on('error', () => res.destroy()); r.pipe(res); return; }
      const unpack = { gzip: zlib.createGunzip, br: zlib.createBrotliDecompress, deflate: zlib.createInflate }[r.headers['content-encoding']]; const body = unpack ? r.pipe(unpack()) : r; const parts = [];
      body.on('data', (p) => parts.push(p)); body.on('error', () => fail(502, 'Clickbrief: the preview sent an unreadable page.'));
      body.on('end', () => {
        const raw = Buffer.concat(parts); const charset = /charset=["']?([\w-]+)/i.exec(r.headers['content-type'] ?? '')?.[1]?.toLowerCase();
        // latin1 keeps every byte as it was, whatever the page's encoding; the tag itself is plain ASCII.
        const done = charset?.startsWith('utf-16') ? raw : Buffer.from(inject(raw.toString('latin1'), lang), 'latin1');
        for (const k of ['content-encoding', 'content-length', 'etag', 'last-modified', 'accept-ranges']) delete h[k];
        res.writeHead(r.statusCode, { ...h, 'content-length': done.length, 'cache-control': 'no-store' }); res.end(done);
      });
    });
    up.on('error', () => fail(502, `Clickbrief: nothing answers at ${to.origin}. Start the preview, then reload.`));
    res.on('close', () => { if (!res.writableFinished) up.destroy(); });
    req.pipe(up);
  });

  // Live reload and real-time features use WebSockets: pass them through as they are.
  server.on('upgrade', (req, socket, head) => {
    socket.on('error', () => socket.destroy());
    const url = onPreview(req.url, to.origin); if (!url || !knownHost(req) || !admitted(req)) return socket.destroy();
    const port = Number(to.port) || (to.protocol === 'https:' ? 443 : 80); const host = to.hostname.replace(/^\[|\]$/g, '');
    const up = to.protocol === 'https:' ? tls.connect({ port, host, servername: net.isIP(host) ? undefined : host }) : net.connect(port, host);
    up.on('error', () => socket.destroy()); socket.on('close', () => up.destroy()); up.on('close', () => socket.destroy());
    up.once(to.protocol === 'https:' ? 'secureConnect' : 'connect', () => {
      up.write(`${req.method} ${url.pathname}${url.search} HTTP/1.1\r\n${Object.entries(forward(req)).flatMap(([k, v]) => [v].flat().map((x) => `${k}: ${x}`)).join('\r\n')}\r\n\r\n`);
      if (head.length) up.write(head); socket.pipe(up).pipe(socket);
    });
  });
  server.store = store; server.origin = to.origin; server.token = token; return server;
}
