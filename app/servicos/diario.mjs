// Diário: XP idempotente, minutos estudados, dias seguidos. Sem punição por falta.
import { ler, atualizar } from '../util/armazenamento.mjs';
import { diaDeEstudo, somarDias, inicioDaSemana } from '../util/tempo.mjs';
import * as perfil from './perfil.mjs';

export const ARQ = 'diario.json';
export const XP = { acerto: 10, conjunto: 20, cartao: 5, avaliacaoModulo: 50 };

const padrao = () => ({ versao: 1, dias: {}, chavesXP: {} });

function diaVazio() {
  return {
    minutos: 0, xp: 0, cartoesRevisados: 0, novosIntroduzidos: 0,
    acertos: 0, erros: 0, exercicios: 0, aulasConcluidas: [], competencias: {},
    metaAtingidaEm: null,
  };
}

export async function obter() {
  return ler(ARQ, padrao);
}

/**
 * Registra um evento. `chave` garante idempotência (repetir a mesma chave não soma XP).
 * Retorna { xpGanho, totalDia, metaAtingidaAgora, duplicado }.
 */
export async function registrar(chave, { xp = 0, campos = {}, competencia = null, aula = null } = {}) {
  const fuso = await perfil.fuso();
  const p = await perfil.obter();
  const hoje = diaDeEstudo(new Date(), fuso);
  const { resultado } = await atualizar(ARQ, padrao, (d, ctx) => {
    if (chave && d.chavesXP[chave]) {
      ctx.resultado = { xpGanho: 0, totalDia: d.dias[hoje]?.xp || 0, duplicado: true, metaAtingidaAgora: false };
      return d;
    }
    const dia = d.dias[hoje] || (d.dias[hoje] = diaVazio());
    const antes = dia.xp;
    dia.xp += xp;
    for (const [k, v] of Object.entries(campos)) dia[k] = (dia[k] || 0) + v;
    if (competencia) dia.competencias[competencia] = (dia.competencias[competencia] || 0) + 1;
    if (aula && !dia.aulasConcluidas.includes(aula)) dia.aulasConcluidas.push(aula);
    let metaAgora = false;
    if (!dia.metaAtingidaEm && antes < p.preferencias.metaXP && dia.xp >= p.preferencias.metaXP) {
      dia.metaAtingidaEm = new Date().toISOString();
      metaAgora = true;
    }
    if (chave) d.chavesXP[chave] = hoje;
    podarChaves(d, hoje);
    ctx.resultado = { xpGanho: xp, totalDia: dia.xp, duplicado: false, metaAtingidaAgora: metaAgora };
    return d;
  });
  return resultado;
}

// Chaves de XP com mais de 120 dias saem (IDs de eventos antigos não voltam).
function podarChaves(d, hoje) {
  const limite = somarDias(hoje, -120);
  for (const [k, dia] of Object.entries(d.chavesXP)) if (dia < limite) delete d.chavesXP[k];
}

/** Soma minutos de estudo ativo (enviados pela interface, no máximo 2 por pulso). */
export async function somarMinutos(min) {
  const m = Math.max(0, Math.min(2, Number(min) || 0));
  if (!m) return;
  const fuso = await perfil.fuso();
  const hoje = diaDeEstudo(new Date(), fuso);
  await atualizar(ARQ, padrao, (d) => {
    const dia = d.dias[hoje] || (d.dias[hoje] = diaVazio());
    dia.minutos = Math.round((dia.minutos + m) * 10) / 10;
  });
}

export async function resumo() {
  const fuso = await perfil.fuso();
  const p = await perfil.obter();
  const d = await obter();
  const hoje = diaDeEstudo(new Date(), fuso);
  const ativo = (dia) => {
    const x = d.dias[dia];
    return !!x && (x.xp > 0 || x.minutos >= 1 || x.cartoesRevisados > 0);
  };
  // dias seguidos: conta até hoje; se hoje ainda não teve estudo, conta até ontem
  let seq = 0;
  let cursor = ativo(hoje) ? hoje : somarDias(hoje, -1);
  while (ativo(cursor)) { seq++; cursor = somarDias(cursor, -1); }
  let melhor = 0; let atual = 0;
  const dias = Object.keys(d.dias).sort();
  if (dias.length) {
    for (let x = dias[0]; x <= hoje; x = somarDias(x, 1)) {
      if (ativo(x)) { atual++; melhor = Math.max(melhor, atual); } else atual = 0;
    }
  }
  const semanaIni = inicioDaSemana(hoje);
  const semana = [];
  for (let i = 0; i < 7; i++) {
    const dia = somarDias(semanaIni, i);
    semana.push({ dia, ...(d.dias[dia] || diaVazio()) });
  }
  const totalXP = Object.values(d.dias).reduce((s, x) => s + (x.xp || 0), 0);
  return {
    hoje, diaAtual: d.dias[hoje] || diaVazio(), metaXP: p.preferencias.metaXP,
    diasSeguidos: seq, melhorSequencia: melhor, semana, totalXP,
    diasEstudados: dias.filter(ativo).length,
  };
}

export async function historico(nDias = 60) {
  const fuso = await perfil.fuso();
  const d = await obter();
  const hoje = diaDeEstudo(new Date(), fuso);
  const out = [];
  for (let i = nDias - 1; i >= 0; i--) {
    const dia = somarDias(hoje, -i);
    out.push({ dia, ...(d.dias[dia] || diaVazio()) });
  }
  return out;
}
