// Casca da aplicação: layout, navegação, roteador por hash, busca global,
// acompanhamento da fila (polling) e contagem do tempo de estudo.
import { api } from './api.js';
import { h, icone, limpar, falha, esqueleto, toast } from './ui.js';
import { configurarSom } from './efeitos.js';
import { configurarVoz } from './voz.js';

export const estado = { perfil: null, tarefa: null, emEdicao: 0, inicioContado: Date.now() };
const assinantesTarefa = new Set();

const NAV = [
  { grupo: 'Estudar', itens: [
    { rota: 'inicio', nome: 'Início', icone: 'inicio' },
    { rota: 'curso', nome: 'Curso', icone: 'curso' },
    { rota: 'revisar', nome: 'Revisar', icone: 'revisar', contador: true },
    { rota: 'vocabulario', nome: 'Vocabulário', icone: 'vocab' },
    { rota: 'materiais', nome: 'Materiais', icone: 'material' },
    { rota: 'postits', nome: 'Post-its', icone: 'postit' },
  ] },
  { grupo: 'Você', itens: [
    { rota: 'plano', nome: 'Meu plano', icone: 'plano' },
    { rota: 'evolucao', nome: 'Minha evolução', icone: 'evolucao' },
    { rota: 'perfil', nome: 'Perfil', icone: 'perfil' },
  ] },
];

const PAGINAS = {
  inicio: () => import('./paginas/inicio.js'),
  curso: () => import('./paginas/curso.js'),
  aula: () => import('./paginas/aula.js'),
  revisar: () => import('./paginas/revisar.js'),
  vocabulario: () => import('./paginas/vocabulario.js'),
  materiais: () => import('./paginas/materiais.js'),
  postits: () => import('./paginas/postits.js'),
  plano: () => import('./paginas/plano.js'),
  evolucao: () => import('./paginas/evolucao.js'),
  perfil: () => import('./paginas/perfil.js'),
  conjunto: () => import('./paginas/conjunto.js'),
};

let principal; let contadorRevisar = []; let preparoEl; let sequenciaEl; let avatarEl;
let rotaAtual = null; let destruirAtual = null;

export function lerRota() {
  const bruto = location.hash.replace(/^#\/?/, '') || 'inicio';
  const [caminho, busca = ''] = bruto.split('?');
  const partes = caminho.split('/').filter(Boolean).map(decodeURIComponent);
  return { nome: partes[0] || 'inicio', partes: partes.slice(1), params: new URLSearchParams(busca) };
}

export function ir(hash) { if (location.hash === hash) rotear(); else location.hash = hash; }

/** Páginas com edição em andamento registram aqui para a fila não redesenhar nada. */
export function marcarEdicao(ativo) { estado.emEdicao = Math.max(0, estado.emEdicao + (ativo ? 1 : -1)); }

export function aoMudarTarefa(fn) { assinantesTarefa.add(fn); return () => assinantesTarefa.delete(fn); }

export async function atualizarPerfil() {
  estado.perfil = await api.get('/api/estado');
  configurarSom(estado.perfil.preferencias.sons);
  configurarVoz(estado.perfil.preferencias.voz, estado.perfil.preferencias.velocidadeVoz);
  if (avatarEl) desenharAvatar();
  return estado.perfil;
}

function desenharAvatar() {
  limpar(avatarEl);
  if (estado.perfil?.temFoto) avatarEl.append(h('img', { src: `/api/perfil/foto?t=${Date.now()}`, alt: '' }));
  else avatarEl.append((estado.perfil?.nome || 'J').trim().charAt(0).toUpperCase());
}

function montarLayout() {
  const raiz = limpar(document.getElementById('raiz'));
  const lateral = h('nav.lateral', { 'aria-label': 'Navegação principal' },
    h('a.marca', { href: '#/inicio' }, h('span.marca-selo', { 'aria-hidden': 'true' }, 'ñ'), h('span', h('b', 'Español'), h('small', 'B2 → C2'))),
    NAV.map((g) => h('div.nav-grupo', h('h2', g.grupo), h('ul', g.itens.map((it) => {
      const c = it.contador ? h('span.contador', { hidden: true }) : null;
      if (c) contadorRevisar.push(c);
      return h('li', h('a.nav-link', { href: `#/${it.rota}`, dataset: { rota: it.rota } }, icone(it.icone), it.nome, c));
    })))),
    h('p.lateral-rodape', 'Seus dados ficam no seu PC.'));

  const busca = criarBusca();
  preparoEl = h('a.preparo', { href: '#/curso', hidden: true, 'aria-live': 'polite' });
  sequenciaEl = h('span.sequencia', { title: 'Dias seguidos de estudo' });
  avatarEl = h('a.avatar', { href: '#/perfil', 'aria-label': 'Perfil' });
  const topo = h('header.topo', busca, h('div.topo-acoes', preparoEl, sequenciaEl, avatarEl));
  principal = h('main.principal#conteudo', { tabindex: '-1' });

  const maisMenu = h('div.mais-menu', { hidden: true, id: 'mais-menu' },
    [['materiais', 'Materiais', 'material'], ['postits', 'Post-its', 'postit'], ['plano', 'Meu plano', 'plano'], ['evolucao', 'Minha evolução', 'evolucao'], ['perfil', 'Perfil', 'perfil']]
      .map(([r, n, i]) => h('a', { href: `#/${r}`, onclick: () => { maisMenu.hidden = true; } }, icone(i), n)));
  const cInf = h('span.contador', { hidden: true });
  contadorRevisar.push(cInf);
  const inferior = h('nav.inferior', { 'aria-label': 'Navegação' },
    h('a', { href: '#/inicio', dataset: { rota: 'inicio' } }, icone('inicio'), 'Início'),
    h('a', { href: '#/curso', dataset: { rota: 'curso' } }, icone('curso'), 'Curso'),
    h('a', { href: '#/revisar', dataset: { rota: 'revisar' } }, icone('revisar'), 'Revisar', cInf),
    h('a', { href: '#/vocabulario', dataset: { rota: 'vocabulario' } }, icone('vocab'), 'Vocabulário'),
    h('button', { type: 'button', 'aria-expanded': 'false', 'aria-controls': 'mais-menu', onclick: (e) => { maisMenu.hidden = !maisMenu.hidden; e.currentTarget.setAttribute('aria-expanded', String(!maisMenu.hidden)); } }, icone('mais'), 'Mais'));

  raiz.append(lateral, topo, principal, maisMenu, inferior);
  addEventListener('scroll', () => topo.classList.toggle('rolou', scrollY > 4), { passive: true });
  desenharAvatar();
}

// ---------- busca global (/ para focar, setas e Enter) ----------
function criarBusca() {
  const input = h('input', { type: 'search', placeholder: 'Buscar aulas, palavras, post-its…', 'aria-label': 'Busca global', autocomplete: 'off', role: 'combobox', 'aria-expanded': 'false', 'aria-controls': 'busca-lista' });
  const lista = h('ul.busca-resultados#busca-lista', { role: 'listbox', hidden: true });
  let itens = []; let sel = -1; let t = null;
  const fechar = () => { lista.hidden = true; input.setAttribute('aria-expanded', 'false'); sel = -1; };
  const marcar = () => [...lista.children].forEach((li, i) => li.setAttribute('aria-selected', String(i === sel)));
  input.addEventListener('input', () => {
    clearTimeout(t);
    const q = input.value.trim();
    if (q.length < 2) { fechar(); return; }
    t = setTimeout(async () => {
      try {
        itens = await api.get(`/api/busca?q=${encodeURIComponent(q)}`);
      } catch { itens = []; }
      limpar(lista);
      if (!itens.length) lista.append(h('li', h('a', { href: '#', onclick: (e) => e.preventDefault() }, h('span.detalhe', { style: { marginLeft: 0 } }, 'Nada encontrado.'))));
      itens.forEach((r) => lista.append(h('li', { role: 'option' }, h('a', { href: r.link, onclick: () => { fechar(); input.value = ''; } }, h('span.tipo', r.tipo), h('span', r.titulo), h('span.detalhe', r.detalhe || '')))));
      lista.hidden = false; input.setAttribute('aria-expanded', 'true'); sel = -1;
    }, 180);
  });
  input.addEventListener('keydown', (e) => {
    if (lista.hidden) return;
    if (e.key === 'ArrowDown') { sel = Math.min(itens.length - 1, sel + 1); marcar(); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { sel = Math.max(0, sel - 1); marcar(); e.preventDefault(); }
    else if (e.key === 'Enter' && itens[Math.max(0, sel)]) { location.hash = itens[Math.max(0, sel)].link; fechar(); input.value = ''; input.blur(); }
    else if (e.key === 'Escape') { fechar(); }
  });
  input.addEventListener('blur', () => setTimeout(fechar, 200));
  document.addEventListener('keydown', (e) => {
    if (e.key === '/' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName) && !document.activeElement?.isContentEditable) {
      e.preventDefault(); input.focus();
    }
  });
  return h('div.busca', { role: 'search' }, icone('busca'), input, h('kbd', '/'), lista);
}

// ---------- roteador ----------
async function rotear() {
  const rota = lerRota();
  if (!PAGINAS[rota.nome]) { location.hash = '#/inicio'; return; }
  for (const a of document.querySelectorAll('[data-rota]')) {
    const ativo = a.dataset.rota === rota.nome || (rota.nome === 'aula' && a.dataset.rota === 'curso') || (rota.nome === 'conjunto' && a.dataset.rota === 'revisar');
    if (ativo) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
  if (destruirAtual) { try { destruirAtual(); } catch { /* nada */ } destruirAtual = null; }
  estado.emEdicao = 0;
  rotaAtual = rota;
  limpar(principal).append(esqueleto(3));
  try {
    const mod = await PAGINAS[rota.nome]();
    if (rotaAtual !== rota) return;
    const pagina = h('div.pagina');
    const resultado = await mod.render(pagina, rota);
    if (rotaAtual !== rota) return;
    limpar(principal).append(pagina);
    destruirAtual = typeof resultado === 'function' ? resultado : null;
    if (!rota.params.get('parte')) { scrollTo(0, 0); }
    principal.focus({ preventScroll: true });
    document.title = `${pagina.querySelector('h1')?.textContent || 'Español'} · Español`;
  } catch (e) {
    console.error(e);
    limpar(principal).append(h('div.pagina', falha(e, rotear)));
  }
  atualizarCabecalho();
}

// ---------- fila: polling a cada 3 s, detecta troca de ID ----------
let ultimoIdAtual = null; let ultimasConcluidas = new Set(); let primeiraLeitura = true;
async function pollTarefa() {
  try {
    const t = await api.get('/api/tarefa');
    const idAtual = t.atual?.id || null;
    const novasConcluidas = t.ultimas.filter((x) => !ultimasConcluidas.has(x.id));
    const novosErros = t.erros.filter((x) => !ultimasConcluidas.has(x.id));
    const mudou = idAtual !== ultimoIdAtual || novasConcluidas.length || novosErros.length;
    estado.tarefa = t;
    if (preparoEl) {
      const ocupado = !!t.atual || t.proximas.length > 0;
      preparoEl.hidden = !ocupado;
      limpar(preparoEl);
      if (ocupado) preparoEl.append(h('span.ponto', { 'aria-hidden': 'true' }), h('span.preparo-texto', t.atual ? 'Preparando conteúdo' : `${t.proximas.length} na fila`));
      preparoEl.title = t.atual ? t.atual.titulo : '';
    }
    if (!primeiraLeitura) {
      for (const c of novasConcluidas) {
        if (c.tipo === 'preparar-aula') toast(`Aula pronta: ${c.params?.slug}`, { acao: { texto: 'Abrir', fn: () => ir(`#/aula/${c.params.slug}`) } });
        else if (c.tipo === 'reforco' && c.resultado?.conjuntoRef) toast('Seu reforço personalizado está pronto.', { acao: { texto: 'Praticar', fn: () => ir(`#/conjunto?ref=${encodeURIComponent(c.resultado.conjuntoRef)}`) } });
        else if (c.tipo === 'avaliacao' && c.resultado?.conjuntoRef) toast('A avaliação do módulo está pronta.', { acao: { texto: 'Fazer', fn: () => ir(`#/conjunto?ref=${encodeURIComponent(c.resultado.conjuntoRef)}`) } });
        else if (c.tipo === 'analise-material') toast('A análise do material terminou.', { acao: { texto: 'Ver', fn: () => ir(`#/materiais/${c.params.materialId}`) } });
        else if (c.tipo === 'vocabulario') toast(`Vocabulário novo: ${c.resultado?.criados ?? 0} cartões adicionados.`);
      }
      for (const e of novosErros) toast(`Não deu certo: ${e.titulo}. ${e.erro || ''}`.slice(0, 220), { tipo: 'erro', duracao: 8000 });
    }
    t.ultimas.concat(t.erros).forEach((x) => ultimasConcluidas.add(x.id));
    primeiraLeitura = false;
    ultimoIdAtual = idAtual;
    // atualiza só quem pediu, e nunca durante edição
    if (mudou) for (const fn of assinantesTarefa) { try { fn(t, { emEdicao: estado.emEdicao > 0 }); } catch { /* ignora */ } }
  } catch { /* servidor fora: tenta de novo */ }
}

export async function atualizarCabecalho() {
  try {
    const r = await api.get('/api/inicio-resumo-leve').catch(() => null);
    if (r) aplicarCabecalho(r);
  } catch { /* nada */ }
}

function aplicarCabecalho({ diasSeguidos, revisaoTotal }) {
  if (sequenciaEl) {
    limpar(sequenciaEl).append(icone('chama'), h('span.num', String(diasSeguidos)), h('span.rotulo', diasSeguidos === 1 ? 'dia' : 'dias'));
    sequenciaEl.setAttribute('aria-label', `${diasSeguidos} ${diasSeguidos === 1 ? 'dia seguido' : 'dias seguidos'} de estudo`);
  }
  for (const c of contadorRevisar) { c.hidden = !revisaoTotal; c.textContent = String(revisaoTotal); }
}

// ---------- tempo de estudo ativo ----------
let ultimaInteracao = Date.now();
['pointerdown', 'keydown', 'scroll', 'touchstart'].forEach((ev) => addEventListener(ev, () => { ultimaInteracao = Date.now(); }, { passive: true }));
setInterval(() => {
  const ativo = document.visibilityState === 'visible' && Date.now() - ultimaInteracao < 2.5 * 60_000;
  if (ativo && estado.perfil?.configurado) api.post('/api/diario/tempo', { minutos: 1 }).catch(() => {});
}, 60_000);

// ---------- início ----------
async function iniciar() {
  try {
    await atualizarPerfil();
  } catch (e) {
    limpar(document.getElementById('raiz')).append(h('div.boas-vindas', h('div.card', falha(e, iniciar))));
    return;
  }
  if (!estado.perfil.configurado) {
    const mod = await import('./paginas/configuracao.js');
    await mod.render(limpar(document.getElementById('raiz')), async () => {
      await atualizarPerfil();
      montarLayout();
      addEventListener('hashchange', rotear);
      location.hash = '#/aula/b2-m01-a01';
      rotear();
      iniciarPolling();
    });
    return;
  }
  montarLayout();
  addEventListener('hashchange', rotear);
  rotear();
  iniciarPolling();
}

function iniciarPolling() {
  pollTarefa();
  setInterval(pollTarefa, 3000);
  setInterval(atualizarCabecalho, 60_000);
  setInterval(lembreteDiario, 60_000);
  lembreteDiario();
}

// Lembrete diário: notificação do navegador quando permitida (computador);
// no iPhone o aviso é interno (o Início abre com a revisão do dia).
async function lembreteDiario() {
  try {
    const p = estado.perfil;
    if (!p?.configurado) return;
    const perfil = await api.get('/api/perfil');
    const n = perfil.perfil.notificacoes;
    if (!n.ativo) return;
    const agora = new Date();
    const [hh, mm] = n.hora.split(':').map(Number);
    if (agora.getHours() * 60 + agora.getMinutes() < hh * 60 + mm) return;
    const chave = `lembrete-${agora.toISOString().slice(0, 10)}`;
    let ja = false;
    try { ja = localStorage.getItem(chave) === '1'; } catch { /* sem armazenamento */ }
    if (ja) return;
    const r = await api.get('/api/inicio-resumo-leve');
    if (!r.revisaoTotal) return;
    try { localStorage.setItem(chave, '1'); } catch { /* nada */ }
    const texto = `${r.revisaoTotal} cartões esperam por você hoje.`;
    if ('Notification' in window && Notification.permission === 'granted' && document.visibilityState !== 'visible') {
      new Notification('Español: revisão do dia', { body: texto, icon: '/icones/icone.svg' });
    } else {
      toast(texto, { acao: { texto: 'Revisar', fn: () => ir('#/revisar/sessao') }, duracao: 9000 });
    }
  } catch { /* lembrete é opcional */ }
}

iniciar();
