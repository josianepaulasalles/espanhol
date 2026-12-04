// Banco de erros por assunto. Estados: novo, recorrente, em-reforco, melhorando, consolidado.
// O histórico é preservado; um acerto isolado não consolida nada.
import { ler, atualizar } from '../util/armazenamento.mjs';
import { novoId } from '../util/seguranca.mjs';
import { agoraISO, diaDeEstudo, diferencaDias } from '../util/tempo.mjs';
import * as perfil from './perfil.mjs';

export const ARQ = 'erros.json';
const padrao = () => ({ versao: 1, erros: [] });
const s = (v, t = 600) => String(v ?? '').slice(0, t);

function mudarEstado(e, novo) {
  if (e.estado === novo) return;
  e.estado = novo;
  e.historicoEstados = [...(e.historicoEstados || []), { estado: novo, em: agoraISO() }].slice(-30);
}

export async function registrarErro({ assunto, competencia = 'gramatica', nivel = 'B2', tipoErro = 'gramatica', resposta = '', correcao = '', explicacao = '', origem = null }) {
  if (!assunto) return null;
  const fuso = await perfil.fuso();
  const hoje = diaDeEstudo(new Date(), fuso);
  const { resultado } = await atualizar(ARQ, padrao, (d, ctx) => {
    let e = d.erros.find((x) => x.assunto === assunto);
    if (!e) {
      e = {
        id: novoId('er'), assunto: s(assunto, 80), competencia, nivel,
        tiposErro: {}, ocorrencias: [], reincidencias: 0,
        primeiraOcorrencia: agoraISO(), ultimaOcorrencia: null,
        acertosDesdeUltimoErro: 0, acertosTotal: 0, estado: 'novo', historicoEstados: [{ estado: 'novo', em: agoraISO() }],
        evidenciasMelhora: [],
      };
      d.erros.push(e);
    } else {
      e.reincidencias++;
    }
    e.tiposErro[tipoErro] = (e.tiposErro[tipoErro] || 0) + 1;
    e.ocorrencias.push({ em: agoraISO(), dia: hoje, resposta: s(resposta, 400), correcao: s(correcao, 400), explicacao: s(explicacao, 1200), tipoErro, origem });
    if (e.ocorrencias.length > 30) e.ocorrencias = e.ocorrencias.slice(-30);
    e.ultimaOcorrencia = agoraISO();
    e.ultimoDiaErro = hoje;
    e.acertosDesdeUltimoErro = 0;
    if (e.reincidencias >= 1) mudarEstado(e, e.estado === 'em-reforco' ? 'em-reforco' : 'recorrente');
    ctx.resultado = e;
    return d;
  });
  return resultado;
}

export async function registrarAcerto(assunto, origem = null) {
  if (!assunto) return null;
  const fuso = await perfil.fuso();
  const hoje = diaDeEstudo(new Date(), fuso);
  const { resultado } = await atualizar(ARQ, padrao, (d, ctx) => {
    const e = d.erros.find((x) => x.assunto === assunto);
    if (!e) { ctx.resultado = null; return d; }
    e.acertosDesdeUltimoErro++;
    e.acertosTotal = (e.acertosTotal || 0) + 1;
    const dias = e.ultimoDiaErro ? diferencaDias(e.ultimoDiaErro, hoje) : 99;
    if (e.acertosDesdeUltimoErro >= 2) e.evidenciasMelhora = [...(e.evidenciasMelhora || []), { em: agoraISO(), acertosSeguidos: e.acertosDesdeUltimoErro, origem }].slice(-10);
    if (e.acertosDesdeUltimoErro >= 4 && dias >= 5) mudarEstado(e, 'consolidado');
    else if (e.acertosDesdeUltimoErro >= 2 && ['novo', 'recorrente', 'em-reforco'].includes(e.estado)) mudarEstado(e, 'melhorando');
    ctx.resultado = e;
    return d;
  });
  return resultado;
}

export async function marcarReforco(assuntos) {
  await atualizar(ARQ, padrao, (d) => {
    for (const e of d.erros) if (assuntos.includes(e.assunto) && e.estado !== 'consolidado') mudarEstado(e, 'em-reforco');
  });
}

export async function listar() {
  return (await ler(ARQ, padrao)).erros;
}

/** Assuntos que pedem atenção, mais urgentes primeiro. */
export async function frageis(n = 6) {
  const lista = (await listar()).filter((e) => e.estado !== 'consolidado');
  const peso = { recorrente: 3, 'em-reforco': 2.5, novo: 2, melhorando: 1 };
  return lista
    .map((e) => ({ ...e, urgencia: (peso[e.estado] || 1) * (1 + e.reincidencias) - e.acertosDesdeUltimoErro * 0.5 }))
    .sort((a, b) => b.urgencia - a.urgencia || String(b.ultimaOcorrencia).localeCompare(String(a.ultimaOcorrencia)))
    .slice(0, n);
}

export async function resumo() {
  const lista = await listar();
  const porEstado = { novo: 0, recorrente: 0, 'em-reforco': 0, melhorando: 0, consolidado: 0 };
  const porTipo = {};
  for (const e of lista) {
    porEstado[e.estado] = (porEstado[e.estado] || 0) + 1;
    for (const [t, n] of Object.entries(e.tiposErro || {})) porTipo[t] = (porTipo[t] || 0) + n;
  }
  return { total: lista.length, porEstado, porTipo };
}
