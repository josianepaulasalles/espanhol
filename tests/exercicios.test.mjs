// Correção local, variantes aceitas, banco de erros, conjuntos e aulas iniciais.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ambiente } from './ajuda.mjs';

ambiente('exerc');
const perfil = await import('../app/servicos/perfil.mjs');
const curso = await import('../app/servicos/curso.mjs');
const ex = await import('../app/servicos/exercicios.mjs');
const erros = await import('../app/servicos/erros.mjs');
const { validarAula, validarCurso } = await import('../app/servicos/validadores.mjs');
await perfil.concluirConfiguracao({ nome: 'T' });
let n = 0;
const idt = () => `t-teste-${Date.now()}-${n++}`;

test('catálogo completo B2–C2 é válido, sem A1–B1, começando no B2', async () => {
  const c = JSON.parse(fs.readFileSync(new URL('../app/curso.json', import.meta.url), 'utf8'));
  validarCurso(c);
  const niveis = new Set(c.aulas.map((a) => a.nivel));
  assert.deepEqual([...niveis].sort(), ['B2', 'C1', 'C2']);
  assert.ok(c.aulas.length > 40, `catálogo não limitado a 40 aulas (${c.aulas.length})`);
  const cat = await curso.catalogo();
  assert.equal(cat.aulas[0].id, 'b2-m01-a01');
  const semPronuncia = c.aulas.every((a) => !/pron[uú]ncia|fon[ée]tic|pros[oó]dia/i.test(`${a.titulo} ${a.foco} ${a.descricao}`));
  assert.ok(semPronuncia, 'nenhuma aula de pronúncia');
});

test('aulas iniciais são válidas e ficam disponíveis', async () => {
  const n = await curso.semearAulasIniciais();
  assert.equal(n, 3);
  for (const s of ['b2-m01-a01', 'b2-m01-a02', 'b2-m01-a03']) {
    const a = await curso.obterAula(s);
    assert.ok(a, s);
    validarAula(a, s);
    assert.equal(a.praticar.exercicios.length, 12);
    assert.equal(a.praticar.exercicios.filter((e) => e.tipo === 'aberta').length, 2);
  }
});

test('correção local aceita variantes e trata acento como "quase"', () => {
  const t = { tipo: 'traducao', respostas: ['Ayer fui al cine.', 'Ayer me fui al cine.'] };
  assert.equal(ex.corrigir(t, '  ayer me fui al cine ').resultado, 'certo');
  const c = { tipo: 'conjugacao', respostas: ['habló'] };
  assert.equal(ex.corrigir(c, 'hablo').resultado, 'parcial');
  assert.equal(ex.corrigir(c, 'hablo').tipoErro, 'acentuacao');
  assert.equal(ex.corrigir(c, 'habla').resultado, 'errado');
  const l = { tipo: 'lacuna', texto: 'Yo ___ y tú ___.', respostas: [['fui'], ['estuviste', 'estabas']] };
  assert.equal(ex.corrigir(l, ['fui', 'estabas']).resultado, 'certo');
  assert.equal(ex.corrigir(l, ['fui', 'x']).resultado, 'parcial');
  const s = { tipo: 'selecao', opcoes: ['a', 'b', 'c'], corretas: [0, 2] };
  assert.equal(ex.corrigir(s, [0, 2]).resultado, 'certo');
  assert.equal(ex.corrigir(s, [0]).resultado, 'parcial');
  assert.equal(ex.corrigir(s, [1]).resultado, 'errado');
  const o = { tipo: 'ordenar', itens: ['uno', 'dos', 'tres'] };
  assert.equal(ex.corrigir(o, ['uno', 'dos', 'tres']).resultado, 'certo');
  const a = { tipo: 'associar', pares: [['oficina', 'escritório'], ['taller', 'oficina mecânica']] };
  assert.equal(ex.corrigir(a, { oficina: 'escritório', taller: 'oficina mecânica' }).resultado, 'certo');
  assert.equal(ex.corrigir({ tipo: 'aberta' }, 'texto').resultado, 'pendente');
});

test('erro vira ocorrência no banco; reincidência → recorrente; acertos seguidos → melhorando', async () => {
  const aula = await curso.obterAula('b2-m01-a01');
  const alvo = aula.praticar.exercicios.find((e) => e.tipo === 'multipla');
  const errada = (alvo.correta + 1) % alvo.opcoes.length;
  const ref = 'aula:b2-m01-a01';
  const r1 = await ex.responder({ ref, exercicioId: alvo.id, resposta: errada, idTentativa: idt() });
  assert.equal(r1.resultado, 'errado');
  assert.equal(r1.exercicio.explicacao.length > 0, true);
  let e = (await erros.listar()).find((x) => x.assunto === alvo.assunto);
  assert.equal(e.estado, 'novo');
  await ex.responder({ ref, exercicioId: alvo.id, resposta: errada, idTentativa: idt() });
  e = (await erros.listar()).find((x) => x.assunto === alvo.assunto);
  assert.equal(e.estado, 'recorrente');
  assert.equal(e.reincidencias, 1);
  await ex.responder({ ref, exercicioId: alvo.id, resposta: alvo.correta, idTentativa: idt() });
  e = (await erros.listar()).find((x) => x.assunto === alvo.assunto);
  assert.equal(e.estado, 'recorrente', 'um acerto isolado não muda o estado');
  await ex.responder({ ref, exercicioId: alvo.id, resposta: alvo.correta, idTentativa: idt() });
  e = (await erros.listar()).find((x) => x.assunto === alvo.assunto);
  assert.equal(e.estado, 'melhorando');
  assert.equal(e.ocorrencias.length, 2, 'histórico preservado');
});

test('tentativa é idempotente', async () => {
  const aula = await curso.obterAula('b2-m01-a02');
  const alvo = aula.praticar.exercicios[0];
  const id = idt();
  const r1 = await ex.responder({ ref: 'aula:b2-m01-a02', exercicioId: alvo.id, resposta: 0, idTentativa: id });
  const r2 = await ex.responder({ ref: 'aula:b2-m01-a02', exercicioId: alvo.id, resposta: 0, idTentativa: id });
  assert.equal(r2.duplicado, true);
  assert.equal((await ex.tentativasDo('aula:b2-m01-a02')).length, 1);
  void r1;
});

test('exercício inexistente ou conjunto inválido é recusado (não confia no cliente)', async () => {
  await assert.rejects(ex.responder({ ref: 'aula:b2-m01-a01', exercicioId: 'nao-existe', resposta: 1, idTentativa: idt() }), /não encontrado/);
  await assert.rejects(ex.responder({ ref: 'aula:../../x', exercicioId: 'x', resposta: 1, idTentativa: idt() }), /não encontrado/);
});

test('aula é concluída com 70% ou mais; "já sei isso" é pulada, não feita', async () => {
  const slug = 'b2-m01-a03';
  const aula = await curso.obterAula(slug);
  const ref = `aula:${slug}`;
  for (const e of aula.praticar.exercicios) {
    let resp;
    if (e.tipo === 'multipla') resp = e.correta;
    else if (e.tipo === 'selecao') resp = e.corretas;
    else if (e.tipo === 'vf') resp = e.correta;
    else if (e.tipo === 'lacuna') resp = e.respostas.map((r) => r[0]);
    else if (e.tipo === 'ordenar') resp = e.itens;
    else if (e.tipo === 'associar') resp = Object.fromEntries(e.pares);
    else if (e.tipo === 'aberta') resp = 'Texto de prueba.';
    else resp = e.respostas[0];
    await ex.responder({ ref, exercicioId: e.id, resposta: resp, idTentativa: idt() });
  }
  const f = await ex.finalizar(ref);
  assert.equal(f.pontuacao, 100);
  assert.equal(f.pendentes, 2, 'abertas aguardam o Claude');
  assert.equal(f.concluiu, true);
  assert.equal((await curso.progresso()).aulas[slug].estado, 'feita');
  await curso.marcar('b2-m01-a02', { estado: 'pulada' });
  const vg = await curso.visaoGeral();
  assert.equal(vg.aulas.find((a) => a.id === 'b2-m01-a02').estado, 'pulada');
});

test('revisão cumulativa intercala exercícios já vistos, priorizando frágeis', async () => {
  const c = await ex.montarRevisaoCumulativa(12);
  assert.ok(c.exercicios.length >= 6);
  const porAssunto = {};
  for (const e of c.exercicios) porAssunto[e.assunto] = (porAssunto[e.assunto] || 0) + 1;
  assert.ok(Object.values(porAssunto).every((v) => v <= 3), 'no máximo 3 por assunto');
});

test('aula gerada inválida é recusada sem gravar nada', async () => {
  const antes = fs.existsSync(path.join(process.env.ESPANHOL_DADOS, 'materiais', 'aula-b2-m01-a05'));
  await assert.rejects(curso.gravarAula('b2-m01-a05', { modelo: 'aula-completa', nivel: 'B2', titulo: 'x', slug: 'b2-m01-a05', praticar: { exercicios: [{ id: 'x-1', tipo: 'multipla' }] } }));
  assert.equal(fs.existsSync(path.join(process.env.ESPANHOL_DADOS, 'materiais', 'aula-b2-m01-a05', 'aula.json')), antes);
});
