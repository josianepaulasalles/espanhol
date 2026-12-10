// Fila: uma tarefa por vez, manual antes de automática, recuperação, cancelamento, falha isolada.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ambiente } from './ajuda.mjs';

process.env.ESPANHOL_CLAUDE_TESTE = process.execPath; // "existe" → a fila roda os executores (substituídos abaixo)
ambiente('fila');
const perfil = await import('../app/servicos/perfil.mjs');
const tarefas = await import('../app/servicos/tarefas.mjs');
const fila = await import('../app/servicos/fila.mjs');
const arm = await import('../app/util/armazenamento.mjs');
await perfil.concluirConfiguracao({ nome: 'T', preferencias: { geracaoAutomatica: false } });

const ordem = [];
let simultaneas = 0; let maxSimultaneas = 0;
tarefas.executores.explicar = async (p, { sinal }) => {
  simultaneas++; maxSimultaneas = Math.max(maxSimultaneas, simultaneas);
  ordem.push(p.assunto);
  await new Promise((resolve, reject) => {
    const t = setTimeout(resolve, p.demora || 60);
    sinal.addEventListener('abort', () => { clearTimeout(t); reject(Object.assign(new Error('Cancelada'), { tipo: 'cancelada' })); });
  });
  simultaneas--;
  if (p.falhar) throw new Error('falha simulada');
  return { ok: p.assunto };
};

const esperar = async (cond, ms = 25000) => {
  const ini = Date.now();
  while (Date.now() - ini < ms) { if (await cond()) return true; await new Promise((r) => setTimeout(r, 50)); }
  throw new Error('tempo esgotado esperando condição');
};

test('uma tarefa por vez; manuais antes das automáticas', async () => {
  // as três entram juntas na fila antes de ela começar (enfileirar() já dispara o
  // processamento; numa máquina carregada isso corria com o pedido manual)
  const agora = Date.now();
  const tarefa = (assunto, origem, i) => ({ id: `tf-ordem-${i}-teste`, tipo: 'explicar', params: { assunto }, chave: null, origem, prioridade: origem === 'manual' ? 0 : 1, estado: 'pendente', criadaEm: new Date(agora + i).toISOString(), iniciadaEm: null, terminadaEm: null, tentativas: 0, maxTentativas: 2, titulo: assunto, resultado: null, erro: null });
  await arm.atualizar('fila.json', { versao: 1, tarefas: [], pausadaAuto: false }, (d) => {
    d.tarefas.push(tarefa('auto-1', 'auto', 1), tarefa('auto-2', 'auto', 2), tarefa('manual-1', 'manual', 3));
  });
  fila.iniciar();
  await esperar(async () => (await fila.estado()).ultimas.length >= 3);
  assert.equal(maxSimultaneas, 1);
  assert.deepEqual(ordem.slice(0, 3), ['manual-1', 'auto-1', 'auto-2']);
});

test('chave evita duplicar e pedido manual promove a automática', async () => {
  const a = await fila.enfileirar('explicar', { assunto: 'dup', demora: 400 }, { origem: 'auto', chave: 'k1' });
  const b = await fila.enfileirar('explicar', { assunto: 'dup', demora: 400 }, { origem: 'manual', chave: 'k1' });
  assert.equal(b.existente, true);
  assert.equal(a.id, b.id);
  await esperar(async () => (await fila.estado()).ultimas.some((t) => t.id === a.id));
});

test('falha é isolada e tem nova tentativa limitada', async () => {
  const t = await fila.enfileirar('explicar', { assunto: 'falha', falhar: true });
  await esperar(async () => {
    const e = await fila.estado();
    return [e.atual, ...e.proximas].some((x) => x && x.id === t.id && x.estado === 'aguardando-tentativa');
  });
  // força a nova tentativa imediata
  await fila.priorizar(t.id);
  await esperar(async () => (await fila.estado()).erros.some((x) => x.id === t.id));
  const final = await fila.obterTarefa(t.id);
  assert.equal(final.estado, 'falhou');
  assert.equal(final.tentativas, 2);
  const ok = await fila.enfileirar('explicar', { assunto: 'depois-da-falha' });
  await esperar(async () => (await fila.estado()).ultimas.some((x) => x.id === ok.id));
});

test('cancelamento seguro de tarefa em execução', async () => {
  const t = await fila.enfileirar('explicar', { assunto: 'longa', demora: 5000 });
  await esperar(async () => (await fila.estado()).atual?.id === t.id);
  await fila.cancelar(t.id);
  await esperar(async () => (await fila.obterTarefa(t.id))?.estado === 'cancelada', 3000);
});

test('reinício: tarefa que estava executando volta para a fila', async () => {
  await arm.atualizar('fila.json', null, (d) => {
    d.tarefas.push({ id: 'tf-interrompida-1', tipo: 'explicar', params: { assunto: 'interrompida' }, chave: null, origem: 'manual', prioridade: 0, estado: 'executando', criadaEm: new Date().toISOString(), iniciadaEm: new Date().toISOString(), terminadaEm: null, tentativas: 1, maxTentativas: 2, titulo: 'x', resultado: null, erro: null });
  });
  await fila.recuperar();
  const t = await fila.obterTarefa('tf-interrompida-1');
  assert.equal(t.estado, 'aguardando-tentativa');
  assert.match(t.erro, /reinício/);
  await esperar(async () => (await fila.obterTarefa('tf-interrompida-1'))?.estado === 'concluida');
});

test('troca de ID é detectável pelo polling (id atual muda mesmo com estado "executando")', async () => {
  const a = await fila.enfileirar('explicar', { assunto: 'troca-a', demora: 300 });
  const b = await fila.enfileirar('explicar', { assunto: 'troca-b', demora: 300 });
  const vistos = new Set();
  await esperar(async () => { const e = await fila.estado(); if (e.atual) vistos.add(e.atual.id); return vistos.has(a.id) && vistos.has(b.id); });
  assert.ok(vistos.size >= 2);
  setTimeout(() => process.exit(0), 200).unref(); // o timer da fila mantém o processo vivo
});
