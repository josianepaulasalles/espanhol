// Ambiente isolado para testes: dados numa pasta temporária, sem Claude real.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export function ambiente(nome) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `espanhol-${nome}-`));
  process.env.ESPANHOL_DADOS = path.join(dir, 'dados');
  process.env.ESPANHOL_BACKUPS = path.join(dir, 'backups');
  process.env.ESPANHOL_CLAUDE = process.env.ESPANHOL_CLAUDE_TESTE || path.join(dir, 'sem-claude.exe');
  fs.mkdirSync(process.env.ESPANHOL_DADOS, { recursive: true });
  return dir;
}

export const cartaoBase = (palavra, extra = {}) => ({
  palavra, significadoPt: `sig ${palavra}`, exemplo: `Ejemplo con ${palavra}.`, classe: 'substantivo', nivel: 'B2',
  lacuna: `Ejemplo con ___.`, respostaLacuna: palavra, ...extra,
});

/** Simula a passagem do tempo: recua due e last_review de um cartão em `dias`. */
export async function envelhecer(armazenamento, id, dias) {
  await armazenamento.atualizar('cartoes.json', { versao: 1, cartoes: [] }, (d) => {
    const c = d.cartoes.find((x) => x.id === id);
    const ms = dias * 86400_000;
    c.fsrs.due = new Date(Date.parse(c.fsrs.due) - ms).toISOString();
    if (c.fsrs.last_review) c.fsrs.last_review = new Date(Date.parse(c.fsrs.last_review) - ms).toISOString();
  });
}
