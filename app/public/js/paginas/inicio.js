// Início: próximo passo, continue estudando, vocabulário de hoje, pontos para reforçar,
// últimas análises, post-it para relembrar, percurso e competências.
import { api } from '../api.js';
import { h, icone, capaAula, nivelEl, barra, vazio, assuntoLegivel, NOMES_ESTADO, NOMES_MODELO, NOMES_COMPETENCIA, plural, toastErro, toast } from '../ui.js';
import { aoMudarTarefa } from '../app.js';

export async function render(pag) {
  const d = await api.get('/api/inicio');
  const hora = new Date().getHours();
  const saud = hora < 12 ? 'Buenos días' : hora < 20 ? 'Buenas tardes' : 'Buenas noches';
  const dia = d.diario.diaAtual;

  pag.append(h('div.pagina-cabecalho',
    h('div', h('h1', `${saud}, ${d.nome || 'Josiane'}.`), h('p', fraseDoDia(d))),
    h('div.linha-flex', { 'aria-label': 'Meta de XP de hoje' },
      h('div.anel', { class: dia.xp >= d.diario.metaXP ? 'completo' : '', style: { '--p': Math.round(Math.min(1, dia.xp / d.diario.metaXP) * 100) } }, h('span.num', String(dia.xp))),
      h('div', h('b', `${dia.xp} de ${d.diario.metaXP} XP`), h('p.sutil', dia.xp >= d.diario.metaXP ? 'Meta do dia cumprida.' : 'Meta do dia')))));

  pag.append(proximoPasso(d));

  const col = h('div.grade-2');
  col.append(continuar(d), vocabularioHoje(d));
  pag.append(col);

  const col2 = h('div.grade-2');
  col2.append(reforcar(d), lembrar(d));
  pag.append(col2);

  if (d.ultimasAnalises.length) pag.append(analises(d));
  pag.append(percurso(d));

  // quando uma aula ficar pronta, atualiza só a lista "Continue estudando"
  return aoMudarTarefa(async (t, { emEdicao }) => {
    if (emEdicao) return;
    try {
      const novo = await api.get('/api/inicio');
      const antigo = pag.querySelector('#continuar');
      if (antigo) antigo.replaceWith(continuar(novo));
    } catch { /* mantém */ }
  });
}

function fraseDoDia(d) {
  const r = d.revisao;
  if (r.total && !d.plano.diaDeEstudar) return `Hoje não é dia de aula no seu plano, mas há ${plural(r.total, 'cartão', 'cartões')} para revisar (cerca de ${r.minutosEstimados} min).`;
  if (r.total) return `Você tem ${plural(r.total, 'cartão', 'cartões')} para revisar hoje, cerca de ${r.minutosEstimados} min.`;
  if (d.plano.diaDeEstudar) return `Seu plano de hoje tem ${d.plano.minutosDisponiveis} minutos.`;
  return 'Vocabulário em dia. Se quiser, adiante uma aula.';
}

function proximoPasso(d) {
  const r = d.revisao;
  if (r.total > 0) {
    return h('section.proximo-passo.vocab', { 'aria-labelledby': 'pp-t' },
      h('div',
        h('p.rotulo', 'Primeiro, o vocabulário de hoje'),
        h('h2#pp-t', `${plural(r.total, 'cartão', 'cartões')} · cerca de ${r.minutosEstimados} min`),
        h('div.numeros',
          h('div', h('b.num', String(r.revisao + r.aprendendo)), 'em consolidação'),
          h('div', h('b.num', String(r.novos)), r.novos === 1 ? 'palavra nova' : 'palavras novas'),
          h('div', h('b.num', String(r.dificeis)), r.dificeis === 1 ? 'difícil' : 'difíceis')),
        r.acumulo ? h('p', 'Há acúmulo de revisões; hoje entram menos palavras novas para você pôr em dia sem sobrecarga.') : null),
      h('a.btn.btn-grande', { href: '#/revisar/sessao' }, 'Começar revisão', icone('seta')));
  }
  const p = d.proxima;
  if (!p) return h('section.proximo-passo', h('div', h('h2', 'Você concluiu todo o catálogo.'), h('p', 'Continue com revisões, materiais e reforços.')));
  const pronta = ['pronta', 'em-andamento'].includes(p.estado);
  return h('section.proximo-passo', { 'aria-labelledby': 'pp-t' },
    h('div',
      h('p.rotulo', p.estado === 'em-andamento' ? 'Continue de onde parou' : 'Próxima aula'),
      h('h2#pp-t', p.titulo),
      h('p', `${p.nivel} · ${NOMES_MODELO[p.modelo]} · ${p.duracaoEstimada} min${pronta ? '' : ' · ' + NOMES_ESTADO[p.estado].toLowerCase()}`)),
    h('a.btn.btn-grande', { href: `#/aula/${p.id}` }, pronta ? (p.estado === 'em-andamento' ? 'Continuar aula' : 'Começar aula') : 'Abrir aula', icone('seta')));
}

function continuar(d) {
  const sec = h('section.card#continuar', { 'aria-labelledby': 'cont-t' },
    h('div.secao-titulo', h('h2#cont-t', 'Continue estudando'), h('a', { href: '#/curso' }, 'Ver curso')));
  if (!d.continuar.length) { sec.append(vazio({ titulo: 'Nada em andamento', texto: 'Abra o curso para escolher uma aula.', acao: h('a.btn', { href: '#/curso' }, 'Abrir curso') })); return sec; }
  for (const a of d.continuar) {
    const partes = a.secoesVistas?.length || 0;
    const pronta = ['pronta', 'em-andamento'].includes(a.estado);
    sec.append(h('div.linha-aula',
      capaAula(a.modelo),
      h('div',
        h('h3', a.titulo),
        h('p', a.descricao),
        h('div.meta', nivelEl(a.nivel), h('span', `${a.duracaoEstimada} min`), h('span.estado', { class: `estado-${a.estado}` }, NOMES_ESTADO[a.estado]),
          a.estado === 'em-andamento' ? barra(Math.min(1, partes / 5)) : null)),
      h('a.btn', { href: `#/aula/${a.id}`, class: pronta ? '' : 'btn-fantasma' }, pronta ? (a.estado === 'em-andamento' ? 'Continuar' : 'Começar') : 'Ver')));
  }
  return sec;
}

function vocabularioHoje(d) {
  const r = d.revisao;
  const sec = h('section.card', { 'aria-labelledby': 'voc-t' },
    h('div.secao-titulo', h('h2#voc-t', 'Vocabulário de hoje'), h('a', { href: '#/vocabulario' }, 'Biblioteca')));
  const linhas = [
    ['Previstas para hoje', r.revisao], ['Em aprendizagem', r.aprendendo], ['Palavras novas', `${r.novos} (limite ${r.limiteNovos}/dia)`], ['Já revisadas hoje', d.diario.diaAtual.cartoesRevisados],
  ];
  sec.append(h('ul.lista-simples', linhas.map(([k, v]) => h('li', h('span', k), h('b.num', String(v))))));
  if (d.dificeis.length) {
    sec.append(h('h3', { style: { margin: '16px 0 8px', fontSize: 'var(--t-sm)' } }, 'Palavras que preciso reforçar'),
      h('div.opcoes-chip', d.dificeis.slice(0, 6).map((c) => h('a.chip.chip-rosa', { href: `#/vocabulario?filtro=dificeis&cartao=${c.id}`, lang: 'es' }, c.palavra))));
  }
  sec.append(h('div.linha-flex', { style: { marginTop: '16px' } },
    r.total ? h('a.btn.btn-escuro', { href: '#/revisar/sessao' }, 'Começar revisão') : h('a.btn', { href: '#/revisar/sessao?extra=1' }, 'Sessão extra (opcional)')));
  return sec;
}

function reforcar(d) {
  const sec = h('section.card', { 'aria-labelledby': 'ref-t' }, h('div.secao-titulo', h('h2#ref-t', 'Pontos para reforçar'), h('a', { href: '#/revisar/erros' }, 'Banco de erros')));
  if (!d.frageis.length) {
    sec.append(h('p.texto-2', 'Ainda não há erros registrados. Eles aparecem aqui conforme você faz os exercícios, para virar reforço direcionado.'));
    return sec;
  }
  sec.append(h('p.sutil', 'Toque para praticar com exercícios novos sobre o assunto.'));
  sec.append(h('div.opcoes-chip', { style: { marginTop: '10px' } }, d.frageis.map((e) => h('button.chip', {
    type: 'button', class: e.estado === 'melhorando' ? 'chip-menta' : e.estado === 'recorrente' ? 'chip-coral' : 'chip-amarelo',
    title: `${e.estado} · ${e.reincidencias + 1} ocorrência(s)`,
    onclick: async (ev) => {
      const b = ev.currentTarget; b.disabled = true;
      try { await api.post('/api/reforco', { assuntos: [e.assunto], quantidade: 8 }); toast(`Reforço de "${assuntoLegivel(e.assunto)}" na fila.`); } catch (er) { toastErro(er); b.disabled = false; }
    },
  }, assuntoLegivel(e.assunto)))));
  return sec;
}

function lembrar(d) {
  const sec = h('section', { 'aria-labelledby': 'lem-t' });
  sec.append(h('div.secao-titulo', h('h2#lem-t', 'Para relembrar'), h('a', { href: '#/postits' }, 'Post-its')));
  const l = d.lembrar;
  if (!l) { sec.append(h('div.card', h('p.texto-2', 'Os post-its das aulas aparecem aqui para você relembrar as regras-chave.'))); return sec; }
  const p = l.postit;
  if (l.tipo === 'meu') {
    const corpo = h('div.corpo');
    const tpl = document.createElement('template');
    tpl.innerHTML = p.html; // html já sanitizado no servidor (lista branca sem atributos)
    corpo.append(tpl.content);
    sec.append(h('article.postit', { class: `postit-${p.cor}` }, h('h3', p.titulo), corpo));
  } else {
    sec.append(h('article.postit.postit-amarelo', h('h3', p.titulo), h('p', h('b', p.regra)), h('ul.corpo', { lang: 'es', style: { paddingLeft: '1.1em', margin: 0 } }, (p.exemplos || []).slice(0, 3).map((e) => h('li', e))), p.cuidado ? h('p.corpo', h('b', 'Cuidado: '), p.cuidado) : null));
  }
  return sec;
}

function analises(d) {
  return h('section.card', { 'aria-labelledby': 'an-t' },
    h('div.secao-titulo', h('h2#an-t', 'Últimas correções')),
    h('ul.lista-simples', d.ultimasAnalises.map((a) => h('li',
      h('span', h('b', `${a.nota}/100 `), h('span.texto-2', a.comentario.slice(0, 140) + (a.comentario.length > 140 ? '…' : ''))),
      a.ref.startsWith('aula:') ? h('a.btn.btn-fantasma', { href: `#/aula/${a.ref.slice(5)}?parte=praticar` }, 'Ver') : h('a.btn.btn-fantasma', { href: `#/conjunto?ref=${encodeURIComponent(a.ref)}` }, 'Ver')))));
}

function percurso(d) {
  const p = d.percurso;
  const sec = h('section.card', { 'aria-labelledby': 'per-t' }, h('div.secao-titulo', h('h2#per-t', 'Percurso'), h('a', { href: '#/evolucao' }, 'Minha evolução')));
  const g = h('div.grade-3');
  for (const n of ['B2', 'C1', 'C2']) {
    const x = p.porNivel[n];
    if (!x) continue;
    const feitas = x.feitas + x.puladas;
    g.append(h('div.pilha-sm', h('div.linha-flex', nivelEl(n), h('b.num', `${feitas} de ${x.total} aulas`)), barra(x.total ? feitas / x.total : 0),
      h('p.sutil', n === d.nivel ? 'Nível curricular atual' : n === 'B2' ? 'Ponto de partida' : 'Depois')));
  }
  sec.append(g);
  const comp = Object.entries(d.competencias || {});
  if (comp.length) {
    sec.append(h('h3', { style: { margin: '20px 0 8px', fontSize: 'var(--t-sm)' } }, 'Acertos por competência'),
      h('ul.lista-simples', comp.map(([k, v]) => h('li', h('span', NOMES_COMPETENCIA[k] || k), h('span.linha-flex', h('span.sutil', `${v.total} exercícios`), h('b.num', `${Math.round((v.certo / v.total) * 100)}%`))))));
  } else {
    sec.append(h('p.sutil', { style: { marginTop: '12px' } }, 'As competências aparecem aqui depois dos primeiros exercícios.'));
  }
  return sec;
}
