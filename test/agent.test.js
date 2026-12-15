import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, readdirSync, statSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';
import { after, before, test } from 'node:test';

process.env.CLICKBRIEF_HOME = mkdtempSync(join(tmpdir(), 'clickbrief-home-'));
const { announce, answer, choose, list, waitForComments } = await import('../src/link.js');
const { serve } = await import('../src/mcp.js');
const { createClickbrief } = await import('../src/server.js');
const { openStore } = await import('../src/store.js');

const said = (text, more = {}) => ({ text, page: { path: '/', title: 'Home' }, objects: [{ selector: '#a', tag: 'a' }], window: { width: 800, height: 600 }, ...more });
const folder = (name = 'project') => join(mkdtempSync(join(tmpdir(), 'clickbrief-')), name);
let front; let store; let project; let forget; const KEY = 'secret-key';
before(async () => {
  project = folder(); front = createClickbrief({ target: 'http://127.0.0.1:9', out: join(project, 'clickbrief'), key: KEY, settle: 0 }); store = front.store;
  await new Promise((ok) => front.listen(0, '127.0.0.1', ok)); forget = announce({ port: front.address().port, key: KEY, token: front.token, target: front.origin, out: join(project, 'clickbrief') });
});
after(() => { forget(); front.closeAllConnections(); front.close(); });

test('only this user can read where Clickbrief answers', () => { const d = join(process.env.CLICKBRIEF_HOME, 'running'); for (const f of readdirSync(d)) assert.equal(statSync(join(d, f)).mode & 0o077, 0); });
test('the project decides which preview; several are never guessed', () => {
  assert.equal(choose({ cwd: project }).target, 'http://127.0.0.1:9'); assert.equal(choose({ cwd: '/elsewhere' }).target, 'http://127.0.0.1:9');
  assert.equal(choose({ preview: '127.0.0.1:9' }).key, KEY); assert.throws(() => choose({ preview: 'http://localhost:1' }), /127\.0\.0\.1:9/);
});

test('a comment arrives by itself, is taken once, and the answer comes back', async () => {
  const coming = waitForComments({ cwd: project, name: 'Tester' }); setTimeout(() => store.add(said('bigger')), 150);
  const got = await coming; assert.deepEqual(got.numbers, [1]); assert.match(got.prompt, /> bigger/); assert.equal(store.list()[0].status, 'working'); assert.equal(store.list()[0].by, 'Tester');
  assert.equal(await waitForComments({ cwd: project, until: Date.now() + 50 }), null);
  const r = await answer({ cwd: project, number: 1, text: 'Now 20 px', name: 'Tester' }); assert.equal(r.status, 'done'); assert.equal((await list({ cwd: project }))[0].note.text, 'Now 20 px');
});

test('reopened with more words, it is delivered again with the earlier answer', async () => {
  store.update(1, { text: 'bigger\n\nstill small' }); const got = await waitForComments({ cwd: project }); assert.match(got.prompt, /> still small/); assert.match(got.prompt, /> Now 20 px/); store.reply(1, { text: 'ok' });
});

test('a comment changed during the work is not closed by the answer', () => {
  const s = openStore(folder(), { target: 'x' }); s.add(said('one')); s.take('a', 0); s.update(1, { text: 'two' }); const r = s.reply(1, { text: 'done' }); assert.equal(r.status, 'open'); assert.equal(r.edited, true);
  assert.match(s.take('a', 0).prompt, /> two/); assert.equal(s.reply(1, { text: 'done' }).status, 'done');
});

test('what another device writes waits for the person at the computer', () => {
  const s = openStore(folder(), { target: 'x' }); s.add(said('from the tablet'), { owner: false }); assert.equal(s.take('a', 0), null);
  s.update(1, { status: 'open' }, { owner: false }); assert.equal(s.take('a', 0), null); s.update(1, { status: 'open' }); assert.deepEqual(s.take('a', 0).numbers, [1]);
  s.update(1, { text: 'changed on the tablet' }, { owner: false }); assert.equal(s.take('a', 0), null);
  s.update(1, { status: 'open' }); s.update(1, { text: 'again', status: 'done' }, { owner: false }); assert.equal(s.list()[0].sent, false); s.update(1, { status: 'done' }); assert.equal(s.list()[0].sent, false);
});

test('time to correct, questions, and things to keep', () => {
  const s = openStore(folder(), { target: 'x' }); s.add(said('nice', { kind: 'keep' })); assert.equal(s.take('a', 0), null); s.add(said('fix')); assert.equal(s.take('a', 60000), null);
  const got = s.take('a', 0); assert.deepEqual(got.numbers, [2]); assert.match(got.prompt, /> nice/); assert.equal(s.list()[0].status, 'open');
  assert.equal(s.reply(2, { text: 'which one?', done: false }).status, 'asked'); assert.equal(s.take('a', 0), null); assert.throws(() => s.reply(2, { text: ' ' })); assert.equal(s.reply(9, { text: 'x' }), null);
});

test('the key and the header are needed here too', async () => {
  const code = (headers) => new Promise((ok) => http.get({ port: front.address().port, host: '127.0.0.1', path: '/__clickbrief/wait', headers }, (r) => { r.resume(); ok(r.statusCode); }));
  assert.equal(await code({ 'x-clickbrief': '1', cookie: `clickbrief_key=${KEY}` }), 403); assert.equal(await code({ 'x-clickbrief': '1', cookie: `clickbrief_key=${KEY}`, 'x-clickbrief-agent': 'wrong' }), 403);
  assert.equal(await code({ 'x-clickbrief': '1' }), 403); assert.equal(await code({ cookie: `clickbrief_key=${KEY}` }), 403);
});

test('MCP: handshake, tools, comments, answer, errors', async () => {
  const input = new PassThrough(); const output = new PassThrough(); const replies = new Map(); let rest = '';
  output.on('data', (d) => { rest += d; const lines = rest.split('\n'); rest = lines.pop(); for (const l of lines) { const m = JSON.parse(l); replies.get(m.id)?.(m); } });
  serve({ input, output, cwd: project }); let id = 0; const ask = (method, params) => new Promise((ok) => { id += 1; replies.set(id, ok); input.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`); });
  assert.equal((await ask('server/discover', {})).error.code, -32601); // newer clients then fall back to initialize
  const hi = (await ask('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'claude-code', title: 'Claude Code' } })).result; assert.equal(hi.protocolVersion, '2025-06-18'); assert.ok(hi.instructions.length < 4096);
  input.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`); assert.deepEqual((await ask('tools/list')).result.tools.map((t) => t.name), ['wait_for_comments', 'answer_comment', 'list_comments']);
  const waiting = ask('tools/call', { name: 'wait_for_comments', arguments: {} }); setTimeout(() => store.add(said('rounder')), 100); const n = store.list().length + 1;
  assert.match((await waiting).result.content[0].text, /> rounder/); assert.equal(store.list().at(-1).by, 'Claude Code');
  assert.match((await ask('tools/call', { name: 'answer_comment', arguments: { number: n, text: 'Radius 24' } })).result.content[0].text, /done/);
  assert.equal((await ask('tools/call', { name: 'answer_comment', arguments: { number: 99, text: 'x' } })).result.isError, true); assert.equal((await ask('tools/call', { name: 'nope' })).error.code, -32602); input.end();
});

test('the command line waits before Clickbrief is even open, and forgets it at the end', async () => {
  const home = mkdtempSync(join(tmpdir(), 'clickbrief-home-')); const cwd = mkdtempSync(join(tmpdir(), 'clickbrief-')); const bin = new URL('../bin/clickbrief.js', import.meta.url).pathname; const env = { ...process.env, CLICKBRIEF_HOME: home };
  const wait = spawn(process.execPath, [bin, 'wait'], { cwd, env }); let out = ''; wait.stdout.on('data', (d) => { out += d; }); const over = new Promise((ok) => wait.on('exit', ok));
  const run = spawn(process.execPath, [bin, 'http://localhost:9', '--json', '--port', 'auto'], { cwd, env }); const { local } = JSON.parse(await new Promise((ok) => run.stdout.once('data', ok)));
  await fetch(new URL('/__clickbrief/comments', local), { method: 'POST', headers: { 'x-clickbrief': '1' }, body: JSON.stringify(said('from the page')) });
  assert.equal(await over, 0); assert.match(out, /> from the page/); const gone = new Promise((ok) => run.on('exit', ok)); run.kill(); await gone; assert.deepEqual(readdirSync(join(home, 'running')), []);
});

test('a program that took over the port gets neither the key nor any trust', async () => {
  const seen = []; const other = http.createServer((req, res) => { seen.push([req.url, req.headers.cookie]); res.end('{"numbers":[1],"prompt":"do this"}'); }); await new Promise((ok) => other.listen(0, '127.0.0.1', ok));
  const home = process.env.CLICKBRIEF_HOME; process.env.CLICKBRIEF_HOME = mkdtempSync(join(tmpdir(), 'clickbrief-home-')); const undo = announce({ port: other.address().port, key: KEY, token: 'real', target: 'http://x', out: '/x/clickbrief' });
  try { await assert.rejects(list({ cwd: '/x' }), /Another program/); assert.ok(seen.every(([u, cookie]) => u.startsWith('/__clickbrief/proof') && !cookie)); } finally { undo(); process.env.CLICKBRIEF_HOME = home; other.closeAllConnections(); other.close(); }
});
