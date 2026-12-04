// Busca global: aulas, cartões, post-its, materiais e erros.
import * as curso from './curso.mjs';
import * as cartoes from './cartoes.mjs';
import * as postits from './postits.mjs';
import * as materiais from './materiais.mjs';
import * as erros from './erros.mjs';

const norm = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

function pont(q, campos) {
  const t = norm(campos.filter(Boolean).join(' '));
  if (!t.includes(q)) return 0;
  const tit = norm(campos[0]);
  return tit === q ? 100 : tit.startsWith(q) ? 60 : tit.includes(q) ? 40 : 10;
}

export async function buscar(termo, limite = 24) {
  const q = norm(termo).trim();
  if (q.length < 2) return [];
  const out = [];
  const cat = await curso.catalogo();
  for (const a of cat.aulas) {
    const p = pont(q, [a.titulo, a.foco, a.descricao, ...(a.tags || [])]);
    if (p) out.push({ tipo: 'aula', titulo: a.titulo, detalhe: `${a.nivel} · aula ${a.ordem}`, link: `#/aula/${a.id}`, p: p + 5 });
  }
  for (const c of await cartoes.listarTodos()) {
    const p = pont(q, [c.palavra, c.significadoPt, c.definicaoEs, c.exemplo, ...(c.tags || [])]);
    if (p) out.push({ tipo: 'cartão', titulo: c.palavra, detalhe: c.significadoPt, link: `#/vocabulario?cartao=${c.id}`, p: p + 8 });
  }
  for (const m of await postits.meus()) {
    const p = pont(q, [m.titulo, postits.resumoTexto(m), m.assunto]);
    if (p) out.push({ tipo: 'post-it', titulo: m.titulo, detalhe: 'Meus post-its', link: `#/postits?id=${m.id}`, p });
  }
  for (const o of await postits.originais()) {
    const p = pont(q, [o.titulo, o.regra, ...(o.exemplos || []), o.assunto]);
    if (p) out.push({ tipo: 'post-it', titulo: o.titulo, detalhe: 'Original', link: `#/postits?original=${o.id}`, p: p - 2 });
  }
  for (const m of await materiais.listar()) {
    const p = pont(q, [m.titulo, m.resumo, ...(m.assuntos || [])]);
    if (p) out.push({ tipo: 'material', titulo: m.titulo, detalhe: m.data ? m.data.split('-').reverse().join('/') : 'Material', link: `#/materiais/${m.id}`, p });
  }
  for (const e of await erros.listar()) {
    const p = pont(q, [e.assunto.replace(/-/g, ' '), ...e.ocorrencias.map((o) => o.correcao)]);
    if (p) out.push({ tipo: 'erro', titulo: e.assunto.replace(/-/g, ' '), detalhe: `Banco de erros · ${e.estado}`, link: `#/revisar/erros?assunto=${encodeURIComponent(e.assunto)}`, p: p - 1 });
  }
  return out.sort((a, b) => b.p - a.p).slice(0, limite).map(({ p, ...r }) => r);
}
