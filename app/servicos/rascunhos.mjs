// Rascunhos com salvamento automático (escrita, respostas abertas).
import { ler, atualizar } from '../util/armazenamento.mjs';
import { agoraISO } from '../util/tempo.mjs';

export const ARQ = 'rascunhos.json';
const padrao = () => ({ versao: 1, rascunhos: {} });
const RE_CHAVE = /^[a-z0-9:._-]{3,160}$/i;

export async function obter(chave) {
  if (!RE_CHAVE.test(chave)) throw Object.assign(new Error('chave inválida'), { status: 400 });
  return (await ler(ARQ, padrao)).rascunhos[chave] || null;
}

export async function salvar(chave, texto) {
  if (!RE_CHAVE.test(chave)) throw Object.assign(new Error('chave inválida'), { status: 400 });
  const t = String(texto ?? '').slice(0, 30000);
  const { resultado } = await atualizar(ARQ, padrao, (d, ctx) => {
    d.rascunhos[chave] = { texto: t, atualizadoEm: agoraISO() };
    ctx.resultado = d.rascunhos[chave];
  });
  return resultado;
}

export async function apagar(chave) {
  if (!RE_CHAVE.test(chave)) throw Object.assign(new Error('chave inválida'), { status: 400 });
  await atualizar(ARQ, padrao, (d) => { delete d.rascunhos[chave]; });
}
