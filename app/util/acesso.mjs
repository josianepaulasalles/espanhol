// Senha de entrada. Obrigatória no Vercel (ESPANHOL_SENHA e ESPANHOL_SEGREDO nas
// variáveis do projeto); no PC só vale se "senha" estiver no config.local.json.
// A sessão é um cookie assinado (HMAC), sem nada guardado no servidor.
import crypto from 'node:crypto';
import { NUVEM, LOCAL } from '../config.mjs';
import { escaparHtml } from './seguranca.mjs';
import { ler, atualizar } from './armazenamento.mjs';

const SENHA = process.env.ESPANHOL_SENHA || LOCAL.senha || '';
const SEGREDO = process.env.ESPANHOL_SEGREDO || LOCAL.segredo || '';
const COOKIE = 'espanhol_sessao';
const DURACAO = 180 * 86400; // segundos

export const exigeSenha = () => NUVEM || !!SENHA;
// No Vercel sem senha ou segredo configurados, nada abre (falha fechada).
export const malConfigurado = () => exigeSenha() && (!SENHA || SEGREDO.length < 32);

const assinar = (texto) => crypto.createHmac('sha256', SEGREDO).update(texto).digest('base64url');
const igual = (a, b) => {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
};

export function sessaoValida(req) {
  const m = new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`).exec(req.headers.cookie || '');
  if (!m) return false;
  const [exp, sig] = m[1].split('.');
  if (!/^\d+$/.test(exp || '') || !sig || Number(exp) * 1000 < Date.now()) return false;
  return igual(sig, assinar(exp));
}

function cookie(valor, maxAge) {
  return `${COOKIE}=${valor}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${NUVEM ? '; Secure' : ''}`;
}

// Tentativas erradas ficam nos dados (no Vercel, valem para todas as instâncias):
// 10 erros em 15 min bloqueiam aquele IP; 30 erros de qualquer lugar bloqueiam todos.
const ARQ_ERROS = '_acesso/erros.json';
const JANELA = 15 * 60_000;
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const vivos = (d) => Object.fromEntries(Object.entries(d || {}).filter(([, r]) => Date.now() - r.desde < JANELA));

export async function entrar(req, corpo) {
  // na Vercel, x-real-ip é o IP de quem chamou (não dá para forjar)
  const ip = String(req.headers['x-real-ip'] || req.socket?.remoteAddress || '?').slice(0, 64);
  const erros = vivos(await ler(ARQ_ERROS, {}));
  const total = Object.values(erros).reduce((s, r) => s + r.n, 0);
  if ((erros[ip]?.n || 0) >= 10 || total >= 30) return { ok: false, bloqueado: true };
  const senha = new URLSearchParams(corpo).get('senha') || '';
  if (!SENHA || !igual(senha, SENHA)) {
    await atualizar(ARQ_ERROS, {}, (d) => {
      const v = vivos(d);
      v[ip] = { n: (v[ip]?.n || 0) + 1, desde: v[ip]?.desde || Date.now() };
      return v;
    });
    await esperar(1500);
    return { ok: false };
  }
  const exp = String(Math.floor(Date.now() / 1000) + DURACAO);
  return { ok: true, cookie: cookie(`${exp}.${assinar(exp)}`, DURACAO) };
}

export const cookieSair = () => cookie('', 0);

export function paginaEntrar(mensagem = '') {
  return `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Español · entrar</title>
<style>
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #f6f6f7; font: 16px/1.5 system-ui, sans-serif; color: #1d1d1f; }
  form { background: #fff; padding: 32px; border-radius: 14px; box-shadow: 0 1px 3px rgba(0,0,0,.08); width: min(340px, calc(100vw - 32px)); box-sizing: border-box; }
  h1 { font-size: 22px; margin: 0 0 20px; }
  label { display: block; font-size: 14px; margin-bottom: 6px; }
  input { width: 100%; box-sizing: border-box; padding: 10px 12px; font-size: 16px; border: 1px solid #ccc; border-radius: 8px; }
  button { margin-top: 16px; width: 100%; padding: 11px; font-size: 16px; border: 0; border-radius: 8px; background: #c0392b; color: #fff; cursor: pointer; }
  .erro { color: #b00020; font-size: 14px; margin: 12px 0 0; }
</style></head>
<body><form method="post" action="/entrar">
  <h1>Español</h1>
  <label for="senha">Senha</label>
  <input id="senha" name="senha" type="password" autocomplete="current-password" required autofocus>
  <button type="submit">Entrar</button>
  ${mensagem ? `<p class="erro">${escaparHtml(mensagem)}</p>` : ''}
</form></body></html>`;
}
