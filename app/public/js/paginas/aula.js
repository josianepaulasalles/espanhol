// Página da aula (os oito modelos usam as mesmas partes, na ordem do modelo).
import { api } from '../api.js';
import {
  h, icone, limpar, textoRico, nivelEl, vazio, toast, toastErro, confirmar, modal,
  NOMES_ESTADO, NOMES_MODELO, assuntoLegivel, dataBr, plural,
} from '../ui.js';
import { criarExercicio, blocoFeedback } from '../componentes/exercicio.js';
import { falar, temVoz } from '../voz.js';
import { som, confete, seloXP } from '../efeitos.js';
import { aoMudarTarefa, estado as estadoApp } from '../app.js';

const PARTES = [
  ['entender', 'Entender', 'entender', 'var(--amarelo)', 'var(--amarelo-forte)'],
  ['ler', 'Ler', 'ler', 'var(--lilas)', 'var(--lilas-forte)'],
  ['ver', 'Ver em cena', 'video', 'var(--ciano)', 'var(--ciano-forte)'],
  ['ouvir', 'Ouvir', 'fone', 'var(--ciano)', 'var(--ciano-forte)'],
  ['discutir', 'Discutir', 'conversa', 'var(--pessego)', 'var(--pessego-forte)'],
  ['escrever', 'Escrever', 'escrever', 'var(--rosa)', 'var(--rosa-forte)'],
  ['praticar', 'Praticar', 'praticar', 'var(--menta)', 'var(--menta-forte)'],
  ['guardar', 'Guardar', 'guardar', 'var(--coral-suave)', 'var(--coral-escuro)'],
];

export async function render(pag, rota) {
  const slug = rota.partes[0];
  const d = await api.get(`/api/aulas/${encodeURIComponent(slug)}`);
  const cat = d.catalogo;

  pag.append(h('div.aula-cabecalho',
    h('a.sutil', { href: '#/curso', style: { textDecoration: 'none' } }, '← Curso'),
    h('h1', cat.titulo),
    h('div.linha-flex', nivelEl(cat.nivel), h('span', NOMES_MODELO[cat.modelo]), h('span', `${cat.duracaoEstimada} min`),
      h('span.estado', { class: `estado-${d.estado}` }, NOMES_ESTADO[d.estado]),
      d.progresso?.melhorPontuacao != null ? h('span', `Melhor resultado: ${d.progresso.melhorPontuacao}%`) : null),
    d.professor ? h('p.alerta.alerta-info', icone('info'), `Seu professor trabalhou este assunto em ${dataBr(d.professor[0].data)} (${d.professor[0].titulo}).`) : null,
    h('p.texto-2', cat.descricao),
    cat.objetivos?.length ? h('details', h('summary.sutil', { style: { cursor: 'pointer' } }, 'Objetivos da aula'), h('ul.texto-2', { style: { margin: '8px 0 0', paddingLeft: '1.2em' } }, cat.objetivos.map((o) => h('li', o)))) : null));

  if (!d.aula) {
    pag.append(naoPronta(d, slug));
    return aoMudarTarefa(async (t) => {
      const ok = t.ultimas.some((x) => x.params?.slug === slug);
      if (ok) location.hash = `#/aula/${slug}?t=${Date.now()}`;
      else {
        const antigo = pag.querySelector('#nao-pronta');
        if (antigo) { const novo = naoPronta(await api.get(`/api/aulas/${encodeURIComponent(slug)}`), slug); antigo.replaceWith(novo); }
      }
    });
  }

  const a = d.aula;
  if (d.estado === 'pronta') api.post(`/api/aulas/${slug}/estado`, { estado: 'em-andamento' }).catch(() => {});

  // ações gerais
  pag.append(h('div.linha-flex.nao-imprimir',
    h('button.btn', { type: 'button', onclick: () => window.print() }, icone('imprimir'), 'Imprimir aula e exercícios'),
    d.estado !== 'feita' && d.estado !== 'pulada' ? h('button.btn.btn-fantasma', { type: 'button', onclick: async () => {
      if (await confirmar({ titulo: 'Pular esta aula?', texto: 'Ela fica marcada como "pulada por conhecimento prévio" — diferente de concluída. Você pode voltar a ela quando quiser.', ok: 'Já sei isso, pular' })) {
        try { await api.post(`/api/aulas/${slug}/estado`, { estado: 'pulada' }); toast('Aula marcada como pulada.'); location.hash = d.seguinte ? `#/aula/${d.seguinte.id}` : '#/curso'; } catch (e) { toastErro(e); }
      }
    } }, 'Já sei isso, pular') : null));

  // partes presentes
  const presentes = [];
  if (a.entender) presentes.push(['entender', parteEntender(a.entender)]);
  if (a.ler) presentes.push(['ler', parteLer(a.ler, slug)]);
  if (a.verEmCena) presentes.push(['ver', parteVer(a.verEmCena, slug, a)]);
  if (a.ouvir) presentes.push(['ouvir', parteOuvir(a.ouvir)]);
  if (a.discutir) presentes.push(['discutir', parteProducao(a, 'discutir', slug, d.tentativas)]);
  if (a.escrever) presentes.push(['escrever', parteProducao(a, 'escrever', slug, d.tentativas)]);
  if (a.praticar) presentes.push(['praticar', partePraticar(a, slug, d.tentativas)]);
  if (a.guardar) presentes.push(['guardar', parteGuardar(a, slug)]);

  // barra fixa de âncoras
  const links = new Map();
  const nav = h('nav.ancoras', { 'aria-label': 'Partes da aula' }, h('ul', presentes.map(([id]) => {
    const meta = PARTES.find((p) => p[0] === id);
    const l = h('a', { href: `#parte-${id}`, onclick: (e) => { e.preventDefault(); document.getElementById(`parte-${id}`)?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); } }, meta[1]);
    links.set(id, l);
    return h('li', l);
  })));
  pag.append(nav);
  for (const [id, el] of presentes) {
    const meta = PARTES.find((p) => p[0] === id);
    pag.append(h('section.parte', { id: `parte-${id}`, 'aria-labelledby': `t-${id}` },
      h('h2#t-' + id, h('span.icone-parte', { style: { background: meta[3], color: meta[4] } }, icone(meta[2])), meta[1]), el));
  }
  pag.append(gabaritoImpressao(a));
  pag.append(h('nav.linha-flex.nao-imprimir', { style: { justifyContent: 'space-between' }, 'aria-label': 'Navegar entre aulas' },
    d.anterior ? h('a.btn.btn-fantasma', { href: `#/aula/${d.anterior.id}` }, icone('voltar'), d.anterior.titulo.slice(0, 40)) : h('span'),
    d.seguinte ? h('a.btn', { href: `#/aula/${d.seguinte.id}` }, d.seguinte.titulo.slice(0, 40), icone('seta')) : h('span')));

  // âncora ativa + seção vista (para o progresso de "continue estudando")
  const vistas = new Set(d.progresso?.secoesVistas || []);
  const obs = new IntersectionObserver((ents) => {
    for (const en of ents) {
      if (!en.isIntersecting) continue;
      const id = en.target.id.replace('parte-', '');
      links.forEach((l, k) => (k === id ? l.setAttribute('aria-current', 'true') : l.removeAttribute('aria-current')));
      if (!vistas.has(id)) { vistas.add(id); api.post(`/api/aulas/${slug}/estado`, { secaoVista: id }).catch(() => {}); }
    }
  }, { rootMargin: '-30% 0px -60% 0px' });
  pag.querySelectorAll('section.parte').forEach((s) => obs.observe(s));

  const parteInicial = rota.params.get('parte');
  if (parteInicial) setTimeout(() => document.getElementById(`parte-${parteInicial}`)?.scrollIntoView(), 50);

  const desligarSelecao = ativarSelecaoDePalavras(pag, slug);
  return () => { obs.disconnect(); desligarSelecao(); };
}

function naoPronta(d, slug) {
  const t = estadoApp.tarefa;
  const naFila = t && [t.atual, ...t.proximas].find((x) => x && x.params?.slug === slug);
  const caixa = h('section.card#nao-pronta', { 'aria-live': 'polite' });
  if (d.estado === 'preparando' || naFila?.estado === 'executando') {
    caixa.append(vazio({ titulo: 'Preparando esta aula', texto: 'O conteúdo está sendo gerado e conferido. A página abre sozinha quando ficar pronta; enquanto isso, você pode revisar o vocabulário.', iconeNome: 'relogio', acao: h('a.btn', { href: '#/revisar/sessao' }, 'Revisar vocabulário') }));
  } else if (naFila) {
    caixa.append(vazio({ titulo: 'Na fila de preparação', texto: 'Esta aula será preparada em seguida.', iconeNome: 'relogio',
      acao: h('button.btn.btn-primario', { type: 'button', onclick: () => api.post(`/api/tarefa/${naFila.id}/priorizar`).then(() => toast('Movida para a frente da fila.')).catch(toastErro) }, 'Passar para frente') }));
  } else {
    caixa.append(vazio({ titulo: 'Esta aula ainda não foi preparada', texto: 'Ela já está no catálogo. A preparação usa o Claude Code e leva alguns minutos; o restante da plataforma continua disponível.', iconeNome: 'curso',
      acao: h('button.btn.btn-primario', { type: 'button', onclick: async (e) => { const b = e.currentTarget; b.disabled = true; try { await api.post(`/api/aulas/${slug}/preparar`); toast('Aula na fila de preparação.'); } catch (er) { toastErro(er); b.disabled = false; } } }, 'Preparar esta aula') }));
  }
  return caixa;
}

// ---------- Entender ----------
function parteEntender(e) {
  const box = h('div.pilha');
  const secoes = e.secoes || [];
  // 1) Em 1 minuto: a regra, dois exemplos e o erro mais comum. Sem paredão de texto.
  const exemplos = secoes.flatMap((x) => x.exemplos || []).slice(0, 2);
  const erro = (e.erros || [])[0];
  box.append(h('div.card.resumo-minuto.pilha-sm',
    h('p.sutil', 'Em 1 minuto'),
    e.regra ? h('p.regra', e.regra) : null,
    exemplos.length ? listaExemplos(exemplos) : null,
    erro ? h('div.erro-br',
      h('div.nao', h('b', 'Não'), h('span', { lang: 'es' }, erro.nao)),
      h('div.sim', h('b', 'Sim'), h('span', { lang: 'es' }, erro.sim)),
      h('div', h('b', 'Por quê'), erro.porque)) : null));

  // 2) Explicação completa: uma seção por vez, a pessoa avança quando quiser
  if (secoes.length) {
    const passo = h('div.pilha-sm');
    const progresso = h('span.sutil', { 'aria-live': 'polite' });
    let i = -1;
    const proximoBtn = h('button.btn.btn-escuro', { type: 'button', hidden: true });
    const cartaoSecao = (x) => {
      const card = h('div.card.secao-aula.pilha-sm', h('h3', x.titulo), h('div.leitura', textoRico(x.texto)));
      if (x.tabela?.cabecalho?.length) {
        card.append(h('div.tabela-wrap', h('table.tabela', h('thead', h('tr', x.tabela.cabecalho.map((c) => h('th', { scope: 'col' }, c)))),
          h('tbody', x.tabela.linhas.map((l) => h('tr', l.map((c) => h('td', { lang: 'es' }, c))))))));
      }
      if (x.exemplos?.length) card.append(listaExemplos(x.exemplos));
      return card;
    };
    const avancar = () => {
      i++;
      if (i < secoes.length) {
        const card = cartaoSecao(secoes[i]);
        passo.append(card);
        if (i > 0) card.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      }
      progresso.textContent = `${Math.min(i + 1, secoes.length)} de ${secoes.length}`;
      if (i >= secoes.length - 1) {
        proximoBtn.remove();
        if ((e.erros || []).length > 1) {
          passo.append(h('div.card.pilha-sm', h('h3', 'Outros erros comuns de brasileiros'), h('div.erros-br', e.erros.slice(1).map((x) => h('div.erro-br',
            h('div.nao', h('b', 'Não'), h('span', { lang: 'es' }, x.nao)),
            h('div.sim', h('b', 'Sim'), h('span', { lang: 'es' }, x.sim)),
            h('div', h('b', 'Por quê'), x.porque))))));
        }
      } else {
        limpar(proximoBtn).append(`Próximo: ${secoes[i + 1].titulo}`, icone('seta'));
      }
    };
    proximoBtn.addEventListener('click', avancar);
    const abrir = h('button.btn', { type: 'button', onclick: () => { abrir.remove(); proximoBtn.hidden = false; avancar(); } }, 'Ver a explicação completa', icone('seta'));
    box.append(h('div.linha-flex', abrir, progresso), passo, h('div.nao-imprimir', proximoBtn));
    // na impressão, tudo aparece
    box.append(h('div.so-imprimir', secoes.map(cartaoSecao)));
  }
  return box;
}

function listaExemplos(exs) {
  return h('ul.exemplos', exs.map((x) => h('li',
    temVoz() ? h('button.btn.btn-fantasma.btn-icone', { type: 'button', 'aria-label': `Ouvir: ${x.es}`, onclick: () => falar(x.es) }, icone('som')) : h('span'),
    h('div', h('div.es.selecionavel', { lang: 'es' }, x.es), x.pt ? h('details', h('summary.sutil', { style: { cursor: 'pointer' } }, 'Tradução'), h('span.pt', x.pt)) : null))));
}

// ---------- Ler ----------
function parteLer(l, slug) {
  const card = h('div.card.pilha');
  card.append(h('div.linha-flex', { style: { justifyContent: 'space-between' } }, h('h3', { lang: 'es' }, l.titulo),
    temVoz() ? h('button.btn', { type: 'button', onclick: () => falar(`${l.titulo}. ${l.texto}`) }, icone('som'), 'Ouvir o texto') : null));
  const texto = h('div.texto-es.leitura.selecionavel', { lang: 'es' });
  l.texto.split(/\n{2,}/).forEach((p) => texto.append(h('p', p)));
  card.append(texto, h('p.sutil.nao-imprimir', 'Selecione uma palavra ou expressão do texto para criar um cartão de vocabulário.'));
  if (l.perguntas?.length) card.append(h('h3', 'Compreensão'), perguntas(l.perguntas));
  void slug;
  return card;
}

function perguntas(lista) {
  return h('ol.pilha-sm', { style: { paddingLeft: '1.2em', margin: 0 } }, lista.map((q) => h('li', h('p', { lang: 'es' }, q.pergunta),
    h('details.resposta', h('summary', 'Ver resposta'), h('p', { lang: 'es' }, q.resposta)))));
}

// ---------- Ver em cena ----------
function parteVer(v, slug, aula) {
  const box = h('div.pilha');
  const videos = v.videos || [];
  if (!videos.length) {
    box.append(h('div.card', h('p.texto-2', v.semVideo || 'Ainda não há vídeo verificado para esta aula.')));
  }
  for (const x of videos) {
    const inicio = Math.max(0, Math.floor(x.inicio || 0));
    const fim = x.fim ? Math.floor(x.fim) : null;
    const src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(x.id)}?start=${inicio}${fim ? `&end=${fim}` : ''}&cc_load_policy=1&cc_lang_pref=es&hl=es&rel=0`;
    const area = h('div.video');
    // carrega o player só ao clicar (sem cookies e sem rede antes disso)
    const capa = h('button.video-capa', { type: 'button', 'aria-label': `Reproduzir: ${x.titulo}`, style: { backgroundImage: `url(https://i.ytimg.com/vi/${encodeURIComponent(x.id)}/hqdefault.jpg)` } }, h('span', icone('play'), 'Reproduzir'));
    capa.addEventListener('click', () => {
      limpar(area).append(h('iframe', { src, title: x.titulo, allow: 'encrypted-media; picture-in-picture; fullscreen', referrerpolicy: 'strict-origin-when-cross-origin', allowfullscreen: true, loading: 'lazy' }));
    });
    area.append(capa);
    const trecho = x.inicio || (x.fim && x.fim < x.duracao) ? ` · trecho ${mmss(inicio)}–${mmss(fim || x.duracao)}` : '';
    box.append(h('div.card.pilha-sm',
      area,
      h('div', h('span.chip', { class: x.tipo === 'vida-real' ? 'chip-ciano' : 'chip-lilas', style: { marginBottom: '6px' } }, x.tipo === 'vida-real' ? 'Vida real: nativos falando' : 'Explicação'), h('h3', x.titulo), h('p.sutil', `${x.canal} · ${mmss(x.duracao)}${trecho} · verificado em ${dataBr(x.verificadoEm)} · legendas: ${x.legendas || 'não conferidas'}`)),
      x.objetivo ? h('p.texto-2', x.objetivo) : null,
      x.perguntas?.length ? perguntas(x.perguntas) : null,
      h('div.linha-flex.nao-imprimir', h('a.sutil', { href: x.urlOriginal || `https://www.youtube.com/watch?v=${x.id}`, target: '_blank', rel: 'noopener noreferrer' }, 'Abrir no YouTube'),
        h('button.btn.btn-fantasma', { type: 'button', onclick: () => substituirVideo(slug, aula, x.id) }, 'Vídeo indisponível? Substituir'))));
  }
  if (!videos.length) box.append(h('div.nao-imprimir', h('button.btn', { type: 'button', onclick: () => substituirVideo(slug, aula, null) }, icone('busca'), 'Buscar um vídeo verificado')));
  return box;
}

const mmss = (s) => `${Math.floor((s || 0) / 60)}:${String(Math.floor((s || 0) % 60)).padStart(2, '0')}`;

async function substituirVideo(slug, aula, idAtual) {
  const lista = h('div.pilha-sm', h('p.sutil', 'Buscando vídeos reais no YouTube…'));
  const termo = h('input.entrada', { value: `${aula.titulo.split(':')[0]} español`, 'aria-label': 'Termo de busca' });
  const buscar = async () => {
    limpar(lista).append(h('p.sutil', 'Buscando…'));
    try {
      const r = await api.get(`/api/aulas/${slug}/videos/buscar?q=${encodeURIComponent(termo.value)}`);
      limpar(lista);
      if (!r.candidatos.length) { lista.append(h('p.texto-2', 'Nada encontrado. Tente outro termo.')); return; }
      r.candidatos.forEach((c) => lista.append(h('div.linha-flex', { style: { justifyContent: 'space-between', borderBottom: '1px solid var(--linha)', padding: '8px 0' } },
        h('div', h('b', c.titulo), h('p.sutil', `${c.canal} · ${mmss(c.duracao)}`)),
        h('button.btn', { type: 'button', onclick: async (e) => {
          const b = e.currentTarget; b.disabled = true;
          try {
            await api.post(`/api/aulas/${slug}/videos`, { id: c.id });
            if (idAtual) await api.post(`/api/aulas/${slug}/videos`, { remover: idAtual });
            dlg.close(); toast('Vídeo adicionado.'); location.hash = `#/aula/${slug}?parte=ver&t=${Date.now()}`;
          } catch (er) { toastErro(er); b.disabled = false; }
        } }, 'Usar'))));
    } catch (e) { limpar(lista).append(h('p.alerta.alerta-erro', e.message)); }
  };
  const dlg = modal('Escolher um vídeo', h('div.pilha', h('div.linha-flex', termo, h('button.btn', { type: 'button', onclick: buscar }, 'Buscar')), h('p.sutil', 'Os resultados vêm direto do YouTube e são conferidos antes de entrar na aula.'), lista));
  buscar();
}

// ---------- Ouvir (podcast) ----------
function parteOuvir(o) {
  const card = h('div.card.pilha');
  if (o.fonte?.url) card.append(h('p', h('a', { href: o.fonte.url, target: '_blank', rel: 'noopener noreferrer' }, o.fonte.titulo || 'Abrir o áudio'), o.fonte.verificadoEm ? h('span.sutil', ` · verificado em ${dataBr(o.fonte.verificadoEm)}`) : null));
  else card.append(h('p.texto-2', 'Ainda não há áudio verificado para esta parte. Use o vídeo de "Ver em cena" ou peça a substituição.'));
  if (o.perguntasGerais?.length) card.append(h('h3', 'Primeira escuta: ideia geral'), perguntas(o.perguntasGerais));
  if (o.perguntasEspecificas?.length) card.append(h('h3', 'Segunda escuta: detalhes'), perguntas(o.perguntasEspecificas));
  if (o.transcricao) card.append(h('details.resposta', h('summary', 'Transcrição (abra depois da primeira tentativa)'), h('div.texto-es', { lang: 'es' }, textoRico(o.transcricao))));
  return card;
}

// ---------- Discutir / Escrever (produção aberta corrigida pelo Claude) ----------
function parteProducao(a, tipo, slug, tentativas) {
  const box = h('div.pilha');
  const ref = `aula:${slug}`;
  if (tipo === 'escrever') {
    const e = a.escrever;
    box.append(h('div.card.pilha-sm', h('p', h('b', 'Situação: '), e.situacao), h('p', h('b', 'Tarefa: '), e.tarefa),
      h('p.sutil', [e.genero && `Gênero: ${assuntoLegivel(e.genero)}`, e.registro && `registro ${e.registro}`, e.palavrasMin && `${e.palavrasMin}–${e.palavrasMax || ''} palavras`].filter(Boolean).join(' · '))));
    const ex = { id: 'escrever', tipo: 'aberta', enunciado: 'Seu texto', pergunta: 'Escreva aqui. O rascunho é salvo automaticamente.', criterios: e.criterios || [], respostaModelo: '', palavrasMin: e.palavrasMin || 0, assunto: `escrita-${e.genero || 'texto'}`, competencia: 'escrita', nivel: a.nivel, explicacao: '' };
    const versoes = tentativas.filter((t) => t.exercicioId === 'escrever').sort((x, y) => x.em.localeCompare(y.em));
    if (versoes.length) {
      box.append(h('div.card.pilha-sm', h('h3', `Suas versões (${versoes.length})`),
        h('ul.lista-simples', versoes.map((v, i) => h('li', h('span', `Versão ${i + 1} · ${dataBr(v.em)}`), h('span', v.correcao ? `${v.correcao.nota}/100` : 'aguardando correção')))),
        versoes.length > 1 && versoes.at(-1).correcao && versoes.at(-2).correcao ? h('p.texto-2', `Da versão ${versoes.length - 1} para a ${versoes.length}: ${versoes.at(-1).correcao.nota - versoes.at(-2).correcao.nota >= 0 ? '+' : ''}${versoes.at(-1).correcao.nota - versoes.at(-2).correcao.nota} pontos.`) : null));
      const ultima = versoes.at(-1);
      box.append(h('div', blocoFeedback(ex, { ...ultima, exercicio: ex }, { ref })));
      box.append(h('p.sutil', 'Reescreva abaixo para comparar as versões.'));
    }
    box.append(criarExercicio(ex, { ref }));
  } else {
    (a.discutir.perguntas || []).forEach((q, i) => {
      const id = `discutir-${i + 1}`;
      const ex = { id, tipo: 'aberta', enunciado: `Pergunta ${i + 1}`, pergunta: q, criterios: ['cumprimento', 'argumentacao', 'gramatica', 'vocabulario', 'coerencia'], respostaModelo: '', assunto: 'argumentacao', competencia: 'interacao-oral', nivel: a.nivel, explicacao: '' };
      const anterior = tentativas.filter((t) => t.exercicioId === id).at(-1);
      box.append(criarExercicio(ex, { ref, tentativaAnterior: anterior }));
    });
    box.append(h('p.sutil', 'Responda por escrito para receber correção, ou grave e se escute. A gravação não é enviada nem avaliada.'));
  }
  return box;
}

// ---------- Praticar ----------
function partePraticar(a, slug, tentativas) {
  const ref = `aula:${slug}`;
  const exs = a.praticar.exercicios;
  const box = h('div.pilha');
  const ultima = new Map();
  for (const t of tentativas) ultima.set(t.exercicioId, t);
  const respondidos = new Set([...ultima.keys()].filter((k) => exs.some((e) => e.id === k)));
  const progresso = h('p.sutil', { 'aria-live': 'polite' });
  const atualizar = () => { progresso.textContent = `${respondidos.size} de ${exs.length} respondidos. A aula é concluída com 70% ou mais.`; };
  atualizar();
  box.append(progresso);
  exs.forEach((ex, i) => box.append(criarExercicio(ex, {
    ref, numero: i + 1, total: exs.length, tentativaAnterior: ultima.get(ex.id),
    aoResponder: () => { respondidos.add(ex.id); atualizar(); },
  })));
  const resultado = h('div', { 'aria-live': 'polite' });
  box.append(h('div.linha-flex.nao-imprimir', h('button.btn.btn-primario.btn-grande', { type: 'button', onclick: async (e) => {
    if (respondidos.size < Math.ceil(exs.length * 0.75)) { toast(`Responda ao menos ${Math.ceil(exs.length * 0.75)} exercícios para ver a análise.`); return; }
    const b = e.currentTarget; b.disabled = true;
    try {
      const r = await api.post('/api/conjuntos/finalizar', { ref });
      limpar(resultado).append(analiseConjunto(r, a, slug));
      if (r.xpGanho) seloXP(r.xpGanho, b);
      if (r.concluiu) { confete(); som.conclusao(); }
      resultado.scrollIntoView({ block: 'start' });
    } catch (er) { toastErro(er); }
    b.disabled = false;
  } }, 'Ver minha análise')), resultado);
  return box;
}

export function analiseConjunto(r, aula, slug) {
  const card = h('div.card.pilha');
  card.append(h('div.linha-flex', h('div.anel', { class: r.pontuacao >= 70 ? 'completo' : '', style: { '--p': r.pontuacao } }, h('span', `${r.pontuacao}%`)),
    h('div', h('h3', r.concluiu ? 'Aula concluída' : r.pontuacao >= 70 ? 'Bom resultado' : 'Vale reforçar antes de seguir'),
      h('p.texto-2', `${r.respondidos} de ${r.total} respondidos${r.pendentes ? ` · ${plural(r.pendentes, 'resposta aberta aguardando', 'respostas abertas aguardando')} correção` : ''}.`))));
  const grupo = (titulo, lista, classe) => (lista.length ? h('div', h('p', h('b', titulo)), h('div.opcoes-chip', lista.map((x) => h('span.chip', { class: classe }, assuntoLegivel(x))))) : null);
  card.append(grupo('Dominados neste conjunto', r.dominados, 'chip-menta'), grupo('Parciais', r.parciais, 'chip-amarelo'), grupo('Frágeis', r.frageis, 'chip-coral'));
  if (r.erros.length) {
    card.append(h('div', h('p', h('b', 'Erros prioritários')), h('ul.pilha-sm', { style: { paddingLeft: '1.1em', margin: 0 } }, r.erros.slice(0, 4).map((t) => h('li',
      h('span', { lang: 'es' }, t.respostaTexto || '—'), ' → ', h('b', { lang: 'es' }, t.esperado || ''), h('br'), h('span.sutil', t.exercicio?.explicacao || ''))))));
  }
  card.append(h('p.sutil', r.aviso));
  const alvo = [...r.frageis, ...r.parciais];
  card.append(h('div.acoes-pos',
    alvo.length ? h('button.btn.btn-escuro', { type: 'button', onclick: (e) => pedir(e, '/api/reforco', { assuntos: alvo.slice(0, 4), quantidade: 10, origemRef: `aula:${slug}` }, 'Reforço pedido. Aviso quando estiver pronto.') }, 'Praticar mais') : null,
    alvo.length ? h('button.btn', { type: 'button', onclick: (e) => pedir(e, '/api/reforco', { assuntos: alvo.slice(0, 4), quantidade: 8, dificuldade: 'mais-facil', origemRef: `aula:${slug}` }, 'Reforço mais fácil pedido.') }, 'Mais fácil') : null,
    h('button.btn', { type: 'button', onclick: (e) => pedir(e, '/api/reforco', { assuntos: (alvo.length ? alvo : r.dominados).slice(0, 4), quantidade: 8, dificuldade: 'mais-dificil', origemRef: `aula:${slug}` }, 'Reforço mais difícil pedido.') }, 'Mais difícil'),
    alvo.length ? h('button.btn', { type: 'button', onclick: (e) => pedir(e, '/api/explicar', { assunto: alvo[0], contexto: { aula: aula.titulo, erros: r.erros.slice(0, 3).map((t) => ({ resposta: t.respostaTexto, esperado: t.esperado })) } }, 'Explicação pedida.') }, 'Explicar de outra forma') : null,
    h('a.btn', { href: '#/revisar/erros' }, 'Revisar erros'),
    aula.guardar?.cartoes?.length ? h('button.btn', { type: 'button', onclick: (e) => adicionarCartoes(slug, e.currentTarget) }, 'Adicionar à revisão') : null,
    aula.guardar?.postit ? h('button.btn', { type: 'button', onclick: (e) => salvarPostit(slug, e.currentTarget) }, 'Salvar post-it') : null));
  return card;
}

async function pedir(e, url, corpo, msg) {
  const b = e.currentTarget; b.disabled = true;
  try { await api.post(url, corpo); toast(msg); } catch (er) { toastErro(er); b.disabled = false; }
}

async function adicionarCartoes(slug, botao) {
  botao.disabled = true;
  try {
    const r = await api.post(`/api/aulas/${slug}/cartoes`);
    toast(r.criados ? `${plural(r.criados, 'cartão adicionado', 'cartões adicionados')} à revisão${r.duplicados ? ` (${r.duplicados} já existiam)` : ''}.` : 'Esses cartões já estavam na sua revisão.');
  } catch (e) { toastErro(e); botao.disabled = false; }
}

async function salvarPostit(slug, botao) {
  botao.disabled = true;
  try { await api.post(`/api/aulas/${slug}/postit`); toast('Post-it salvo em Meus post-its.', { acao: { texto: 'Abrir', fn: () => { location.hash = '#/postits'; } } }); } catch (e) { toastErro(e); botao.disabled = false; }
}

// ---------- Guardar ----------
function parteGuardar(a, slug) {
  const g = a.guardar;
  const box = h('div.grade-2');
  if (g.postit) {
    const p = g.postit;
    box.append(h('div.pilha-sm', h('article.postit.postit-amarelo',
      h('h3', p.titulo), h('p', h('b', p.regra)), p.explicacao ? h('p.corpo', p.explicacao) : null,
      h('ul.corpo', { lang: 'es', style: { paddingLeft: '1.1em', margin: 0 } }, (p.exemplos || []).map((x) => h('li', x))),
      p.cuidado ? h('p.corpo', h('b', 'Cuidado: '), p.cuidado) : null,
      p.palavrasChave?.length ? h('p.corpo.sutil', p.palavrasChave.join(' · ')) : null),
    h('button.btn.nao-imprimir', { type: 'button', onclick: (e) => salvarPostit(slug, e.currentTarget) }, icone('copiar'), 'Copiar para Meus post-its')));
  }
  if (g.cartoes?.length) {
    box.append(h('div.card.pilha-sm', h('h3', `Cartões da aula (${g.cartoes.length})`),
      h('ul.lista-simples', g.cartoes.map((c) => h('li', h('span', h('b', { lang: 'es' }, c.palavra), h('span.sutil', ` · ${c.significadoPt}`)), c.falsoCognato ? h('span.chip.chip-coral', 'falso cognato') : null))),
      h('button.btn.btn-escuro.nao-imprimir', { type: 'button', onclick: (e) => adicionarCartoes(slug, e.currentTarget) }, 'Adicionar à revisão diária')));
  }
  return box;
}

// ---------- gabarito para impressão ----------
function gabaritoImpressao(a) {
  const exs = a.praticar?.exercicios || [];
  const linha = (e) => {
    switch (e.tipo) {
      case 'multipla': return e.opcoes[e.correta];
      case 'selecao': return e.corretas.map((i) => e.opcoes[i]).join(' · ');
      case 'vf': return e.correta ? 'Verdadeiro' : 'Falso';
      case 'lacuna': return e.respostas.map((r) => r[0]).join(' · ');
      case 'ordenar': return e.itens.join(' / ');
      case 'associar': return e.pares.map((p) => `${p[0]} → ${p[1]}`).join(' · ');
      case 'aberta': return e.respostaModelo || '(resposta aberta)';
      default: return (e.respostas || [])[0] || '';
    }
  };
  return h('section.gabarito-impressao', h('h2', `Gabarito — ${a.titulo}`), h('ol', exs.map((e) => h('li', { lang: 'es' }, linha(e)))),
    a.ler?.perguntas?.length ? h('div', h('h3', 'Leitura'), h('ol', a.ler.perguntas.map((q) => h('li', { lang: 'es' }, q.resposta)))) : null);
}

// ---------- seleção de palavras → cartão ----------
function ativarSelecaoDePalavras(pag, slug) {
  let bolha = null;
  const remover = () => { bolha?.remove(); bolha = null; };
  const aoSelecionar = () => {
    setTimeout(() => {
      const sel = window.getSelection();
      const texto = sel?.toString().trim();
      if (!texto || texto.length > 60 || texto.split(/\s+/).length > 6) { remover(); return; }
      const no = sel.anchorNode?.parentElement;
      if (!no?.closest('.selecionavel')) { remover(); return; }
      const r = sel.getRangeAt(0).getBoundingClientRect();
      const frase = fraseDe(no.textContent || '', texto);
      remover();
      bolha = h('div.selecao-flutuante', { role: 'toolbar', 'aria-label': 'Ações para a seleção' },
        h('button', { type: 'button', onclick: () => { remover(); criarCartao(texto, frase, slug); } }, 'Criar cartão'),
        temVoz() ? h('button', { type: 'button', onclick: () => falar(texto) }, 'Ouvir') : null);
      bolha.style.left = `${Math.max(8, Math.min(innerWidth - 200, r.left + scrollX))}px`;
      bolha.style.top = `${r.bottom + scrollY + 8}px`;
      document.body.append(bolha);
    }, 10);
  };
  pag.addEventListener('mouseup', aoSelecionar);
  pag.addEventListener('touchend', aoSelecionar);
  const fora = (e) => { if (bolha && !bolha.contains(e.target)) remover(); };
  document.addEventListener('mousedown', fora);
  return () => { remover(); document.removeEventListener('mousedown', fora); };
}

function fraseDe(texto, alvo) {
  const frases = texto.split(/(?<=[.!?…])\s+/);
  return (frases.find((f) => f.includes(alvo)) || texto).trim().slice(0, 300);
}

export function criarCartao(palavra, frase, ref, origemTipo = 'leitura') {
  const f = {
    palavra: h('input.entrada', { value: palavra, required: true, lang: 'es' }),
    significado: h('input.entrada', { required: true, placeholder: 'O que significa neste contexto (em português)' }),
    classe: h('select.entrada', [['expressao', 'Expressão'], ['substantivo', 'Substantivo'], ['verbo', 'Verbo'], ['adjetivo', 'Adjetivo'], ['adverbio', 'Advérbio'], ['locucao-verbal', 'Locução verbal'], ['colocacao', 'Colocação'], ['conector', 'Conector'], ['preposicao', 'Preposição']].map(([v, t]) => h('option', { value: v }, t))),
    exemplo: h('textarea.entrada', { rows: '2', lang: 'es' }, frase),
    falso: h('input', { type: 'checkbox' }),
  };
  const erro = h('p.alerta.alerta-erro', { hidden: true });
  const salvar = h('button.btn.btn-primario', { type: 'button' }, 'Adicionar aos cartões');
  const dlg = modal('Novo cartão', h('div.pilha',
    h('label.campo', h('span', 'Palavra ou expressão'), f.palavra),
    h('label.campo', h('span', 'Significado em português'), f.significado),
    h('label.campo', h('span', 'Classe'), f.classe),
    h('label.campo', h('span', 'Exemplo (a frase onde você encontrou)'), f.exemplo),
    h('label.interruptor', h('span', 'É falso cognato'), f.falso), erro), { acoes: [salvar] });
  f.significado.focus();
  salvar.addEventListener('click', async () => {
    if (!f.palavra.value.trim() || !f.significado.value.trim()) { erro.hidden = false; erro.textContent = 'Preencha a palavra e o significado.'; return; }
    const ex = f.exemplo.value.trim() || f.palavra.value.trim();
    const lacuna = ex.includes(f.palavra.value.trim()) ? ex.replace(f.palavra.value.trim(), '___') : null;
    salvar.disabled = true;
    try {
      const r = await api.post('/api/cartoes', {
        cartao: { palavra: f.palavra.value.trim(), significadoPt: f.significado.value.trim(), classe: f.classe.value, exemplo: ex, lacuna, respostaLacuna: lacuna ? f.palavra.value.trim() : null, nivel: 'B2', falsoCognato: f.falso.checked, tags: f.falso.checked ? ['falso-cognato'] : [] },
        origem: { tipo: origemTipo, ref },
      });
      dlg.close();
      toast(r.duplicados.length ? 'Essa palavra já estava nos seus cartões; o progresso foi mantido.' : 'Cartão criado. Ele entra na revisão como palavra nova.');
    } catch (e) { erro.hidden = false; erro.textContent = e.message; salvar.disabled = false; }
  });
}
