// How a coding agent reaches a Clickbrief that is already running: who is running, which one to use, what to say.
import { createHmac, randomBytes } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, sep } from 'node:path';

const place = () => join(process.env.CLICKBRIEF_HOME ?? join(homedir(), '.clickbrief'), 'running');
const pause = (ms, signal) => new Promise((ok) => { const t = setTimeout(ok, ms); signal?.addEventListener('abort', () => { clearTimeout(t); ok(); }, { once: true }); });
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };

/** Writes where this Clickbrief answers, readable by this user only because it holds the key. Returns how to take it back. */
export function announce(record) {
  mkdirSync(place(), { recursive: true, mode: 0o700 }); const file = join(place(), `${process.pid}.json`);
  writeFileSync(file, JSON.stringify({ pid: process.pid, ...record }), { mode: 0o600 });
  return () => rmSync(file, { force: true });
}

export function running() {
  let names; try { names = readdirSync(place()); } catch { return []; }
  return names.filter((n) => n.endsWith('.json')).flatMap((n) => {
    try { const r = JSON.parse(readFileSync(join(place(), n), 'utf8')); if (alive(r.pid)) return [r]; rmSync(join(place(), n), { force: true }); } catch { /* half written: next time */ }
    return [];
  });
}

const inside = (a, b) => a === b || a.startsWith(b.endsWith(sep) ? b : b + sep);
/** The preview of the project the agent works in; the only one running when none belongs there. Never a guess between several. */
export function choose({ cwd = process.cwd(), preview } = {}) {
  const all = running(); const names = () => all.map((r) => r.target).join(', ');
  if (preview) { const want = preview.replace(/\/+$/, ''); const r = all.find((x) => x.target === want || x.target === `http://${want}`); if (r) return r; throw new Error(all.length ? `No Clickbrief in front of ${want}. Running: ${names()}` : 'Clickbrief is not running.'); }
  const near = all.filter((r) => inside(cwd, dirname(r.out)) || inside(r.out, cwd)); const found = near.length ? near : all;
  if (found.length > 1) throw new Error(`Several previews are open: ${found.map((r) => r.target).join(', ')}. Say which one.`);
  return found[0] ?? null;
}

/** A port can pass to another program after a crash: nothing is shown to it, and nothing it says is believed, until it proves it is the one that wrote the file. */
async function prove(r, signal) {
  const of = randomBytes(16).toString('hex'); const reply = await fetch(`http://127.0.0.1:${r.port}/__clickbrief/proof?of=${of}`, { signal, redirect: 'error' }).then((x) => x.text());
  if (reply !== createHmac('sha256', r.token).update(of).digest('hex')) throw new Error('Another program answers in place of Clickbrief. Open Clickbrief again.');
}
async function call(r, method, path, { body, signal } = {}) {
  await prove(r, signal);
  const answer = await fetch(`http://127.0.0.1:${r.port}/__clickbrief/${path}`, { method, signal, redirect: 'error', headers: { 'x-clickbrief': '1', 'x-clickbrief-agent': r.token, ...(r.key && { cookie: `clickbrief_key=${r.key}` }), ...(body && { 'content-type': 'application/json' }) }, body: body && JSON.stringify(body) });
  const data = await answer.json(); if (!answer.ok) throw new Error(data.error ?? `Clickbrief answered ${answer.status}`); return data;
}

/** Waits for new comments and takes them. Also waits for Clickbrief itself to be opened, and survives a restart. Null when the time is over. */
export async function waitForComments({ cwd, preview, name, until = Infinity, signal } = {}) {
  while (!signal?.aborted && Date.now() < until) {
    let r = null; try { r = choose({ cwd, preview }); } catch (e) { if (running().length) throw e; }
    if (r) { try { const got = await call(r, 'GET', `wait?name=${encodeURIComponent(name ?? 'agent')}&ms=${Math.max(0, Math.min(25000, until - Date.now()))}`, { signal }); if (got.numbers.length) return { ...got, out: r.out }; continue; } catch { /* closed or restarting: look again */ } }
    await pause(1500, signal);
  }
  return null;
}
const now = (where) => { const r = choose(where); if (!r) throw new Error('Clickbrief is not running.'); return r; };
export const answer = ({ cwd, preview, number, text, done = true, name }) => call(now({ cwd, preview }), 'POST', 'reply', { body: { n: number, text, done, name } });
export const list = (where) => call(now(where), 'GET', 'state').then((s) => s.comments);

/** What came back from an answer, in words the agent can act on. */
export const outcome = (r) => (r.status === 'removed' ? `Comment ${r.n} was removed in the meantime.` : r.edited ? `Comment ${r.n} was changed while you were working: your answer is shown, and the new text will be delivered to you again.` : `Comment ${r.n}: ${r.status === 'done' ? 'shown as done, the page reloads by itself' : 'your question is shown to the person'}.`);
export const summary = (comments) => (comments.length ? comments.map((c) => `${c.n}. [${c.status}${c.sent === false ? ', waiting for approval' : ''}] ${c.kind}: ${c.text.replace(/\s+/g, ' ')}${c.note ? ` | answer: ${c.note.text}` : ''}`).join('\n') : 'No comments.');
