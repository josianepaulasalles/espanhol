// Copia os dados do PC (pasta dados/) para o banco Neon, uma vez, antes de ligar o
// "bancoUrl" no config.local.json. Os arquivos originais dos materiais (PDF, áudio…)
// e o texto extraído continuam só no PC. Uso:  node scripts/enviar-para-banco.mjs
// Recusa se o banco já tiver um perfil (para não misturar com o que foi feito online);
// para sobrescrever mesmo assim:  node scripts/enviar-para-banco.mjs --sobrescrever
import fs from 'node:fs/promises';
import path from 'node:path';
import { DADOS, LOCAL } from '../app/config.mjs';
import * as banco from '../app/util/banco.mjs';

const url = process.env.DATABASE_URL || LOCAL.bancoUrl;
if (!url) { console.error('Ponha "bancoUrl" no config.local.json primeiro.'); process.exit(1); }
banco.conectar(url);

if ((await banco.lerDoc('perfil.json')) && !process.argv.includes('--sobrescrever')) {
  console.error('O banco já tem dados. Nada foi enviado. Use --sobrescrever para trocar pelos do PC.');
  process.exit(1);
}

const FOTO = { '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp' };
const BRUTOS = /^materiais\/[^/]+\/(arquivos|img)\//;
let docs = 0; let linhas = 0;
async function varrer(dir) {
  for (const it of await fs.readdir(dir, { withFileTypes: true })) {
    const p = path.join(dir, it.name);
    const chave = path.relative(DADOS, p).split(path.sep).join('/');
    if (it.isDirectory()) { await varrer(p); continue; }
    if (BRUTOS.test(chave)) continue;
    if (chave.endsWith('.json')) {
      await banco.gravarDoc(chave, JSON.parse((await fs.readFile(p, 'utf8')).replace(/^﻿/, '')));
      docs++;
    } else if (chave.endsWith('.jsonl')) {
      await banco.apagarDoc(chave);
      for (const l of (await fs.readFile(p, 'utf8')).split('\n')) {
        if (!l.trim()) continue;
        try { await banco.acrescentar(chave, JSON.parse(l)); linhas++; } catch { /* linha quebrada */ }
      }
    } else if (/^foto\.(png|jpg|webp)$/.test(chave)) {
      await banco.gravarBinario(chave, FOTO[path.extname(chave)], await fs.readFile(p));
    }
  }
}
await varrer(DADOS);
console.log(`Pronto: ${docs} arquivo(s) de dados e ${linhas} revisão(ões) no banco.`);
