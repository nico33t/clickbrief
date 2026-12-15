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
  const prompt = () => buildPrompt({ target: data.target, comments: data.comments, lang });
  const save = () => { for (const [name, body] of [['comments.json', `${JSON.stringify(data, null, 2)}\n`], ['prompt.md', prompt()]]) { writeFileSync(join(dir, `.${name}.new`), body); renameSync(join(dir, `.${name}.new`), join(dir, name)); } };
  save();
  return {
    prompt,
    list: () => data.comments.filter((c) => c.status !== 'removed'),
    add(input) {
      const body = text(input?.text, 4000).trim(); if (!body) throw new Invalid('empty comment');
      if (!Array.isArray(input.objects) || !input.objects.length || input.objects.length > 30) throw new Invalid('choose between 1 and 30 objects');
      const comment = { n: Math.max(0, ...data.comments.map((c) => c.n)) + 1, kind: KINDS.includes(input.kind) ? input.kind : 'change', text: body, page: { path: cleanPath(input.page?.path ?? '/'), title: text(input.page?.title, 200) }, objects: input.objects.map(cleanObject), window: { width: size(input.window?.width), height: size(input.window?.height), dark: input.window?.dark === true }, status: 'open', created: new Date().toISOString() };
      data.comments.push(comment); save(); return comment;
    },
    update(n, input) {
      const c = data.comments.find((x) => x.n === n); if (!c) return null;
      if (input.text !== undefined) { const body = text(input.text, 4000).trim(); if (!body) throw new Invalid('empty comment'); c.text = body; }
      if (input.kind !== undefined) { if (!KINDS.includes(input.kind)) throw new Invalid('unknown kind'); c.kind = input.kind; }
      if (input.status !== undefined) { if (!['open', 'done', 'removed'].includes(input.status)) throw new Invalid('unknown status'); c.status = input.status; }
      save(); return c;
    },
  };
}
