// Meu plano: diário e semanal, concluídos/pendentes, tempo estimado e real.
import { api } from '../api.js';
import { h, icone, limpar, toastErro, dataBr, minutos, NOMES_COMPETENCIA } from '../ui.js';

const DIAS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

export async function render(pag) {
  const [hoje, semana] = await Promise.all([api.get('/api/plano/hoje'), api.get('/api/plano/semana')]);
  pag.append(h('div.pagina-cabecalho', h('div', h('h1', 'Meu plano'),
    h('p', 'Montado a cada dia com o seu tempo, as revisões pendentes, os erros e o equilíbrio entre leitura, escuta, produção e estudo da língua.')),
    h('a.btn', { href: '#/perfil' }, 'Ajustar disponibilidade')));
  const listaHoje = h('section.card');
  pag.append(listaHoje);
  desenharHoje(listaHoje, hoje);

  pag.append(h('section.card', h('div.secao-titulo', h('h2', 'Esta semana'), h('span.sutil', `${minutos(semana.realSemana)} estudados de ${minutos(semana.minutosSemana)} planejados`)),
    h('div.grafico-barras', { role: 'img', 'aria-label': semana.dias.map((x) => `${DIAS[new Date(x.dia + 'T12:00:00').getDay()]}: ${Math.round(x.real)} de ${x.planejado} minutos`).join('; ') },
      semana.dias.map((x) => h('div', { class: x.hoje ? 'hoje' : '', style: { height: `${Math.min(100, (x.real / Math.max(1, ...semana.dias.map((y) => Math.max(y.real, y.planejado)))) * 100)}%`, opacity: x.estudar ? 1 : 0.55 }, title: `${Math.round(x.real)} min` }))),
    h('div.grafico-legenda', semana.dias.map((x) => h('span', { style: { fontWeight: x.hoje ? 700 : 400 } }, DIAS[new Date(x.dia + 'T12:00:00').getDay()]))),
    h('ul.lista-simples', { style: { marginTop: '14px' } }, semana.dias.map((x) => h('li',
      h('span', `${DIAS[new Date(x.dia + 'T12:00:00').getDay()]} ${dataBr(x.dia)}${x.estudar ? '' : ' · só vocabulário'}`),
      h('span.sutil', `${Math.round(x.real)}/${x.planejado} min · ${x.cartoes} cartões · ${x.aulas.length} aula(s) · ${x.xp} XP`))))));

  const p = semana.projecao;
  pag.append(h('section.card', h('h2', 'Objetivos e projeção'),
    semana.objetivos?.length ? h('div.opcoes-chip', { style: { margin: '10px 0' } }, semana.objetivos.map((o) => h('span.chip.chip-lilas', o))) : null,
    semana.objetivosTexto ? h('p.texto-2', semana.objetivosTexto) : null,
    h('p', { style: { marginTop: '10px' } }, p.semanasEstimadas ? `No ritmo do seu plano, as aulas restantes do ${p.nivel} (${minutos(p.minutosRestantesDeAula)}) levam cerca de ${p.semanasEstimadas} semanas.` : 'Defina sua disponibilidade para ver a projeção.'),
    h('p.sutil', p.aviso)));
}

function desenharHoje(box, hoje) {
  limpar(box).append(h('div.secao-titulo', h('h2', `Hoje · ${hoje.diaDeEstudar ? `${hoje.minutosDisponiveis} min disponíveis` : 'dia sem aula no seu plano'}`),
    h('span.sutil', `${hoje.concluidos} de ${hoje.itens.length} feitos · ${Math.round(hoje.minutosReais)} min estudados`)));
  if (!hoje.itens.length) box.append(h('p.texto-2', 'Nada planejado para hoje.'));
  box.append(h('ul.lista-simples', hoje.itens.map((it) => h('li',
    h('div.linha-flex', { style: { alignItems: 'flex-start', flexWrap: 'nowrap' } },
      h('input', { type: 'checkbox', checked: !!it.feito, 'aria-label': `Marcar "${it.titulo}" como feito`, style: { width: '20px', height: '20px', marginTop: '3px', accentColor: 'var(--certo)' },
        onchange: async (e) => { try { desenharHoje(box, await api.post('/api/plano/item', { id: it.id, feito: e.target.checked })); } catch (er) { toastErro(er); } } }),
      h('div', h('a', { href: it.link, style: { fontWeight: 650, color: 'var(--tinta)', textDecoration: it.feito ? 'line-through' : 'none' } }, it.titulo),
        h('p.sutil', `${it.minutos ? it.minutos + ' min · ' : ''}${NOMES_COMPETENCIA[it.competencia] || ''}${it.descricao ? ' · ' + it.descricao : ''}`))),
    !it.feito && it.tipo !== 'vocabulario' ? h('button.btn.btn-fantasma', { type: 'button', onclick: async () => { try { desenharHoje(box, await api.post('/api/plano/item', { id: it.id, adiar: true })); } catch (er) { toastErro(er); } } }, 'Deixar para amanhã') : h('a.btn', { href: it.link }, icone('seta'))))));
  if (hoje.adiados.length) box.append(h('p.sutil', { style: { marginTop: '10px' } }, `Adiados hoje: ${hoje.adiados.map((x) => x.titulo).join(', ')}. `,
    h('button.btn.btn-fantasma', { type: 'button', onclick: async () => { try { let r; for (const x of hoje.adiados) r = await api.post('/api/plano/item', { id: x.id, adiar: false }); desenharHoje(box, r); } catch (er) { toastErro(er); } } }, 'Trazer de volta')));
}
