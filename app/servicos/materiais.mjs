// Materiais do professor (extra): upload validado, extração, análise e ligação ao curso.
import fs from 'node:fs/promises';
import fss from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { MATERIAIS, RAIZ, PYTHON, LIMITES, NUVEM } from '../config.mjs';
import { gravarAbs, lerAbs, atualizarAbs, dentro, listarChaves, apagarPasta } from '../util/armazenamento.mjs';
import { novoId, RE_ID, slugify } from '../util/seguranca.mjs';
import { agoraISO } from '../util/tempo.mjs';
import * as curso from './curso.mjs';

const TIPOS = {
  '.pdf': { mime: 'application/pdf', tipo: 'pdf' },
  '.docx': { mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', tipo: 'docx' },
  '.pptx': { mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', tipo: 'pptx' },
  '.png': { mime: 'image/png', tipo: 'imagem' },
  '.jpg': { mime: 'image/jpeg', tipo: 'imagem' },
  '.jpeg': { mime: 'image/jpeg', tipo: 'imagem' },
  '.webp': { mime: 'image/webp', tipo: 'imagem' },
  '.gif': { mime: 'image/gif', tipo: 'imagem' },
  '.mp3': { mime: 'audio/mpeg', tipo: 'audio' },
  '.m4a': { mime: 'audio/mp4', tipo: 'audio' },
  '.txt': { mime: 'text/plain; charset=utf-8', tipo: 'texto' },
  '.md': { mime: 'text/markdown; charset=utf-8', tipo: 'texto' },
};
export const EXTENSOES = Object.keys(TIPOS);

/** Confere a assinatura real do arquivo (não confia na extensão). */
export function conferirAssinatura(ext, buf) {
  const ini = buf.subarray(0, 16);
  const hex = ini.toString('hex');
  switch (ext) {
    case '.pdf': return ini.subarray(0, 5).toString('latin1') === '%PDF-';
    case '.docx': case '.pptx': return hex.startsWith('504b0304');
    case '.png': return hex.startsWith('89504e470d0a1a0a');
    case '.jpg': case '.jpeg': return hex.startsWith('ffd8ff');
    case '.gif': return ini.subarray(0, 4).toString('latin1') === 'GIF8';
    case '.webp': return ini.subarray(0, 4).toString('latin1') === 'RIFF' && ini.subarray(8, 12).toString('latin1') === 'WEBP';
    case '.mp3': return ini.subarray(0, 3).toString('latin1') === 'ID3' || (ini[0] === 0xff && (ini[1] & 0xe0) === 0xe0);
    case '.m4a': return ini.subarray(4, 8).toString('latin1') === 'ftyp';
    case '.txt': case '.md': {
      const amostra = buf.subarray(0, 65536);
      if (amostra.includes(0)) return false;
      try { new TextDecoder('utf-8', { fatal: true }).decode(amostra.subarray(0, Math.max(0, amostra.length - 4))); return true; } catch { return false; }
    }
    default: return false;
  }
}

function pasta(id) {
  if (!RE_ID.test(id) || id.startsWith('aula-')) throw Object.assign(new Error('material inválido'), { status: 400 });
  const p = path.join(MATERIAIS, id);
  if (!dentro(MATERIAIS, p)) throw Object.assign(new Error('caminho inválido'), { status: 400 });
  return p;
}

// Os arquivos originais (PDF, áudio…) e o texto extraído ficam no disco do PC, onde o
// Claude e o Python leem; no Vercel só existem os dados (meta, resumos, exercícios).
const SO_NO_PC = () => Object.assign(new Error('Enviar e abrir arquivos de material só dá para fazer no PC.'), { status: 409 });

export async function criar({ titulo, data = null }) {
  if (NUVEM) throw SO_NO_PC();
  const id = novoId('mat');
  const meta = {
    id, tipo: 'material', titulo: String(titulo || 'Material do professor').slice(0, 160),
    data: /^\d{4}-\d{2}-\d{2}$/.test(data || '') ? data : null,
    dataComprovada: /^\d{4}-\d{2}-\d{2}$/.test(data || ''),
    criadoEm: agoraISO(), atualizadoEm: agoraISO(), arquivos: [], assuntos: [], resumo: null,
    analise: null, aulasRelacionadas: [], conjuntos: [], postitId: null, versao: 1,
  };
  await fs.mkdir(path.join(pasta(id), 'arquivos'), { recursive: true });
  await gravarAbs(path.join(pasta(id), 'meta.json'), meta);
  return meta;
}

export async function obter(id) {
  return lerAbs(path.join(pasta(id), 'meta.json'), null);
}

// leitura-modificação-escrita serializada: upload, renomeação e fim de análise ao mesmo
// tempo não apagam a mudança um do outro
async function salvarMeta(id, fn) {
  const { dados } = await atualizarAbs(path.join(pasta(id), 'meta.json'), null, async (meta) => {
    const novo = (await fn(meta)) || meta;
    novo.atualizadoEm = agoraISO();
    return novo;
  });
  return dados;
}

export async function listar() {
  const out = [];
  for (const c of await listarChaves('materiais')) {
    const id = /^materiais\/([^/]+)\/meta\.json$/.exec(c)?.[1];
    if (!id || id.startsWith('aula-') || !RE_ID.test(id)) continue;
    const m = await lerAbs(path.join(MATERIAIS, id, 'meta.json'), null);
    if (m) out.push(m);
  }
  return out.sort((a, b) => String(b.data || b.criadoEm).localeCompare(String(a.data || a.criadoEm)));
}

/** Recebe um arquivo (corpo bruto). Valida tipo, tamanho e assinatura. */
export async function adicionarArquivo(id, nomeOriginal, buf) {
  if (NUVEM) throw SO_NO_PC();
  const ext = path.extname(String(nomeOriginal)).toLowerCase();
  if (!TIPOS[ext]) throw Object.assign(new Error(`Tipo não aceito (${ext || 'sem extensão'}). Aceitos: PDF, DOCX, PPTX, imagens, MP3, M4A e texto.`), { status: 415 });
  if (buf.length === 0) throw Object.assign(new Error('Arquivo vazio'), { status: 400 });
  if (buf.length > LIMITES.upload) throw Object.assign(new Error('Arquivo maior que 40 MB'), { status: 413 });
  if (!conferirAssinatura(ext, buf)) throw Object.assign(new Error('O conteúdo não corresponde ao tipo do arquivo.'), { status: 415 });
  const dir = path.join(pasta(id), 'arquivos');
  const meta = await obter(id);
  if (!meta) throw Object.assign(new Error('material não encontrado'), { status: 404 });
  const total = meta.arquivos.reduce((s, a) => s + a.tamanho, 0) + buf.length;
  if (total > LIMITES.uploadTotal) throw Object.assign(new Error('O material passou de 120 MB'), { status: 413 });
  const base = slugify(path.basename(nomeOriginal, ext), 50);
  let nome = `${base}${ext}`; let n = 2;
  while (fss.existsSync(path.join(dir, nome))) nome = `${base}-${n++}${ext}`;
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, nome), buf);
  const feito = /\(done\)|\bdone\b/i.test(nomeOriginal);
  const info = { nome, original: String(nomeOriginal).slice(0, 200), tipo: TIPOS[ext].tipo, mime: TIPOS[ext].mime, tamanho: buf.length, enviadoEm: agoraISO(), possivelRespondido: feito, extraido: false };
  if (ext === '.docx' || ext === '.pptx') {
    try {
      await extrair(path.join(dir, nome), pasta(id));
      info.extraido = true;
    } catch (e) {
      info.erroExtracao = e.message.slice(0, 300);
    }
  } else if (TIPOS[ext].tipo === 'texto') {
    await fs.appendFile(path.join(pasta(id), 'texto.md'), `\n# ${info.original}\n\n${buf.toString('utf8')}\n`, 'utf8');
    info.extraido = true;
  }
  await salvarMeta(id, (m) => { m.arquivos.push(info); });
  return info;
}

function extrair(arquivo, saida) {
  return new Promise((resolve, reject) => {
    const p = spawn(PYTHON, ['-I', path.join(RAIZ, 'scripts', 'extrair.py'), arquivo, saida], { windowsHide: true });
    let err = '';
    const t = setTimeout(() => { p.kill(); reject(new Error('extração demorou demais')); }, 120_000);
    p.stderr.on('data', (d) => { err += d; });
    p.on('error', (e) => { clearTimeout(t); reject(e); });
    p.on('close', (c) => { clearTimeout(t); c === 0 ? resolve() : reject(new Error(err.trim() || 'falha na extração')); });
  });
}

export async function caminhoArquivo(id, nome) {
  if (NUVEM) throw SO_NO_PC();
  const dir = path.join(pasta(id), 'arquivos');
  const alvo = path.resolve(dir, nome);
  if (!dentro(dir, alvo) || !fss.existsSync(alvo)) throw Object.assign(new Error('arquivo não encontrado'), { status: 404 });
  const ext = path.extname(alvo).toLowerCase();
  return { caminho: alvo, mime: TIPOS[ext]?.mime || (ext === '.emf' ? 'image/emf' : 'application/octet-stream') };
}

export async function texto(id) {
  try { return await fs.readFile(path.join(pasta(id), 'texto.md'), 'utf8'); } catch { return ''; }
}

export async function atualizarMeta(id, campos) {
  return salvarMeta(id, (m) => {
    if ('titulo' in campos && String(campos.titulo).trim()) m.titulo = String(campos.titulo).slice(0, 160);
    if ('data' in campos) {
      m.data = /^\d{4}-\d{2}-\d{2}$/.test(campos.data || '') ? campos.data : null;
      m.dataComprovada = !!m.data;
    }
  });
}

export async function removerArquivo(id, nome) {
  const { caminho } = await caminhoArquivo(id, nome);
  await fs.rm(caminho, { force: true });
  return salvarMeta(id, (m) => { m.arquivos = m.arquivos.filter((a) => a.nome !== nome); });
}

export async function excluir(id) {
  const p = pasta(id);
  if (!(await obter(id))) throw Object.assign(new Error('material não encontrado'), { status: 404 });
  await apagarPasta(p);
}

/** Grava o resultado da análise do Claude e liga o material ao curso. */
export async function registrarAnalise(id, analise, extras) {
  const pastaM = pasta(id);
  const rid = novoId('rs');
  await gravarAbs(path.join(pastaM, 'resumos', `${rid}.json`), { versao: 1, id: rid, criadoEm: agoraISO(), ...analise });
  let conjId = null;
  if (analise.exercicios?.length) {
    conjId = novoId('cj');
    await gravarAbs(path.join(pastaM, 'conjuntos', `${conjId}.json`), {
      versao: 1, id: conjId, tipo: 'material', titulo: `Exercícios — ${analise.titulo}`.slice(0, 200),
      nivel: 'B2', exercicios: analise.exercicios, origem: { tipo: 'material', ref: id }, criadoEm: agoraISO(),
    });
  }
  const relacionadas = await relacionarAoCurso(analise.assuntos || []);
  return salvarMeta(id, (m) => {
    m.resumo = analise.resumo;
    m.assuntos = analise.assuntos || [];
    m.analise = { resumoId: rid, em: agoraISO(), erros: (analise.erros || []).length, respostas: (analise.respostasEncontradas || []).length };
    if (conjId) m.conjuntos = [...(m.conjuntos || []), conjId];
    if (extras?.postitId) m.postitId = extras.postitId;
    m.aulasRelacionadas = relacionadas;
  });
}

export async function resumos(id) {
  const dir = path.join(pasta(id), 'resumos');
  const out = [];
  for (const c of await listarChaves(path.relative(path.dirname(MATERIAIS), dir))) {
    if (c.endsWith('.json')) out.push(await lerAbs(path.join(dir, path.basename(c)), null));
  }
  return out.filter(Boolean).sort((a, b) => String(b.criadoEm).localeCompare(String(a.criadoEm)));
}

/** Liga assuntos do material às aulas do catálogo por palavras em comum (título, foco, tags). */
export async function relacionarAoCurso(assuntos) {
  const cat = await curso.catalogo();
  const norm = (s) => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const palavras = new Set(assuntos.flatMap((a) => norm(a).split(/[^a-z0-9]+/)).filter((w) => w.length >= 4));
  if (!palavras.size) return [];
  const pont = cat.aulas.map((a) => {
    const texto = norm([a.titulo, a.foco, ...(a.tags || [])].join(' '));
    let n = 0;
    for (const w of palavras) if (texto.includes(w)) n++;
    return { id: a.id, titulo: a.titulo, n };
  }).filter((x) => x.n >= 1).sort((a, b) => b.n - a.n);
  return pont.slice(0, 6).map(({ id, titulo }) => ({ id, titulo }));
}

/** Mapa aula -> datas comprovadas em que o professor trabalhou o assunto. */
export async function datasDoProfessor() {
  const mapa = {};
  for (const m of await listar()) {
    if (!m.dataComprovada || !m.data) continue;
    for (const a of m.aulasRelacionadas || []) (mapa[a.id] = mapa[a.id] || []).push({ data: m.data, materialId: m.id, titulo: m.titulo });
  }
  return mapa;
}

export function caminhoPasta(id) { return pasta(id); }
