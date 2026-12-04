// Exercícios: correção local das objetivas, tentativas idempotentes, conjuntos,
// análise pós-conjunto e ligação com o banco de erros.
import path from 'node:path';
import { ler, atualizar, lerAbs } from '../util/armazenamento.mjs';
import { novoId, RE_ID, RE_SLUG } from '../util/seguranca.mjs';
import { compararResposta, normalizar } from '../util/texto.mjs';
import { agoraISO, diaDeEstudo, somarDias } from '../util/tempo.mjs';
import { MATERIAIS } from '../config.mjs';
import { validarExercicios } from './validadores.mjs';
import * as curso from './curso.mjs';
import * as erros from './erros.mjs';
import * as diario from './diario.mjs';
import * as perfil from './perfil.mjs';

export const ARQ_TENT = 'tentativas.json';
const padraoTent = () => ({ versao: 1, tentativas: [] });
const padraoConj = () => ({ versao: 1, conjuntos: [] });
export const ARQ_CONJ = 'conjuntos.json';

// ---------- referências de conjunto ----------
// "aula:<slug>"  | "conj:<id>"  | "mat:<materialId>:<conjId>"
export async function carregarConjunto(ref) {
  const [tipo, a, b] = String(ref).split(':');
  if (tipo === 'aula' && RE_SLUG.test(a || '')) {
    const aula = await curso.obterAula(a);
    if (!aula) return null;
    return { ref, tipo: 'aula', titulo: aula.titulo, nivel: aula.nivel, exercicios: aula.praticar?.exercicios || [], extras: producoesDaAula(aula), aulaSlug: a };
  }
  if (tipo === 'conj' && RE_ID.test(a || '')) {
    const d = await ler(ARQ_CONJ, padraoConj);
    const c = d.conjuntos.find((x) => x.id === a);
    return c ? { ...c, ref } : null;
  }
  if (tipo === 'mat' && RE_ID.test(a || '') && RE_ID.test(b || '')) {
    const c = await lerAbs(path.join(MATERIAIS, a, 'conjuntos', `${b}.json`), null);
    return c ? { ...c, ref, tipo: 'material', materialId: a } : null;
  }
  return null;
}

/**
 * Produções abertas da aula (escrita e discussão) viram exercícios do tipo "aberta",
 * corrigidos pelo Claude. Não entram na pontuação dos 12 exercícios.
 */
function producoesDaAula(aula) {
  const out = [];
  if (aula.escrever) {
    const e = aula.escrever;
    out.push({
      id: 'escrever', tipo: 'aberta', enunciado: 'Tarefa de escrita',
      pergunta: `${e.situacao}\n\n${e.tarefa}${e.palavrasMin ? `\n(${e.palavrasMin}–${e.palavrasMax || e.palavrasMin + 80} palavras, registro ${e.registro || 'adequado'})` : ''}`,
      criterios: e.criterios?.length ? e.criterios : ['cumprimento', 'gramatica', 'vocabulario', 'coesao', 'coerencia', 'registro', 'naturalidade'],
      respostaModelo: e.modelo || '', palavrasMin: e.palavrasMin || 0,
      assunto: `escrita-${e.genero || 'texto'}`.slice(0, 80), competencia: 'escrita', nivel: aula.nivel,
      explicacao: 'Produção escrita corrigida com rubrica.', genero: e.genero || null,
    });
  }
  (aula.discutir?.perguntas || []).forEach((q, i) => {
    out.push({
      id: `discutir-${i + 1}`, tipo: 'aberta', enunciado: 'Discussão (responda por escrito; a gravação fica só com você)',
      pergunta: q, criterios: ['cumprimento', 'argumentacao', 'gramatica', 'vocabulario', 'coerencia'],
      respostaModelo: '', assunto: 'argumentacao', competencia: 'interacao-oral', nivel: aula.nivel,
      explicacao: 'Resposta aberta avaliada por conteúdo, gramática, vocabulário e coerência (sem pronúncia).',
    });
  });
  return out;
}

export function encontrarExercicio(conj, id) {
  return conj.exercicios.find((e) => e.id === id) || (conj.extras || []).find((e) => e.id === id) || null;
}

/** Salva um conjunto gerado (reforço, revisão cumulativa, avaliação). */
export async function salvarConjunto({ tipo, titulo, exercicios, origem = null, explicacao = '', postitId = null, nivel = 'B2', extra = {} }) {
  validarExercicios(exercicios);
  const id = novoId('cj');
  // ids de exercício únicos dentro do conjunto
  const lista = exercicios.map((e, i) => ({ ...e, id: RE_ID.test(e.id) ? e.id : `${id}-e${i + 1}` }));
  const c = { id, tipo, titulo: String(titulo).slice(0, 200), nivel, exercicios: lista, origem, explicacao: String(explicacao || '').slice(0, 4000), postitId, criadoEm: agoraISO(), ...extra };
  await atualizar(ARQ_CONJ, padraoConj, (d) => { d.conjuntos.unshift(c); if (d.conjuntos.length > 400) d.conjuntos.length = 400; });
  return { ...c, ref: `conj:${id}` };
}

export async function listarConjuntos(tipo) {
  const d = await ler(ARQ_CONJ, padraoConj);
  return d.conjuntos.filter((c) => !tipo || c.tipo === tipo).map((c) => ({ ...c, ref: `conj:${c.id}` }));
}

// ---------- correção local ----------
/** Devolve { resultado: certo|parcial|errado|pendente, detalhes, esperado, tipoErro } */
export function corrigir(ex, resposta) {
  const base = { esperado: null, detalhes: null, tipoErro: null };
  switch (ex.tipo) {
    case 'multipla': {
      const ok = Number(resposta) === ex.correta;
      return { ...base, resultado: ok ? 'certo' : 'errado', esperado: ex.opcoes[ex.correta], tipoErro: ok ? null : 'gramatica' };
    }
    case 'selecao': {
      const r = new Set((Array.isArray(resposta) ? resposta : []).map(Number));
      const c = new Set(ex.corretas);
      const certos = [...r].filter((i) => c.has(i)).length;
      const errados = [...r].filter((i) => !c.has(i)).length;
      const resultado = certos === c.size && errados === 0 ? 'certo' : certos > 0 && errados === 0 ? 'parcial' : 'errado';
      return { ...base, resultado, esperado: ex.corretas.map((i) => ex.opcoes[i]).join(' · ') };
    }
    case 'vf': {
      const ok = resposta === ex.correta || String(resposta) === String(ex.correta);
      return { ...base, resultado: ok ? 'certo' : 'errado', esperado: ex.correta ? 'Verdadeiro' : 'Falso' };
    }
    case 'lacuna': {
      const rs = Array.isArray(resposta) ? resposta : [resposta];
      const det = ex.respostas.map((aceitas, i) => compararResposta(rs[i], aceitas));
      const certos = det.filter((x) => x === 'certo').length;
      const acento = det.filter((x) => x === 'acento').length;
      const resultado = certos === det.length ? 'certo' : certos + acento === det.length || certos >= det.length / 2 ? 'parcial' : 'errado';
      return { ...base, resultado, detalhes: det, esperado: ex.respostas.map((a) => a[0]).join(' · '), tipoErro: acento && certos + acento === det.length ? 'acentuacao' : null };
    }
    case 'ordenar': {
      const r = (Array.isArray(resposta) ? resposta : []).map(normalizar);
      const ok = r.length === ex.itens.length && ex.itens.every((it, i) => normalizar(it) === r[i]);
      return { ...base, resultado: ok ? 'certo' : 'errado', esperado: ex.itens.join(' / ') };
    }
    case 'associar': {
      const r = resposta && typeof resposta === 'object' ? resposta : {};
      const det = ex.pares.map(([e, d]) => normalizar(r[e]) === normalizar(d));
      const n = det.filter(Boolean).length;
      return { ...base, resultado: n === det.length ? 'certo' : n >= det.length / 2 ? 'parcial' : 'errado', detalhes: det, esperado: ex.pares.map((p) => `${p[0]} → ${p[1]}`).join(' · ') };
    }
    case 'corrigir-erro':
    case 'conjugacao':
    case 'transformacao':
    case 'traducao': {
      const c = compararResposta(resposta, ex.respostas);
      return {
        ...base,
        resultado: c === 'certo' ? 'certo' : c === 'acento' ? 'parcial' : 'errado',
        esperado: ex.respostas[0],
        tipoErro: c === 'acento' ? 'acentuacao' : null,
        podeAnalisar: c === 'errado' && ['transformacao', 'traducao', 'corrigir-erro'].includes(ex.tipo),
      };
    }
    case 'aberta':
      return { ...base, resultado: 'pendente', esperado: ex.respostaModelo };
    default:
      return { ...base, resultado: 'errado' };
  }
}

function respostaTexto(ex, resposta) {
  if (ex.tipo === 'multipla') return ex.opcoes[Number(resposta)] ?? '';
  if (ex.tipo === 'selecao') return (resposta || []).map((i) => ex.opcoes[i]).join(' · ');
  if (ex.tipo === 'vf') return resposta ? 'Verdadeiro' : 'Falso';
  if (Array.isArray(resposta)) return resposta.join(' · ');
  if (resposta && typeof resposta === 'object') return Object.entries(resposta).map(([a, b]) => `${a} → ${b}`).join(' · ');
  return String(resposta ?? '');
}

/**
 * Registra uma tentativa (idempotente por idTentativa). O exercício é lido do servidor,
 * nunca confiado ao cliente.
 */
export async function responder({ ref, exercicioId, resposta, idTentativa }) {
  if (typeof idTentativa !== 'string' || !/^[a-z0-9-]{8,80}$/.test(idTentativa)) throw Object.assign(new Error('idTentativa inválido'), { status: 400 });
  const conj = await carregarConjunto(ref);
  if (!conj) throw Object.assign(new Error('conjunto não encontrado'), { status: 404 });
  const ex = encontrarExercicio(conj, exercicioId);
  if (!ex) throw Object.assign(new Error('exercício não encontrado'), { status: 404 });

  const ja = (await ler(ARQ_TENT, padraoTent)).tentativas.find((t) => t.id === idTentativa);
  if (ja) return { ...ja, duplicado: true, exercicio: ex };

  const c = corrigir(ex, resposta);
  const fuso = await perfil.fuso();
  const t = {
    id: idTentativa, ref, exercicioId, tipo: ex.tipo, assunto: ex.assunto, competencia: ex.competencia, nivel: ex.nivel,
    resposta: typeof resposta === 'string' ? resposta.slice(0, 6000) : resposta,
    respostaTexto: respostaTexto(ex, resposta).slice(0, 6000),
    resultado: c.resultado, esperado: c.esperado, detalhes: c.detalhes, tipoErro: c.tipoErro,
    podeAnalisar: !!c.podeAnalisar,
    em: agoraISO(), dia: diaDeEstudo(new Date(), fuso), correcao: null,
  };
  const { resultado: dup } = await atualizar(ARQ_TENT, padraoTent, (d, ctx) => {
    if (d.tentativas.some((x) => x.id === idTentativa)) { ctx.resultado = true; return d; }
    d.tentativas.push(t);
    ctx.resultado = false;
    return d;
  });
  let xp = { xpGanho: 0 };
  if (!dup) xp = await aplicarResultado(t, ex);
  return { ...t, exercicio: ex, xpGanho: xp.xpGanho || 0, metaAtingidaAgora: !!xp.metaAtingidaAgora };
}

async function aplicarResultado(t, ex) {
  if (t.resultado === 'pendente') {
    return diario.registrar(null, { campos: { exercicios: 1 }, competencia: ex.competencia });
  }
  if (t.resultado === 'certo') {
    await erros.registrarAcerto(ex.assunto, { tentativaId: t.id });
    return diario.registrar(`tentativa:${t.id}`, { xp: diario.XP.acerto, campos: { acertos: 1, exercicios: 1 }, competencia: ex.competencia });
  }
  await erros.registrarErro({
    assunto: ex.assunto, competencia: ex.competencia, nivel: ex.nivel,
    tipoErro: t.tipoErro || (ex.competencia === 'lexico' ? 'lexico' : ex.competencia === 'leitura' ? 'compreensao' : 'gramatica'),
    resposta: t.respostaTexto, correcao: t.esperado, explicacao: ex.explicacao,
    origem: { tentativaId: t.id, ref: t.ref, exercicioId: ex.id, chave: `tentativa:${t.id}` },
  });
  return diario.registrar(null, { campos: { erros: 1, exercicios: 1 }, competencia: ex.competencia });
}

/** Aplica a correção do Claude a uma tentativa aberta (ou de análise). */
export async function aplicarCorrecao(idTentativa, correcao) {
  const { resultado: t } = await atualizar(ARQ_TENT, padraoTent, (d, ctx) => {
    const x = d.tentativas.find((y) => y.id === idTentativa);
    if (!x) throw Object.assign(new Error('tentativa não encontrada'), { status: 404 });
    ctx.resultado = { ...x, anterior: x.resultado };
    x.correcao = correcao;
    x.resultado = correcao.resultado;
    x.corrigidaEm = agoraISO();
    return d;
  });
  if (t.anterior === correcao.resultado && t.correcao) return t; // já aplicada
  // a correção do Claude substitui o que a correção local registrou para esta tentativa
  // (uma só ocorrência por assunto; nada fica se ele disser que estava certo)
  await erros.desfazerOcorrencias(`tentativa:${t.id}`);
  const conj = await carregarConjunto(t.ref);
  const ex = (conj && encontrarExercicio(conj, t.exercicioId)) || { assunto: t.assunto, competencia: t.competencia, nivel: t.nivel };
  if (correcao.resultado === 'certo') {
    await erros.registrarAcerto(ex.assunto, { tentativaId: t.id });
    await diario.registrar(`tentativa:${t.id}`, { xp: diario.XP.acerto, campos: { acertos: 1 } });
  } else {
    // cada correção relevante vira ocorrência no banco de erros, pelo assunto que o Claude apontou
    const lista = (correcao.correcoes || []).slice(0, 6);
    if (!lista.length) {
      await erros.registrarErro({ assunto: ex.assunto, competencia: ex.competencia, nivel: ex.nivel, tipoErro: 'gramatica', resposta: t.respostaTexto, correcao: correcao.versaoCorrigida || '', explicacao: correcao.comentarioGeral, origem: { tentativaId: t.id, chave: `tentativa:${t.id}` } });
    }
    for (const c of lista) {
      await erros.registrarErro({
        assunto: c.assunto || ex.assunto, competencia: ex.competencia, nivel: ex.nivel,
        tipoErro: c.tipoErro || 'gramatica', resposta: c.trecho, correcao: c.sugestao, explicacao: c.explicacao,
        origem: { tentativaId: t.id, chave: `tentativa:${t.id}` },
      });
    }
    await diario.registrar(null, { campos: { erros: 1 } });
  }
  return t;
}

export async function tentativasDo(ref) {
  return (await ler(ARQ_TENT, padraoTent)).tentativas.filter((t) => t.ref === ref);
}

export async function obterTentativa(id) {
  return (await ler(ARQ_TENT, padraoTent)).tentativas.find((t) => t.id === id) || null;
}

export async function todasTentativas() {
  return (await ler(ARQ_TENT, padraoTent)).tentativas;
}

/**
 * Fecha um conjunto: usa a última tentativa de cada exercício, calcula a pontuação,
 * classifica assuntos (dominados, parciais, frágeis) e, se for aula, conclui com ≥70%.
 */
export async function finalizar(ref) {
  const conj = await carregarConjunto(ref);
  if (!conj) throw Object.assign(new Error('conjunto não encontrado'), { status: 404 });
  const tent = await tentativasDo(ref);
  const ultima = new Map();
  for (const t of tent) ultima.set(t.exercicioId, t);
  const valor = { certo: 1, parcial: 0.5, errado: 0, pendente: null };
  let soma = 0; let n = 0; let pendentes = 0;
  const porAssunto = {};
  for (const ex of conj.exercicios) {
    const t = ultima.get(ex.id);
    if (!t) continue;
    const v = valor[t.resultado];
    if (v === null) { pendentes++; continue; }
    soma += v; n++;
    const a = porAssunto[ex.assunto] || (porAssunto[ex.assunto] = { assunto: ex.assunto, certo: 0, total: 0, tiposErro: {} });
    a.total++; a.certo += v;
    if (t.tipoErro) a.tiposErro[t.tipoErro] = (a.tiposErro[t.tipoErro] || 0) + 1;
  }
  const respondidos = ultima.size;
  const pontuacao = n ? Math.round((soma / n) * 100) : 0;
  const assuntos = Object.values(porAssunto).map((a) => ({
    ...a,
    taxa: a.total ? a.certo / a.total : 0,
    situacao: a.certo === a.total ? 'dominado' : a.certo / a.total >= 0.5 ? 'parcial' : 'fragil',
  }));
  // a mesma rodada de finalização soma XP uma vez só
  const rodada = `${ref}:${respondidos}:${tent.length}`;
  const xp = await diario.registrar(`conjunto:${rodada}`, { xp: respondidos >= Math.min(5, conj.exercicios.length) ? diario.XP.conjunto : 0 });
  let concluiu = false;
  if (conj.tipo === 'aula' && respondidos > 0) {
    await curso.marcar(conj.aulaSlug, { pontuacao });
    const aindaFaltam = conj.exercicios.length - respondidos;
    if (pontuacao >= 70 && aindaFaltam <= Math.floor(conj.exercicios.length * 0.25)) {
      await curso.marcar(conj.aulaSlug, { estado: 'feita' });
      await diario.registrar(`aula-feita:${conj.aulaSlug}`, { aula: conj.aulaSlug });
      concluiu = true;
    }
  }
  let avaliacao = null;
  if (conj.tipo === 'avaliacao' && respondidos > 0) avaliacao = await registrarAvaliacao(conj, ultima, pontuacao);
  const errosDoConjunto = [...ultima.values()].filter((t) => t.resultado === 'errado' || t.resultado === 'parcial')
    .map((t) => ({ ...t, exercicio: conj.exercicios.find((e) => e.id === t.exercicioId) }));
  return {
    ref, pontuacao, respondidos, total: conj.exercicios.length, pendentes,
    assuntos, dominados: assuntos.filter((a) => a.situacao === 'dominado').map((a) => a.assunto),
    parciais: assuntos.filter((a) => a.situacao === 'parcial').map((a) => a.assunto),
    frageis: assuntos.filter((a) => a.situacao === 'fragil').map((a) => a.assunto),
    erros: errosDoConjunto, concluiu, avaliacao,
    xpGanho: (xp.xpGanho || 0) + (avaliacao?.xpGanho || 0), metaAtingidaAgora: xp.metaAtingidaAgora || avaliacao?.metaAtingidaAgora,
    aviso: 'Esta leitura é uma inferência a partir das suas respostas neste conjunto, não um diagnóstico definitivo.',
  };
}

// ---------- avaliações ----------
export const ARQ_AVAL = 'avaliacoes.json';
const padraoAval = () => ({ versao: 1, avaliacoes: [] });

async function registrarAvaliacao(conj, ultima, pontuacao) {
  const porCompetencia = {};
  for (const ex of conj.exercicios) {
    const t = ultima.get(ex.id);
    if (!t || t.resultado === 'pendente') continue;
    const c = porCompetencia[ex.competencia] || (porCompetencia[ex.competencia] = { total: 0, certo: 0 });
    c.total++;
    c.certo += t.resultado === 'certo' ? 1 : t.resultado === 'parcial' ? 0.5 : 0;
  }
  await atualizar(ARQ_AVAL, padraoAval, (d) => {
    const item = {
      id: conj.id, moduloId: conj.moduloId || conj.origem?.ref || null, titulo: conj.titulo, nivel: conj.nivel,
      pontuacao, porCompetencia, respondidos: ultima.size, total: conj.exercicios.length, em: agoraISO(),
      aviso: 'Avaliação interna da plataforma; não é certificação oficial.',
    };
    const i = d.avaliacoes.findIndex((a) => a.id === conj.id);
    if (i === -1) d.avaliacoes.unshift(item); else d.avaliacoes[i] = { ...d.avaliacoes[i], ...item };
  });
  const xp = await diario.registrar(`avaliacao:${conj.id}`, { xp: ultima.size >= conj.exercicios.length * 0.75 ? diario.XP.avaliacaoModulo : 0 });
  return { pontuacao, porCompetencia, xpGanho: xp.xpGanho, metaAtingidaAgora: xp.metaAtingidaAgora };
}

export async function avaliacoes() {
  return (await ler(ARQ_AVAL, padraoAval)).avaliacoes;
}

// ---------- revisão cumulativa (local, sem Claude) ----------
/**
 * Monta um conjunto intercalado com exercícios já vistos, priorizando assuntos frágeis
 * e evitando os acertados nos últimos 2 dias.
 */
export async function montarRevisaoCumulativa(n = 12) {
  const prog = await curso.progresso();
  const tent = await todasTentativas();
  const frageis = new Set((await erros.frageis(10)).map((e) => e.assunto));
  const fuso = await perfil.fuso();
  const hoje = diaDeEstudo(new Date(), fuso);
  const limite = somarDias(hoje, -2);
  const recentesCertos = new Set(tent.filter((t) => t.resultado === 'certo' && t.dia >= limite).map((t) => `${t.ref}|${t.exercicioId}`));
  const fontes = [];
  for (const [slug, p] of Object.entries(prog.aulas)) {
    if (!['feita', 'em-andamento', 'pulada'].includes(p.estado)) continue;
    const a = await curso.obterAula(slug);
    for (const ex of a?.praticar?.exercicios || []) {
      if (ex.tipo === 'aberta') continue;
      fontes.push({ ex, ref: `aula:${slug}` });
    }
  }
  for (const c of await listarConjuntos('reforco')) {
    for (const ex of c.exercicios) if (ex.tipo !== 'aberta') fontes.push({ ex, ref: c.ref });
  }
  if (!fontes.length) return null;
  const pontuar = (f) => (frageis.has(f.ex.assunto) ? 0 : 1) + (recentesCertos.has(`${f.ref}|${f.ex.id}`) ? 2 : 0) + Math.random() * 0.9;
  fontes.sort((a, b) => pontuar(a) - pontuar(b));
  // intercalação: no máximo 3 exercícios por assunto
  const porAssunto = {};
  const escolhidos = [];
  for (const f of fontes) {
    if ((porAssunto[f.ex.assunto] || 0) >= 3) continue;
    porAssunto[f.ex.assunto] = (porAssunto[f.ex.assunto] || 0) + 1;
    escolhidos.push(f);
    if (escolhidos.length >= n) break;
  }
  // embaralha para intercalar
  for (let i = escolhidos.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [escolhidos[i], escolhidos[j]] = [escolhidos[j], escolhidos[i]]; }
  return salvarConjunto({
    tipo: 'revisao-cumulativa',
    titulo: `Revisão cumulativa — ${hoje.split('-').reverse().join('/')}`,
    exercicios: escolhidos.map((f, i) => ({ ...f.ex, id: `rc${Date.now().toString(36)}-${i + 1}`, origemRef: f.ref })),
    origem: { tipo: 'revisao-cumulativa' },
    explicacao: 'Exercícios já vistos, misturados, com prioridade para os assuntos em que você mais errou.',
  });
}

/** Estatísticas para "Minha evolução". */
export async function estatisticas() {
  const tent = await todasTentativas();
  const porCompetencia = {};
  const porAssunto = {};
  const porDia = {};
  for (const t of tent) {
    if (t.resultado === 'pendente') continue;
    const v = t.resultado === 'certo' ? 1 : t.resultado === 'parcial' ? 0.5 : 0;
    const c = porCompetencia[t.competencia] || (porCompetencia[t.competencia] = { total: 0, certo: 0 });
    c.total++; c.certo += v;
    const a = porAssunto[t.assunto] || (porAssunto[t.assunto] = { total: 0, certo: 0 });
    a.total++; a.certo += v;
    const d = porDia[t.dia] || (porDia[t.dia] = { total: 0, certo: 0 });
    d.total++; d.certo += v;
  }
  return { total: tent.length, porCompetencia, porAssunto, porDia };
}
