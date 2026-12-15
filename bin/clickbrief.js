#!/usr/bin/env node
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { LANGS } from '../src/prompt.js';
import { createClickbrief } from '../src/server.js';

const HELP = `Clickbrief: point at the preview, write a comment, get a prompt.

  clickbrief <preview address> [options]

  --port <n>    port to open here (default 4600)
  --lan         also reachable from tablets and phones on the same network, through a secret link
  --out <dir>   where comments and prompt are kept (default ./clickbrief)
  --lang <l>    language of buttons and prompt: en or it (default: the computer's)
  --version, --help

Example: clickbrief http://localhost:3000 --lan`;
const stop = (words) => { console.error(words); process.exit(1); };
let args; try { args = parseArgs({ allowPositionals: true, options: { port: { type: 'string', default: '4600' }, lan: { type: 'boolean' }, out: { type: 'string', default: 'clickbrief' }, lang: { type: 'string' }, version: { type: 'boolean' }, help: { type: 'boolean', short: 'h' } } }); } catch (e) { stop(`${e.message}\n\n${HELP}`); }
const { values: v, positionals: [address] } = args;
if (v.version) { console.log(JSON.parse(readFileSync(new URL('../package.json', import.meta.url))).version); process.exit(); }
if (v.help || !address) { console.log(HELP); process.exit(v.help ? 0 : 1); }
if (v.lang && !LANGS.includes(v.lang)) stop(`--lang can be: ${LANGS.join(', ')}`);
const port = Number(v.port); if (!Number.isInteger(port) || port < 1 || port > 65535) stop('--port needs a number between 1 and 65535');
let start; try { start = new URL(/^https?:\/\//.test(address) ? address : `http://${address}`); } catch { stop(`"${address}" is not an address.`); }

const lang = v.lang ?? (Intl.DateTimeFormat().resolvedOptions().locale.startsWith('it') ? 'it' : 'en');
const ips = v.lan ? Object.values(networkInterfaces()).flat().filter((i) => i.family === 'IPv4' && !i.internal).map((i) => i.address) : [];
const key = v.lan ? randomBytes(9).toString('base64url') : null; const out = resolve(v.out);
let server; try { server = createClickbrief({ target: start.href, out, lang, key, hosts: ips }); } catch (e) { stop(e.message); }
server.on('error', (e) => stop(e.code === 'EADDRINUSE' ? `Port ${port} is already in use. Try --port ${port + 1}.` : e.message));
server.listen(port, v.lan ? '0.0.0.0' : '127.0.0.1', () => {
  const link = (host) => { const u = new URL(start.pathname + start.search + start.hash, `http://${host}:${port}`); if (key) u.searchParams.set('key', key); return u.href; };
  console.log(`\nClickbrief is in front of ${start.origin}\n\n  This computer   ${link('localhost')}`);
  for (const ip of ips) console.log(`  Tablet, phone   ${link(ip)}`);
  if (v.lan) console.log('\n  Whoever has the link can use the preview and read the comments. Plain HTTP: use a network you trust.');
  console.log(`\n  Prompt          ${join(out, 'prompt.md')}\n\n  Ctrl+C to stop.\n`);
});
