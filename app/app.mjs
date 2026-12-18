// Tratamento das requisições, usado pelo servidor do PC (servidor.mjs) e pelo Vercel (api/index.mjs).
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { PUBLICO, DADOS, NUVEM } from './config.mjs';
import { verificarHostOrigem } from './util/seguranca.mjs';
import { json, erro, lerCorpo } from './util/http.mjs';
import { limparTemporarios, backupDiarioSeNecessario } from './util/armazenamento.mjs';
import { exigeSenha, malConfigurado, sessaoValida, entrar, cookieSair, paginaEntrar } from './util/acesso.mjs';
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

function html(res, status, corpo, extra = {}) {
  res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', ...extra });
  res.end(corpo);
}

// Senha (versão online): tela /entrar, cookie assinado; sem sessão, a API responde 401.
async function portaria(req, res, url) {
  if (!exigeSenha()) return false;
  if (malConfigurado()) { res.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('Senha não configurada no servidor.'); return true; }
  if (url.pathname === '/entrar' && req.method === 'POST') {
    const r = await entrar(req, (await lerCorpo(req, 4096)).toString('utf8'));
    if (r.ok) { res.writeHead(303, { Location: '/', 'Set-Cookie': r.cookie, 'Cache-Control': 'no-store' }); res.end(); return true; }
    html(res, r.bloqueado ? 429 : 401, paginaEntrar(r.bloqueado ? 'Muitas tentativas. Espere 15 minutos.' : 'Senha errada.'));
    return true;
  }
  if (url.pathname === '/sair' && req.method === 'POST') {
    res.writeHead(303, { Location: '/entrar', 'Set-Cookie': cookieSair(), 'Cache-Control': 'no-store' }); res.end(); return true;
  }
  if (sessaoValida(req)) {
    if (url.pathname === '/entrar') { res.writeHead(303, { Location: '/' }); res.end(); return true; }
    return false;
  }
  if (url.pathname.startsWith('/api/')) { json(res, 401, { erro: 'Entre de novo.', entrar: true }); return true; }
  // a tela de senha não precisa de nada da pasta pública; o manifesto e os ícones podem
  // passar (o celular os pede sem cookie ao instalar)
  if (/^\/(manifest\.webmanifest|icones\/[\w.-]+)$/.test(url.pathname)) return false;
  html(res, 200, paginaEntrar());
  return true;
}

export async function tratar(req, res) {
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
    if (await portaria(req, res, url)) return;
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
}

let preparado = null;
/** Preparação de início (uma vez por processo). No Vercel não mexe na fila do PC nem em disco. */
export function preparar() {
  preparado ||= (async () => {
    if (!NUVEM) {
      await fsp.mkdir(path.join(DADOS, 'materiais'), { recursive: true });
      const removidos = await limparTemporarios();
      if (removidos) console.log(`[início] ${removidos} arquivo(s) temporário(s) de uma queda anterior removidos`);
      // backup diário automático: ao iniciar e de hora em hora (o servidor pode ficar dias ligado)
      const fazerBackup = () => backupDiarioSeNecessario().catch((e) => console.error('[backup]', e.message));
      await fazerBackup();
      setInterval(fazerBackup, 60 * 60_000).unref();
    }
    // histórico de revisões antigo (um JSON só) passa para arquivos mensais
    await cartoes.migrarRevisoes();
    const semeadas = await curso.semearAulasIniciais();
    if (semeadas) console.log(`[início] ${semeadas} aula(s) inicial(is) disponível(is)`);
    // perfil já configurado mas sem banco (ex.: banco chegou depois): importa sem duplicar
    const p = await perfil.obter();
    if (p.configurado && (await cartoes.listarTodos()).length === 0) await cartoes.importarBancoInicial();
    if (!NUVEM) await fila.recuperar();
  })().catch((e) => { preparado = null; throw e; });
  return preparado;
}

