// Post-its: originais imutáveis + cópias editáveis ("Meus post-its").
import { ler, atualizar } from '../util/armazenamento.mjs';
import { novoId, sanitizarHtml, escaparHtml, textoPuro } from '../util/seguranca.mjs';
import { agoraISO } from '../util/tempo.mjs';
import { CORES_POSTIT, NIVEIS, ErroValidacao } from './validadores.mjs';

export const ARQ_ORIG = 'postits-originais.json';
export const ARQ_MEUS = 'meus-postits.json';
const padraoOrig = () => ({ versao: 1, postits: [] });
const padraoMeus = () => ({ versao: 1, postits: [] });

const s = (v, t) => String(v ?? '').slice(0, t);

/** Registra um original (id fixo evita duplicar a mesma aula). Nunca altera um existente. */
export async function registrarOriginal(p, origem, idFixo) {
  const { resultado } = await atualizar(ARQ_ORIG, padraoOrig, (d, ctx) => {
    if (idFixo) {
      const ja = d.postits.find((x) => x.id === idFixo);
      if (ja) { ctx.resultado = ja; return d; }
    }
    const novo = {
      id: idFixo || novoId('po'),
      titulo: s(p.titulo, 160), regra: s(p.regra, 600), explicacao: s(p.explicacao, 2000),
      exemplos: (p.exemplos || []).map((x) => s(x, 400)).slice(0, 8),
      cuidado: s(p.cuidado, 600),
      palavrasChave: (p.palavrasChave || []).map((x) => s(x, 60)).slice(0, 15),
      assunto: s(p.assunto, 80), nivel: NIVEIS.includes(p.nivel) ? p.nivel : 'B2',
      origem: { tipo: origem?.tipo || 'analise', ref: origem?.ref ?? null },
      criadoEm: agoraISO(),
    };
    d.postits.push(novo);
    ctx.resultado = novo;
    return d;
  });
  return resultado;
}

export async function originais() {
  return (await ler(ARQ_ORIG, padraoOrig)).postits;
}

export async function original(id) {
  return (await originais()).find((p) => p.id === id) || null;
}

export function htmlDoOriginal(p) {
  const partes = [`<p><b>${escaparHtml(p.regra)}</b></p>`];
  if (p.explicacao) partes.push(`<p>${escaparHtml(p.explicacao)}</p>`);
  if (p.exemplos?.length) partes.push(`<ul>${p.exemplos.map((e) => `<li><i>${escaparHtml(e)}</i></li>`).join('')}</ul>`);
  if (p.cuidado) partes.push(`<p><mark>Cuidado:</mark> ${escaparHtml(p.cuidado)}</p>`);
  if (p.palavrasChave?.length) partes.push(`<p>${p.palavrasChave.map((k) => escaparHtml(k)).join(' · ')}</p>`);
  return partes.join('');
}

export async function meus() {
  return (await ler(ARQ_MEUS, padraoMeus)).postits;
}

export async function copiarOriginal(originalId, cor = 'amarelo') {
  const o = await original(originalId);
  if (!o) throw Object.assign(new Error('post-it original não encontrado'), { status: 404 });
  return criar({ originalId, titulo: o.titulo, html: htmlDoOriginal(o), cor, assunto: o.assunto, nivel: o.nivel });
}

export async function criar({ originalId = null, titulo, html, cor = 'amarelo', assunto = '', nivel = 'B2', favorito = false }) {
  if (!String(titulo || '').trim()) throw new ErroValidacao(['titulo: obrigatório']);
  const agora = agoraISO();
  const p = {
    id: novoId('mp'), originalId, titulo: s(titulo, 160).trim(), html: sanitizarHtml(html),
    cor: CORES_POSTIT.includes(cor) ? cor : 'amarelo', favorito: !!favorito,
    assunto: s(assunto, 80), nivel: NIVEIS.includes(nivel) ? nivel : 'B2',
    criadoEm: agora, atualizadoEm: agora,
  };
  await atualizar(ARQ_MEUS, padraoMeus, (d) => { d.postits.unshift(p); });
  return p;
}

export async function editar(id, campos) {
  const { resultado } = await atualizar(ARQ_MEUS, padraoMeus, (d, ctx) => {
    const p = d.postits.find((x) => x.id === id);
    if (!p) throw Object.assign(new Error('post-it não encontrado'), { status: 404 });
    if ('titulo' in campos && String(campos.titulo).trim()) p.titulo = s(campos.titulo, 160).trim();
    if ('html' in campos) p.html = sanitizarHtml(campos.html);
    if ('cor' in campos && CORES_POSTIT.includes(campos.cor)) p.cor = campos.cor;
    if ('favorito' in campos) p.favorito = !!campos.favorito;
    if ('assunto' in campos) p.assunto = s(campos.assunto, 80);
    p.atualizadoEm = agoraISO();
    ctx.resultado = p;
    return d;
  });
  return resultado;
}

export async function restaurar(id) {
  const lista = await meus();
  const p = lista.find((x) => x.id === id);
  if (!p) throw Object.assign(new Error('post-it não encontrado'), { status: 404 });
  if (!p.originalId) throw Object.assign(new Error('este post-it não tem original'), { status: 400 });
  const o = await original(p.originalId);
  if (!o) throw Object.assign(new Error('original não encontrado'), { status: 404 });
  return editar(id, { titulo: o.titulo, html: htmlDoOriginal(o) });
}

export async function excluir(id) {
  const { resultado } = await atualizar(ARQ_MEUS, padraoMeus, (d, ctx) => {
    const i = d.postits.findIndex((x) => x.id === id);
    if (i === -1) throw Object.assign(new Error('post-it não encontrado'), { status: 404 });
    ctx.resultado = d.postits.splice(i, 1)[0];
    return d;
  });
  return resultado;
}

/** Post-it para relembrar no Início: prefere os seus ligados a erros recentes. */
export async function paraRelembrar(assuntosFrageis = [], assuntoProximo = '') {
  const m = await meus();
  const o = await originais();
  const alvo = new Set(assuntosFrageis);
  const meu = m.find((p) => alvo.has(p.assunto)) || m.find((p) => p.favorito) || null;
  if (meu) return { tipo: 'meu', postit: meu };
  const orig = o.find((p) => alvo.has(p.assunto)) || o.find((p) => p.assunto && p.assunto === assuntoProximo) || o.at(-1) || null;
  return orig ? { tipo: 'original', postit: orig } : null;
}

export function resumoTexto(p) {
  return p.html ? textoPuro(p.html) : [p.regra, p.explicacao, ...(p.exemplos || [])].join(' ');
}
