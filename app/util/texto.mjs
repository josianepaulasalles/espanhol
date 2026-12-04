// Normalização de respostas para correção local.

/** Minúsculas, espaços únicos, sem pontuação nas pontas, aspas unificadas. Acentos ficam. */
export function normalizar(s) {
  return String(s ?? '')
    .normalize('NFC')
    .toLowerCase()
    .replace(/[‘’´`]/g, "'")
    .replace(/[“”«»]/g, '"')
    .replace(/\s+/g, ' ')
    .replace(/^[\s¿¡.,;:!?"'()-]+|[\s.,;:!?"'()-]+$/g, '')
    .replace(/\s*([,;:])\s*/g, '$1 ')
    .trim();
}

/** Igual a normalizar, mas também sem acentos/tilde (para detectar "quase"). */
export function semAcentos(s) {
  return normalizar(s).normalize('NFD').replace(/[̀-ͯ]/g, '').normalize('NFC');
}

/** Compara com a lista de aceitas: 'certo' | 'acento' | 'errado'. */
export function compararResposta(resposta, aceitas) {
  const r = normalizar(resposta);
  if (!r) return 'errado';
  const lista = (aceitas || []).map(String);
  if (lista.some((a) => normalizar(a) === r)) return 'certo';
  const rs = semAcentos(resposta);
  if (lista.some((a) => semAcentos(a) === rs)) return 'acento';
  return 'errado';
}

/** Chave para detectar cartões duplicados. */
export function chaveCartao(palavra, sentido) {
  // mantém acentos e ñ: "más" ≠ "mas", "año" ≠ "ano" (tilde diacrítica)
  return `${normalizar(palavra)}|${normalizar(sentido || '')}`;
}

export function contarPalavras(t) {
  return String(t || '').trim().split(/\s+/).filter(Boolean).length;
}
