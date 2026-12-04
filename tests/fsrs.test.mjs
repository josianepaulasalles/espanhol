// Critérios de aceitação dos flashcards (seção 25 da especificação).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ambiente, cartaoBase, envelhecer } from './ajuda.mjs';

ambiente('fsrs');
const perfil = await import('../app/servicos/perfil.mjs');
const cartoes = await import('../app/servicos/cartoes.mjs');
const arm = await import('../app/util/armazenamento.mjs');
await perfil.concluirConfiguracao({ nome: 'Teste', preferencias: { novosPorDia: 3 } });
let seq = 0;
const idr = () => `rv-teste-${Date.now()}-${seq++}`;

test('banco inicial B2 importa 400 cartões e reimportar não duplica', async () => {
  const r1 = await cartoes.importarBancoInicial();
  assert.equal(r1.criados, 400);
  const r2 = await cartoes.importarBancoInicial();
  assert.equal(r2.criados, 0);
  assert.equal(r2.duplicados, 400);
  assert.equal((await cartoes.listarTodos()).length, 400);
});

test('limite diário de palavras novas é respeitado', async () => {
  const s = await cartoes.sessaoDeHoje();
  assert.equal(s.contagem.novos, 3);
  for (const c of s.cartoes) await cartoes.revisar({ cartaoId: c.id, nota: 3, idRevisao: idr() });
  const s2 = await cartoes.sessaoDeHoje();
  assert.equal(s2.contagem.novos, 0, 'depois de 3 novas, nenhuma nova entra hoje');
  assert.equal(s2.contagem.novosHoje, 3);
});

test('erro manda o cartão para reaprendizagem em intervalo curto', async () => {
  const [c] = (await cartoes.adicionar([cartaoBase('zzprueba-uno')])).criados;
  let r = await cartoes.revisar({ cartaoId: c.id, nota: 3, idRevisao: idr() });
  r = await cartoes.revisar({ cartaoId: c.id, nota: 3, idRevisao: idr() });
  assert.equal(r.cartao.fsrs.state, 2, 'graduou para revisão');
  await envelhecer(arm, c.id, r.cartao.fsrs.scheduled_days);
  r = await cartoes.revisar({ cartaoId: c.id, nota: 1, idRevisao: idr() });
  assert.equal(r.cartao.fsrs.state, 3, 'estado Relearning');
  const minutos = (Date.parse(r.cartao.fsrs.due) - Date.now()) / 60000;
  assert.ok(minutos <= 15, `volta em minutos, não dias (${minutos.toFixed(1)} min)`);
  assert.equal(r.reapresentar, true, 'reaparece na mesma sessão');
  assert.equal(r.cartao.stats.erros, 1);
  assert.equal(r.cartao.fsrs.lapses, 1);
});

test('acertos consistentes aumentam os intervalos; Difícil < Lembrei < Fácil', async () => {
  const [c] = (await cartoes.adicionar([cartaoBase('zzprueba-dos')])).criados;
  await cartoes.revisar({ cartaoId: c.id, nota: 3, idRevisao: idr() });
  let r = await cartoes.revisar({ cartaoId: c.id, nota: 3, idRevisao: idr() });
  const intervalos = [r.cartao.fsrs.scheduled_days];
  for (let i = 0; i < 4; i++) {
    await envelhecer(arm, c.id, r.cartao.fsrs.scheduled_days);
    r = await cartoes.revisar({ cartaoId: c.id, nota: 3, idRevisao: idr() });
    intervalos.push(r.cartao.fsrs.scheduled_days);
  }
  for (let i = 1; i < intervalos.length; i++) assert.ok(intervalos[i] > intervalos[i - 1], `intervalos crescem: ${intervalos.join(', ')}`);

  // comparação de notas a partir do mesmo estado
  const base = (await cartoes.adicionar([cartaoBase('zzx-a'), cartaoBase('zzx-b'), cartaoBase('zzx-d')])).criados;
  const resultado = {};
  for (const [k, nota] of [[0, 2], [1, 3], [2, 4]]) {
    const id = base[k].id;
    await cartoes.revisar({ cartaoId: id, nota: 3, idRevisao: idr() });
    let x = await cartoes.revisar({ cartaoId: id, nota: 3, idRevisao: idr() });
    await envelhecer(arm, id, x.cartao.fsrs.scheduled_days);
    x = await cartoes.revisar({ cartaoId: id, nota, idRevisao: idr() });
    resultado[nota] = Date.parse(x.cartao.fsrs.due);
  }
  assert.ok(resultado[2] < resultado[3] && resultado[3] < resultado[4], 'Difícil < Lembrei < Fácil');
});

test('palavras com erros recorrentes aparecem em "preciso reforçar" e na frente da fila', async () => {
  const [c] = (await cartoes.adicionar([cartaoBase('zzembarazada', { falsoCognato: true })])).criados;
  await cartoes.revisar({ cartaoId: c.id, nota: 3, idRevisao: idr() });
  let r = await cartoes.revisar({ cartaoId: c.id, nota: 3, idRevisao: idr() });
  for (let i = 0; i < 3; i++) {
    await envelhecer(arm, c.id, Math.max(1, r.cartao.fsrs.scheduled_days));
    r = await cartoes.revisar({ cartaoId: c.id, nota: 1, idRevisao: idr() });
    r = await cartoes.revisar({ cartaoId: c.id, nota: 3, idRevisao: idr() });
  }
  const dif = await cartoes.dificeis(10);
  assert.ok(dif.some((x) => x.id === c.id), 'está entre as difíceis');
  assert.ok(dif.find((x) => x.id === c.id).dificuldade.motivos.length > 0);
});

test('revisão é idempotente: o mesmo idRevisao não reagenda nem soma XP', async () => {
  const [c] = (await cartoes.adicionar([cartaoBase('idempotente')])).criados;
  const id = idr();
  const r1 = await cartoes.revisar({ cartaoId: c.id, nota: 3, idRevisao: id });
  const r2 = await cartoes.revisar({ cartaoId: c.id, nota: 3, idRevisao: id });
  assert.equal(r2.duplicado, true);
  assert.equal(r2.xpGanho, 0);
  assert.equal(r2.cartao.fsrs.due, r1.cartao.fsrs.due);
  assert.equal(r2.cartao.fsrs.reps, 1);
});

test('duplicata por palavra + sentido preserva o progresso do existente', async () => {
  const [c] = (await cartoes.adicionar([cartaoBase('éxito')])).criados;
  await cartoes.revisar({ cartaoId: c.id, nota: 3, idRevisao: idr() });
  const r = await cartoes.adicionar([cartaoBase('Éxito', { tags: ['trabalho'] })]);
  assert.equal(r.criados.length, 0);
  assert.equal(r.duplicados.length, 1);
  const depois = await cartoes.obter(c.id);
  assert.equal(depois.fsrs.reps, 1);
  assert.ok(depois.tags.includes('trabalho'));
  const outroSentido = await cartoes.adicionar([cartaoBase('éxito', { sentido: 'sucesso de vendas' })]);
  assert.equal(outroSentido.criados.length, 1, 'outro sentido é outro cartão');
});

test('domínio não vem de um acerto só', async () => {
  const [c] = (await cartoes.adicionar([cartaoBase('acierto-unico')])).criados;
  await cartoes.revisar({ cartaoId: c.id, nota: 4, idRevisao: idr() });
  const b = await cartoes.biblioteca({ filtro: 'dominadas' });
  assert.ok(!b.cartoes.some((x) => x.id === c.id));
});

test('acúmulo grande de revisões zera as palavras novas do dia', async () => {
  await arm.atualizar('cartoes.json', null, (d) => {
    let n = 0;
    for (const c of d.cartoes) {
      if (c.fsrs.state === 0 && n < 130) {
        c.fsrs = { ...c.fsrs, state: 2, stability: 3, difficulty: 5, reps: 3, scheduled_days: 3, last_review: new Date(Date.now() - 5 * 86400_000).toISOString(), due: new Date(Date.now() - 2 * 86400_000).toISOString() };
        n++;
      }
    }
  });
  await perfil.salvar({ preferencias: { novosPorDia: 10 } });
  const s = await cartoes.sessaoDeHoje();
  assert.ok(s.contagem.revisao > 120);
  assert.equal(s.contagem.limiteNovos, 0);
  assert.equal(s.acumulo, true);
  // atrasadas vêm ordenadas por risco (menor recuperação primeiro)
  const r = s.cartoes.filter((c) => c.fsrs.state === 2).map((c) => c.recuperacao);
  for (let i = 1; i < Math.min(20, r.length); i++) assert.ok(r[i] >= r[i - 1] - 0.31);
});

test('revisão funciona sem Claude e sem aulas novas', async () => {
  const s = await cartoes.sessaoDeHoje();
  assert.ok(s.cartoes.length > 0);
});
