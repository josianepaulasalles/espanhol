// Catálogo do curso, aulas preparadas e progresso.
import fs from 'node:fs/promises';
import path from 'node:path';
import { CURSO_ARQ, MATERIAIS, AULAS_INICIAIS } from '../config.mjs';
import { ler, atualizar, gravarAbs, lerAbs, existe, listarChaves } from '../util/armazenamento.mjs';
import { RE_SLUG } from '../util/seguranca.mjs';
import { agoraISO, diaDeEstudo } from '../util/tempo.mjs';
import { validarAula, validarCurso } from './validadores.mjs';
import * as postits from './postits.mjs';
import * as perfil from './perfil.mjs';

export const ARQ_PROG = 'progresso.json';
const padraoProg = () => ({ versao: 1, aulas: {} });

let cacheCurso = null;
export async function catalogo() {
  const st = await fs.stat(CURSO_ARQ).catch(() => null);
  if (!st) return { versao: 1, niveis: [], modulos: [], aulas: [], ausente: true };
  if (cacheCurso && cacheCurso.mtime === st.mtimeMs) return cacheCurso.dados;
  const dados = JSON.parse(await fs.readFile(CURSO_ARQ, 'utf8'));
  validarCurso(dados);
  const nivelOrdem = { B2: 0, C1: 1, C2: 2 };
  dados.aulas.sort((a, b) => nivelOrdem[a.nivel] - nivelOrdem[b.nivel] || a.ordem - b.ordem);
  cacheCurso = { mtime: st.mtimeMs, dados };
  return dados;
}

export async function aulaCatalogo(slug) {
  const c = await catalogo();
  return c.aulas.find((a) => a.id === slug) || null;
}

export function pastaAula(slug) {
  if (!RE_SLUG.test(slug)) throw Object.assign(new Error('slug inválido'), { status: 400 });
  return path.join(MATERIAIS, `aula-${slug}`);
}

export async function aulaPronta(slug) {
  pastaAula(slug); // valida o slug
  return existe(`materiais/aula-${slug}/aula.json`);
}

/** Slugs de todas as aulas já preparadas (uma leitura só, para listas). */
export async function aulasProntas() {
  const set = new Set();
  for (const c of await listarChaves('materiais')) {
    const m = /^materiais\/aula-([a-z0-9-]+)\/aula\.json$/.exec(c);
    if (m) set.add(m[1]);
  }
  return set;
}

export async function obterAula(slug) {
  const arq = path.join(pastaAula(slug), 'aula.json');
  const a = await lerAbs(arq, null);
  if (!a) return null;
  try { validarAula(a, slug); } catch (e) { console.error('[aula inválida]', slug, e.message); return null; }
  return a;
}

/** Grava aula validada (usado pela fila e pela semeadura). */
export async function gravarAula(slug, aula, origem = 'claude') {
  const cat = await aulaCatalogo(slug);
  aula.slug = slug;
  aula.id = slug;
  if (cat) { aula.nivel = cat.nivel; aula.titulo = aula.titulo || cat.titulo; }
  aula.versao = 1;
  aula.geradoEm = aula.geradoEm || agoraISO();
  aula.origem = origem;
  validarAula(aula, slug);
  const pasta = pastaAula(slug);
  await gravarAbs(path.join(pasta, 'aula.json'), aula);
  await gravarAbs(path.join(pasta, 'meta.json'), {
    id: `aula-${slug}`, tipo: 'aula', slug, titulo: aula.titulo,
    criadoEm: aula.geradoEm, validadoEm: agoraISO(), origem, versao: 1,
  });
  if (aula.guardar?.postit) {
    await postits.registrarOriginal({ ...aula.guardar.postit, nivel: aula.guardar.postit.nivel || aula.nivel },
      { tipo: 'aula', ref: slug }, `po-aula-${slug}`);
  }
  return aula;
}

/** Copia as aulas iniciais (escritas na construção) para dados/, uma vez. */
export async function semearAulasIniciais() {
  let pastas = [];
  try { pastas = await fs.readdir(AULAS_INICIAIS, { withFileTypes: true }); } catch { return 0; }
  let n = 0;
  for (const p of pastas) {
    if (!p.isDirectory() || !RE_SLUG.test(p.name) || (await aulaPronta(p.name))) continue;
    try {
      const aula = JSON.parse(await fs.readFile(path.join(AULAS_INICIAIS, p.name, 'aula.json'), 'utf8'));
      await gravarAula(p.name, aula, 'construcao');
      n++;
    } catch (e) {
      console.error('[semear] aula inicial inválida', p.name, e.message);
    }
  }
  return n;
}

// ---------- progresso ----------
export async function progresso() {
  return ler(ARQ_PROG, padraoProg);
}

export async function marcar(slug, mudanca) {
  if (!(await aulaCatalogo(slug))) throw Object.assign(new Error('aula não existe no catálogo'), { status: 404 });
  const fuso = await perfil.fuso();
  const { dados } = await atualizar(ARQ_PROG, padraoProg, (d) => {
    const a = d.aulas[slug] || (d.aulas[slug] = { estado: 'em-andamento', historico: [] });
    const agora = agoraISO();
    if (mudanca.estado) {
      a.estado = mudanca.estado;
      a.historico = [...(a.historico || []), { estado: mudanca.estado, em: agora }].slice(-30);
      if (mudanca.estado === 'em-andamento' && !a.iniciadaEm) a.iniciadaEm = agora;
      if (mudanca.estado === 'feita') { a.concluidaEm = agora; a.diaConclusao = diaDeEstudo(new Date(), fuso); }
      if (mudanca.estado === 'pulada') a.dispensadaEm = agora;
    }
    if (typeof mudanca.pontuacao === 'number') {
      a.pontuacao = mudanca.pontuacao;
      a.melhorPontuacao = Math.max(a.melhorPontuacao || 0, mudanca.pontuacao);
    }
    if (mudanca.secaoVista) a.secoesVistas = [...new Set([...(a.secoesVistas || []), mudanca.secaoVista])];
    return d;
  });
  return dados.aulas[slug];
}

/** Estado exibido: A preparar, Na fila, Preparando, Pronta, Em andamento, Feita, Pulada. */
export function estadoExibido(slug, prog, filaInfo, prontas) {
  const p = prog.aulas[slug];
  if (p?.estado === 'feita') return 'feita';
  if (p?.estado === 'pulada') return 'pulada';
  const pronta = prontas.has(slug);
  if (p?.estado === 'em-andamento' && pronta) return 'em-andamento';
  if (pronta) return 'pronta';
  const t = filaInfo?.get(slug);
  if (t === 'executando') return 'preparando';
  if (t) return 'na-fila';
  return 'a-preparar';
}

export async function visaoGeral(filaInfo = new Map()) {
  const cat = await catalogo();
  const prog = await progresso();
  const prontas = await aulasProntas();
  const aulas = cat.aulas.map((a) => ({
    ...a,
    estado: estadoExibido(a.id, prog, filaInfo, prontas),
    pontuacao: prog.aulas[a.id]?.melhorPontuacao ?? null,
    concluidaEm: prog.aulas[a.id]?.concluidaEm ?? null,
  }));
  const porNivel = {};
  for (const n of ['B2', 'C1', 'C2']) {
    const doNivel = aulas.filter((a) => a.nivel === n);
    porNivel[n] = {
      total: doNivel.length,
      feitas: doNivel.filter((a) => a.estado === 'feita').length,
      puladas: doNivel.filter((a) => a.estado === 'pulada').length,
      minutos: doNivel.reduce((s, a) => s + (a.duracaoEstimada || 0), 0),
    };
  }
  const proxima = aulas.find((a) => !['feita', 'pulada'].includes(a.estado)) || null;
  const total = aulas.length;
  const concluidas = aulas.filter((a) => ['feita', 'pulada'].includes(a.estado)).length;
  return { niveis: cat.niveis, modulos: cat.modulos, aulas, porNivel, proxima, total, concluidas };
}

/** Próximas N aulas não concluídas (para manter prontas). */
export async function proximasAulas(n = 3) {
  const cat = await catalogo();
  const prog = await progresso();
  return cat.aulas.filter((a) => !['feita', 'pulada'].includes(prog.aulas[a.id]?.estado)).slice(0, n);
}

/** Aulas recentes (concluídas ou em andamento), mais novas primeiro. */
export async function recentes(n = 5) {
  const prog = await progresso();
  const cat = await catalogo();
  return Object.entries(prog.aulas)
    .map(([id, p]) => ({ id, ...p, cat: cat.aulas.find((a) => a.id === id) }))
    .filter((x) => x.cat)
    .sort((a, b) => String(b.historico?.at(-1)?.em || '').localeCompare(String(a.historico?.at(-1)?.em || '')))
    .slice(0, n);
}

/** Módulo concluído? (todas as aulas feitas ou puladas) */
export async function moduloConcluido(moduloId) {
  const cat = await catalogo();
  const prog = await progresso();
  const doModulo = cat.aulas.filter((a) => a.modulo === moduloId);
  return doModulo.length > 0 && doModulo.every((a) => ['feita', 'pulada'].includes(prog.aulas[a.id]?.estado));
}
