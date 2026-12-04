// Persistência atômica em JSON: escreve .tmp, valida, renomeia.
// Escritas no mesmo arquivo são serializadas por uma fila em memória.
import fs from 'node:fs/promises';
import fss from 'node:fs';
import path from 'node:path';
import { DADOS, BACKUPS } from '../config.mjs';

const filas = new Map(); // caminho -> Promise da última operação
const cache = new Map(); // caminho -> { mtimeMs, dados }

export function caminhoDados(nome) {
  const alvo = path.resolve(DADOS, nome);
  if (!dentro(DADOS, alvo)) throw new Error('Caminho fora de dados/');
  return alvo;
}

export function dentro(base, alvo) {
  const rel = path.relative(path.resolve(base), path.resolve(alvo));
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

function clonar(v) {
  return v === undefined ? v : structuredClone(v);
}

async function lerArquivo(caminho, padrao) {
  try {
    const st = await fs.stat(caminho);
    const c = cache.get(caminho);
    if (c && c.mtimeMs === st.mtimeMs && c.tamanho === st.size) return clonar(c.dados);
    const texto = await fs.readFile(caminho, 'utf8');
    const dados = JSON.parse(texto.replace(/^﻿/, ''));
    cache.set(caminho, { mtimeMs: st.mtimeMs, tamanho: st.size, dados });
    return clonar(dados);
  } catch (e) {
    if (e.code === 'ENOENT') return clonar(typeof padrao === 'function' ? padrao() : padrao);
    if (e instanceof SyntaxError) {
      // Arquivo corrompido: guarda a cópia ruim à parte e restaura o último .bak bom
      // no lugar (assim a próxima escrita não sobrescreve o .bak com o arquivo ruim).
      const bak = caminho + '.bak';
      let dados;
      try {
        dados = JSON.parse(await fs.readFile(bak, 'utf8'));
      } catch {
        throw new Error(`Arquivo de dados corrompido: ${path.basename(caminho)}`);
      }
      const carimbo = new Date().toISOString().replace(/[:.]/g, '-');
      try { await fs.rename(caminho, `${caminho}.corrompido-${carimbo}`); } catch { /* segue */ }
      try { await fs.copyFile(bak, caminho); } catch { /* segue com o .bak em memória */ }
      cache.delete(caminho);
      console.error(`[dados] ${path.basename(caminho)} corrompido; restaurado do .bak (cópia ruim guardada)`);
      return clonar(dados);
    }
    throw e;
  }
}

async function escreverAtomico(caminho, dados) {
  await fs.mkdir(path.dirname(caminho), { recursive: true });
  const texto = JSON.stringify(dados, null, 2) + '\n';
  JSON.parse(texto); // validação de sintaxe antes de trocar
  const tmp = `${caminho}.${process.pid}.${Date.now()}.tmp`;
  const fh = await fs.open(tmp, 'w');
  try {
    await fh.writeFile(texto, 'utf8');
    await fh.sync();
  } finally {
    await fh.close();
  }
  // mantém a versão anterior como .bak (recuperação de corrupção)
  try { await fs.copyFile(caminho, caminho + '.bak'); } catch { /* primeiro save */ }
  await renomearComRetentativa(tmp, caminho);
  const st = await fs.stat(caminho);
  cache.set(caminho, { mtimeMs: st.mtimeMs, tamanho: st.size, dados: clonar(dados) });
}

// No Windows, antivírus/indexador podem segurar o arquivo por instantes.
async function renomearComRetentativa(de, para) {
  for (let i = 0; ; i++) {
    try {
      await fs.rename(de, para);
      return;
    } catch (e) {
      if (i >= 8 || !['EPERM', 'EBUSY', 'EACCES'].includes(e.code)) {
        await fs.rm(de, { force: true });
        throw e;
      }
      await new Promise((r) => setTimeout(r, 40 * (i + 1)));
    }
  }
}

function enfileirar(caminho, fn) {
  const anterior = filas.get(caminho) || Promise.resolve();
  const proxima = anterior.catch(() => {}).then(fn);
  filas.set(caminho, proxima);
  proxima.finally(() => { if (filas.get(caminho) === proxima) filas.delete(caminho); }).catch(() => {});
  return proxima;
}

/** Lê um arquivo de dados/ (nome relativo). */
export function ler(nome, padrao = null) {
  const caminho = caminhoDados(nome);
  // Espera escritas pendentes para não ler estado velho.
  const pend = filas.get(caminho);
  return (pend ? pend.catch(() => {}) : Promise.resolve()).then(() => lerArquivo(caminho, padrao));
}

/** Grava com validação opcional (função que lança erro se inválido). */
export function gravar(nome, dados, validar) {
  const caminho = caminhoDados(nome);
  return enfileirar(caminho, async () => {
    if (validar) validar(dados);
    await escreverAtomico(caminho, dados);
    return clonar(dados);
  });
}

/**
 * Leitura-modificação-escrita serializada. `fn` recebe uma cópia e devolve
 * o novo estado (ou muta e devolve undefined). Retorna { dados, resultado }.
 */
export function atualizar(nome, padrao, fn, validar) {
  const caminho = caminhoDados(nome);
  return enfileirar(caminho, async () => {
    const atual = await lerArquivo(caminho, padrao);
    let resultado;
    const ctx = { resultado: undefined };
    const novo = (await fn(atual, ctx)) ?? atual;
    resultado = ctx.resultado;
    if (validar) validar(novo);
    await escreverAtomico(caminho, novo);
    return { dados: clonar(novo), resultado };
  });
}

export async function existe(nome) {
  try { await fs.access(caminhoDados(nome)); return true; } catch { return false; }
}

/** Grava JSON em caminho absoluto dentro de dados/ (materiais). */
export function gravarAbs(caminho, dados, validar) {
  if (!dentro(DADOS, caminho)) throw new Error('Caminho fora de dados/');
  return enfileirar(caminho, async () => {
    if (validar) validar(dados);
    await escreverAtomico(caminho, dados);
    return dados;
  });
}

export function lerAbs(caminho, padrao = null) {
  const pend = filas.get(caminho);
  return (pend ? pend.catch(() => {}) : Promise.resolve()).then(() => lerArquivo(caminho, padrao));
}

/** atualizar() para caminho absoluto dentro de dados/ (materiais), serializado. */
export function atualizarAbs(caminho, padrao, fn, validar) {
  if (!dentro(DADOS, caminho)) throw new Error('Caminho fora de dados/');
  return enfileirar(caminho, async () => {
    const atual = await lerArquivo(caminho, padrao);
    if (atual === null || atual === undefined) {
      const e = new Error('não encontrado'); e.status = 404; throw e;
    }
    const ctx = { resultado: undefined };
    const novo = (await fn(atual, ctx)) ?? atual;
    if (validar) validar(novo);
    await escreverAtomico(caminho, novo);
    return { dados: clonar(novo), resultado: ctx.resultado };
  });
}

// ---------- registros só de acréscimo (JSON Lines por mês) ----------
// Usado para o histórico de revisões, que cresce sem parar: cada resposta acrescenta
// uma linha em vez de regravar um arquivo de megabytes.
export function acrescentarLinha(nomeRel, objeto) {
  const caminho = caminhoDados(nomeRel);
  return enfileirar(caminho, async () => {
    await fs.mkdir(path.dirname(caminho), { recursive: true });
    const linha = JSON.stringify(objeto);
    JSON.parse(linha);
    const fh = await fs.open(caminho, 'a');
    try { await fh.appendFile(linha + '\n', 'utf8'); await fh.sync(); } finally { await fh.close(); }
  });
}

/** Lê todas as linhas válidas de um .jsonl (linha quebrada por queda é ignorada). */
export async function lerLinhas(nomeRel) {
  const caminho = caminhoDados(nomeRel);
  const pend = filas.get(caminho);
  if (pend) await pend.catch(() => {});
  let texto;
  try { texto = await fs.readFile(caminho, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return []; throw e; }
  const out = [];
  for (const l of texto.split('\n')) {
    if (!l.trim()) continue;
    try { out.push(JSON.parse(l)); } catch { /* linha incompleta de uma queda */ }
  }
  return out;
}

export async function listarDados(subpasta) {
  try { return await fs.readdir(caminhoDados(subpasta)); } catch { return []; }
}

/** Backup completo de dados/ em backups/AAAA-MM-DD_HHMMSS/ (cópia recursiva). */
export async function backup(rotulo = 'auto') {
  const carimbo = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19);
  const destino = path.join(BACKUPS, `${carimbo}_${rotulo.replace(/[^a-z0-9-]/gi, '')}`);
  await fs.mkdir(destino, { recursive: true });
  if (fss.existsSync(DADOS)) {
    // Os arquivos brutos dos materiais (PDF, áudio…) não entram no backup diário: são
    // grandes e não mudam. Texto extraído, resumos, aulas e todos os JSON entram.
    const brutos = /[\\/]materiais[\\/]mat-[^\\/]+[\\/]arquivos([\\/]|$)/;
    await fs.cp(DADOS, destino, {
      recursive: true,
      filter: (src) => !src.endsWith('.tmp') && !src.endsWith('.bak') && !brutos.test(src),
    });
  }
  await podarBackups(20);
  return destino;
}

async function podarBackups(manter) {
  try {
    const itens = (await fs.readdir(BACKUPS, { withFileTypes: true }))
      .filter((d) => d.isDirectory() && /_auto$/.test(d.name))
      .map((d) => d.name)
      .sort();
    for (const velho of itens.slice(0, Math.max(0, itens.length - manter))) {
      await fs.rm(path.join(BACKUPS, velho), { recursive: true, force: true });
    }
  } catch { /* sem backups ainda */ }
}

/** Backup automático uma vez por dia (chamado ao iniciar e de hora em hora). */
export async function backupDiarioSeNecessario() {
  const marca = path.join(DADOS, '.ultimo-backup');
  const hoje = new Date().toISOString().slice(0, 10);
  let ultimo = '';
  try { ultimo = (await fs.readFile(marca, 'utf8')).trim(); } catch { /* nunca */ }
  if (ultimo === hoje || !fss.existsSync(path.join(DADOS, 'perfil.json'))) return null;
  const destino = await backup('auto');
  await fs.writeFile(marca, hoje);
  return destino;
}

/** Remove .tmp órfãos deixados por uma queda no meio da escrita. */
export async function limparTemporarios(dir = DADOS) {
  let n = 0;
  async function varrer(d) {
    let itens;
    try { itens = await fs.readdir(d, { withFileTypes: true }); } catch { return; }
    for (const it of itens) {
      const p = path.join(d, it.name);
      if (it.isDirectory()) await varrer(p);
      else if (it.name.endsWith('.tmp')) { await fs.rm(p, { force: true }); n++; }
    }
  }
  await varrer(dir);
  return n;
}
