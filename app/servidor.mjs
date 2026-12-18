// Servidor da plataforma pessoal de espanhol.
// Node puro (módulos nativos), só em 127.0.0.1, sem build.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { PORTA, HOST, RAIZ } from './config.mjs';
import { tratar, preparar } from './app.mjs';
import * as fila from './servicos/fila.mjs';

const servidor = http.createServer(tratar);
servidor.requestTimeout = 5 * 60_000;
servidor.headersTimeout = 30_000;

async function iniciar() {
  await preparar();
  await new Promise((resolve, reject) => {
    servidor.once('error', reject);
    servidor.listen(PORTA, HOST, resolve);
  });
  fila.iniciar();
  fs.writeFileSync(path.join(RAIZ, '.servidor.pid'), String(process.pid));
  console.log(`Plataforma de espanhol em http://${HOST}:${PORTA}`);
}

iniciar().catch((e) => {
  if (e.code === 'EADDRINUSE') console.error(`A porta ${PORTA} já está em uso — o servidor provavelmente já está rodando.`);
  else console.error('[falha ao iniciar]', e);
  process.exit(1);
});

function encerrar() {
  servidor.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 2000).unref();
}
process.on('SIGINT', encerrar);
process.on('SIGTERM', encerrar);
