// Revisar: revisões previstas, sessão de cartões, banco de erros, revisão cumulativa,
// reforços personalizados e explicações.
import { api } from '../api.js';
import { h, icone, limpar, vazio, toast, toastErro, assuntoLegivel, dataBr, plural, NOMES_COMPETENCIA, textoRico } from '../ui.js';
import { iniciarSessao } from '../componentes/sessao.js';
import { aoMudarTarefa } from '../app.js';

const ESTADOS = { novo: ['Novo', 'chip-amarelo'], recorrente: ['Recorrente', 'chip-coral'], 'em-reforco': ['Em reforço', 'chip-lilas'], melhorando: ['Melhorando', 'chip-ciano'], consolidado: ['Consolidado', 'chip-menta'] };
const TIPOS_ERRO = { gramatica: 'gramática', lexico: 'vocabulário', ortografia: 'ortografia', acentuacao: 'acentuação', 'interferencia-pt': 'interferência do português', registro: 'registro', coesao: 'coesão', coerencia: 'coerência', pragmatica: 'pragmática', compreensao: 'compreensão' };

export async function render(pag, rota) {
  const sub = rota.partes[0];
  if (sub === 'sessao') {
    const fim = await iniciarSessao(pag, { extra: rota.params.get('extra') === '1' });
    pag.prepend(h('h1.sr-only', 'Revisão de vocabulário'));
    return fim;
  }
  if (sub === 'erros') return bancoDeErros(pag, rota);
  if (sub === 'cumulativa') {
    const r = await api.post('/api/revisao-cumulativa').catch((e) => ({ erro: e }));
    if (r.erro) { pag.append(h('h1', 'Revisão cumulativa'), vazio({ titulo: 'Ainda não há o que revisar', texto: r.erro.message, acao: h('a.btn.btn-primario', { href: '#/curso' }, 'Ir para o curso') })); return undefined; }
    location.replace(`#/conjunto?ref=${encodeURIComponent(r.ref)}`);
    return undefined;
  }
  if (sub === 'explicacoes') return explicacoes(pag);
  return painel(pag);
}

async function painel(pag) {
  const [prev, err, conjs, met] = await Promise.all([
    api.get('/api/plano/hoje').then((p) => p), api.get('/api/erros'), api.get('/api/conjuntos'), api.get('/api/cartoes/metricas'),
  ]);
  const rev = await api.get('/api/inicio-resumo-leve');
  pag.append(h('div.pagina-cabecalho', h('div', h('h1', 'Revisar'), h('p', 'Tudo o que volta para a memória: cartões, erros, revisões cumulativas e reforços feitos para você.'))));
  pag.append(h('section.proximo-passo.vocab', h('div', h('p.rotulo', 'Cartões de hoje'), h('h2', rev.revisaoTotal ? plural(rev.revisaoTotal, 'cartão previsto', 'cartões previstos') : 'Em dia'),
    h('p', `${met.revisoesHoje} revisões feitas hoje · ${met.revisoesSemana} nesta semana · recuperação média ${met.recuperacaoMedia === null ? '—' : Math.round(met.recuperacaoMedia * 100) + '%'}`)),
  h('a.btn.btn-grande', { href: rev.revisaoTotal ? '#/revisar/sessao' : '#/revisar/sessao?extra=1' }, rev.revisaoTotal ? 'Começar revisão' : 'Sessão extra', icone('seta'))));
  void prev;

  const g = h('div.grade-2');
  const frag = err.frageis;
  g.append(h('section.card', h('div.secao-titulo', h('h2', 'Erros que voltam'), h('a', { href: '#/revisar/erros' }, 'Banco de erros')),
    frag.length ? h('ul.lista-simples', frag.slice(0, 6).map((e) => h('li', h('span', h('b', assuntoLegivel(e.assunto)), h('br'), h('span.sutil', `${e.reincidencias + 1} ocorrência(s) · ${(ESTADOS[e.estado] || [e.estado])[0]}`)),
      h('button.btn', { type: 'button', onclick: (ev) => pedirReforco([e.assunto], ev.currentTarget) }, 'Reforçar'))))
      : h('p.texto-2', 'Nenhum erro registrado ainda.')));
  g.append(h('section.card', h('h2', 'Revisão cumulativa'), h('p', 'Exercícios já vistos, misturados, com prioridade para o que você mais erra. Funciona sem gerar nada novo.'),
    h('div.linha-flex', { style: { marginTop: '14px' } }, h('a.btn.btn-escuro', { href: '#/revisar/cumulativa' }, 'Montar revisão cumulativa'), h('a.btn', { href: '#/postits' }, 'Rever post-its'))));
  pag.append(g);

  const personalizados = conjs.filter((c) => ['reforco', 'revisao-cumulativa', 'avaliacao'].includes(c.tipo));
  pag.append(h('section.card', h('div.secao-titulo', h('h2', 'Sessões personalizadas'), h('a', { href: '#/revisar/explicacoes' }, 'Explicações')),
    personalizados.length ? h('ul.lista-simples', personalizados.slice(0, 12).map((c) => h('li',
      h('span', h('b', c.titulo), h('br'), h('span.sutil', `${{ reforco: 'Reforço', 'revisao-cumulativa': 'Revisão cumulativa', avaliacao: 'Avaliação' }[c.tipo]} · ${c.n} exercícios · ${dataBr(c.criadoEm)}`)),
      h('a.btn', { href: `#/conjunto?ref=${encodeURIComponent(c.ref)}` }, 'Abrir'))))
      : h('p.texto-2', 'Os reforços que você pedir aparecem aqui.'),
    h('div.linha-flex', { style: { marginTop: '14px' } }, h('button.btn', { type: 'button', onclick: (e) => pedirReforco([], e.currentTarget, 'os assuntos frágeis da estudante') }, 'Pedir reforço dos meus pontos frágeis'))));

  return aoMudarTarefa(async (t, { emEdicao }) => { if (!emEdicao && t.ultimas.some((x) => x.tipo === 'reforco')) location.hash = `#/revisar?t=${Date.now()}`; });
}

async function pedirReforco(assuntos, botao, foco = '') {
  botao.disabled = true;
  try { await api.post('/api/reforco', { assuntos, quantidade: 10, foco }); toast('Reforço na fila. Aviso quando estiver pronto.'); } catch (e) { toastErro(e); botao.disabled = false; }
}

async function bancoDeErros(pag, rota) {
  const d = await api.get('/api/erros');
  const foco = rota.params.get('assunto');
  pag.append(h('div.pagina-cabecalho', h('div', h('a.sutil', { href: '#/revisar', style: { textDecoration: 'none' } }, '← Revisar'), h('h1', 'Banco de erros'),
    h('p', 'Cada assunto guarda as ocorrências, as reincidências e as evidências de melhora. Um acerto isolado não consolida nada: são precisos vários acertos seguidos, em dias diferentes.'))));
  const r = d.resumo;
  pag.append(h('div.opcoes-chip', Object.entries(ESTADOS).map(([k, [n, cl]]) => h('span.chip', { class: cl }, `${n}: ${r.porEstado[k] || 0}`))));
  if (!d.erros.length) { pag.append(vazio({ titulo: 'Nenhum erro registrado', texto: 'Quando você errar um exercício, o assunto aparece aqui com a explicação.', acao: h('a.btn.btn-primario', { href: '#/curso' }, 'Ir para o curso') })); return undefined; }
  const ordenados = [...d.erros].sort((a, b) => (a.assunto === foco ? -1 : b.assunto === foco ? 1 : 0) || String(b.ultimaOcorrencia).localeCompare(String(a.ultimaOcorrencia)));
  for (const e of ordenados) {
    const [nome, cl] = ESTADOS[e.estado] || [e.estado, ''];
    const tipos = Object.entries(e.tiposErro || {}).sort((a, b) => b[1] - a[1]).map(([t, n]) => `${TIPOS_ERRO[t] || t} (${n})`).join(', ');
    pag.append(h('details.card', { open: e.assunto === foco || undefined, id: `erro-${e.id}` },
      h('summary', { style: { cursor: 'pointer', listStyle: 'none' } }, h('div.linha-flex', { style: { justifyContent: 'space-between' } },
        h('div', h('h2', { style: { fontSize: 'var(--t-md)' } }, assuntoLegivel(e.assunto)), h('p.sutil', `${NOMES_COMPETENCIA[e.competencia] || e.competencia} · ${e.nivel} · ${e.reincidencias + 1} ocorrência(s) · última em ${dataBr(e.ultimaOcorrencia)}`)),
        h('span.chip', { class: cl }, nome))),
      h('div.pilha-sm', { style: { marginTop: '14px' } },
        h('p.sutil', `Tipos de erro: ${tipos || '—'} · acertos desde o último erro: ${e.acertosDesdeUltimoErro}`),
        h('ul.lista-simples', e.ocorrencias.slice(-5).reverse().map((o) => h('li', { style: { display: 'block' } },
          h('p', h('span.correcao-trecho', { lang: 'es' }, o.resposta || '—'), ' → ', h('b', { lang: 'es' }, o.correcao || '')),
          o.explicacao ? h('p.sutil', o.explicacao) : null, h('p.sutil', dataBr(o.em))))),
        e.evidenciasMelhora?.length ? h('p.alerta.alerta-certo', icone('certo'), `Evidência de melhora: ${e.evidenciasMelhora.at(-1).acertosSeguidos} acertos seguidos em ${dataBr(e.evidenciasMelhora.at(-1).em)}.`) : null,
        h('div.acoes-pos',
          h('button.btn.btn-escuro', { type: 'button', onclick: (ev) => pedirReforco([e.assunto], ev.currentTarget) }, 'Praticar mais'),
          h('button.btn', { type: 'button', onclick: async (ev) => { ev.currentTarget.disabled = true; try { await api.post('/api/explicar', { assunto: e.assunto, contexto: { ocorrencias: e.ocorrencias.slice(-3).map((o) => ({ resposta: o.resposta, correcao: o.correcao })) } }); toast('Explicação pedida.'); } catch (er) { toastErro(er); } } }, 'Explicar de outra forma'),
          h('button.btn', { type: 'button', onclick: async (ev) => { ev.currentTarget.disabled = true; try { await api.post('/api/reforco', { assuntos: [e.assunto], quantidade: 8, dificuldade: 'mais-facil' }); toast('Reforço mais fácil na fila.'); } catch (er) { toastErro(er); } } }, 'Mais fácil'),
          h('button.btn', { type: 'button', onclick: async (ev) => { ev.currentTarget.disabled = true; try { await api.post('/api/reforco', { assuntos: [e.assunto], quantidade: 8, dificuldade: 'mais-dificil' }); toast('Reforço mais difícil na fila.'); } catch (er) { toastErro(er); } } }, 'Mais difícil')))));
  }
  return undefined;
}

async function explicacoes(pag) {
  const lista = await api.get('/api/analises');
  pag.append(h('div.pagina-cabecalho', h('div', h('a.sutil', { href: '#/revisar', style: { textDecoration: 'none' } }, '← Revisar'), h('h1', 'Explicações'), h('p', 'Explicações de outra forma que você pediu.'))));
  if (!lista.length) { pag.append(vazio({ titulo: 'Nenhuma explicação ainda', texto: 'Use "Explicar de outra forma" num exercício ou no banco de erros.' })); return aoMudarTarefa(() => { location.hash = `#/revisar/explicacoes?t=${Date.now()}`; }); }
  for (const a of lista) {
    pag.append(h('article.card.pilha-sm', h('h2', { style: { fontSize: 'var(--t-md)' } }, a.titulo), h('p.sutil', `${assuntoLegivel(a.assunto)} · ${dataBr(a.criadoEm)}`),
      h('div.leitura', textoRico(a.explicacao)),
      a.exemplos?.length ? h('ul.exemplos', a.exemplos.map((x) => h('li', h('span'), h('div', h('div.es', { lang: 'es' }, x.es), x.pt ? h('div.pt', x.pt) : null)))) : null));
  }
  return aoMudarTarefa((t, { emEdicao }) => { if (!emEdicao && t.ultimas.some((x) => x.tipo === 'explicar')) location.hash = `#/revisar/explicacoes?t=${Date.now()}`; });
}

export { limpar };
