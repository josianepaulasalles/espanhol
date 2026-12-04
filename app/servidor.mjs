// Servidor da plataforma pessoal de espanhol.
// Node puro (módulos nativos), só em 127.0.0.1, sem build.
import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { PORTA, HOST, PUBLICO, DADOS, RAIZ } from './config.mjs';
import { verificarHostOrigem } from './util/seguranca.mjs';
import { json, erro } from './util/http.mjs';
import { limparTemporarios, backup } from './util/armazenamento.mjs';
import { despachar } from './rotas/api.mjs';
import * as fila from './servicos/fila.mjs';
import * as curso from './servicos/curso.mjs';
import * as perfil from './servicos/perfil.mjs';
import * as cartoes from './servicos/cartoes.mjs';

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8',
};

const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://i.ytimg.com",
  "media-src 'self' blob:",
  "font-src 'self'",
  "connect-src 'self'",
  'frame-src https://www.youtube-nocookie.com',
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

function cabecalhosSeguranca(res) {
  res.setHeader('Content-Security-Policy', CSP);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Permissions-Policy', 'camera=(), geolocation=(), microphone=(self)');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
}

async function servirEstatico(req, res, url) {
  let rel;
  try { rel = decodeURIComponent(url.pathname); } catch { rel = '/'; }
  if (rel === '/' || !path.extname(rel)) rel = '/index.html';
  const alvo = path.resolve(PUBLICO, '.' + rel);
  const relativo = path.relative(PUBLICO, alvo);
  if (relativo.startsWith('..') || path.isAbsolute(relativo)) { res.writeHead(403); res.end(); return; }
  let st;
  try { st = await fsp.stat(alvo); } catch { st = null; }
  if (!st || !st.isFile()) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('Não encontrado'); return; }
  const ext = path.extname(alvo).toLowerCase();
  res.writeHead(200, {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Content-Length': st.size,
    'Cache-Control': ext === '.woff2' ? 'public, max-age=31536000, immutable' : 'no-cache',
  });
  if (req.method === 'HEAD') { res.end(); return; }
  fs.createReadStream(alvo).pipe(res);
}

const servidor = http.createServer(async (req, res) => {
  cabecalhosSeguranca(res);
  const bloqueio = verificarHostOrigem(req);
  if (bloqueio) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(bloqueio);
    return;
  }
  let url;
  try { url = new URL(req.url, `http://${req.headers.host}`); } catch { res.writeHead(400); res.end(); return; }
  try {
    if (url.pathname.startsWith('/api/')) {
      const tratou = await despachar(req, res, url);
      if (!tratou) json(res, 404, { erro: 'Rota não encontrada' });
      return;
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); res.end(); return; }
    await servirEstatico(req, res, url);
  } catch (e) {
    if (!res.headersSent) erro(res, e);
    else res.end();
  }
});
servidor.requestTimeout = 5 * 60_000;
servidor.headersTimeout = 30_000;

async function iniciar() {
  await fsp.mkdir(path.join(DADOS, 'materiais'), { recursive: true });
  const removidos = await limparTemporarios();
  if (removidos) console.log(`[início] ${removidos} arquivo(s) temporário(s) de uma queda anterior removidos`);
  // backup diário automático na primeira inicialização do dia
  const marca = path.join(DADOS, '.ultimo-backup');
  const hoje = new Date().toISOString().slice(0, 10);
  const ultimo = fs.existsSync(marca) ? fs.readFileSync(marca, 'utf8').trim() : '';
  if (ultimo !== hoje && fs.existsSync(path.join(DADOS, 'perfil.json'))) {
    try { await backup('auto'); fs.writeFileSync(marca, hoje); } catch (e) { console.error('[backup]', e.message); }
  }
  const semeadas = await curso.semearAulasIniciais();
  if (semeadas) console.log(`[início] ${semeadas} aula(s) inicial(is) disponível(is)`);
  // perfil já configurado mas sem banco (ex.: banco chegou depois): importa sem duplicar
  const p = await perfil.obter();
  if (p.configurado && (await cartoes.listarTodos()).length === 0) await cartoes.importarBancoInicial();
  await fila.recuperar();
  await new Promise((resolve, reject) => {
    servidor.once('error', reject);
    servidor.listen(PORTA, HOST, resolve);
  });
  fila.iniciar();
  fs.writeFileSync(path.join(RAIZ, '.servidor.pid'), String(process.pid));
  console.log(`Plataforma de espanhol em http://${HOST}:${PORTA}`);
}

iniciar().catch((e) => {
  if (e.code === 'EADDRINUSE') console.error(`A porta ${PORTA} já está em uso — o servidor provavelmente já está rodando.`);
  else console.error('[falha ao iniciar]', e);
  process.exit(1);
});

function encerrar() {
  servidor.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 2000).unref();
}
process.on('SIGINT', encerrar);
process.on('SIGTERM', encerrar);
