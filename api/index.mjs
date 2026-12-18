// Versão online (Vercel): a mesma plataforma do PC, com os dados no Neon e senha na entrada.
// Toda requisição cai aqui (vercel.json); preparar() roda uma vez por instância.
import { tratar, preparar } from '../app/app.mjs';

export default async function handler(req, res) {
  try {
    await preparar();
  } catch (e) {
    console.error('[preparar]', e);
    res.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('A plataforma não conseguiu falar com o banco. Tente de novo em instantes.');
    return;
  }
  return tratar(req, res);
}
