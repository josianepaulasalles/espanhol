// Minha evolução: só números reais. B2 é ponto de partida, não resultado de teste.
import { api } from '../api.js';
import { h, nivelEl, barra, vazio, pct, dataBr, minutos, assuntoLegivel, NOMES_COMPETENCIA } from '../ui.js';

export async function render(pag) {
  const d = await api.get('/api/evolucao');
  pag.append(h('div.pagina-cabecalho', h('div', h('h1', 'Minha evolução'), h('p', 'Tudo aqui vem do que você fez na plataforma. O B2 é o ponto de partida definido, não um resultado de teste.'))));

  const hist = d.historico;
  const ult28 = hist.slice(-28);
  const totalMin = hist.reduce((s, x) => s + x.minutos, 0);
  const semana = hist.slice(-7).reduce((s, x) => s + x.minutos, 0);
  pag.append(h('section.card', h('div.grade-3',
    h('div.metrica', h('b.num', minutos(semana)), h('span', 'estudados nos últimos 7 dias')),
    h('div.metrica', h('b.num', String(d.resumo.diasSeguidos)), h('span', `dias seguidos · melhor sequência ${d.resumo.melhorSequencia}`)),
    h('div.metrica', h('b.num', String(d.resumo.totalXP)), h('span', `XP no total · ${d.resumo.diasEstudados} dias de estudo`))),
  h('div', { style: { marginTop: '18px' } }, h('p.sutil', 'Minutos por dia (últimas 4 semanas)'),
    h('div.grafico-barras', { role: 'img', 'aria-label': `Tempo diário; total de ${minutos(totalMin)} em 8 semanas` }, ult28.map((x, i) => h('div', { class: i === ult28.length - 1 ? 'hoje' : '', style: { height: `${Math.min(100, (x.minutos / Math.max(1, ...ult28.map((y) => y.minutos))) * 100)}%` }, title: `${dataBr(x.dia)}: ${Math.round(x.minutos)} min` }))),
    h('div.grafico-legenda', h('span', dataBr(ult28[0].dia)), h('span', 'hoje')))));

  const g = h('div.grade-2');
  // percurso por nível
  const per = d.percurso;
  g.append(h('section.card.pilha-sm', h('h2', 'Nível curricular'),
    ['B2', 'C1', 'C2'].map((n) => { const x = per.porNivel[n]; const f = x.feitas + x.puladas; return h('div.pilha-sm', h('div.linha-flex', nivelEl(n), h('span', `${x.feitas} feitas · ${x.puladas} puladas · ${x.total} no total`)), barra(x.total ? f / x.total : 0)); }),
    h('p.sutil', 'Avançar de nível depende de várias evidências (exercícios, escrita, avaliações), não de XP ou do número de aulas.')));
  // vocabulário
  const v = d.vocabulario;
  g.append(h('section.card.pilha-sm', h('h2', 'Vocabulário'),
    h('ul.lista-simples', [['Cartões estudados', v.estudadas], ['Novos nesta semana', v.novasDaSemana], ['Revisões no total', v.revisoesTotal], ['Em consolidação', v.categorias.consolidacao], ['Dominados (vários acertos espaçados)', v.categorias.dominado], ['Lembrados nos últimos 30 dias', pct(v.taxaAcerto30)], ['Recuperação estimada média', pct(v.recuperacaoMedia)]].map(([k, x]) => h('li', h('span', k), h('b.num', String(x))))),
    h('p.sutil', v.fsrs.versao + ` · retenção-alvo ${Math.round(v.fsrs.retencaoAlvo * 100)}%`)));
  pag.append(g);

  // competências e assuntos
  const comp = Object.entries(d.exercicios.porCompetencia);
  const assuntos = Object.entries(d.exercicios.porAssunto).filter(([, x]) => x.total >= 2).sort((a, b) => a[1].certo / a[1].total - b[1].certo / b[1].total);
  const g2 = h('div.grade-2');
  g2.append(h('section.card.pilha-sm', h('h2', 'Competências'), comp.length
    ? comp.map(([k, x]) => h('div.pilha-sm', h('div.linha-flex', { style: { justifyContent: 'space-between' } }, h('span', NOMES_COMPETENCIA[k] || k), h('span.sutil', `${Math.round((x.certo / x.total) * 100)}% em ${x.total}`)), barra(x.certo / x.total)))
    : h('p.texto-2', 'Aparece depois dos primeiros exercícios.')));
  g2.append(h('section.card.pilha-sm', h('h2', 'Assuntos'), assuntos.length
    ? h('ul.lista-simples', assuntos.slice(0, 10).map(([k, x]) => h('li', h('span', assuntoLegivel(k)), h('span.sutil', `${Math.round((x.certo / x.total) * 100)}% em ${x.total}`))))
    : h('p.texto-2', 'Ainda há poucas respostas por assunto.'),
  h('p.sutil', `Banco de erros: ${d.erros.total} assuntos · ${d.erros.porEstado.consolidado || 0} consolidados · ${d.erros.porEstado.melhorando || 0} melhorando · ${(d.erros.porEstado.recorrente || 0) + (d.erros.porEstado.novo || 0)} pedindo atenção`)));
  pag.append(g2);

  // escrita: comparação de textos
  pag.append(h('section.card.pilha-sm', h('h2', 'Produção escrita e respostas abertas'), d.escritas.length
    ? h('ul.lista-simples', d.escritas.slice(-12).reverse().map((e) => h('li', h('span', `${dataBr(e.em)} · ${e.exercicioId === 'escrever' ? 'texto' : 'resposta aberta'} · ${e.palavras} palavras`), h('b.num', `${e.nota}/100`))))
    : h('p.texto-2', 'Suas produções corrigidas aparecem aqui, para comparar a evolução entre versões.')));

  // avaliações
  pag.append(h('section.card.pilha-sm', h('h2', 'Avaliações de módulo'), d.avaliacoes.length
    ? h('ul.lista-simples', d.avaliacoes.map((a) => h('li', h('span', `${a.titulo} · ${dataBr(a.em)}`), h('b.num', `${a.pontuacao}%`))))
    : vazio({ titulo: 'Nenhuma avaliação ainda', texto: 'Ao concluir um módulo, o curso oferece a avaliação. Ela é interna, não é certificação oficial.' })));
}
