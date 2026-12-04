// Plano diário e semanal dinâmico, calculado a partir de evidências reais:
// disponibilidade, revisões pendentes, erros, aulas e o equilíbrio das quatro trilhas.
import { ler, atualizar } from '../util/armazenamento.mjs';
import { diaDeEstudo, diaDaSemana, inicioDaSemana, somarDias } from '../util/tempo.mjs';
import * as perfil from './perfil.mjs';
import * as cartoes from './cartoes.mjs';
import * as curso from './curso.mjs';
import * as erros from './erros.mjs';
import * as diario from './diario.mjs';

export const ARQ = 'plano.json';
const padrao = () => ({ versao: 1, feitos: {}, adiados: {}, historico: [] });

const TRILHAS = {
  leitura: { nome: 'Leitura', trilha: 'entrada com significado' },
  'compreensao-auditiva': { nome: 'Compreensão auditiva', trilha: 'entrada com significado' },
  escrita: { nome: 'Escrita', trilha: 'produção' },
  'interacao-oral': { nome: 'Conversação', trilha: 'produção e fluência' },
};

export async function hoje() {
  const p = await perfil.obter();
  const fuso = p.preferencias.fuso;
  const dia = diaDeEstudo(new Date(), fuso);
  const dow = diaDaSemana(dia);
  const diaDeEstudar = p.disponibilidade.dias.includes(dow);
  const minutos = diaDeEstudar ? p.disponibilidade.minutosPorDia : 0;
  const plano = await ler(ARQ, padrao);
  const feitos = new Set(plano.feitos[dia] || []);
  const adiados = new Set(plano.adiados[dia] || []);
  const prev = await cartoes.previsaoHoje();
  const resumoDia = await diario.resumo();
  const vg = await curso.visaoGeral();
  const frag = (await erros.frageis(4)).filter((e) => ['novo', 'recorrente', 'em-reforco'].includes(e.estado));
  const itens = [];

  // 1. Vocabulário: todo dia, inclusive sem aula
  const revisadosHoje = resumoDia.diaAtual.cartoesRevisados;
  itens.push({
    id: 'vocabulario', tipo: 'vocabulario', competencia: 'lexico',
    titulo: prev.total ? `Revisar vocabulário (${prev.total} cartões)` : 'Vocabulário do dia',
    descricao: prev.total ? `${prev.revisao + prev.aprendendo} revisões e ${prev.novos} palavras novas` : (revisadosHoje ? 'Revisão de hoje concluída.' : 'Nada previsto agora.'),
    minutos: prev.total ? Math.min(p.preferencias.minutosRevisao, Math.max(2, prev.minutosEstimados)) : 0,
    link: '#/revisar/sessao',
    feito: prev.total === 0 && revisadosHoje > 0,
    automatico: true,
  });

  let restante = Math.max(0, minutos - itens[0].minutos);
  if (diaDeEstudar) {
    // 2. Reforço dos pontos frágeis (recuperação ativa)
    if (frag.length) {
      const m = Math.min(10, restante);
      itens.push({
        id: `reforco-${frag[0].assunto}`, tipo: 'reforco', competencia: frag[0].competencia,
        titulo: `Reforçar: ${frag[0].assunto.replace(/-/g, ' ')}`,
        descricao: frag[0].reincidencias ? `Você errou isso ${frag[0].reincidencias + 1} vezes.` : 'Erro recente que vale fixar.',
        minutos: m, link: `#/revisar/erros?assunto=${encodeURIComponent(frag[0].assunto)}`,
      });
      restante -= m;
    }
    // 3. Aula nova
    const prox = vg.proxima;
    if (prox) {
      const m = Math.min(prox.duracaoEstimada || 30, Math.max(15, restante));
      const prog = (await curso.progresso()).aulas[prox.id];
      itens.push({
        id: `aula-${prox.id}`, tipo: 'aula', competencia: (prox.competencias || [])[0] || 'gramatica',
        titulo: prox.titulo, descricao: `${prox.nivel} · aula ${prox.ordem}${prox.estado === 'pronta' || prox.estado === 'em-andamento' ? '' : ' · ainda em preparação'}`,
        minutos: m, link: `#/aula/${prox.id}`, aula: prox.id, pronta: ['pronta', 'em-andamento'].includes(prox.estado),
        feito: prog?.estado === 'feita' && prog?.diaConclusao === dia,
      });
      restante -= m;
    }
    // 4. Trilha menos trabalhada na semana
    if (restante >= 5) {
      const semana = resumoDia.semana;
      const contagem = Object.fromEntries(Object.keys(TRILHAS).map((k) => [k, semana.reduce((s, d) => s + (d.competencias?.[k] || 0), 0)]));
      const alvo = Object.keys(TRILHAS).sort((a, b) => contagem[a] - contagem[b])[0];
      const aulaAlvo = escolherAulaParaTrilha(vg.aulas, alvo) || vg.proxima;
      const ancora = { leitura: 'ler', 'compreensao-auditiva': 'ver', escrita: 'escrever', 'interacao-oral': 'discutir' }[alvo];
      itens.push({
        id: `trilha-${alvo}`, tipo: 'trilha', competencia: alvo,
        titulo: `${TRILHAS[alvo].nome}${aulaAlvo ? `: ${aulaAlvo.titulo}` : ''}`,
        descricao: `A trilha de ${TRILHAS[alvo].trilha} foi a menos trabalhada nesta semana.`,
        minutos: Math.min(15, restante),
        link: aulaAlvo ? `#/aula/${aulaAlvo.id}?parte=${ancora}` : '#/curso',
      });
      restante -= Math.min(15, restante);
    }
    // 5. Revisão cumulativa no último dia de estudo da semana
    const ultimoDiaSemana = [...p.disponibilidade.dias].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).at(-1);
    if (dow === ultimoDiaSemana && vg.concluidas > 0) {
      itens.push({ id: 'cumulativa', tipo: 'cumulativa', competencia: 'gramatica', titulo: 'Revisão cumulativa da semana', descricao: 'Exercícios misturados do que você já estudou.', minutos: 10, link: '#/revisar/cumulativa' });
    }
  }
  for (const it of itens) {
    if (feitos.has(it.id)) it.feito = true;
    it.adiado = adiados.has(it.id);
  }
  const visiveis = itens.filter((i) => !i.adiado);
  return {
    dia, diaDeEstudar, minutosDisponiveis: minutos,
    minutosPlanejados: visiveis.reduce((s, i) => s + (i.feito ? 0 : i.minutos), 0),
    minutosReais: resumoDia.diaAtual.minutos,
    itens: visiveis, adiados: itens.filter((i) => i.adiado),
    concluidos: visiveis.filter((i) => i.feito).length,
  };
}

function escolherAulaParaTrilha(aulas, alvo) {
  const pendentes = aulas.filter((a) => !['feita', 'pulada'].includes(a.estado));
  const modelos = {
    leitura: ['leitura-discussao', 'aula-completa'],
    'compreensao-auditiva': ['video-nativos', 'podcast'],
    escrita: ['escrita'],
    'interacao-oral': ['leitura-discussao', 'video-nativos', 'cultura-sociedade'],
  }[alvo];
  return pendentes.slice(0, 12).find((a) => modelos.includes(a.modelo) && ['pronta', 'em-andamento'].includes(a.estado))
    || aulas.find((a) => a.estado === 'em-andamento')
    || null;
}

export async function marcar(itemId, { feito = null, adiar = null } = {}) {
  const fuso = await perfil.fuso();
  const dia = diaDeEstudo(new Date(), fuso);
  const id = String(itemId).slice(0, 120);
  await atualizar(ARQ, padrao, (d) => {
    const f = new Set(d.feitos[dia] || []);
    const a = new Set(d.adiados[dia] || []);
    if (feito === true) f.add(id); else if (feito === false) f.delete(id);
    if (adiar === true) a.add(id); else if (adiar === false) a.delete(id);
    d.feitos[dia] = [...f];
    d.adiados[dia] = [...a];
    d.historico.push({ dia, item: id, feito, adiar, em: new Date().toISOString() });
    if (d.historico.length > 2000) d.historico = d.historico.slice(-2000);
  });
}

export async function semana() {
  const p = await perfil.obter();
  const fuso = p.preferencias.fuso;
  const hojeDia = diaDeEstudo(new Date(), fuso);
  const ini = inicioDaSemana(hojeDia);
  const hist = await diario.historico(14);
  const plano = await ler(ARQ, padrao);
  const dias = [];
  for (let i = 0; i < 7; i++) {
    const dia = somarDias(ini, i);
    const reg = hist.find((h) => h.dia === dia) || {};
    const estudar = p.disponibilidade.dias.includes(diaDaSemana(dia));
    dias.push({
      dia, estudar, planejado: estudar ? p.disponibilidade.minutosPorDia : Math.min(10, p.preferencias.minutosRevisao),
      real: reg.minutos || 0, xp: reg.xp || 0, cartoes: reg.cartoesRevisados || 0,
      aulas: reg.aulasConcluidas || [], feitos: (plano.feitos[dia] || []).length, passado: dia < hojeDia, hoje: dia === hojeDia,
    });
  }
  const vg = await curso.visaoGeral();
  const minSemana = p.disponibilidade.dias.length * p.disponibilidade.minutosPorDia;
  const restanteNivel = vg.aulas.filter((a) => a.nivel === p.nivelCurricular && !['feita', 'pulada'].includes(a.estado))
    .reduce((s, a) => s + (a.duracaoEstimada || 30), 0);
  // ~55% do tempo semanal vai para aula nova (o resto: vocabulário, reforço, trilhas)
  const semanasEstimadas = minSemana ? Math.ceil(restanteNivel / (minSemana * 0.55)) : null;
  return {
    inicio: ini, dias, minutosSemana: minSemana,
    realSemana: dias.reduce((s, d) => s + d.real, 0),
    objetivos: p.objetivos, objetivosTexto: p.objetivosTexto,
    projecao: { nivel: p.nivelCurricular, minutosRestantesDeAula: restanteNivel, semanasEstimadas, aviso: 'Estimativa a partir do seu tempo disponível e da duração das aulas do catálogo; as 180–200 horas guiadas por nível são hipótese, não garantia.' },
  };
}
