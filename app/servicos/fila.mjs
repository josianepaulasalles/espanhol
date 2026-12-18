// Fila persistente de geração: uma tarefa por vez, manuais antes das automáticas,
// recuperação após reinício, cancelamento seguro, tentativas limitadas.
import { ler, atualizar, gravar, usaBanco } from '../util/armazenamento.mjs';
import { NUVEM } from '../config.mjs';
import { novoId } from '../util/seguranca.mjs';
import { agoraISO, diaDeEstudo } from '../util/tempo.mjs';
import * as claude from './claude.mjs';
import * as perfil from './perfil.mjs';
import * as curso from './curso.mjs';
import { executores, tituloTarefa } from './tarefas.mjs';

export const ARQ_FILA = 'fila.json';
export const ARQ_ATUAL = 'tarefa.json';
export const ARQ_HIST = 'historico-tarefas.json';
const padraoFila = () => ({ versao: 1, tarefas: [], pausadaAuto: false });
const padraoAtual = () => ({ versao: 1, atual: null });
const padraoHist = () => ({ versao: 1, tarefas: [] });

const PRIORIDADE = { manual: 0, auto: 1 };
const MAX_TENTATIVAS = 2;
const ESPERA_RETENTATIVA = 60_000;
const ESPERA_COTA = 30 * 60_000; // cota do plano esgotada: tenta de novo a cada 30 min, sem gastar tentativa

let rodando = null; // { id, controle: AbortController }
let timer = null;
let timerEm = 0;
// Com banco, olhar a fila a cada 2 s deixaria o Neon acordado o dia todo (e gastaria a cota
// grátis). Parada, a fila confere a cada 5 min; pedido feito no PC chama o tick na hora.
const ESPERA_OCIOSA = usaBanco() ? 5 * 60_000 : 2000;
let ultimaManutencao = 0;

export async function enfileirar(tipo, params = {}, { origem = 'manual', chave = null } = {}) {
  if (!executores[tipo]) throw Object.assign(new Error('tipo de tarefa desconhecido'), { status: 400 });
  const { resultado } = await atualizar(ARQ_FILA, padraoFila, (d, ctx) => {
    if (chave) {
      const ja = d.tarefas.find((t) => t.chave === chave && ['pendente', 'executando', 'aguardando-tentativa'].includes(t.estado));
      if (ja) {
        // pedido manual "promove" uma automática que ainda não começou
        if (origem === 'manual' && ja.origem === 'auto' && ja.estado !== 'executando') { ja.origem = 'manual'; ja.prioridade = PRIORIDADE.manual; }
        ctx.resultado = { ...ja, existente: true };
        return d;
      }
    }
    const t = {
      id: novoId('tf'), tipo, params, chave, origem, prioridade: PRIORIDADE[origem] ?? 1,
      estado: 'pendente', criadaEm: agoraISO(), iniciadaEm: null, terminadaEm: null,
      tentativas: 0, maxTentativas: MAX_TENTATIVAS, proximaTentativaEm: null,
      titulo: tituloTarefa(tipo, params), resultado: null, erro: null,
    };
    d.tarefas.push(t);
    ctx.resultado = t;
    return d;
  });
  agendarTick(50);
  return resultado;
}

/** Move "Passar para frente": tarefa pendente vai para o início da fila. */
export async function priorizar(id) {
  await atualizar(ARQ_FILA, padraoFila, (d) => {
    const t = d.tarefas.find((x) => x.id === id);
    if (!t || t.estado === 'executando') return d;
    t.origem = 'manual'; t.prioridade = -1; t.estado = 'pendente'; t.proximaTentativaEm = null;
    d.pausaCotaAte = null; // pedido explícito: tenta já, mesmo depois de cota esgotada
    return d;
  });
  agendarTick(50);
}

export async function cancelar(id) {
  let moverParaHistorico = null;
  await atualizar(ARQ_FILA, padraoFila, (d) => {
    const i = d.tarefas.findIndex((x) => x.id === id);
    if (i === -1) return d;
    const t = d.tarefas[i];
    if (t.estado === 'executando' && rodando?.id === id) {
      rodando.controle.abort(); // o executor finaliza como cancelada
      return d;
    }
    t.estado = 'cancelada'; t.terminadaEm = agoraISO();
    moverParaHistorico = t;
    d.tarefas.splice(i, 1);
    return d;
  });
  if (moverParaHistorico) await arquivar(moverParaHistorico);
}

export async function pausarAutomatico(pausar) {
  await atualizar(ARQ_FILA, padraoFila, (d) => { d.pausadaAuto = !!pausar; });
}

async function arquivar(t) {
  await atualizar(ARQ_HIST, padraoHist, (h) => {
    h.tarefas.unshift(t);
    if (h.tarefas.length > 300) h.tarefas.length = 300;
  });
}

/** Encerra um claude.exe que sobrou de uma execução interrompida (só se for mesmo o claude). */
async function encerrarOrfao(pid) {
  if (!Number.isInteger(pid) || process.platform !== 'win32') return;
  const { execFile } = await import('node:child_process');
  const rodar = (cmd, args) => new Promise((r) => execFile(cmd, args, { windowsHide: true }, (e, out) => r(e ? '' : String(out))));
  const lista = await rodar('tasklist', ['/FI', `PID eq ${pid}`, '/FO', 'CSV', '/NH']);
  if (!/^"claude\.exe"/i.test(lista.trim())) return;
  await rodar('taskkill', ['/PID', String(pid), '/T', '/F']);
  console.log(`[fila] claude.exe órfão (pid ${pid}) encerrado`);
}

/** Ao iniciar o servidor: tarefa que estava executando volta para a fila. */
export async function recuperar() {
  const atual = await ler(ARQ_ATUAL, padraoAtual);
  if (atual.atual?.pid) await encerrarOrfao(atual.atual.pid);
  await atualizar(ARQ_FILA, padraoFila, async (d) => {
    for (const t of d.tarefas) {
      if (t.estado === 'executando') {
        // a geração anterior pode ter terminado antes da queda: confere o resultado
        if (t.tipo === 'preparar-aula' && t.params?.slug && (await curso.aulaPronta(t.params.slug))) {
          t.estado = 'concluida'; t.terminadaEm = agoraISO(); t.resultado = { recuperada: true };
        } else {
          t.estado = t.tentativas >= t.maxTentativas ? 'falhou' : 'aguardando-tentativa';
          t.erro = 'Interrompida pelo reinício do servidor';
          t.proximaTentativaEm = agoraISO();
        }
      }
    }
    return d;
  });
  // arquiva as concluídas/falhas que ficaram na fila
  const d = await ler(ARQ_FILA, padraoFila);
  const finais = d.tarefas.filter((t) => ['concluida', 'falhou', 'cancelada'].includes(t.estado));
  for (const t of finais) await arquivar(t);
  if (finais.length) await atualizar(ARQ_FILA, padraoFila, (x) => { x.tarefas = x.tarefas.filter((t) => !finais.some((f) => f.id === t.id)); });
  if (atual.atual) await gravar(ARQ_ATUAL, padraoAtual());
}

function escolherProxima(tarefas) {
  const agora = Date.now();
  return tarefas
    .filter((t) => t.estado === 'pendente' || (t.estado === 'aguardando-tentativa' && (!t.proximaTentativaEm || Date.parse(t.proximaTentativaEm) <= agora)))
    .sort((a, b) => a.prioridade - b.prioridade || a.criadaEm.localeCompare(b.criadaEm))[0] || null;
}

async function tick() {
  timer = null;
  try {
    if (Date.now() - ultimaManutencao > 30_000) { ultimaManutencao = Date.now(); await manterAulasProntas(); }
    if (rodando) return;
    const d = await ler(ARQ_FILA, padraoFila);
    if (d.pausaCotaAte && Date.parse(d.pausaCotaAte) > Date.now()) return;
    const t = escolherProxima(d.tarefas);
    if (!t) return;
    if (!claude.disponivel()) return; // sem Claude: a fila espera; o resto do app funciona
    await executar(t.id);
  } catch (e) {
    console.error('[fila]', e.message);
  } finally {
    agendarTick(rodando ? 3000 : ESPERA_OCIOSA);
  }
}

// No Vercel não há Claude nem processo que fique de pé: o pedido fica na fila (no banco)
// e o PC faz quando estiver ligado.
export function agendarTick(ms = 2000) {
  if (NUVEM) return;
  if (timer && timerEm <= Date.now() + ms) return;
  if (timer) clearTimeout(timer);
  timerEm = Date.now() + ms;
  timer = setTimeout(tick, ms);
}

async function executar(id) {
  const controle = new AbortController();
  rodando = { id, controle };
  try {
    let tarefa;
    await atualizar(ARQ_FILA, padraoFila, (d) => {
      tarefa = d.tarefas.find((x) => x.id === id);
      if (!tarefa) return d; // cancelada entre a escolha e o início
      tarefa.estado = 'executando';
      tarefa.iniciadaEm = agoraISO();
      tarefa.tentativas++;
      return d;
    });
    if (!tarefa) return;
    await gravar(ARQ_ATUAL, { versao: 1, atual: { id, tipo: tarefa.tipo, titulo: tarefa.titulo, iniciadaEm: tarefa.iniciadaEm, pid: null } });
    // guarda o PID do claude.exe: se o servidor cair, o próximo início encerra o órfão
    claude.ganchos.aoIniciar = (pid) => { gravar(ARQ_ATUAL, { versao: 1, atual: { id, tipo: tarefa.tipo, titulo: tarefa.titulo, iniciadaEm: tarefa.iniciadaEm, pid } }).catch(() => {}); };
    let resultado = null; let erro = null; let estadoFinal = 'concluida'; let cota = false;
    try {
      // cancelamento que chegou antes do executor começar a ouvir o sinal
      if (controle.signal.aborted) throw Object.assign(new Error('Cancelada'), { tipo: 'cancelada' });
      resultado = await executores[tarefa.tipo](tarefa.params, { sinal: controle.signal, tarefa });
      if (controle.signal.aborted) throw Object.assign(new Error('Cancelada'), { tipo: 'cancelada' });
    } catch (e) {
      erro = e.message?.slice(0, 600) || String(e);
      estadoFinal = e.tipo === 'cancelada' ? 'cancelada' : 'falhou';
      cota = e.tipo === 'cota';
      console.error(`[fila] ${tarefa.tipo} falhou:`, erro);
    } finally {
      claude.ganchos.aoIniciar = null;
    }
    let finalizada = null;
    await atualizar(ARQ_FILA, padraoFila, (d) => {
      const i = d.tarefas.findIndex((x) => x.id === id);
      if (i === -1) return d;
      const t = d.tarefas[i];
      t.terminadaEm = agoraISO();
      t.erro = erro;
      t.resultado = resultado;
      if (cota) {
        // cota do plano esgotada: não gasta tentativa; a fila inteira espera e tenta de novo depois
        t.tentativas = Math.max(0, t.tentativas - 1);
        t.estado = 'aguardando-tentativa';
        t.erro = 'Cota do plano do Claude esgotada; nova tentativa automática mais tarde.';
        d.pausaCotaAte = new Date(Date.now() + ESPERA_COTA).toISOString();
        t.proximaTentativaEm = d.pausaCotaAte;
        return d;
      }
      if (estadoFinal === 'falhou' && t.tentativas < t.maxTentativas) {
        t.estado = 'aguardando-tentativa';
        t.proximaTentativaEm = new Date(Date.now() + ESPERA_RETENTATIVA).toISOString();
        return d;
      }
      t.estado = estadoFinal;
      finalizada = t;
      d.tarefas.splice(i, 1);
      return d;
    });
    if (finalizada) await arquivar(finalizada);
    await gravar(ARQ_ATUAL, padraoAtual());
  } finally {
    rodando = null; // nunca deixa a fila travada, mesmo se uma escrita falhar
  }
}

/** Mantém as três próximas aulas prontas, respeitando o limite diário de gerações automáticas. */
async function manterAulasProntas() {
  const p = await perfil.obter();
  if (!p.configurado || !p.preferencias.geracaoAutomatica) return;
  const d = await ler(ARQ_FILA, padraoFila);
  if (d.pausadaAuto) return;
  const hoje = diaDeEstudo(new Date(), p.preferencias.fuso);
  const hist = await ler(ARQ_HIST, padraoHist);
  const autoHoje = [...hist.tarefas, ...d.tarefas]
    .filter((t) => t.origem === 'auto' && t.iniciadaEm && diaDeEstudo(new Date(t.iniciadaEm), p.preferencias.fuso) === hoje).length;
  let restantes = p.preferencias.limiteGeracoesDia - autoHoje - d.tarefas.filter((t) => t.origem === 'auto' && !t.iniciadaEm).length;
  if (restantes <= 0) return;
  // janela de 6 aulas a partir de onde ela está (as em andamento contam, mas já estão prontas;
  // antes a janela de 3 ficava presa nas 3 primeiras e nada novo era preparado)
  for (const a of await curso.proximasAulas(6)) {
    if (restantes <= 0) break;
    if (await curso.aulaPronta(a.id)) continue;
    // não insiste numa aula cuja geração automática já falhou hoje
    const falhouHoje = hist.tarefas.some((t) => t.chave === `aula:${a.id}` && t.estado === 'falhou' && t.terminadaEm && diaDeEstudo(new Date(t.terminadaEm), p.preferencias.fuso) === hoje);
    if (falhouHoje) continue;
    const r = await enfileirar('preparar-aula', { slug: a.id }, { origem: 'auto', chave: `aula:${a.id}` });
    if (!r.existente) restantes--;
  }
}

/** Estado para o polling da interface (/api/tarefa). */
export async function estado() {
  const d = await ler(ARQ_FILA, padraoFila);
  const h = await ler(ARQ_HIST, padraoHist);
  const p = await perfil.obter();
  const atual = d.tarefas.find((t) => t.estado === 'executando') || null;
  const proximas = d.tarefas.filter((t) => t.estado !== 'executando')
    .sort((a, b) => a.prioridade - b.prioridade || a.criadaEm.localeCompare(b.criadaEm));
  const hoje = diaDeEstudo(new Date(), p.preferencias.fuso);
  const autoHoje = [...h.tarefas, ...d.tarefas].filter((t) => t.origem === 'auto' && t.iniciadaEm && diaDeEstudo(new Date(t.iniciadaEm), p.preferencias.fuso) === hoje).length;
  const resumir = (t) => ({
    id: t.id, tipo: t.tipo, titulo: t.titulo, estado: t.estado, origem: t.origem, chave: t.chave,
    criadaEm: t.criadaEm, iniciadaEm: t.iniciadaEm, terminadaEm: t.terminadaEm, tentativas: t.tentativas,
    erro: t.erro, resultado: t.resultado, params: t.params,
  });
  return {
    atual: atual ? resumir(atual) : null,
    proximas: proximas.map(resumir),
    ultimas: h.tarefas.filter((t) => t.estado === 'concluida').slice(0, 8).map(resumir),
    erros: h.tarefas.filter((t) => t.estado === 'falhou').slice(0, 5).map(resumir),
    pausadaAuto: !!d.pausadaAuto,
    pausaCotaAte: d.pausaCotaAte && Date.parse(d.pausaCotaAte) > Date.now() ? d.pausaCotaAte : null,
    automaticoAtivo: p.preferencias.geracaoAutomatica,
    geracoesAutoHoje: autoHoje,
    limiteAutoDia: p.preferencias.limiteGeracoesDia,
    claudeDisponivel: claude.disponivel(), nuvem: NUVEM,
  };
}

/** Mapa chave -> estado, para o curso mostrar "Na fila"/"Preparando". */
export async function mapaAulas() {
  const d = await ler(ARQ_FILA, padraoFila);
  const m = new Map();
  for (const t of d.tarefas) if (t.tipo === 'preparar-aula' && t.params?.slug) m.set(t.params.slug, t.estado);
  return m;
}

export async function obterTarefa(id) {
  const d = await ler(ARQ_FILA, padraoFila);
  const t = d.tarefas.find((x) => x.id === id);
  if (t) return t;
  const h = await ler(ARQ_HIST, padraoHist);
  return h.tarefas.find((x) => x.id === id) || null;
}

export function iniciar() {
  agendarTick(1500);
}
