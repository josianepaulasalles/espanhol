// Persistência atômica, concorrência, recuperação de corrupção e reinício.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { ambiente, cartaoBase } from './ajuda.mjs';

const dir = ambiente('persist');
const arm = await import('../app/util/armazenamento.mjs');
const perfil = await import('../app/servicos/perfil.mjs');
const cartoes = await import('../app/servicos/cartoes.mjs');
const diario = await import('../app/servicos/diario.mjs');

test('escritas concorrentes no mesmo arquivo não se perdem', async () => {
  await Promise.all(Array.from({ length: 50 }, (_, i) => arm.atualizar('contador.json', { versao: 1, n: 0, ids: [] }, (d) => { d.n++; d.ids.push(i); })));
  const d = await arm.ler('contador.json');
  assert.equal(d.n, 50);
  assert.equal(new Set(d.ids).size, 50);
});

test('validação falha → arquivo original intacto', async () => {
  await arm.gravar('val.json', { versao: 1, ok: true });
  await assert.rejects(arm.atualizar('val.json', null, (d) => { d.ok = false; }, () => { throw new Error('inválido'); }));
  assert.deepEqual(await arm.ler('val.json'), { versao: 1, ok: true });
});

test('arquivo corrompido é recuperado do .bak', async () => {
  await arm.gravar('rec.json', { versao: 1, v: 1 });
  await arm.gravar('rec.json', { versao: 1, v: 2 });
  fs.writeFileSync(path.join(process.env.ESPANHOL_DADOS, 'rec.json'), '{"versao":1, "v": 3', 'utf8');
  const d = await arm.ler('rec.json');
  assert.equal(d.v, 1, 'usa a versão anterior válida');
});

test('caminho fora de dados/ é recusado', () => {
  assert.throws(() => arm.caminhoDados('../fora.json'));
  assert.throws(() => arm.caminhoDados('..\\..\\x.json'));
});

test('.tmp órfão de queda é limpo na inicialização', async () => {
  fs.writeFileSync(path.join(process.env.ESPANHOL_DADOS, 'x.json.123.tmp'), 'lixo');
  assert.equal(await arm.limparTemporarios(), 1);
});

test('XP é idempotente por evento', async () => {
  await perfil.concluirConfiguracao({ nome: 'T' });
  const a = await diario.registrar('evento-unico', { xp: 10 });
  const b = await diario.registrar('evento-unico', { xp: 10 });
  assert.equal(a.xpGanho, 10);
  assert.equal(b.xpGanho, 0);
  assert.equal(b.duplicado, true);
});

test('histórico dos cartões sobrevive ao reinício do servidor (processo novo)', async () => {
  const [c] = (await cartoes.adicionar([cartaoBase('persistente')])).criados;
  await cartoes.revisar({ cartaoId: c.id, nota: 3, idRevisao: 'rv-persist-0001' });
  // novo processo lê os mesmos arquivos
  const codigo = `const c = await import(${JSON.stringify(new URL('../app/servicos/cartoes.mjs', import.meta.url).href)});
    const x = await c.obter(${JSON.stringify(c.id)}); const h = await c.historicoCartao(${JSON.stringify(c.id)});
    console.log(JSON.stringify({ reps: x.fsrs.reps, hist: h.length }));`;
  const saida = await new Promise((resolve, reject) => {
    const p = spawn(process.execPath, ['--input-type=module', '-e', codigo], { env: process.env });
    let out = ''; let err = '';
    p.stdout.on('data', (d) => { out += d; });
    p.stderr.on('data', (d) => { err += d; });
    p.on('close', (k) => (k === 0 ? resolve(out) : reject(new Error(err))));
  });
  assert.deepEqual(JSON.parse(saida.trim()), { reps: 1, hist: 1 });
});

test('backup copia dados/', async () => {
  const destino = await arm.backup('teste');
  assert.ok(fs.existsSync(path.join(destino, 'perfil.json')));
  void dir;
});
