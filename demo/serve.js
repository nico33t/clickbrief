// A small made-up product to try Clickbrief on: npm run demo, then clickbrief http://localhost:4700
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';

const file = (name) => readFileSync(new URL(name, import.meta.url));
const port = Number(process.env.PORT) || 4700;
createServer((req, res) => {
  const path = new URL(req.url, 'http://local').pathname;
  if (path === '/') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': "default-src 'self'; style-src 'unsafe-inline'; img-src data:" }); return res.end(file('index.html')); }
  if (path === '/demo.js') { res.writeHead(200, { 'Content-Type': 'text/javascript' }); return res.end(file('demo.js')); }
  res.writeHead(404); res.end();
}).listen(port, '127.0.0.1', () => console.log(`Demo on http://localhost:${port}`));
