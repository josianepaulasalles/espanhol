// Curso: progresso, módulos, próxima aula, filtros e estado da preparação (aviso detalhado).
import { api } from '../api.js';
import { h, icone, limpar, nivelEl, barra, vazio, NOMES_ESTADO, NOMES_MODELO, NOMES_COMPETENCIA, ICONE_MODELO, COR_MODELO, toast, toastErro, dataBr, horaBr } from '../ui.js';
import { aoMudarTarefa, estado } from '../app.js';

let filtros = { nivel: '', competencia: '', busca: '', estado: '' };

export async function render(pag, rota) {
  if (rota.params.get('nivel')) filtros.nivel = rota.params.get('nivel');
  let dados = await api.get('/api/curso');
  pag.append(h('div.pagina-cabecalho',
    h('div', h('h1', 'Curso B2 → C2'), h('p', `${dados.total} aulas catalogadas, em ${dados.modulos.length} módulos. Você começa no B2; aulas que você já domina podem ser puladas.`))));

  const resumo = h('div');
  const avisoFila = h('section.card#fila', { 'aria-labelledby': 'fila-t' });
  const lista = h('div.pilha');
  pag.append(resumo, avisoFila, filtrosEl(() => desenharLista()), lista);

  function desenharResumo() {
    limpar(resumo);
    const g = h('div.grade-3');
    for (const n of ['B2', 'C1', 'C2']) {
      const x = dados.porNivel[n];
      const feitas = x.feitas + x.puladas;
      g.append(h('div.card-plano.pilha-sm', h('div.linha-flex', nivelEl(n), h('b', `${feitas} de ${x.total}`), h('span.sutil', `${Math.round(x.minutos / 60)} h de aula`)), barra(x.total ? feitas / x.total : 0),
        h('p.sutil', `${x.feitas} feitas · ${x.puladas} puladas`)));
    }
    resumo.append(g);
    if (dados.proxima) {
      resumo.append(h('div.card', { style: { marginTop: '16px' } }, h('div.linha-flex', { style: { justifyContent: 'space-between' } },
        h('div', h('p.sutil', 'Próxima aula'), h('h2', dados.proxima.titulo), h('p.texto-2', `${dados.proxima.nivel} · ${NOMES_MODELO[dados.proxima.modelo]} · ${NOMES_ESTADO[dados.proxima.estado]}`)),
        h('a.btn.btn-primario', { href: `#/aula/${dados.proxima.id}` }, 'Abrir', icone('seta')))));
    }
  }

  function desenharFila(t) {
    limpar(avisoFila);
    if (!t) { avisoFila.hidden = true; return; }
    avisoFila.hidden = false;
    avisoFila.append(h('div.secao-titulo', h('h2#fila-t', 'Preparação de conteúdo'),
      h('label.interruptor', { style: { gap: '10px' } }, h('span.sutil', 'Preparar próximas aulas automaticamente'),
        h('input', { type: 'checkbox', checked: t.automaticoAtivo && !t.pausadaAuto, onchange: async (e) => {
          try {
            if (!t.automaticoAtivo && e.target.checked) await api.put('/api/perfil', { preferencias: { geracaoAutomatica: true } });
            await api.post('/api/fila/pausar', { pausar: !e.target.checked });
            toast(e.target.checked ? 'Preparação automática ligada.' : 'Preparação automática pausada.');
          } catch (er) { toastErro(er); }
        } }))));
    if (t.pausaCotaAte) avisoFila.append(h('p.alerta.alerta-aviso', icone('relogio'), `A cota do seu plano do Claude acabou. A fila tenta de novo às ${horaBr(t.pausaCotaAte)}; nada se perde. Revisões e aulas prontas continuam funcionando.`));
    if (!t.claudeDisponivel) avisoFila.append(h('p.alerta.alerta-aviso', icone('info'), t.nuvem
      ? 'Você está na versão online. Revisões, aulas prontas e exercícios objetivos funcionam aqui; aulas novas e correções pelo Claude ficam na fila e são feitas quando o PC estiver com a plataforma aberta.'
      : 'O Claude Code não foi encontrado neste PC. Revisões, aulas prontas e exercícios objetivos continuam funcionando; a preparação de novas aulas espera.'));
    avisoFila.append(h('p.sutil', `Mantenho prontas as 6 aulas seguintes a partir de onde você está. Gerações automáticas hoje: ${t.geracoesAutoHoje} de ${t.limiteAutoDia} (ajuste no Perfil). Cada geração usa o seu plano do Claude e envia o pedido ao serviço de IA.`));
    const linhas = [];
    if (t.atual) linhas.push(h('li', h('span', h('span.estado.estado-preparando', 'Preparando'), ' ', t.atual.titulo, h('span.sutil', ` · desde ${horaBr(t.atual.iniciadaEm)}`)),
      h('button.btn.btn-fantasma', { type: 'button', onclick: () => api.post(`/api/tarefa/${t.atual.id}/cancelar`).then(() => toast('Cancelada.')).catch(toastErro) }, 'Cancelar')));
    t.proximas.forEach((x, i) => linhas.push(h('li', h('span', h('span.estado.estado-na-fila', x.estado === 'aguardando-tentativa' ? 'Nova tentativa' : 'Na fila'), ' ', x.titulo, x.origem === 'auto' ? h('span.sutil', ' · automática') : null),
      h('span.linha-flex', i > 0 || x.origem === 'auto' ? h('button.btn.btn-fantasma', { type: 'button', onclick: () => api.post(`/api/tarefa/${x.id}/priorizar`).then(() => toast('Movida para a frente.')).catch(toastErro) }, 'Passar para frente') : null,
        h('button.btn.btn-fantasma', { type: 'button', onclick: () => api.post(`/api/tarefa/${x.id}/cancelar`).then(() => toast('Cancelada.')).catch(toastErro) }, 'Cancelar')))));
    if (linhas.length) avisoFila.append(h('ul.lista-simples', linhas));
    else avisoFila.append(h('p.texto-2', 'Nada sendo preparado agora.'));
    if (t.erros.length) avisoFila.append(h('details', { style: { marginTop: '10px' } }, h('summary.sutil', `Falhas recentes (${t.erros.length})`),
      h('ul.lista-simples', t.erros.map((e) => h('li', h('span', e.titulo, h('br'), h('span.sutil', e.erro || '')), h('span.sutil', dataBr(e.terminadaEm)))))));
  }

  function desenharLista() {
    limpar(lista);
    const q = filtros.busca.toLowerCase();
    const aulas = dados.aulas.filter((a) => (!filtros.nivel || a.nivel === filtros.nivel)
      && (!filtros.competencia || (a.competencias || []).includes(filtros.competencia))
      && (!filtros.estado || a.estado === filtros.estado)
      && (!q || `${a.titulo} ${a.foco} ${(a.tags || []).join(' ')}`.toLowerCase().includes(q)));
    if (!aulas.length) { lista.append(vazio({ titulo: 'Nenhuma aula com esses filtros', texto: 'Limpe os filtros para ver todo o catálogo.' })); return; }
    for (const m of dados.modulos) {
      const doMod = aulas.filter((a) => a.modulo === m.id);
      if (!doMod.length) continue;
      const todas = dados.aulas.filter((a) => a.modulo === m.id);
      const feitas = todas.filter((a) => ['feita', 'pulada'].includes(a.estado)).length;
      const sec = h('section.modulo', { 'aria-labelledby': `m-${m.id}` },
        h('div.modulo-cabeca', h('div', h('h2#m-' + m.id, { style: { fontSize: 'var(--t-md)' } }, m.titulo), h('p.sutil', `${m.nivel} · ${feitas} de ${todas.length} aulas · ${m.descricao || ''}`)),
          feitas === todas.length ? h('button.btn', { type: 'button', onclick: (e) => pedirAvaliacao(m, e.currentTarget) }, 'Avaliação do módulo') : null),
        h('ul.lista-aulas', doMod.map((a) => h('li', h('a.item-aula', { href: `#/aula/${a.id}` },
          h('span.ordem', { style: { background: (COR_MODELO[a.modelo] || [])[0], color: (COR_MODELO[a.modelo] || [])[1] }, title: NOMES_MODELO[a.modelo] }, icone(ICONE_MODELO[a.modelo] || 'curso')),
          h('div', h('h3', a.titulo), h('p', `${NOMES_MODELO[a.modelo]} · ${a.duracaoEstimada} min · ${(a.competencias || []).map((c) => NOMES_COMPETENCIA[c]).join(', ')}`),
            a.professor ? h('p', { style: { color: 'var(--lilas-forte)' } }, `Seu professor trabalhou este assunto em ${dataBr(a.professor[0].data)}`) : null),
          h('span.estado', { class: `estado-${a.estado}` }, NOMES_ESTADO[a.estado], a.pontuacao !== null && a.estado === 'feita' ? ` · ${a.pontuacao}%` : ''))))));
      lista.append(sec);
    }
  }

  desenharResumo();
  desenharFila(estado.tarefa);
  desenharLista();

  return aoMudarTarefa(async (t) => {
    desenharFila(t);
    try { dados = await api.get('/api/curso'); desenharResumo(); desenharLista(); } catch { /* mantém */ }
  });
}

async function pedirAvaliacao(m, botao) {
  botao.disabled = true;
  try { await api.post(`/api/modulos/${m.id}/avaliacao`); toast('A avaliação do módulo está sendo preparada.'); } catch (e) { toastErro(e); botao.disabled = false; }
}

function filtrosEl(aoMudar) {
  const sel = (nome, rotulo, opcoes) => h('select.entrada', { 'aria-label': rotulo, style: { width: 'auto', minHeight: '40px' }, onchange: (e) => { filtros[nome] = e.target.value; aoMudar(); } },
    opcoes.map(([v, t]) => h('option', { value: v, selected: filtros[nome] === v }, t)));
  return h('div.filtros', { role: 'search', 'aria-label': 'Filtrar aulas' },
    sel('nivel', 'Nível', [['', 'Todos os níveis'], ['B2', 'B2'], ['C1', 'C1'], ['C2', 'C2']]),
    sel('competencia', 'Competência', [['', 'Todas as competências'], ...Object.entries(NOMES_COMPETENCIA)]),
    sel('estado', 'Estado', [['', 'Todos os estados'], ...Object.entries(NOMES_ESTADO)]),
    h('input.entrada', { type: 'search', placeholder: 'Filtrar por assunto', 'aria-label': 'Filtrar por assunto', style: { width: 'auto', minHeight: '40px', flex: '1', minWidth: '160px' }, value: filtros.busca, oninput: (e) => { filtros.busca = e.target.value; aoMudar(); } }));
}
