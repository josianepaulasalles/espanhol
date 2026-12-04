// Biblioteca de vocabulário: filtros, busca, palavras difíceis, edição, suspensão, exclusão e métricas.
import { api } from '../api.js';
import { h, icone, limpar, vazio, toast, toastErro, confirmar, modal, pct, dataBr, plural, barra } from '../ui.js';
import { falar, temVoz } from '../voz.js';
import { criarCartao } from './aula.js';

const FILTROS = [
  ['todas', 'Todas'], ['novas', 'Novas'], ['previstas', 'Previstas hoje'], ['dificeis', 'Difíceis'], ['consolidacao', 'Em consolidação'],
  ['dominadas', 'Dominadas'], ['falsos-cognatos', 'Falsos cognatos'], ['expressoes', 'Expressões'], ['profissional', 'Profissional'], ['conectores', 'Conectores'], ['suspensas', 'Suspensas'],
];
const ESTADO_NOME = { novo: 'nova', aprendendo: 'aprendendo', revisao: 'em revisão', reaprendendo: 'reaprendendo' };
let f = { filtro: 'todas', busca: '', nivel: '', tag: '', origem: '' };

export async function render(pag, rota) {
  if (rota.params.get('filtro')) f.filtro = rota.params.get('filtro');
  const abrir = rota.params.get('cartao');
  const met = await api.get('/api/cartoes/metricas');
  pag.append(h('div.pagina-cabecalho', h('div', h('h1', 'Vocabulário'), h('p', `${met.total} cartões · ${met.estudadas} já estudados. A revisão diária usa o FSRS; dominar exige vários acertos espaçados, não um só.`)),
    h('div.linha-flex', h('button.btn', { type: 'button', onclick: () => criarCartao('', '', null, 'manual') }, icone('mais-simples'), 'Novo cartão'),
      h('button.btn', { type: 'button', onclick: gerarVocabulario }, 'Gerar vocabulário novo'))));

  pag.append(metricasEl(met));
  const barraFiltros = h('div.pilha-sm');
  const lista = h('div.pilha-sm', { 'aria-live': 'polite' });
  pag.append(barraFiltros, lista);

  async function carregar() {
    limpar(lista).append(h('div.esqueleto'));
    const q = new URLSearchParams(Object.entries(f).filter(([, v]) => v));
    const d = await api.get(`/api/cartoes?${q}`);
    desenharFiltros(d);
    limpar(lista);
    if (f.filtro === 'dificeis' && d.cartoes.length) {
      lista.append(h('div.card.pilha-sm', h('h2', 'Palavras que preciso reforçar'),
        h('p.texto-2', 'Erros frequentes ou recentes, baixa recuperação, confusão com palavras parecidas ou interferência do português. Peça exercícios novos com elas — frases inéditas, lacunas, comparação e associação.'),
        h('div', h('button.btn.btn-escuro', { type: 'button', onclick: async (e) => {
          e.currentTarget.disabled = true;
          try { await api.post('/api/reforco', { cartaoIds: d.cartoes.slice(0, 12).map((c) => c.id), assuntos: [], quantidade: 12, foco: 'palavras difíceis do vocabulário', competencia: 'lexico' }); toast('Exercícios com as palavras difíceis na fila.'); } catch (er) { toastErro(er); }
        } }, 'Praticar essas palavras com exercícios novos'))));
    }
    if (!d.cartoes.length) {
      lista.append(vazio({ titulo: 'Nenhum cartão aqui', texto: f.busca ? 'Tente outra busca.' : 'Este filtro ainda está vazio.' }));
      return;
    }
    lista.append(h('p.sutil', `${plural(d.total, 'cartão', 'cartões')}${d.total > d.cartoes.length ? ` (mostrando ${d.cartoes.length})` : ''}`));
    for (const c of d.cartoes) lista.append(linhaCartao(c, carregar));
    if (abrir) { const el = document.getElementById(`c-${abrir}`); if (el) { el.open = true; el.scrollIntoView({ block: 'center' }); } }
  }

  function desenharFiltros(d) {
    limpar(barraFiltros).append(
      h('div.opcoes-chip', { role: 'group', 'aria-label': 'Filtros' }, FILTROS.map(([k, n]) => h('button.chip', { type: 'button', 'aria-pressed': String(f.filtro === k), class: f.filtro === k ? 'chip-coral' : '', onclick: () => { f.filtro = k; carregar(); } }, `${n} ${d.contagens[k] ?? ''}`))),
      h('div.filtros',
        h('input.entrada', { type: 'search', placeholder: 'Buscar palavra, significado, exemplo…', 'aria-label': 'Buscar no vocabulário', value: f.busca, style: { flex: '1', minWidth: '180px', width: 'auto' }, onchange: (e) => { f.busca = e.target.value; carregar(); } }),
        h('select.entrada', { 'aria-label': 'Nível', style: { width: 'auto' }, onchange: (e) => { f.nivel = e.target.value; carregar(); } }, [['', 'Todos os níveis'], ['B2', 'B2'], ['C1', 'C1'], ['C2', 'C2']].map(([v, t]) => h('option', { value: v, selected: f.nivel === v }, t))),
        h('select.entrada', { 'aria-label': 'Assunto', style: { width: 'auto' }, onchange: (e) => { f.tag = e.target.value; carregar(); } }, [['', 'Todos os assuntos'], ...Object.entries(d.tags).sort((a, b) => b[1] - a[1]).slice(0, 40).map(([t, n]) => [t, `${t.replace(/-/g, ' ')} (${n})`])].map(([v, t]) => h('option', { value: v, selected: f.tag === v }, t))),
        h('select.entrada', { 'aria-label': 'Origem', style: { width: 'auto' }, onchange: (e) => { f.origem = e.target.value; carregar(); } }, [['', 'Todas as origens'], ['banco-inicial', 'Banco inicial'], ['aula', 'Aulas'], ['leitura', 'Leituras'], ['erro', 'Erros e reforços'], ['material', 'Materiais'], ['manual', 'Manual'], ['claude', 'Gerado']].map(([v, t]) => h('option', { value: v, selected: f.origem === v }, t)))));
  }
  await carregar();
}

function metricasEl(m) {
  const cat = m.categorias;
  const total = Math.max(1, m.total);
  return h('section.card', { 'aria-label': 'Métricas do vocabulário' },
    h('div.grade-3',
      h('div.metrica', h('b.num', String(m.revisoesHoje)), h('span', `revisões hoje · ${m.revisoesSemana} na semana`)),
      h('div.metrica', h('b.num', pct(m.taxaAcerto30)), h('span', `lembradas nos últimos 30 dias (${m.revisoes30} revisões)`)),
      h('div.metrica', h('b.num', pct(m.recuperacaoMedia)), h('span', 'recuperação estimada média (FSRS)'))),
    h('div.pilha-sm', { style: { marginTop: '18px' } },
      h('div.linha-flex', { style: { justifyContent: 'space-between' } }, h('span.sutil', `Novas ${cat.novo} · em consolidação ${cat.consolidacao} · dominadas ${cat.dominado}${cat.suspenso ? ` · suspensas ${cat.suspenso}` : ''}`), h('span.sutil', `${m.novasDaSemana} novas nesta semana`)),
      barra((cat.consolidacao + cat.dominado) / total, 'barra-menta')),
    h('div', { style: { marginTop: '18px' } }, h('p.sutil', 'Revisões previstas nos próximos 7 dias'),
      h('div.grafico-barras', { style: { height: '64px' }, role: 'img', 'aria-label': m.carga7dias.map((x) => `${dataBr(x.dia)}: ${x.n}`).join(', ') },
        m.carga7dias.map((x, i) => h('div', { class: i === 0 ? 'hoje' : '', style: { height: `${Math.min(100, (x.n / Math.max(1, ...m.carga7dias.map((y) => y.n))) * 100)}%` }, title: `${dataBr(x.dia)}: ${x.n}` }))),
      h('div.grafico-legenda', m.carga7dias.map((x) => h('span', dataBr(x.dia))))));
}

function linhaCartao(c, recarregar) {
  const f = c.fsrs;
  const due = new Date(f.due);
  const prox = f.state === 0 ? 'ainda não estudada' : `próxima revisão ${due.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}`;
  return h('details.card-plano', { id: `c-${c.id}` },
    h('summary', { style: { cursor: 'pointer', listStyle: 'none' } }, h('div.linha-flex', { style: { justifyContent: 'space-between' } },
      h('div', h('b', { lang: 'es' }, c.palavra), h('span.texto-2', ` · ${c.significadoPt}`)),
      h('div.linha-flex', c.falsoCognato ? h('span.chip.chip-amarelo', 'falso cognato') : null, c.dificuldade?.pontos >= 4 ? h('span.chip.chip-coral', 'difícil') : null,
        h('span.chip', c.suspenso ? 'suspensa' : c.categoria === 'dominado' ? 'dominada' : ESTADO_NOME[c.estadoNome] || c.estadoNome)))),
    h('div.pilha-sm', { style: { marginTop: '12px' } },
      h('p', { lang: 'es' }, c.exemplo), c.exemploPt ? h('p.sutil', c.exemploPt) : null,
      c.definicaoEs ? h('p.sutil', { lang: 'es' }, c.definicaoEs) : null,
      c.falsoCognato && c.notaFalsoCognato ? h('p.ficha-aviso', c.notaFalsoCognato) : null,
      c.dificuldade?.motivos?.length ? h('p.sutil', `Por que está difícil: ${c.dificuldade.motivos.join(', ')}.`) : null,
      h('p.sutil', `${c.nivel} · ${prox} · ${c.stats.acertos} acertos · ${c.stats.erros} erros · estabilidade ${f.stability ? f.stability.toFixed(1) + ' dias' : '—'} · dificuldade ${f.difficulty ? f.difficulty.toFixed(1) : '—'}${c.recuperacao != null ? ` · recuperação ${Math.round(c.recuperacao * 100)}%` : ''} · origem: ${c.origem.tipo}`),
      h('div.acoes-pos',
        temVoz() ? h('button.btn.btn-fantasma', { type: 'button', onclick: () => falar(c.palavra + '. ' + c.exemplo) }, icone('som'), 'Ouvir') : null,
        h('button.btn', { type: 'button', onclick: () => editar(c, recarregar) }, icone('lapis'), 'Editar'),
        h('button.btn', { type: 'button', onclick: () => historico(c) }, 'Histórico'),
        h('button.btn', { type: 'button', onclick: async () => { try { await api.put(`/api/cartoes/${c.id}`, { suspenso: !c.suspenso }); toast(c.suspenso ? 'Cartão reativado.' : 'Cartão suspenso: não aparece nas revisões.'); recarregar(); } catch (e) { toastErro(e); } } }, c.suspenso ? 'Reativar' : 'Suspender'),
        h('button.btn.btn-perigo', { type: 'button', onclick: async () => {
          if (!(await confirmar({ titulo: `Excluir "${c.palavra}"?`, texto: 'O cartão e o agendamento somem. O histórico de revisões fica guardado. Isso não pode ser desfeito.', ok: 'Excluir', perigo: true }))) return;
          try { await api.del(`/api/cartoes/${c.id}?confirmar=1`); toast('Cartão excluído.'); recarregar(); } catch (e) { toastErro(e); }
        } }, icone('lixo'), 'Excluir'))));
}

function editar(c, recarregar) {
  const campo = (rot, nome, valor, area = false, lang = null) => h('label.campo', h('span', rot), area ? h('textarea.entrada', { name: nome, rows: '2', lang }, valor || '') : h('input.entrada', { name: nome, value: valor || '', lang }));
  const form = h('form.pilha',
    campo('Palavra', 'palavra', c.palavra, false, 'es'), campo('Significado (pt)', 'significadoPt', c.significadoPt), campo('Definição (es)', 'definicaoEs', c.definicaoEs, true, 'es'),
    campo('Exemplo', 'exemplo', c.exemplo, true, 'es'), campo('Tradução do exemplo', 'exemploPt', c.exemploPt, true),
    campo('Frase com lacuna (use ___)', 'lacuna', c.lacuna, true, 'es'), campo('Resposta da lacuna', 'respostaLacuna', c.respostaLacuna, false, 'es'),
    campo('Colocações (separe por ;)', 'colocacoes', (c.colocacoes || []).join('; '), false, 'es'));
  const salvar = h('button.btn.btn-primario', { type: 'button' }, 'Salvar');
  const dlg = modal('Editar cartão', form, { acoes: [salvar] });
  salvar.addEventListener('click', async () => {
    const v = Object.fromEntries(new FormData(form));
    v.colocacoes = String(v.colocacoes || '').split(';').map((x) => x.trim()).filter(Boolean);
    if (!v.lacuna) { v.lacuna = null; v.respostaLacuna = null; }
    salvar.disabled = true;
    try { await api.put(`/api/cartoes/${c.id}`, v); dlg.close(); toast('Cartão salvo. O progresso foi mantido.'); recarregar(); } catch (e) { toastErro(e); salvar.disabled = false; }
  });
}

async function historico(c) {
  const revs = await api.get(`/api/cartoes/${c.id}/historico`).catch(() => []);
  const NOTAS = { 1: 'Não lembrei', 2: 'Difícil', 3: 'Lembrei', 4: 'Fácil' };
  modal(`Histórico — ${c.palavra}`, revs.length
    ? h('ul.lista-simples', revs.slice().reverse().map((r) => h('li', h('span', `${new Date(r.em).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })} · ${r.modo}`), h('span', h('b', NOTAS[r.nota]), h('span.sutil', ` → ${r.depois.scheduled_days ? r.depois.scheduled_days + ' d' : 'minutos'}`)))))
    : h('p.texto-2', 'Este cartão ainda não foi revisado.'));
}

function gerarVocabulario() {
  const tema = h('input.entrada', { placeholder: 'Ex.: reuniões de trabalho, finanças, meio ambiente' });
  const nivel = h('select.entrada', ['B2', 'C1', 'C2'].map((n) => h('option', { value: n }, n)));
  const qtd = h('select.entrada', [10, 15, 20, 30].map((n) => h('option', { value: n, selected: n === 15 }, `${n} cartões`)));
  const ok = h('button.btn.btn-primario', { type: 'button' }, 'Gerar');
  const dlg = modal('Gerar vocabulário novo', h('div.pilha', h('label.campo', h('span', 'Tema (opcional)'), tema), h('label.campo', h('span', 'Nível'), nivel), h('label.campo', h('span', 'Quantidade'), qtd),
    h('p.sutil', 'O Claude cria cartões sem repetir os que você já tem. Os novos entram respeitando o limite diário de palavras novas.')), { acoes: [ok] });
  ok.addEventListener('click', async () => {
    ok.disabled = true;
    try { await api.post('/api/vocabulario/gerar', { tema: tema.value, nivel: nivel.value, quantidade: Number(qtd.value) }); dlg.close(); toast('Pedido na fila. Aviso quando os cartões chegarem.'); } catch (e) { toastErro(e); ok.disabled = false; }
  });
}
