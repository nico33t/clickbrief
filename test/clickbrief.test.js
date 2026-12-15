import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { gzipSync } from 'node:zlib';
import { buildPrompt } from '../src/prompt.js';
import { createClickbrief, inject } from '../src/server.js';
import { openStore } from '../src/store.js';

const listen = (s) => new Promise((ok) => s.listen(0, '127.0.0.1', () => ok(s.address().port)));
const folder = () => mkdtempSync(join(tmpdir(), 'clickbrief-'));
const HTML = { accept: 'text/html,*/*' };
/** Plain request, so that Host, Cookie and redirects are fully under the test's control. */
const ask = (port, path, { method = 'GET', headers = {}, body } = {}) => new Promise((ok, no) => { const r = http.request({ port, host: '127.0.0.1', path, method, headers: { host: `localhost:${port}`, ...headers } }, (res) => { const p = []; res.on('data', (d) => p.push(d)); res.on('end', () => ok({ code: res.statusCode, headers: res.headers, raw: Buffer.concat(p), text: Buffer.concat(p).toString() })); }); r.on('error', no); r.end(body); });

let site; let sitePort; let front; let port; let out; let last;
before(async () => {
  site = http.createServer((req, res) => {
    last = req;
    if (req.url === '/page') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': "default-src 'self'", 'Strict-Transport-Security': 'max-age=1', 'Set-Cookie': ['sid=1; Path=/; Secure; HttpOnly; Domain=example.com', 'x=2; SameSite=None; Secure'] }); return res.end('<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="script-src none"><title>È</title></head><body>perché</body></html>'); }
    if (req.url === '/zip') { res.writeHead(200, { 'Content-Type': 'text/html', 'Content-Encoding': 'gzip' }); return res.end(gzipSync('<head></head>zipped')); }
    if (req.url === '/latin') { res.writeHead(200, { 'Content-Type': 'text/html; charset=iso-8859-1' }); return res.end(Buffer.from('<head></head>perché', 'latin1')); }
    if (req.url === '/go') { res.writeHead(302, { Location: `http://127.0.0.1:${sitePort}/page?x=1` }); return res.end(); }
    if (req.url === '/away') { res.writeHead(302, { Location: 'https://example.com/' }); return res.end(); }
    if (req.url === '/echo') { res.writeHead(200, { 'Content-Type': 'application/json' }); return req.pipe(res); }
    res.writeHead(404, { 'Content-Type': 'text/plain' }); res.end('no');
  });
  site.on('upgrade', (req, socket) => { socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n'); socket.pipe(socket); });
  sitePort = await listen(site); out = folder(); front = createClickbrief({ target: `http://127.0.0.1:${sitePort}/`, out, lang: 'en' }); port = await listen(front);
});
after(() => { site.closeAllConnections(); front.closeAllConnections(); site.close(); front.close(); });

test('pages get one script and lose the policies that would block it', async () => {
  const r = await ask(port, '/page', { headers: HTML });
  assert.equal(r.text.match(/__clickbrief\/overlay\.js/g).length, 1); assert.ok(r.text.indexOf('__clickbrief') < r.text.indexOf('<title>')); assert.ok(!/content-security-policy/i.test(r.text));
  assert.equal(r.headers['content-security-policy'], undefined); assert.equal(r.headers['strict-transport-security'], undefined);
  assert.match(r.text, /<title>È<\/title>/); assert.match(r.text, /perché/); assert.equal(Number(r.headers['content-length']), r.raw.length);
  assert.deepEqual(r.headers['set-cookie'], ['sid=1; Path=/; HttpOnly', 'x=2; SameSite=Lax']);
});
test('compressed pages and other encodings survive', async () => {
  const zip = await ask(port, '/zip', { headers: HTML }); assert.match(zip.text, /overlay\.js.*zipped/); assert.equal(zip.headers['content-encoding'], undefined);
  const latin = await ask(port, '/latin', { headers: HTML }); assert.ok(latin.raw.includes(Buffer.from('perché', 'latin1')));
});
test('frames, data and errors pass through untouched', async () => {
  assert.ok(!/__clickbrief/.test((await ask(port, '/page', { headers: { ...HTML, 'sec-fetch-dest': 'iframe' } })).text));
  assert.ok(!/__clickbrief/.test((await ask(port, '/page', { headers: { accept: '*/*' } })).text));
  const r = await ask(port, '/echo', { method: 'POST', body: '{"a":1}', headers: { origin: `http://localhost:${port}`, referer: `http://localhost:${port}/page`, cookie: 'a=1; clickbrief_key=zzz' } });
  assert.equal(r.text, '{"a":1}'); assert.equal(last.headers.origin, `http://127.0.0.1:${sitePort}`); assert.equal(last.headers.referer, `http://127.0.0.1:${sitePort}/page`); assert.equal(last.headers.host, `127.0.0.1:${sitePort}`); assert.equal(last.headers.cookie, 'a=1');
  assert.equal((await ask(port, '/nothing')).code, 404);
});
test('redirects stay inside the preview', async () => {
  assert.equal((await ask(port, '/go')).headers.location, '/page?x=1'); assert.equal((await ask(port, '/away')).headers.location, 'https://example.com/');
});
test('WebSockets pass through', async () => {
  const said = await new Promise((ok, no) => { const s = net.connect(port, '127.0.0.1', () => s.write(`GET /live HTTP/1.1\r\nHost: localhost:${port}\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n`)); let t = ''; let sent = false; s.on('data', (d) => { t += d; if (!sent && t.includes('\r\n\r\n')) { sent = true; s.write('ping'); } if (t.endsWith('ping')) { s.destroy(); ok(t); } }); s.on('error', no); });
  assert.match(said, /^HTTP\/1\.1 101/);
});

const X = { 'x-clickbrief': '1' }; const object = { selector: 'main > button', tag: 'button', text: 'Save', width: 120.4, height: 40, components: ['SaveButton', 'Form'], source: 'src/Form.jsx:12', style: 'font 16px' };
const comment = { text: 'Bigger, please', kind: 'change', page: { path: '/page', title: 'Page' }, objects: [object], window: { width: 1280, height: 800, dark: false } };
test('comments are kept on disk and become a prompt', async () => {
  const made = await ask(port, '/__clickbrief/comments', { method: 'POST', headers: X, body: JSON.stringify(comment) }); assert.equal(made.code, 200); const { n } = JSON.parse(made.text);
  assert.match(readFileSync(join(out, 'prompt.md'), 'utf8'), /> Bigger, please/); assert.equal(readFileSync(join(out, '.gitignore'), 'utf8'), '*\n');
  await ask(port, `/__clickbrief/comments/${n}`, { method: 'PATCH', headers: X, body: '{"status":"done"}' }); assert.ok(!readFileSync(join(out, 'prompt.md'), 'utf8').includes('Bigger'));
  await ask(port, `/__clickbrief/comments/${n}`, { method: 'PATCH', headers: X, body: '{"status":"removed"}' }); assert.equal((await ask(port, '/__clickbrief/comments', { headers: X })).text, '[]');
  const again = JSON.parse((await ask(port, '/__clickbrief/comments', { method: 'POST', headers: X, body: JSON.stringify(comment) })).text); assert.equal(again.n, n + 1, 'a number is never used twice');
});
test('bad comments are refused', async () => {
  for (const body of ['{', '{}', JSON.stringify({ ...comment, text: '  ' }), JSON.stringify({ ...comment, objects: [] }), JSON.stringify({ ...comment, objects: [{}] })]) assert.equal((await ask(port, '/__clickbrief/comments', { method: 'POST', headers: X, body })).code, 400, body);
  assert.equal((await ask(port, '/__clickbrief/comments', { method: 'POST', headers: X, body: 'x'.repeat(300000) })).code, 413);
});
test('other sites and unknown addresses are kept out', async () => {
  assert.equal((await ask(port, '/__clickbrief/comments')).code, 403); assert.equal((await ask(port, '/page', { headers: { host: `evil.example:${port}` } })).code, 403);
});
test('on the network nothing works without the secret link', async () => {
  const s = createClickbrief({ target: `http://127.0.0.1:${sitePort}/`, out: folder(), key: 'secret', hosts: [] }); const p = await listen(s);
  try {
    assert.equal((await ask(p, '/page', { headers: HTML })).code, 403); assert.equal((await ask(p, '/page?key=wrong', { headers: HTML })).code, 403); assert.equal((await ask(p, '/__clickbrief/overlay.js')).code, 403);
    const r = await ask(p, '/page?a=1&key=secret'); assert.equal(r.code, 302); assert.equal(r.headers.location, '/page?a=1'); assert.equal((await ask(p, '//evil.example/?key=secret')).headers.location?.startsWith('//'), false);
    assert.equal((await ask(p, '/page', { headers: { ...HTML, cookie: r.headers['set-cookie'][0].split(';')[0] } })).code, 200);
  } finally { s.closeAllConnections(); s.close(); }
});
test('a preview that is not running gets a clear message', async () => {
  const s = createClickbrief({ target: 'http://127.0.0.1:1/', out: folder() }); const p = await listen(s); try { const r = await ask(p, '/'); assert.equal(r.code, 502); assert.match(r.text, /Start the preview/); } finally { s.closeAllConnections(); s.close(); }
});
test('a folder belongs to one preview', () => { const d = folder(); openStore(d, { target: 'http://a' }); openStore(d, { target: 'http://a' }); assert.throws(() => openStore(d, { target: 'http://b' }), /--out/); });
test('the tag finds its place in odd documents', () => { for (const html of ['<HEAD lang=x><p>', '<html><body>', '<!doctype html>hi', 'hi', '<header>hi</header>']) assert.equal(inject(html).match(/overlay\.js/g).length, 1); assert.ok(inject('<!doctype html><header>a</header>').startsWith('<!doctype html><script')); });
test('the prompt says who, where and what', () => {
  const c = { ...comment, n: 3, status: 'open', text: 'Più grande\n## non un titolo', objects: [object, { ...object, selector: 'a[title="`x`"]' }], window: { width: 1280, height: 800, dark: true } };
  const it = buildPrompt({ target: 'http://localhost:3000', comments: [c, { ...c, n: 4, status: 'done', text: 'finito' }], lang: 'it' });
  assert.match(it, /### 3\. Modifica/); assert.match(it, /> Più grande\n> ## non un titolo/); assert.match(it, /tema scuro/); assert.match(it, /`` a\[title="`x`"\] ``/); assert.match(it, /`SaveButton` ← `Form`/); assert.match(it, /src\/Form\.jsx:12/); assert.ok(!it.includes('finito'));
  assert.match(buildPrompt({ target: 'x', comments: [] }), /No open comments/);
});

test('no request leaves the preview', async () => {
  let hits = 0; const other = http.createServer((req, res) => { hits += 1; res.writeHead(200, { 'Content-Type': 'text/html' }); res.end('<head></head>other'); }); const otherPort = await listen(other);
  for (const path of [`//127.0.0.1:${otherPort}/`, `/\\127.0.0.1:${otherPort}/`, `http://127.0.0.1:${otherPort}/`, `///127.0.0.1:${otherPort}/`, `@127.0.0.1:${otherPort}/`]) { const r = await ask(port, path, { headers: { ...HTML, cookie: 'sid=secret' } }); assert.ok([400, 404].includes(r.code), `${path} ${r.code}`); }
  const closed = await new Promise((ok) => { const s = net.connect(port, '127.0.0.1', () => s.write(`GET http://127.0.0.1:${otherPort}/ HTTP/1.1\r\nHost: localhost:${port}\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n`)); let t = ''; s.on('data', (d) => { t += d; }); s.on('close', () => ok(t)); s.on('error', () => {}); });
  assert.equal(closed, ''); assert.equal(hits, 0); other.closeAllConnections(); other.close();
});
test('a comment can only point at a page of the preview', () => {
  const s = openStore(folder(), { target: 'http://x', lang: 'en' }); const add = (path) => s.add({ text: 'a', page: { path }, objects: [{ selector: 'a', tag: 'a' }] });
  for (const bad of ['javascript:alert(1)', '//evil.example', '/\\evil.example', '/\t/evil.example', 'https://evil.example', '']) { let p; try { p = add(bad).page.path; } catch (e) { assert.match(e.message, /single \//); continue; } assert.equal(new URL(p, 'http://x').origin, 'http://x', bad); }
  assert.equal(add('/orders?x=1#2').page.path, '/orders?x=1#2');
});
test('nothing a person types escapes its quote in the prompt', () => {
  const s = openStore(folder(), { target: 'http://x', lang: 'en' });
  s.add({ text: 'one\r## A\u2028## B\u0085## C\r\n## D', page: { path: '/', title: 'T\r## E' }, objects: [{ selector: 'a\n## F', tag: 'a)\n\n## G', text: 'x\n## H' }] });
  const lines = s.prompt().split(/\r\n?|[\n\v\f\u0085\u2028\u2029]/); assert.deepEqual(lines.filter((l) => /^#/.test(l)), ['# Changes requested on the preview', '## How to work', '## Page: T ## E (`/`)', '### 1. Change']);
  assert.deepEqual(lines.filter((l) => /## [A-D]/.test(l)), ['> ## A', '> ## B', '> ## C', '> ## D']);
});

test('pages that went through a service worker still get the bar, data does not', async () => {
  const through = { ...HTML, 'sec-fetch-dest': 'empty' };
  assert.match((await ask(port, '/page', { headers: { ...through, 'sec-fetch-mode': 'navigate' } })).text, /__clickbrief/);
  assert.doesNotMatch((await ask(port, '/page', { headers: { ...through, 'sec-fetch-mode': 'cors' } })).text, /__clickbrief/);
});
test('the service worker of the preview is replaced by one that removes itself', async () => {
  for (const headers of [{ 'service-worker': 'script' }, { 'sec-fetch-dest': 'serviceworker' }]) { const r = await ask(port, '/sw.js', { headers }); assert.equal(r.code, 200); assert.match(r.text, /unregister/); assert.match(r.headers['content-type'], /javascript/); }
  assert.equal((await ask(port, '/sw.js')).code, 404);
});
