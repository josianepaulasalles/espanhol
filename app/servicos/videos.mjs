// Busca e verificação de vídeos com yt-dlp, sem baixar vídeo.
// Nada de ID inventado: só entra vídeo que o yt-dlp devolveu nesta máquina.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PYTHON } from '../config.mjs';

const cacheCandidatos = new Map(); // id -> { ...meta, em }

// O yt-dlp está no site-packages do usuário, que o modo isolado (-I) ignora. Por isso:
// -E (ignora variáveis PYTHON*) e cwd numa pasta vazia própria, para que nenhum arquivo
// de outra pasta seja importado no lugar de um módulo.
const PASTA_SEGURA = path.join(os.tmpdir(), 'espanhol-yt-dlp');
fs.mkdirSync(PASTA_SEGURA, { recursive: true });

function rodar(args, timeoutMs = 60_000) {
  return new Promise((resolve, reject) => {
    const p = spawn(PYTHON, ['-E', '-X', 'utf8', '-m', 'yt_dlp', ...args], { cwd: PASTA_SEGURA, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = ''; let err = '';
    const t = setTimeout(() => { p.kill(); reject(new Error('yt-dlp: tempo esgotado')); }, timeoutMs);
    p.stdout.on('data', (d) => { out += d; });
    p.stderr.on('data', (d) => { err += d; });
    p.on('error', (e) => { clearTimeout(t); reject(e); });
    p.on('close', (c) => { clearTimeout(t); c === 0 ? resolve(out) : reject(new Error(`yt-dlp falhou: ${err.slice(0, 300)}`)); });
  });
}

/** Busca no YouTube: devolve candidatos { id, titulo, duracao, canal }. */
export async function buscar(termo, n = 8) {
  const t = String(termo).replace(/[\r\n"]/g, ' ').slice(0, 120);
  // campos em JSON: um "|" no título ou no canal não embaralha nada
  const out = await rodar([`ytsearch${Math.min(15, n)}:${t}`, '--flat-playlist', '--no-warnings', '--print', '%(.{id,title,duration,channel})j']);
  const lista = out.split(/\r?\n/).filter(Boolean).map((l) => {
    let o; try { o = JSON.parse(l); } catch { return null; }
    const duracao = Number(o.duration);
    return { id: String(o.id || ''), titulo: String(o.title || ''), duracao: Number.isFinite(duracao) ? duracao : null, canal: String(o.channel || '') };
  }).filter((v) => v && /^[A-Za-z0-9_-]{11}$/.test(v.id) && v.duracao && v.duracao > 45 && v.duracao < 3600);
  const agora = Date.now();
  for (const v of lista) cacheCandidatos.set(v.id, { ...v, em: agora });
  return lista;
}

/** Confirma metadados de um vídeo específico (existe, é incorporável). */
export async function verificar(id) {
  if (!/^[A-Za-z0-9_-]{11}$/.test(id)) throw new Error('id inválido');
  const out = await rodar(['--skip-download', '--no-warnings', '--print', '%(.{id,title,duration,channel,language,playable_in_embed})j', `https://www.youtube.com/watch?v=${id}`]);
  let o;
  try { o = JSON.parse(out.trim().split(/\r?\n/).pop()); } catch { throw new Error('vídeo não confirmado'); }
  if (o.id !== id) throw new Error('vídeo não confirmado');
  const meta = { id, titulo: String(o.title || ''), duracao: Number(o.duration), canal: String(o.channel || ''), idioma: o.language || null, incorporavel: o.playable_in_embed !== false };
  cacheCandidatos.set(id, { ...meta, em: Date.now() });
  return meta;
}

/** O id veio de uma busca/verificação real nas últimas 6 horas? */
export function foiVerificado(id) {
  const c = cacheCandidatos.get(id);
  return !!c && Date.now() - c.em < 6 * 3600_000;
}

export function metaVerificada(id) {
  return cacheCandidatos.get(id) || null;
}
