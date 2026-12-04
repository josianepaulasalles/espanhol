// Utilitários HTTP: corpo com limite, respostas JSON e erros.
import { LIMITES } from '../config.mjs';

export function lerCorpo(req, limite = LIMITES.corpoJson) {
  return new Promise((resolve, reject) => {
    const partes = [];
    let tam = 0;
    req.on('data', (c) => {
      tam += c.length;
      if (tam > limite) {
        reject(Object.assign(new Error('Corpo grande demais'), { status: 413 }));
        req.destroy();
        return;
      }
      partes.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(partes)));
    req.on('error', reject);
  });
}

export async function lerJson(req) {
  const tipo = String(req.headers['content-type'] || '');
  if (!tipo.includes('application/json')) throw Object.assign(new Error('Envie JSON'), { status: 415 });
  const buf = await lerCorpo(req);
  if (!buf.length) return {};
  try { return JSON.parse(buf.toString('utf8')); } catch { throw Object.assign(new Error('JSON inválido'), { status: 400 }); }
}

export function json(res, status, dados) {
  const corpo = JSON.stringify(dados);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(corpo),
  });
  res.end(corpo);
}

export function erro(res, e) {
  const status = e.status || (e.name === 'ErroValidacao' ? 422 : 500);
  if (status >= 500) console.error('[erro]', e.stack || e.message);
  json(res, status, { erro: status >= 500 ? 'Erro interno no servidor. Tente de novo; se repetir, veja o registro do servidor.' : e.message, problemas: e.problemas?.slice(0, 20) });
}
