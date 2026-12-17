#!/usr/bin/env node
// Místní náhled CRM: node serve.mjs → http://127.0.0.1:4860 (jen tento počítač)
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, normalize, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const koren = dirname(fileURLToPath(import.meta.url));
const TYPY = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };
const POVOLENE = /^\/(index\.html|app\.js|store\.js|navod\.js|pomocnik\.js|config\.js|styles\.css|data\/firmy\.json)?$/;

createServer(async (req, res) => {
  const cesta = normalize(new URL(req.url, 'http://x').pathname);
  if (!POVOLENE.test(cesta)) { res.writeHead(404).end('Nenalezeno'); return; }
  try {
    const soubor = join(koren, cesta === '/' ? 'index.html' : cesta);
    res.writeHead(200, { 'Content-Type': (TYPY[extname(soubor)] || 'text/plain') + '; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(await readFile(soubor));
  } catch { res.writeHead(404).end('Nenalezeno'); }
}).listen(4860, '127.0.0.1', () => console.log('CRM běží na http://127.0.0.1:4860'));
