// Dados no Neon (Postgres), usado quando há DATABASE_URL (Vercel) ou bancoUrl no
// config.local.json (PC). Cada arquivo de dados/ vira uma linha de `docs`, com a
// mesma chave do caminho relativo ("cartoes.json", "materiais/aula-x/aula.json").
// Escrita concorrente (PC e celular ao mesmo tempo): controle otimista por versão.
import { neon } from '@neondatabase/serverless';

let sql = null;
let pronto = null;

export function conectar(url) {
  if (!sql) sql = neon(url);
  return sql;
}

async function garantirTabelas() {
  pronto ||= (async () => {
    await sql`CREATE TABLE IF NOT EXISTS docs (chave text PRIMARY KEY, dados jsonb NOT NULL, versao bigint NOT NULL DEFAULT 1, atualizado timestamptz NOT NULL DEFAULT now())`;
    await sql`CREATE TABLE IF NOT EXISTS linhas (id bigserial PRIMARY KEY, chave text NOT NULL, dados jsonb NOT NULL)`;
    await sql`CREATE INDEX IF NOT EXISTS linhas_chave ON linhas (chave, id)`;
    await sql`CREATE TABLE IF NOT EXISTS binarios (chave text PRIMARY KEY, mime text NOT NULL, dados text NOT NULL, atualizado timestamptz NOT NULL DEFAULT now())`;
  })().catch((e) => { pronto = null; throw e; });
  return pronto;
}

export async function lerDoc(chave) {
  await garantirTabelas();
  const [l] = await sql`SELECT dados, versao FROM docs WHERE chave = ${chave}`;
  return l ? { dados: l.dados, versao: Number(l.versao) } : null;
}

export async function gravarDoc(chave, dados) {
  await garantirTabelas();
  await sql`INSERT INTO docs (chave, dados) VALUES (${chave}, ${JSON.stringify(dados)}::jsonb)
    ON CONFLICT (chave) DO UPDATE SET dados = EXCLUDED.dados, versao = docs.versao + 1, atualizado = now()`;
}

/** Grava só se ninguém mudou desde a leitura (versao null = ainda não existia). */
export async function gravarSeIgual(chave, dados, versao) {
  await garantirTabelas();
  const texto = JSON.stringify(dados);
  const r = versao == null
    ? await sql`INSERT INTO docs (chave, dados) VALUES (${chave}, ${texto}::jsonb) ON CONFLICT (chave) DO NOTHING RETURNING versao`
    : await sql`UPDATE docs SET dados = ${texto}::jsonb, versao = versao + 1, atualizado = now() WHERE chave = ${chave} AND versao = ${versao} RETURNING versao`;
  return r.length > 0;
}

export async function apagarDoc(chave) {
  await garantirTabelas();
  await sql`DELETE FROM docs WHERE chave = ${chave}`;
  await sql`DELETE FROM linhas WHERE chave = ${chave}`;
  await sql`DELETE FROM binarios WHERE chave = ${chave}`;
}

const like = (prefixo) => prefixo.replace(/[\\%_]/g, (c) => '\\' + c) + '%';

/** Chaves (docs e registros de linhas) que começam com o prefixo. */
export async function listarChaves(prefixo) {
  await garantirTabelas();
  const p = like(prefixo);
  const r = await sql`SELECT chave FROM docs WHERE chave LIKE ${p} UNION SELECT DISTINCT chave FROM linhas WHERE chave LIKE ${p}`;
  return r.map((l) => l.chave).sort();
}

export async function apagarPrefixo(prefixo) {
  await garantirTabelas();
  const p = like(prefixo);
  await sql`DELETE FROM docs WHERE chave LIKE ${p}`;
  await sql`DELETE FROM linhas WHERE chave LIKE ${p}`;
  await sql`DELETE FROM binarios WHERE chave LIKE ${p}`;
}

export async function acrescentar(chave, objeto) {
  await garantirTabelas();
  await sql`INSERT INTO linhas (chave, dados) VALUES (${chave}, ${JSON.stringify(objeto)}::jsonb)`;
}

export async function lerLinhas(chave) {
  await garantirTabelas();
  const r = await sql`SELECT dados FROM linhas WHERE chave = ${chave} ORDER BY id`;
  return r.map((l) => l.dados);
}

export async function gravarBinario(chave, mime, buf) {
  await garantirTabelas();
  await sql`INSERT INTO binarios (chave, mime, dados) VALUES (${chave}, ${mime}, ${buf.toString('base64')})
    ON CONFLICT (chave) DO UPDATE SET mime = EXCLUDED.mime, dados = EXCLUDED.dados, atualizado = now()`;
}

export async function lerBinario(chave) {
  await garantirTabelas();
  const [l] = await sql`SELECT mime, dados FROM binarios WHERE chave = ${chave}`;
  return l ? { mime: l.mime, buf: Buffer.from(l.dados, 'base64') } : null;
}
