// Execução do Claude Code em modo não interativo.
// O Claude só LÊ (Read/Glob/Grep, confinado ao projeto); não escreve arquivos nem
// roda comandos. Ele devolve um bloco JSON que o servidor valida e grava.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { CLAUDE_EXE, RAIZ } from '../config.mjs';

export function disponivel() {
  try { return fs.existsSync(CLAUDE_EXE); } catch { return false; }
}

/**
 * Roda um pedido. `prompt` vai pelo stdin (sem interpolação em shell).
 * Retorna { json, texto, custo, duracaoMs }. Lança erro com .tipo em falhas.
 */
// Mensagens de limite de uso do plano (cota): a fila espera em vez de falhar de vez.
export const RE_COTA = /session limit|usage limit|rate limit|hit your .*limit|limit reached|resets? (at )?\d/i;
function erroDoClaude(texto) {
  const msg = String(texto || '').slice(0, 400);
  return Object.assign(new Error('O Claude devolveu erro: ' + msg), { tipo: RE_COTA.test(msg) ? 'cota' : 'claude' });
}

// A fila (uma tarefa por vez) registra aqui quem quer saber o PID do processo filho.
export const ganchos = { aoIniciar: null };

export function executar(prompt, { timeoutMs = 15 * 60_000, sinal, modelo = process.env.ESPANHOL_MODELO || '', aoIniciar } = {}) {
  return new Promise((resolve, reject) => {
    if (sinal?.aborted) return reject(Object.assign(new Error('Cancelada'), { tipo: 'cancelada' }));
    if (!disponivel()) {
      const e = new Error('Claude Code não encontrado. Confira a instalação ou ESPANHOL_CLAUDE.');
      e.tipo = 'indisponivel';
      return reject(e);
    }
    const args = [
      '-p',
      '--output-format', 'json',
      '--tools', 'Read,Glob,Grep',
      '--allowedTools', 'Read', 'Glob', 'Grep',
      '--disallowedTools', 'Bash', 'Edit', 'Write', 'WebFetch', 'WebSearch', 'NotebookEdit',
      '--restricted',
      '--strict-mcp-config',
      '--no-session-persistence',
    ];
    if (modelo) args.push('--model', modelo);
    const inicio = Date.now();
    const filho = spawn(CLAUDE_EXE, args, {
      cwd: RAIZ,
      env: { ...process.env, ENABLE_CLAUDEAI_MCP_SERVERS: 'false' },
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    const avisar = aoIniciar || ganchos.aoIniciar;
    if (avisar && filho.pid) { try { avisar(filho.pid); } catch { /* opcional */ } }
    let out = ''; let err = '';
    let terminou = false;
    const fim = (fn) => { if (!terminou) { terminou = true; clearTimeout(timer); fn(); } };
    const timer = setTimeout(() => {
      filho.kill();
      fim(() => reject(Object.assign(new Error('Tempo esgotado na geração'), { tipo: 'timeout' })));
    }, timeoutMs);
    if (sinal) {
      sinal.addEventListener('abort', () => {
        filho.kill();
        fim(() => reject(Object.assign(new Error('Cancelada'), { tipo: 'cancelada' })));
      }, { once: true });
    }
    filho.stdout.on('data', (d) => { out += d; if (out.length > 20_000_000) filho.kill(); });
    filho.stderr.on('data', (d) => { err += d; if (err.length > 200_000) err = err.slice(-100_000); });
    filho.on('error', (e) => fim(() => reject(Object.assign(new Error('Falha ao iniciar o Claude Code: ' + e.message), { tipo: 'indisponivel' }))));
    filho.on('close', (codigo) => fim(() => {
      let env;
      try { env = JSON.parse(out); } catch {
        const bruto = (err || out).slice(0, 400);
        return reject(Object.assign(new Error(`Saída inesperada do Claude (código ${codigo}): ${bruto}`), { tipo: RE_COTA.test(bruto) ? 'cota' : 'saida' }));
      }
      if (env.is_error || env.subtype?.startsWith?.('error')) return reject(erroDoClaude(env.result || env.subtype));
      if (RE_COTA.test(String(env.result || '')) && !/[{]/.test(String(env.result || ''))) return reject(erroDoClaude(env.result));
      const texto = String(env.result || '');
      let json;
      try { json = extrairJson(texto); } catch (e) {
        return reject(Object.assign(new Error('Resposta sem JSON válido: ' + e.message), { tipo: 'json', texto: texto.slice(0, 2000) }));
      }
      resolve({ json, texto, custo: env.total_cost_usd ?? null, duracaoMs: Date.now() - inicio });
    }));
    filho.stdin.on('error', () => {});
    filho.stdin.end(prompt, 'utf8');
  });
}

/** Extrai o primeiro objeto JSON de um texto (bloco ```json``` ou chaves balanceadas). */
export function extrairJson(texto) {
  const bloco = texto.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (bloco) {
    try { return JSON.parse(bloco[1]); } catch { /* tenta o balanceamento abaixo */ }
  }
  const ini = texto.indexOf('{');
  if (ini === -1) throw new Error('nenhum objeto');
  let prof = 0; let emStr = false; let esc = false;
  for (let i = ini; i < texto.length; i++) {
    const ch = texto[i];
    if (emStr) {
      if (esc) esc = false;
      else if (ch === '\\') esc = true;
      else if (ch === '"') emStr = false;
      continue;
    }
    if (ch === '"') emStr = true;
    else if (ch === '{') prof++;
    else if (ch === '}') { prof--; if (prof === 0) return JSON.parse(texto.slice(ini, i + 1)); }
  }
  throw new Error('objeto incompleto');
}
