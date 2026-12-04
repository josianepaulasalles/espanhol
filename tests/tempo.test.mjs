// Fuso horário e virada do dia de estudo às 04:00 locais.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diaDeEstudo, fimDoDiaDeEstudo, inicioDaSemana, somarDias } from '../app/util/tempo.mjs';

test('dia de estudo vira às 04:00 em São Paulo (UTC-3)', () => {
  // 02:30 em SP do dia 05 = 05:30 UTC → ainda conta como dia 04
  assert.equal(diaDeEstudo(new Date('2026-12-05T05:30:00Z'), 'America/Sao_Paulo'), '2026-12-04');
  // 04:30 em SP = 07:30 UTC → dia 05
  assert.equal(diaDeEstudo(new Date('2026-12-05T07:30:00Z'), 'America/Sao_Paulo'), '2026-12-05');
});

test('usa o fuso do perfil, não o do servidor', () => {
  const t = new Date('2026-12-05T10:00:00Z');
  assert.equal(diaDeEstudo(t, 'Asia/Tokyo'), '2026-12-05');
  assert.equal(diaDeEstudo(t, 'Pacific/Honolulu'), '2026-12-04');
});

test('fim do dia de estudo é a próxima virada', () => {
  const fim = fimDoDiaDeEstudo(new Date('2026-12-04T15:00:00Z'), 'America/Sao_Paulo');
  assert.equal(fim.toISOString(), '2026-12-05T07:00:00.000Z');
});

test('semana começa na segunda', () => {
  assert.equal(inicioDaSemana('2026-12-06'), '2026-11-30');
  assert.equal(somarDias('2026-12-31', 1), '2027-01-01');
});
