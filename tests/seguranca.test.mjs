// Segurança HTTP e de conteúdo: Host/Origin, path traversal, upload, XSS, JSON do Claude.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { ambiente } from './ajuda.mjs';

ambiente('seg');
const PORTA = 47950 + Math.floor(Math.random() * 40);
process.env.ESPANHOL_PORTA = String(PORTA);
const { sanitizarHtml } = await import('../app/util/seguranca.mjs');
const { extrairJson } = await import('../app/servicos/claude.mjs');
const { conferirAssinatura } = await import('../app/servicos/materiais.mjs');

const srv = spawn(process.execPath, ['app/servidor.mjs'], { env: process.env, stdio: ['ignore', 'pipe', 'pipe'] });
await new Promise((resolve, reject) => {
  srv.stdout.on('data', (d) => { if (String(d).includes('Plataforma de espanhol em')) resolve(); });
  srv.on('exit', (c) => reject(new Error('servidor saiu ' + c)));
  setTimeout(() => reject(new Error('servidor não subiu')), 10000);
});
after(() => srv.kill());
const B = `http://127.0.0.1:${PORTA}`;
const J = { 'Content-Type': 'application/json', 'X-Espanhol': '1' };

test('Host fora da allowlist é recusado (inclusive *.ts.net arbitrário)', async () => {
  const http = await import('node:http');
  const pedir = (host) => new Promise((resolve) => {
    http.get({ host: '127.0.0.1', port: PORTA, path: '/api/saude', headers: { Host: host } }, (r) => { r.resume(); resolve(r.statusCode); });
  });
  assert.equal(await pedir(`127.0.0.1:${PORTA}`), 200);
  assert.equal(await pedir('evil.example.com'), 403);
  assert.equal(await pedir('qualquer.tail1234.ts.net'), 403);
});

test('POST de outra origem ou sem cabeçalho próprio é recusado', async () => {
  let r = await fetch(`${B}/api/perfil`, { method: 'PUT', headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example.com' }, body: '{}' });
  assert.equal(r.status, 403);
  r = await fetch(`${B}/api/perfil`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  assert.equal(r.status, 403);
  r = await fetch(`${B}/api/perfil`, { method: 'PUT', headers: J, body: '{"nome":"Ok"}' });
  assert.equal(r.status, 200);
});

test('path traversal nos estáticos e nas rotas é bloqueado', async () => {
  for (const p of ['/..%2f..%2fpackage.json', '/%2e%2e/%2e%2e/app/config.mjs', '/../dados/perfil.json']) {
    const r = await fetch(`${B}${p}`);
    assert.ok([403, 404].includes(r.status) || !(await r.text()).includes('"dependencies"'), p);
  }
  const r2 = await fetch(`${B}/api/aulas/..%2F..%2Fetc`);
  assert.ok([400, 404].includes(r2.status));
  const r3 = await fetch(`${B}/api/materiais/mat-x/arquivos/..%2F..%2Fperfil.json`);
  assert.ok([400, 404].includes(r3.status));
});

test('upload: tipo e conteúdo validados', async () => {
  const m = await (await fetch(`${B}/api/materiais`, { method: 'POST', headers: J, body: '{"titulo":"t"}' })).json();
  const enviar = (nome, corpo) => fetch(`${B}/api/materiais/${m.id}/arquivos`, { method: 'POST', headers: { 'X-Espanhol': '1', 'Content-Type': 'application/octet-stream', 'X-Nome-Arquivo': encodeURIComponent(nome) }, body: corpo });
  assert.equal((await enviar('x.exe', 'MZ...')).status, 415);
  assert.equal((await enviar('falso.pdf', 'isso não é pdf')).status, 415);
  assert.equal((await enviar('nota.txt', 'Hola, ¿qué tal?')).status, 200);
  assert.equal((await enviar('ok.pdf', '%PDF-1.4\n%fim')).status, 200);
});

test('sanitização remove scripts, atributos e eventos', () => {
  const s = sanitizarHtml('<p onclick="x()">oi<script>alert(1)</script><img src=x onerror=alert(1)><a href="javascript:x">l</a><b style="x">b</b></p>');
  assert.ok(!/script|onerror|onclick|javascript|<img|<a |style=/i.test(s), s);
  assert.ok(s.includes('<b>b</b>'));
});

test('JSON do Claude: extrai de bloco ```json``` ou de chaves balanceadas', () => {
  assert.deepEqual(extrairJson('Aqui:\n```json\n{"a":1}\n```'), { a: 1 });
  assert.deepEqual(extrairJson('texto {"a":{"b":"}"}} fim'), { a: { b: '}' } });
  assert.throws(() => extrairJson('sem json'));
});

test('assinaturas de arquivo', () => {
  assert.equal(conferirAssinatura('.png', Buffer.from('89504e470d0a1a0a0000', 'hex')), true);
  assert.equal(conferirAssinatura('.png', Buffer.from('GIF89a')), false);
  assert.equal(conferirAssinatura('.docx', Buffer.from('504b030400', 'hex')), true);
});

test('cabeçalhos de segurança presentes', async () => {
  const r = await fetch(`${B}/`);
  assert.match(r.headers.get('content-security-policy'), /default-src 'self'/);
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(r.headers.get('x-frame-options'), 'DENY');
});
