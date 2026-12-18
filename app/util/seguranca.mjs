// Validação de IDs, Host/Origin e sanitização de HTML.
import crypto from 'node:crypto';
import { hostsPermitidos, NUVEM } from '../config.mjs';

export const RE_ID = /^[a-z0-9][a-z0-9-]{2,79}$/;
export const RE_SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function validarId(id, nome = 'id') {
  if (typeof id !== 'string' || !RE_ID.test(id)) {
    const e = new Error(`${nome} inválido`);
    e.status = 400;
    throw e;
  }
  return id;
}

export function novoId(prefixo) {
  return `${prefixo}-${Date.now().toString(36)}-${crypto.randomBytes(4).toString('hex')}`;
}

export function slugify(texto, max = 60) {
  return String(texto || '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, max)
    .replace(/-+$/g, '') || 'item';
}

/** Host precisa estar na allowlist explícita; Origin (quando houver) também. */
export function verificarHostOrigem(req) {
  const host = String(req.headers.host || '').toLowerCase();
  // No Vercel, o domínio é o que a própria Vercel roteou; a Origin tem de ser ele mesmo.
  const permitidos = NUVEM ? new Set([host]) : hostsPermitidos();
  if (!permitidos.has(host)) return 'Host não permitido';
  const metodo = req.method || 'GET';
  const origem = req.headers.origin;
  if (origem) {
    let o;
    try { o = new URL(origem); } catch { return 'Origin inválida'; }
    if (!permitidos.has(o.host.toLowerCase())) return 'Origin não permitida';
  } else if (!['GET', 'HEAD', 'OPTIONS'].includes(metodo)) {
    // Sem Origin: exige o cabeçalho próprio que só a nossa interface envia
    // (bloqueia formulário cross-site simples).
    if (req.headers['x-espanhol'] !== '1') return 'Requisição sem origem';
  }
  if (!['GET', 'HEAD'].includes(metodo)) {
    const sfs = req.headers['sec-fetch-site'];
    if (sfs && !['same-origin', 'none'].includes(sfs)) return 'Requisição de outro site';
  }
  return null;
}

// ---------- Sanitização de HTML (post-its editáveis) ----------
// Lista branca mínima: o editor produz só formatação simples.
const TAGS_OK = new Set(['b', 'strong', 'i', 'em', 'u', 'p', 'br', 'ul', 'ol', 'li', 'h3', 'h4', 'mark', 'span', 'div', 's', 'code', 'blockquote']);
const TAGS_VAZIAS = new Set(['br']);

export function escaparHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

export function sanitizarHtml(html, max = 20000) {
  const entrada = String(html ?? '').slice(0, max);
  // remove blocos perigosos inteiros
  let s = entrada.replace(/<(script|style|iframe|object|embed|svg|math|template|noscript|textarea|select|form)[\s\S]*?<\/\1\s*>/gi, '');
  s = s.replace(/<!--[\s\S]*?-->/g, '');
  const saida = [];
  const pilha = [];
  const re = /<\/?([a-zA-Z0-9]+)\b[^>]*>|([^<]+)|(<)/g;
  let m;
  while ((m = re.exec(s))) {
    if (m[2] !== undefined) { saida.push(escaparTexto(m[2])); continue; }
    if (m[3] !== undefined) { saida.push('&lt;'); continue; }
    const tag = m[1].toLowerCase();
    const fechando = m[0].startsWith('</');
    if (!TAGS_OK.has(tag)) continue;
    if (TAGS_VAZIAS.has(tag)) { if (!fechando) saida.push('<br>'); continue; }
    if (fechando) {
      const i = pilha.lastIndexOf(tag);
      if (i === -1) continue;
      while (pilha.length > i) saida.push(`</${pilha.pop()}>`);
    } else {
      pilha.push(tag);
      saida.push(`<${tag}>`); // sem atributos: nada de on*, style, href
    }
  }
  while (pilha.length) saida.push(`</${pilha.pop()}>`);
  return saida.join('');
}

function escaparTexto(t) {
  // preserva entidades já escapadas simples, escapa o resto
  return t.replace(/&(?!(?:amp|lt|gt|quot|#39|nbsp);)/g, '&amp;').replace(/>/g, '&gt;');
}

export function textoPuro(html) {
  return String(html || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();
}
