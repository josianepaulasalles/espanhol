// Cliente da API: sempre JSON, sempre com o cabeçalho próprio (proteção CSRF).
export class ErroApi extends Error {
  constructor(msg, status, problemas) { super(msg); this.status = status; this.problemas = problemas; }
}

async function pedir(metodo, url, corpo, opcoes = {}) {
  const init = { method: metodo, headers: { 'X-Espanhol': '1' }, credentials: 'same-origin' };
  if (corpo !== undefined) {
    if (corpo instanceof Blob || corpo instanceof ArrayBuffer) {
      init.body = corpo;
      init.headers['Content-Type'] = 'application/octet-stream';
    } else {
      init.body = JSON.stringify(corpo);
      init.headers['Content-Type'] = 'application/json';
    }
  }
  Object.assign(init.headers, opcoes.headers || {});
  let res;
  try {
    res = await fetch(url, init);
  } catch {
    throw new ErroApi('Sem conexão com o servidor. Confira se o PC está ligado e o servidor ativo.', 0);
  }
  const tipo = res.headers.get('content-type') || '';
  const dados = tipo.includes('application/json') ? await res.json().catch(() => null) : null;
  // sessão expirou na versão online: recarrega para aparecer a tela de senha
  if (res.status === 401 && dados?.entrar) { location.reload(); throw new ErroApi('Entre de novo.', 401); }
  if (!res.ok) throw new ErroApi(dados?.erro || `Erro ${res.status}`, res.status, dados?.problemas);
  return dados;
}

export const api = {
  get: (u) => pedir('GET', u),
  post: (u, c = {}) => pedir('POST', u, c),
  put: (u, c = {}) => pedir('PUT', u, c),
  del: (u) => pedir('DELETE', u),
  enviarArquivo: (u, arquivo, nome) => pedir('POST', u, arquivo, { headers: { 'X-Nome-Arquivo': encodeURIComponent(nome) } }),
};

/** id aleatório para idempotência (tentativas, revisões). */
export function novoIdLocal(prefixo = 'x') {
  const r = crypto.getRandomValues(new Uint8Array(8));
  return `${prefixo}-${Date.now().toString(36)}-${[...r].map((b) => b.toString(16).padStart(2, '0')).join('')}`;
}
