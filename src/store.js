// Comments on disk: comments.json is the data, prompt.md is always up to date next to it.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildPrompt, KINDS } from './prompt.js';

export class Invalid extends Error {}
const text = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').slice(0, max) : '');
const size = (v) => (Number.isFinite(v) ? Math.max(0, Math.min(100000, Math.round(v))) : 0);

/** A path on the preview, never an address: browsers read "//x", "/\\x" and "javascript:" as somewhere else, and skip tabs and line breaks. */
function cleanPath(v) {
  const p = text(v, 1000).replace(/[\s\\]/g, ''); if (!p.startsWith('/') || p.startsWith('//')) throw new Invalid('page path must start with a single /');
  return p;
}

function cleanObject(o) {
  const selector = text(o?.selector, 600).trim(); if (!selector) throw new Invalid('object without selector');
  return { selector, tag: /^[a-z][\w.:-]{0,59}$/i.test(o.tag) ? o.tag : 'element', name: text(o.name, 120), text: text(o.text, 120), source: text(o.source, 300), components: (Array.isArray(o.components) ? o.components : []).slice(0, 4).map((c) => text(c, 80)).filter(Boolean), style: text(o.style, 400), width: size(o.width), height: size(o.height) };
}

/** Time to correct a comment just saved before an agent takes it, and how long an agent may stay silent before the comment is free again. */
const SETTLE = 4000; const STALE = 45 * 60000;

export function openStore(dir, { target, lang }) {
  mkdirSync(dir, { recursive: true });
  // Client comments stay out of the project's repository unless somebody decides otherwise.
  if (!existsSync(join(dir, '.gitignore'))) writeFileSync(join(dir, '.gitignore'), '*\n');
  const file = join(dir, 'comments.json');
  let data = { version: 1, target, comments: [] };
  if (existsSync(file)) {
    data = JSON.parse(readFileSync(file, 'utf8'));
    if (data.version !== 1 || !Array.isArray(data.comments)) throw new Error(`${file} was not written by this version of Clickbrief.`);
    if (data.target !== target) throw new Error(`${dir} holds comments about ${data.target}. Use --out with another folder for ${target}.`);
  }
  const stamp = () => new Date().toISOString(); const since = (t) => Date.now() - Date.parse(t);
  const free = (c) => c.status === 'open' || (c.status === 'working' && since(c.taken) > STALE);
  const prompt = () => buildPrompt({ target: data.target, comments: data.comments, lang });
  const save = () => { for (const [name, body] of [['comments.json', `${JSON.stringify(data, null, 2)}\n`], ['prompt.md', prompt()]]) { writeFileSync(join(dir, `.${name}.new`), body); renameSync(join(dir, `.${name}.new`), join(dir, name)); } };
  save();
  return {
    prompt,
    list: () => data.comments.filter((c) => c.status !== 'removed'),
    add(input, { owner = true } = {}) {
      const body = text(input?.text, 4000).trim(); if (!body) throw new Invalid('empty comment');
      if (!Array.isArray(input.objects) || !input.objects.length || input.objects.length > 30) throw new Invalid('choose between 1 and 30 objects');
      const comment = { n: Math.max(0, ...data.comments.map((c) => c.n)) + 1, kind: KINDS.includes(input.kind) ? input.kind : 'change', text: body, page: { path: cleanPath(input.page?.path ?? '/'), title: text(input.page?.title, 200) }, objects: input.objects.map(cleanObject), window: { width: size(input.window?.width), height: size(input.window?.height), dark: input.window?.dark === true }, status: 'open', created: stamp() };
      if (!owner) comment.sent = false; // written on another device: the person at the computer decides whether an agent gets it
      data.comments.push(comment); save(); return comment;
    },
    update(n, input, { owner = true } = {}) {
      const c = data.comments.find((x) => x.n === n); if (!c) return null;
      if (input.text !== undefined) { const body = text(input.text, 4000).trim(); if (!body) throw new Invalid('empty comment'); if (c.status === 'working') c.edited = true; c.text = body; c.status = 'open'; }
      if (input.kind !== undefined) { if (!KINDS.includes(input.kind)) throw new Invalid('unknown kind'); c.kind = input.kind; }
      if (input.status !== undefined) { if (!['open', 'done', 'removed'].includes(input.status)) throw new Invalid('unknown status'); c.status = input.status; }
      // Any change from another device needs a new go-ahead, whatever state it leaves the comment in. Only sending or rewriting it here gives one.
      if (!owner) c.sent = false; else if (input.text !== undefined || input.status === 'open') delete c.sent;
      c.updated = stamp(); save(); return c;
    },
    /** Hands the waiting comments to an agent, all together, once nobody is still correcting them. "Keep" goes along as a reminder and stays open. */
    take(name, settle = SETTLE) {
      const ready = data.comments.filter((c) => c.kind !== 'keep' && c.sent !== false && free(c));
      if (!ready.length || ready.some((c) => since(c.updated ?? c.created) < settle)) return null;
      for (const c of ready) { c.status = 'working'; c.taken = stamp(); c.by = text(name, 40); delete c.edited; } save();
      return { numbers: ready.map((c) => c.n), prompt: buildPrompt({ target: data.target, comments: data.comments.filter((c) => ready.includes(c) || (c.kind === 'keep' && c.sent !== false && c.status === 'open')), lang }) };
    },
    reply(n, { text: words, done, name } = {}) {
      const c = data.comments.find((x) => x.n === n); if (!c) return null;
      const body = text(words, 600).trim(); if (!body) throw new Invalid('empty answer');
      c.note = { text: body, by: text(name, 40), at: stamp() };
      if (c.status !== 'removed' && !c.edited) c.status = done === false ? 'asked' : 'done';
      save(); return c;
    },
  };
}
