// Cartões de vocabulário com FSRS (ts-fsrs 6.0.1). Só o servidor agenda.
import { fsrs, generatorParameters, createEmptyCard, Rating, State } from 'ts-fsrs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { ler, atualizar, gravar, acrescentarLinha, lerLinhas, listarDados } from '../util/armazenamento.mjs';
import { novoId, slugify, RE_ID } from '../util/seguranca.mjs';
import { chaveCartao, compararResposta } from '../util/texto.mjs';
import { diaDeEstudo, fimDoDiaDeEstudo, somarDias, inicioDaSemana } from '../util/tempo.mjs';
import { validarArquivoCartoes, validarCartoesNovos, CLASSES, NIVEIS, REGISTROS } from './validadores.mjs';
import { DADOS_INICIAIS } from '../config.mjs';
import * as perfil from './perfil.mjs';
import * as diario from './diario.mjs';

export const ARQ = 'cartoes.json';
export const ARQ_REV = 'revisoes.json';
export const FSRS_VERSAO = 'ts-fsrs 6.0.1 (FSRS-6, parâmetros padrão)';
const padrao = () => ({ versao: 1, cartoes: [] });
const padraoRev = () => ({ versao: 1, revisoes: [] });

export const NOTAS = { 1: 'Não lembrei', 2: 'Difícil', 3: 'Lembrei', 4: 'Fácil' };
const ESTADOS = { 0: 'novo', 1: 'aprendendo', 2: 'revisao', 3: 'reaprendendo' };

// ---------- conversão entre o formato salvo (ISO) e o ts-fsrs (Date) ----------
function paraCard(f) {
  return {
    due: new Date(f.due),
    stability: f.stability,
    difficulty: f.difficulty,
    elapsed_days: f.elapsed_days ?? 0,
    scheduled_days: f.scheduled_days ?? 0,
    learning_steps: f.learning_steps ?? 0,
    reps: f.reps ?? 0,
    lapses: f.lapses ?? 0,
    state: f.state ?? State.New,
    last_review: f.last_review ? new Date(f.last_review) : undefined,
  };
}

function deCard(c) {
  return {
    due: c.due.toISOString(),
    stability: c.stability,
    difficulty: c.difficulty,
    scheduled_days: c.scheduled_days,
    learning_steps: c.learning_steps,
    reps: c.reps,
    lapses: c.lapses,
    state: c.state,
    last_review: c.last_review ? new Date(c.last_review).toISOString() : null,
  };
}

export function fsrsVazio(agora = new Date()) {
  return deCard(createEmptyCard(agora));
}

async function agendador() {
  const p = await perfil.obter();
  return fsrs(generatorParameters({
    request_retention: p.preferencias.retencao || 0.9,
    enable_fuzz: true,
    enable_short_term: true,
  }));
}

/** Recuperação estimada (0–1) de um cartão agora. */
export function recuperacao(f, agora = new Date(), sched) {
  if (!f || f.state === State.New || !f.last_review) return null;
  try {
    return (sched || fsrs(generatorParameters())).retrievability(paraCard(f), agora, false);
  } catch {
    return null;
  }
}

// ---------- criação ----------
function limparCampos(k) {
  const s = (v, t = 600) => (v === undefined || v === null ? null : String(v).slice(0, t));
  const l = (v) => (Array.isArray(v) ? v.map((x) => String(x).slice(0, 200)).filter(Boolean).slice(0, 30) : []);
  return {
    palavra: String(k.palavra).trim().slice(0, 120),
    sentido: s(k.sentido, 200),
    significadoPt: String(k.significadoPt).trim().slice(0, 400),
    definicaoEs: s(k.definicaoEs),
    classe: CLASSES.includes(k.classe) ? k.classe : 'expressao',
    genero: ['m', 'f'].includes(k.genero) ? k.genero : null,
    plural: s(k.plural, 120),
    exemplo: String(k.exemplo).trim().slice(0, 600),
    exemploPt: s(k.exemploPt),
    lacuna: k.lacuna && String(k.lacuna).includes('___') ? String(k.lacuna).slice(0, 600) : null,
    respostaLacuna: k.lacuna ? s(k.respostaLacuna, 120) : null,
    sinonimos: l(k.sinonimos), antonimos: l(k.antonimos), colocacoes: l(k.colocacoes),
    registro: REGISTROS.includes(k.registro) ? k.registro : 'neutro',
    variante: s(k.variante, 40) || 'general',
    falsoCognato: !!k.falsoCognato,
    notaFalsoCognato: s(k.notaFalsoCognato),
    errosComuns: l(k.errosComuns),
    nivel: NIVEIS.includes(k.nivel) ? k.nivel : 'B2',
    tags: l(k.tags).map((t) => slugify(t, 40)),
    audio: null,
  };
}

function idPara(palavra, sentido, existentes) {
  let base = 'c-' + slugify(palavra + (sentido ? ' ' + sentido : ''), 50);
  if (!RE_ID.test(base)) base = novoId('c');
  let id = base; let n = 2;
  while (existentes.has(id)) id = `${base}-${n++}`;
  return id;
}

/**
 * Adiciona cartões novos detectando duplicidade por palavra + sentido.
 * Duplicata preserva o progresso do existente (só junta tags e colocações).
 * Retorna { criados: [...], duplicados: [...] }.
 */
export async function adicionar(novos, origem = { tipo: 'manual', ref: null }) {
  validarCartoesNovos(novos);
  const agora = new Date();
  const { resultado } = await atualizar(ARQ, padrao, (d, ctx) => {
    const porChave = new Map(d.cartoes.map((c) => [chaveCartao(c.palavra, c.sentido), c]));
    const ids = new Set(d.cartoes.map((c) => c.id));
    const criados = []; const duplicados = [];
    for (const k of novos) {
      const campos = limparCampos(k);
      const chave = chaveCartao(campos.palavra, campos.sentido);
      const existente = porChave.get(chave);
      if (existente) {
        existente.tags = [...new Set([...existente.tags, ...campos.tags])];
        existente.colocacoes = [...new Set([...existente.colocacoes, ...campos.colocacoes])].slice(0, 30);
        if (origem?.tipo && !(existente.origensExtras || []).some((o) => o.tipo === origem.tipo && o.ref === origem.ref)) {
          existente.origensExtras = [...(existente.origensExtras || []), { tipo: origem.tipo, ref: origem.ref ?? null }].slice(-10);
        }
        duplicados.push(existente);
        continue;
      }
      const id = idPara(campos.palavra, campos.sentido, ids);
      ids.add(id);
      const c = {
        id, ...campos,
        origem: { tipo: origem?.tipo || 'manual', ref: origem?.ref ?? null },
        criadoEm: agora.toISOString(),
        suspenso: false,
        fsrs: fsrsVazio(agora),
        stats: { acertos: 0, erros: 0, ultimaRevisao: null, errosRecentes: [], introduzidoEm: null },
      };
      d.cartoes.push(c);
      porChave.set(chave, c);
      criados.push(c);
    }
    ctx.resultado = { criados, duplicados };
    return d;
  }, validarArquivoCartoes);
  return resultado;
}

/** Importa o banco inicial B2 (uma vez; reimportar não duplica). */
export async function importarBancoInicial() {
  const arq = path.join(DADOS_INICIAIS, 'vocabulario-b2.json');
  let banco;
  try {
    banco = JSON.parse(await fs.readFile(arq, 'utf8'));
  } catch {
    return { criados: [], duplicados: [], ausente: true };
  }
  const r = await adicionar(banco.cartoes || [], { tipo: 'banco-inicial', ref: 'vocabulario-b2' });
  return { criados: r.criados.length, duplicados: r.duplicados.length };
}

export async function listarTodos() {
  return (await ler(ARQ, padrao)).cartoes;
}

export async function obter(id) {
  return (await listarTodos()).find((c) => c.id === id) || null;
}

// ---------- pontuação de dificuldade ("Palavras que preciso reforçar") ----------
function pontuarDificuldade(c, agora, sched, hoje) {
  const f = c.fsrs;
  if (f.state === State.New && !c.stats.erros) return { pontos: 0, motivos: [] };
  const motivos = [];
  let pontos = 0;
  const recentes = (c.stats.errosRecentes || []).filter((d) => d >= somarDias(hoje, -14)).length;
  if (recentes) { pontos += recentes * 3; motivos.push(recentes > 1 ? `${recentes} erros nas últimas duas semanas` : 'erro recente'); }
  if (f.lapses >= 2) { pontos += f.lapses * 2; motivos.push(`esqueceu ${f.lapses} vezes`); }
  const r = recuperacao(f, agora, sched);
  if (r !== null && r < 0.8) { pontos += (1 - r) * 8; motivos.push('baixa recuperação'); }
  if (f.difficulty >= 7) { pontos += 2; motivos.push('difícil para você'); }
  if (c.falsoCognato && c.stats.erros) { pontos += 2; motivos.push('interferência do português'); }
  if (f.state === State.Relearning) { pontos += 2; motivos.push('em reaprendizagem'); }
  return { pontos: Math.round(pontos * 10) / 10, motivos };
}

function categoria(c, agora, fimDia) {
  const f = c.fsrs;
  if (c.suspenso) return 'suspenso';
  if (f.state === State.New) return 'novo';
  const ultimasBoas = (c.stats.ultimasNotas || []).slice(-3);
  const dominada = f.state === State.Review && f.stability >= 21 && f.reps >= 4
    && ultimasBoas.length >= 3 && ultimasBoas.every((n) => n >= 3);
  if (dominada) return 'dominado';
  return 'consolidacao';
}

function misturar(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0) / 4294967296;
}

// ---------- fila do dia ----------
/**
 * Monta a sessão de revisão de hoje, priorizando: reaprendizagem e aprendizagem
 * vencidas, revisões atrasadas (por risco de esquecimento), erros recentes,
 * previstos para hoje, cartões de aulas recentes e, por fim, novos (com limite).
 */
export async function sessaoDeHoje({ extra = false } = {}) {
  const p = await perfil.obter();
  const fuso = p.preferencias.fuso;
  const agora = new Date();
  const hoje = diaDeEstudo(agora, fuso);
  const fimDia = fimDoDiaDeEstudo(agora, fuso);
  const sched = await agendador();
  const cartoes = (await listarTodos()).filter((c) => !c.suspenso);
  const d = await diario.obter();
  const novosHoje = d.dias[hoje]?.novosIntroduzidos || 0;

  const aprendendo = []; const revisao = []; const novos = [];
  for (const c of cartoes) {
    const f = c.fsrs;
    const due = new Date(f.due);
    if (f.state === State.New) { novos.push(c); continue; }
    if (f.state === State.Learning || f.state === State.Relearning) {
      if (due <= fimDia) aprendendo.push(c);
      continue;
    }
    if (due < fimDia) revisao.push(c);
  }
  // risco: menor recuperação primeiro; erros recentes sobem
  const risco = (c) => {
    const r = recuperacao(c.fsrs, agora, sched) ?? 1;
    const erroRecente = (c.stats.errosRecentes || []).some((x) => x >= somarDias(hoje, -7));
    return r - (erroRecente ? 0.3 : 0);
  };
  revisao.sort((a, b) => risco(a) - risco(b));
  aprendendo.sort((a, b) => (a.fsrs.state === State.Relearning ? -1 : 0) - (b.fsrs.state === State.Relearning ? -1 : 0)
    || Date.parse(a.fsrs.due) - Date.parse(b.fsrs.due));

  // limite de novos, reduzido quando há acúmulo
  let limiteNovos = p.preferencias.novosPorDia;
  const pendentes = revisao.length + aprendendo.length;
  if (pendentes > 120) limiteNovos = 0;
  else if (pendentes > 60) limiteNovos = Math.floor(limiteNovos / 2);
  let restantesNovos = Math.max(0, limiteNovos - novosHoje);
  if (extra) restantesNovos = Math.max(restantesNovos, 5);
  // novos: primeiro de aulas recentes, depois falsos cognatos e profissionais, depois banco
  const pesoOrigem = (c) => (c.origem.tipo === 'aula' || c.origem.tipo === 'leitura' || c.origem.tipo === 'erro' || c.origem.tipo === 'manual' ? 0 : 1);
  novos.sort((a, b) => pesoOrigem(a) - pesoOrigem(b)
    || misturar(a.id) - misturar(b.id));
  // intercalação: dentro do banco, a ordem é embaralhada de forma estável (hash do id),
  // para misturar temas, falsos cognatos e conectores em vez de blocos.
  const novosSessao = novos.slice(0, restantesNovos);

  const fila = [...aprendendo, ...revisao, ...novosSessao];
  const segundos = aprendendo.length * 10 + revisao.length * 9 + novosSessao.length * 25;
  const dificeis = fila.filter((c) => pontuarDificuldade(c, agora, sched, hoje).pontos >= 4).length;
  return {
    hoje,
    cartoes: fila.map((c) => ({ ...c, recuperacao: recuperacao(c.fsrs, agora, sched), estadoNome: ESTADOS[c.fsrs.state] })),
    contagem: {
      total: fila.length,
      novos: novosSessao.length,
      aprendendo: aprendendo.length,
      revisao: revisao.length,
      dificeis,
      novosHoje,
      limiteNovos,
      novosDisponiveis: novos.length,
    },
    minutosEstimados: Math.max(1, Math.round(segundos / 60)),
    acumulo: pendentes > 60,
  };
}

/** Resumo para o Início, sem devolver os cartões. */
export async function previsaoHoje() {
  const s = await sessaoDeHoje();
  return { ...s.contagem, minutosEstimados: s.minutosEstimados, acumulo: s.acumulo, hoje: s.hoje };
}

// ---------- histórico de revisões (JSON Lines por mês: revisoes/AAAA-MM.jsonl) ----------
const arqMes = (iso) => `revisoes/${iso.slice(0, 7)}.jsonl`;

/** Todas as revisões (ou só dos meses a partir de `desdeMes` 'AAAA-MM'). */
export async function lerRevisoes(desdeMes = '') {
  const arquivos = (await listarDados('revisoes')).filter((n) => /^\d{4}-\d{2}\.jsonl$/.test(n)).sort();
  const out = [];
  for (const n of arquivos) if (!desdeMes || n.slice(0, 7) >= desdeMes) out.push(...(await lerLinhas(`revisoes/${n}`)));
  return out;
}

/** Converte o revisoes.json antigo (arquivo único) para os arquivos mensais, uma vez. */
export async function migrarRevisoes() {
  const antigo = await ler(ARQ_REV, null);
  if (!antigo?.revisoes?.length) return 0;
  const existentes = new Set((await lerRevisoes()).map((r) => r.id));
  let n = 0;
  for (const r of antigo.revisoes) {
    if (existentes.has(r.id)) continue;
    await acrescentarLinha(arqMes(r.em), r);
    n++;
  }
  await gravar(ARQ_REV, { versao: 1, revisoes: [], migradoEm: new Date().toISOString(), migradas: antigo.revisoes.length });
  return n;
}

// ---------- revisão ----------
/**
 * Registra uma resposta. Idempotente pelo `idRevisao` (a interface reaproveita o mesmo id
 * ao reenviar): a checagem é feita dentro da trava do arquivo de cartões, guardando os
 * últimos ids no próprio cartão. `repsAntes` (quantas repetições o cartão tinha quando a
 * sessão o mostrou) impede revisar de novo um cartão já revisado em outro aparelho.
 */
export async function revisar({ cartaoId, nota, modo = 'reconhecimento', tempoMs = 0, idRevisao, resposta = null, repsAntes = null }) {
  if (![1, 2, 3, 4].includes(Number(nota))) throw Object.assign(new Error('nota inválida'), { status: 400 });
  if (typeof idRevisao !== 'string' || !/^[a-z0-9-]{8,80}$/.test(idRevisao)) throw Object.assign(new Error('idRevisao inválido'), { status: 400 });
  const rating = [null, Rating.Again, Rating.Hard, Rating.Good, Rating.Easy][Number(nota)];
  const p = await perfil.obter();
  const fuso = p.preferencias.fuso;
  const agora = new Date();
  const hoje = diaDeEstudo(agora, fuso);
  const sched = await agendador();

  let antes; let depois; let eraNovo = false; let cartaoFinal; let situacao = 'nova';
  await atualizar(ARQ, padrao, (d) => {
    const c = d.cartoes.find((x) => x.id === cartaoId);
    if (!c) throw Object.assign(new Error('cartão não encontrado'), { status: 404 });
    c.stats = c.stats || { acertos: 0, erros: 0, errosRecentes: [] };
    cartaoFinal = c;
    if ((c.stats.idsRecentes || []).includes(idRevisao)) { situacao = 'duplicada'; return d; }
    if (Number.isInteger(repsAntes) && repsAntes !== c.fsrs.reps) { situacao = 'desatualizada'; return d; }
    antes = { ...c.fsrs };
    eraNovo = c.fsrs.state === State.New;
    const r = sched.next(paraCard(c.fsrs), agora, rating);
    c.fsrs = deCard(r.card);
    depois = c.fsrs;
    if (Number(nota) === 1) {
      c.stats.erros++;
      c.stats.errosRecentes = [...(c.stats.errosRecentes || []), hoje].slice(-10);
    } else c.stats.acertos++;
    c.stats.ultimaRevisao = agora.toISOString();
    c.stats.ultimasNotas = [...(c.stats.ultimasNotas || []), Number(nota)].slice(-6);
    c.stats.idsRecentes = [...(c.stats.idsRecentes || []), idRevisao].slice(-20);
    if (eraNovo) c.stats.introduzidoEm = hoje;
    return d;
  }, validarArquivoCartoes);

  const cartaoResposta = () => ({ ...cartaoFinal, recuperacao: recuperacao(cartaoFinal.fsrs, agora, sched), estadoNome: ESTADOS[cartaoFinal.fsrs.state] });
  if (situacao !== 'nova') {
    return { duplicado: situacao === 'duplicada', desatualizado: situacao === 'desatualizada', cartao: cartaoResposta(), reapresentar: false, xpGanho: 0 };
  }

  const registro = {
    id: idRevisao, cartaoId, nota: Number(nota), modo: String(modo).slice(0, 30),
    em: agora.toISOString(), dia: hoje, tempoMs: Math.max(0, Math.min(600000, Number(tempoMs) || 0)),
    resposta: resposta ? String(resposta).slice(0, 200) : null,
    antes: { state: antes.state, due: antes.due, stability: antes.stability, difficulty: antes.difficulty, reps: antes.reps },
    depois: { state: depois.state, due: depois.due, stability: depois.stability, difficulty: depois.difficulty, scheduled_days: depois.scheduled_days },
  };
  await acrescentarLinha(arqMes(registro.em), registro);
  const xp = await diario.registrar(`cartao:${idRevisao}`, {
    xp: diario.XP.cartao,
    campos: { cartoesRevisados: 1, novosIntroduzidos: eraNovo ? 1 : 0 },
    competencia: 'lexico',
  });
  // reapresenta na mesma sessão se voltou a vencer em até 20 min
  const reapresentar = Date.parse(depois.due) - agora.getTime() <= 20 * 60_000;
  return {
    duplicado: false, cartao: cartaoResposta(),
    revisao: registro, reapresentar, xpGanho: xp.xpGanho, metaAtingidaAgora: xp.metaAtingidaAgora,
  };
}

/** Corrige resposta digitada e sugere a nota (ela confirma ou troca). */
export function corrigirDigitada(cartao, resposta, modo) {
  let aceitas;
  if (modo === 'lacuna') aceitas = [cartao.respostaLacuna || cartao.palavra];
  else if (modo === 'reconhecimento' || modo === 'auditivo') {
    aceitas = String(cartao.significadoPt).split(/[;,/]| ou /).map((x) => x.trim()).filter(Boolean);
    aceitas.push(cartao.significadoPt);
  } else aceitas = [cartao.palavra, ...(cartao.palavra.includes('(') ? [cartao.palavra.replace(/\s*\(.*?\)\s*/g, ' ').trim()] : [])];
  const r = compararResposta(resposta, aceitas);
  const notaSugerida = r === 'certo' ? 3 : r === 'acento' ? 2 : 1;
  return { resultado: r, notaSugerida, esperado: aceitas[0] };
}

// ---------- biblioteca ----------
export async function biblioteca({ filtro = 'todas', busca = '', nivel = '', tag = '', origem = '', limite = 500 } = {}) {
  const p = await perfil.obter();
  const agora = new Date();
  const hoje = diaDeEstudo(agora, p.preferencias.fuso);
  const fimDia = fimDoDiaDeEstudo(agora, p.preferencias.fuso);
  const sched = await agendador();
  const q = busca.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const todos = await listarTodos();
  const enriquecidos = todos.map((c) => {
    const dif = pontuarDificuldade(c, agora, sched, hoje);
    return { ...c, categoria: categoria(c, agora, fimDia), dificuldade: dif, recuperacao: recuperacao(c.fsrs, agora, sched), estadoNome: ESTADOS[c.fsrs.state] };
  });
  const filtros = {
    todas: () => true,
    novas: (c) => c.categoria === 'novo',
    previstas: (c) => !c.suspenso && c.fsrs.state !== State.New && new Date(c.fsrs.due) < fimDia,
    dificeis: (c) => c.dificuldade.pontos >= 4,
    consolidacao: (c) => c.categoria === 'consolidacao',
    dominadas: (c) => c.categoria === 'dominado',
    'falsos-cognatos': (c) => c.falsoCognato,
    expressoes: (c) => ['expressao', 'locucao-verbal', 'colocacao'].includes(c.classe) || c.tags.includes('expressao') || c.tags.includes('idiomatica'),
    profissional: (c) => c.tags.includes('profissional') || c.tags.includes('trabalho'),
    conectores: (c) => c.classe === 'conector' || c.tags.includes('conector'),
    suspensas: (c) => c.suspenso,
  };
  const f = filtros[filtro] || filtros.todas;
  let lista = enriquecidos.filter(f);
  if (filtro !== 'suspensas' && filtro !== 'todas') lista = lista.filter((c) => !c.suspenso);
  if (nivel) lista = lista.filter((c) => c.nivel === nivel);
  if (tag) lista = lista.filter((c) => c.tags.includes(tag));
  if (origem) lista = lista.filter((c) => c.origem.tipo === origem);
  if (q) {
    lista = lista.filter((c) => [c.palavra, c.significadoPt, c.definicaoEs, c.exemplo, ...(c.tags || [])]
      .join(' ').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').includes(q));
  }
  if (filtro === 'dificeis') lista.sort((a, b) => b.dificuldade.pontos - a.dificuldade.pontos);
  else lista.sort((a, b) => a.palavra.localeCompare(b.palavra, 'es'));
  const tags = {};
  for (const c of todos) for (const t of c.tags) tags[t] = (tags[t] || 0) + 1;
  const contagens = {};
  for (const [k, fn] of Object.entries(filtros)) contagens[k] = enriquecidos.filter(fn).filter((c) => k === 'suspensas' || k === 'todas' || !c.suspenso).length;
  return { total: lista.length, cartoes: lista.slice(0, limite), contagens, tags };
}

export async function dificeis(n = 12) {
  const r = await biblioteca({ filtro: 'dificeis' });
  return r.cartoes.slice(0, n);
}

export async function editar(id, campos) {
  const { resultado } = await atualizar(ARQ, padrao, (d, ctx) => {
    const c = d.cartoes.find((x) => x.id === id);
    if (!c) throw Object.assign(new Error('cartão não encontrado'), { status: 404 });
    const base = limparCampos({ ...c, ...campos });
    Object.assign(c, base); // fsrs, stats, origem e id ficam intactos
    if ('suspenso' in campos) c.suspenso = !!campos.suspenso;
    ctx.resultado = c;
    return d;
  }, validarArquivoCartoes);
  return resultado;
}

export async function excluir(id) {
  const { resultado } = await atualizar(ARQ, padrao, (d, ctx) => {
    const i = d.cartoes.findIndex((x) => x.id === id);
    if (i === -1) throw Object.assign(new Error('cartão não encontrado'), { status: 404 });
    ctx.resultado = d.cartoes.splice(i, 1)[0];
    return d;
  }, validarArquivoCartoes);
  return resultado;
}

/** Histórico de revisões de um cartão. */
export async function historicoCartao(id) {
  return (await lerRevisoes()).filter((r) => r.cartaoId === id);
}

// ---------- métricas ----------
export async function metricas() {
  const p = await perfil.obter();
  const fuso = p.preferencias.fuso;
  const agora = new Date();
  const hoje = diaDeEstudo(agora, fuso);
  const fimDia = fimDoDiaDeEstudo(agora, fuso);
  const sched = await agendador();
  const cartoes = await listarTodos();
  const revs = await lerRevisoes();
  const semanaIni = inicioDaSemana(hoje);
  const cats = { novo: 0, consolidacao: 0, dominado: 0, suspenso: 0 };
  let somaR = 0; let nR = 0;
  for (const c of cartoes) {
    cats[categoria(c, agora, fimDia)]++;
    const r = recuperacao(c.fsrs, agora, sched);
    if (r !== null && !c.suspenso) { somaR += r; nR++; }
  }
  const ult30 = revs.filter((r) => r.dia >= somarDias(hoje, -29));
  const acertos30 = ult30.filter((r) => r.nota >= 2).length;
  // carga prevista dos próximos 7 dias
  const carga = [];
  for (let i = 0; i < 7; i++) {
    const dia = somarDias(hoje, i);
    carga.push({ dia, n: 0 });
  }
  for (const c of cartoes) {
    if (c.suspenso || c.fsrs.state === State.New) continue;
    const dia = diaDeEstudo(new Date(c.fsrs.due), fuso);
    const alvo = dia < hoje ? hoje : dia;
    const item = carga.find((x) => x.dia === alvo);
    if (item) item.n++;
  }
  const porDia = {};
  for (const r of revs.filter((x) => x.dia >= somarDias(hoje, -29))) {
    porDia[r.dia] = porDia[r.dia] || { revisoes: 0, acertos: 0 };
    porDia[r.dia].revisoes++;
    if (r.nota >= 2) porDia[r.dia].acertos++;
  }
  return {
    total: cartoes.length,
    estudadas: cartoes.filter((c) => c.fsrs.reps > 0).length,
    novasDaSemana: cartoes.filter((c) => c.stats?.introduzidoEm && c.stats.introduzidoEm >= semanaIni).length,
    revisoesHoje: revs.filter((r) => r.dia === hoje).length,
    revisoesSemana: revs.filter((r) => r.dia >= semanaIni).length,
    revisoesTotal: revs.length,
    categorias: cats,
    recuperacaoMedia: nR ? somaR / nR : null,
    taxaAcerto30: ult30.length ? acertos30 / ult30.length : null,
    revisoes30: ult30.length,
    carga7dias: carga,
    porDia,
    fsrs: { versao: FSRS_VERSAO, retencaoAlvo: p.preferencias.retencao },
  };
}
