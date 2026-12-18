// Configuração central: caminhos, porta e hosts permitidos.
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const aqui = path.dirname(fileURLToPath(import.meta.url));

export const RAIZ = path.resolve(aqui, '..');
export const APP = path.join(RAIZ, 'app');
export const PUBLICO = path.join(APP, 'public');
export const DADOS = process.env.ESPANHOL_DADOS
  ? path.resolve(process.env.ESPANHOL_DADOS)
  : path.join(RAIZ, 'dados');
export const BACKUPS = process.env.ESPANHOL_BACKUPS
  ? path.resolve(process.env.ESPANHOL_BACKUPS)
  : path.join(RAIZ, 'backups');
export const MATERIAIS = path.join(DADOS, 'materiais');
export const CURSO_ARQ = path.join(APP, 'curso.json');
export const ESQUEMAS_ARQ = path.join(APP, 'esquemas.md');
export const AULAS_INICIAIS = path.join(APP, 'aulas-iniciais');
export const DADOS_INICIAIS = path.join(APP, 'dados-iniciais');

export const PORTA = Number(process.env.ESPANHOL_PORTA || 47821);
export const HOST = '127.0.0.1';

// Hosts extras (ex.: o nome do PC no Tailscale) ficam em config.local.json,
// nunca um curinga *.ts.net.
function lerLocal() {
  try {
    return JSON.parse(fs.readFileSync(path.join(RAIZ, 'config.local.json'), 'utf8'));
  } catch {
    return {};
  }
}
export const LOCAL = lerLocal();

// Banco Neon: com ele, os dados ficam na nuvem e o PC e o Vercel usam os mesmos.
// No PC, a URL vai em config.local.json ("bancoUrl"); no Vercel, em DATABASE_URL.
export const BANCO_URL = process.env.DATABASE_URL || LOCAL.bancoUrl || '';
// Rodando no Vercel: sem disco, sem Claude, sem Python; entra com senha.
export const NUVEM = !!process.env.VERCEL;

export function hostsPermitidos() {
  const base = [`127.0.0.1:${PORTA}`, `localhost:${PORTA}`];
  const extras = Array.isArray(LOCAL.hostsPermitidos) ? LOCAL.hostsPermitidos : [];
  return new Set([...base, ...extras.map((h) => String(h).toLowerCase())]);
}

// Claude Code (executável nativo instalado pelo npm global).
export const CLAUDE_EXE = process.env.ESPANHOL_CLAUDE
  || LOCAL.claudeExe
  || path.join(process.env.APPDATA || '', 'npm', 'node_modules', '@anthropic-ai', 'claude-code', 'bin', 'claude.exe');
export const PYTHON = process.env.ESPANHOL_PYTHON || LOCAL.python || 'python';

export const LIMITES = {
  corpoJson: 2 * 1024 * 1024,
  upload: 40 * 1024 * 1024,
  uploadTotal: 120 * 1024 * 1024,
  foto: 3 * 1024 * 1024,
};
