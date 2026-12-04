// Correções da revisão em duplo (2026-12-04): cada teste reproduz um defeito encontrado.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ambiente, cartaoBase } from './ajuda.mjs';

ambiente('correcoes');
const perfil = await import('../app/servicos/perfil.mjs');
const cartoes = await import('../app/servicos/cartoes.mjs');
const curso = await import('../app/servicos/curso.mjs');
const ex = await import('../app/servicos/exercicios.mjs');
const erros = await import('../app/servicos/erros.mjs');
const arm = await import('../app/util/armazenamento.mjs');
const { RE_COTA } = await import('../app/servicos/claude.mjs');
await perfil.concluirConfiguracao({ nome: 'T' });
await curso.semearAulasIniciais();
let n = 0;
const id = (p) => `${p}-corr-${Date.now()}-${n++}`;

test('mesma revisão enviada duas vezes em paralelo conta uma vez só', async () => {
  const [c] = (await cartoes.adicionar([cartaoBase('zzparalelo')])).criados;
  const rid = id('rv');
  const [a, b] = await Promise.all([
    cartoes.revisar({ cartaoId: c.id, nota: 3, idRevisao: rid }),
    cartoes.revisar({ cartaoId: c.id, nota: 3, idRevisao: rid }),
  ]);
  assert.equal([a, b].filter((r) => r.duplicado).length, 1);
  assert.equal((await cartoes.obter(c.id)).fsrs.reps, 1);
  assert.equal((await cartoes.historicoCartao(c.id)).length, 1);
});

test('cartão já revisado em outro aparelho é recusado (repsAntes)', async () => {
  const [c] = (await cartoes.adicionar([cartaoBase('zzdosaparelhos')])).criados;
  await cartoes.revisar({ cartaoId: c.id, nota: 3, idRevisao: id('rv'), repsAntes: 0 }); // iPhone
  const r = await cartoes.revisar({ cartaoId: c.id, nota: 3, idRevisao: id('rv'), repsAntes: 0 }); // aba velha do PC
  assert.equal(r.desatualizado, true);
  assert.equal(r.xpGanho, 0);
  assert.equal((await cartoes.obter(c.id)).fsrs.reps, 1);
});

test('histórico vai para arquivo mensal só de acréscimo e o antigo é migrado', async () => {
  const mes = new Date().toISOString().slice(0, 7);
  assert.ok(fs.existsSync(path.join(process.env.ESPANHOL_DADOS, 'revisoes', `${mes}.jsonl`)));
  await arm.gravar('revisoes.json', { versao: 1, revisoes: [{ id: 'rv-antiga-0001', cartaoId: 'c-x', nota: 3, em: '2026-10-05T10:00:00.000Z', dia: '2026-10-05' }] });
  assert.equal(await cartoes.migrarRevisoes(), 1);
  assert.equal(await cartoes.migrarRevisoes(), 0, 'não migra duas vezes');
  assert.ok((await cartoes.lerRevisoes()).some((r) => r.id === 'rv-antiga-0001'));
});

test('duplicata respeita acento e ñ', async () => {
  const r1 = await cartoes.adicionar([cartaoBase('zzmás')]);
  const r2 = await cartoes.adicionar([cartaoBase('zzmas')]);
  const r3 = await cartoes.adicionar([cartaoBase('ZZMás')]);
  assert.equal(r1.criados.length, 1);
  assert.equal(r2.criados.length, 1, '"mas" é outra palavra');
  assert.equal(r3.duplicados.length, 1, 'maiúscula não cria outra');
});

test('correção da escrita encontra o exercício (escrever/discutir ficam em extras)', async () => {
  const conj = await ex.carregarConjunto('aula:b2-m01-a01');
  const tem = ex.encontrarExercicio(conj, 'discutir-1') || ex.encontrarExercicio(conj, 'escrever');
  const aula = await curso.obterAula('b2-m01-a01');
  if (aula.discutir || aula.escrever) assert.ok(tem);
  const tarefas = fs.readFileSync(new URL('../app/servicos/tarefas.mjs', import.meta.url), 'utf8');
  assert.match(tarefas, /encontrarExercicio\(conj, t\.exercicioId\)/);
});

test('análise do Claude substitui o erro local; "certo" desfaz', async () => {
  const aula = await curso.obterAula('b2-m01-a02');
  const alvo = aula.praticar.exercicios.find((e) => ['traducao', 'transformacao', 'corrigir-erro'].includes(e.tipo));
  const t = await ex.responder({ ref: 'aula:b2-m01-a02', exercicioId: alvo.id, resposta: 'zzz resposta errada', idTentativa: id('t') });
  let e = (await erros.listar()).find((x) => x.assunto === alvo.assunto);
  assert.equal(e.estado, 'novo');
  await ex.aplicarCorrecao(t.id, { resultado: 'errado', nota: 20, comentarioGeral: 'x', correcoes: [{ trecho: 'zzz', sugestao: 'y', explicacao: 'z', assunto: alvo.assunto }, { trecho: 'a', sugestao: 'b', explicacao: 'c', assunto: alvo.assunto }] });
  e = (await erros.listar()).find((x) => x.assunto === alvo.assunto);
  assert.equal(e.estado, 'novo', 'um erro só não vira recorrente');
  assert.equal(e.reincidencias, 0);
  const t2 = await ex.responder({ ref: 'aula:b2-m01-a02', exercicioId: alvo.id, resposta: 'outra errada', idTentativa: id('t') });
  await ex.aplicarCorrecao(t2.id, { resultado: 'certo', nota: 95, comentarioGeral: 'variante válida', correcoes: [] });
  e = (await erros.listar()).find((x) => x.assunto === alvo.assunto);
  assert.equal(e.ocorrencias.length, 1, 'a ocorrência da tentativa julgada certa saiu');
});

test('consolidado exige acertos em pelo menos 3 dias diferentes', async () => {
  await erros.registrarErro({ assunto: 'zz-consolida', origem: { chave: 'x1' } });
  await arm.atualizar('erros.json', null, (d) => { const e = d.erros.find((x) => x.assunto === 'zz-consolida'); e.ultimoDiaErro = '2026-01-01'; });
  for (let i = 0; i < 6; i++) await erros.registrarAcerto('zz-consolida');
  const e = (await erros.listar()).find((x) => x.assunto === 'zz-consolida');
  assert.equal(e.estado, 'melhorando', 'seis acertos no mesmo dia não consolidam');
});

test('erro de cota do plano é reconhecido como cota', () => {
  assert.ok(RE_COTA.test("You've hit your session limit · resets 1:30pm (America/Sao_Paulo)"));
  assert.ok(RE_COTA.test('Claude AI usage limit reached'));
  assert.ok(!RE_COTA.test('Resposta sem JSON válido'));
});

test('arquivo corrompido: restaura o .bak e guarda a cópia ruim, sem perder o .bak', async () => {
  await arm.gravar('corr.json', { versao: 1, v: 1 });
  await arm.gravar('corr.json', { versao: 1, v: 2 });
  const p = path.join(process.env.ESPANHOL_DADOS, 'corr.json');
  fs.writeFileSync(p, '{quebrado');
  assert.equal((await arm.ler('corr.json')).v, 1);
  await arm.atualizar('corr.json', null, (d) => { d.v = 3; });
  assert.equal(JSON.parse(fs.readFileSync(p + '.bak', 'utf8')).v, 1, '.bak continua bom');
  assert.ok(fs.readdirSync(process.env.ESPANHOL_DADOS).some((f) => f.startsWith('corr.json.corrompido-')));
});

test('backup não copia os arquivos brutos dos materiais', async () => {
  const bruto = path.join(process.env.ESPANHOL_DADOS, 'materiais', 'mat-abc-1', 'arquivos');
  fs.mkdirSync(bruto, { recursive: true });
  fs.writeFileSync(path.join(bruto, 'grande.pdf'), '%PDF-1.4');
  fs.writeFileSync(path.join(bruto, '..', 'texto.md'), 'texto');
  const destino = await arm.backup('teste');
  assert.ok(fs.existsSync(path.join(destino, 'materiais', 'mat-abc-1', 'texto.md')));
  assert.ok(!fs.existsSync(path.join(destino, 'materiais', 'mat-abc-1', 'arquivos', 'grande.pdf')));
});
