// Utilitários de interface: criação de elementos sem innerHTML não confiável,
// ícones, toasts, confirmação, estados vazios e de erro.

/** h('div.classe#id', {atributos}, ...filhos) — texto é sempre escapado. */
export function h(tag, attrs, ...filhos) {
  const [nome, ...resto] = tag.split(/(?=[.#])/);
  const el = document.createElement(nome || 'div');
  for (const r of resto) {
    if (r.startsWith('.')) el.classList.add(r.slice(1));
    else if (r.startsWith('#')) el.id = r.slice(1);
  }
  if (attrs && (typeof attrs !== 'object' || attrs instanceof Node || Array.isArray(attrs))) { filhos.unshift(attrs); attrs = null; }
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'class') el.className += (el.className ? ' ' : '') + v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k in el && !k.includes('-') && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  anexar(el, filhos);
  return el;
}

function anexar(el, filhos) {
  for (const f of filhos.flat(Infinity)) {
    if (f === null || f === undefined || f === false) continue;
    el.append(f instanceof Node ? f : document.createTextNode(String(f)));
  }
}

export function icone(nome, classe = '') {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  if (classe) svg.setAttribute('class', classe);
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  use.setAttribute('href', `#i-${nome}`);
  svg.append(use);
  return svg;
}

export function limpar(el) { while (el.firstChild) el.firstChild.remove(); return el; }

/** Markdown mínimo e seguro: **negrito**, *itálico*, quebras de parágrafo. */
export function textoRico(texto) {
  const frag = document.createDocumentFragment();
  const paragrafos = String(texto || '').split(/\n{2,}/);
  for (const p of paragrafos) {
    const el = document.createElement('p');
    const re = /(\*\*[^*]+\*\*|\*[^*]+\*)/g;
    let ultimo = 0; let m;
    const linhas = (s) => s.split('\n').forEach((l, i, arr) => { el.append(l); if (i < arr.length - 1) el.append(document.createElement('br')); });
    while ((m = re.exec(p))) {
      linhas(p.slice(ultimo, m.index));
      const forte = m[0].startsWith('**');
      const t = document.createElement(forte ? 'strong' : 'em');
      t.textContent = m[0].slice(forte ? 2 : 1, forte ? -2 : -1);
      el.append(t);
      ultimo = m.index + m[0].length;
    }
    linhas(p.slice(ultimo));
    frag.append(el);
  }
  return frag;
}

// ---------- toasts ----------
export function toast(msg, { tipo = '', acao = null, duracao = 4200 } = {}) {
  const area = document.getElementById('toasts');
  const t = h('div.toast', { class: tipo }, h('span', msg));
  if (acao) t.append(h('button', { type: 'button', onclick: () => { acao.fn(); t.remove(); } }, acao.texto));
  area.append(t);
  setTimeout(() => t.remove(), duracao);
}

export function toastErro(e) {
  toast(e?.message || String(e), { tipo: 'erro', duracao: 6500 });
}

// ---------- modal de confirmação ----------
export function confirmar({ titulo, texto, ok = 'Confirmar', perigo = false }) {
  return new Promise((resolve) => {
    const d = h('dialog.modal', { 'aria-labelledby': 'modal-titulo' },
      h('form.modal-corpo', { method: 'dialog' },
        h('h2#modal-titulo', titulo),
        texto ? h('p.texto-2', texto) : null,
        h('div.modal-acoes',
          h('button.btn.btn-fantasma', { value: 'nao', type: 'submit' }, 'Cancelar'),
          h('button.btn', { value: 'sim', type: 'submit', class: perigo ? 'btn-perigo' : 'btn-primario' }, ok))));
    document.body.append(d);
    d.addEventListener('close', () => { resolve(d.returnValue === 'sim'); d.remove(); });
    d.showModal();
  });
}

export function modal(titulo, conteudo, { acoes = [] } = {}) {
  const d = h('dialog.modal', { 'aria-labelledby': 'modal-titulo2' },
    h('div.modal-corpo',
      h('div.linha-flex', { style: { justifyContent: 'space-between' } },
        h('h2#modal-titulo2', titulo),
        h('button.btn.btn-fantasma.btn-icone', { type: 'button', 'aria-label': 'Fechar', onclick: () => d.close() }, icone('fechar'))),
      conteudo,
      acoes.length ? h('div.modal-acoes', acoes) : null));
  document.body.append(d);
  d.addEventListener('close', () => d.remove());
  d.showModal();
  return d;
}

// ---------- estados ----------
export function vazio({ titulo, texto, acao, iconeNome = 'vazio' }) {
  return h('div.vazio', icone(iconeNome), h('h3', titulo), texto ? h('p', texto) : null, acao || null);
}

export function falha(e, tentar) {
  return h('div.alerta.alerta-erro', { role: 'alert' }, icone('errado'),
    h('div', h('p', h('b', 'Não foi possível carregar.')), h('p', e?.message || String(e)),
      tentar ? h('button.btn', { type: 'button', style: { marginTop: '10px' }, onclick: tentar }, 'Tentar de novo') : null));
}

export function esqueleto(n = 3, altura = 120) {
  return h('div.pilha', { 'aria-busy': 'true', 'aria-label': 'Carregando' }, Array.from({ length: n }, () => h('div.esqueleto', { style: { minHeight: altura + 'px' } })));
}

// ---------- formatação ----------
export const dataBr = (iso) => {
  if (!iso) return '';
  const d = iso.length === 10 ? new Date(iso + 'T12:00:00') : new Date(iso);
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
};
export const dataLonga = (iso) => (iso ? new Date(iso.length === 10 ? iso + 'T12:00:00' : iso).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }) : '');
export const horaBr = (iso) => (iso ? new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '');
export const pct = (x) => (x === null || x === undefined ? '—' : `${Math.round(x * 100)}%`);
export const minutos = (m) => (m >= 60 ? `${Math.floor(m / 60)} h ${Math.round(m % 60)} min` : `${Math.round(m)} min`);
export const assuntoLegivel = (a) => String(a || '').replace(/-/g, ' ');
export const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

export const NOMES_ESTADO = {
  'a-preparar': 'A preparar', 'na-fila': 'Na fila', preparando: 'Preparando', pronta: 'Pronta',
  'em-andamento': 'Em andamento', feita: 'Feita', pulada: 'Pulada por conhecimento prévio',
};
export const NOMES_MODELO = {
  'aula-completa': 'Aula completa', 'video-nativos': 'Vídeo de nativos', 'leitura-discussao': 'Leitura e discussão',
  'cultura-sociedade': 'Cultura e sociedade', escrita: 'Escrita', podcast: 'Podcast', 'completar-frases': 'Completar frases',
  'laboratorio-gramatica': 'Laboratório de gramática',
};
export const NOMES_COMPETENCIA = {
  gramatica: 'Gramática', lexico: 'Vocabulário', leitura: 'Leitura', 'compreensao-auditiva': 'Compreensão auditiva',
  escrita: 'Escrita', 'interacao-oral': 'Conversação', pragmatica: 'Pragmática', cultura: 'Cultura',
};
export const ICONE_MODELO = {
  'aula-completa': 'curso', 'video-nativos': 'video', 'leitura-discussao': 'ler', 'cultura-sociedade': 'conversa',
  escrita: 'escrever', podcast: 'fone', 'completar-frases': 'praticar', 'laboratorio-gramatica': 'entender',
};
export const COR_MODELO = {
  'aula-completa': ['var(--coral-suave)', 'var(--coral-escuro)'], 'video-nativos': ['var(--ciano)', 'var(--ciano-forte)'],
  'leitura-discussao': ['var(--lilas)', 'var(--lilas-forte)'], 'cultura-sociedade': ['var(--pessego)', 'var(--pessego-forte)'],
  escrita: ['var(--rosa)', 'var(--rosa-forte)'], podcast: ['var(--ciano)', 'var(--ciano-forte)'],
  'completar-frases': ['var(--amarelo)', 'var(--amarelo-forte)'], 'laboratorio-gramatica': ['var(--menta)', 'var(--menta-forte)'],
};

export function capaAula(modelo) {
  const [bg, fg] = COR_MODELO[modelo] || ['var(--fundo)', 'var(--tinta-2)'];
  return h('div.capa', { style: { background: bg, color: fg } }, icone(ICONE_MODELO[modelo] || 'curso'));
}

export function nivelEl(n) { return h('span.nivel', { class: `nivel-${n}` }, n); }

export function barra(frac, classe = '') {
  return h('div.barra', { class: classe, role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(Math.round((frac || 0) * 100)) },
    h('i', { style: { width: `${Math.max(0, Math.min(1, frac || 0)) * 100}%` } }));
}

/** Salvamento automático com estados Salvando / Salvo / erro, preservando o texto se falhar. */
export function autosave(salvarFn, { atraso = 900, indicador } = {}) {
  let t = null; let ultimo = null; let pendente = null;
  const mostrar = (txt, erro = false) => { if (indicador) { indicador.textContent = txt; indicador.style.color = erro ? 'var(--erro)' : ''; } };
  async function executar() {
    const valor = pendente;
    pendente = null;
    if (valor === ultimo) return;
    mostrar('Salvando…');
    try {
      await salvarFn(valor);
      ultimo = valor;
      mostrar('Salvo');
    } catch (e) {
      pendente = valor; // mantém para tentar de novo
      mostrar('Não salvou — vou tentar de novo', true);
      setTimeout(() => { if (pendente !== null) executar(); }, 5000);
    }
  }
  return {
    agendar(valor) { pendente = valor; clearTimeout(t); t = setTimeout(executar, atraso); mostrar('Alterações não salvas'); },
    agora() { clearTimeout(t); if (pendente !== null) return executar(); return Promise.resolve(); },
    definirInicial(v) { ultimo = v; },
  };
}
