// Materiais do professor (extra): enviar, agrupar, extrair, analisar e ligar ao curso.
import { api } from '../api.js';
import { h, icone, limpar, vazio, toast, toastErro, confirmar, dataBr, assuntoLegivel, plural, textoRico } from '../ui.js';
import { aoMudarTarefa } from '../app.js';

const ACEITOS = '.pdf,.docx,.pptx,.png,.jpg,.jpeg,.webp,.gif,.mp3,.m4a,.txt,.md';

export async function render(pag, rota) {
  if (rota.partes[0]) return detalhe(pag, rota.partes[0]);
  const lista = await api.get('/api/materiais');
  pag.append(h('div.pagina-cabecalho', h('div', h('h1', 'Materiais do professor'),
    h('p', 'Opcional: o curso funciona sem isso. Arraste vários arquivos de uma vez para criar uma aula agrupada; depois peça a análise para gerar resumo, exercícios, post-it e cartões.'))));
  pag.append(zonaEnvio(null));
  if (!lista.length) { pag.append(vazio({ titulo: 'Nenhum material ainda', texto: 'PDF, DOCX, PPTX, imagens, MP3, M4A e texto.', iconeNome: 'material' })); return undefined; }
  pag.append(h('ul.lista-aulas', lista.map((m) => h('li', h('a.item-aula', { href: `#/materiais/${m.id}` },
    h('span.ordem', icone('material')),
    h('div', h('h3', m.titulo), h('p', `${m.data ? dataBr(m.data) + ' · ' : ''}${plural(m.arquivos.length, 'arquivo', 'arquivos')}${m.assuntos?.length ? ' · ' + m.assuntos.slice(0, 3).map(assuntoLegivel).join(', ') : ''}`)),
    h('span.estado', { class: m.analise ? 'estado-feita' : 'estado-a-preparar' }, m.analise ? 'Analisado' : 'Sem análise'))))));
  return undefined;
}

function zonaEnvio(materialId, aoTerminar) {
  const input = h('input', { type: 'file', multiple: true, accept: ACEITOS, hidden: true });
  const status = h('div.pilha-sm', { 'aria-live': 'polite' });
  const titulo = h('input.entrada', { placeholder: 'Nome da aula (ex.: Subjuntivo — aula de 10/08)', 'aria-label': 'Nome do material' });
  const data = h('input.entrada', { type: 'date', 'aria-label': 'Data da aula com o professor' });
  const zona = h('div.soltar', { tabindex: '0', role: 'button', 'aria-label': 'Escolher ou soltar arquivos' },
    icone('enviar'), h('p', h('b', 'Solte os arquivos aqui'), ' ou ', h('span', { style: { textDecoration: 'underline' } }, 'escolha no computador')),
    h('p.sutil', 'PDF, DOCX, PPTX, imagens, MP3, M4A e texto · até 40 MB por arquivo'));
  zona.addEventListener('click', () => input.click());
  zona.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.click(); } });
  ['dragenter', 'dragover'].forEach((ev) => zona.addEventListener(ev, (e) => { e.preventDefault(); zona.classList.add('ativo'); }));
  ['dragleave', 'drop'].forEach((ev) => zona.addEventListener(ev, (e) => { e.preventDefault(); zona.classList.remove('ativo'); }));
  zona.addEventListener('drop', (e) => enviar([...e.dataTransfer.files]));
  input.addEventListener('change', () => enviar([...input.files]));

  async function enviar(arquivos) {
    if (!arquivos.length) return;
    limpar(status);
    let id = materialId;
    try {
      if (!id) {
        const m = await api.post('/api/materiais', { titulo: titulo.value.trim() || arquivos[0].name.replace(/\.[^.]+$/, ''), data: data.value || null });
        id = m.id;
      }
      let ok = 0;
      for (const f of arquivos) {
        const linha = h('p.sutil', `Enviando ${f.name}…`);
        status.append(linha);
        try {
          const r = await api.enviarArquivo(`/api/materiais/${id}/arquivos`, f, f.name);
          linha.textContent = `${f.name}: enviado${r.extraido ? ' e texto extraído' : ''}${r.erroExtracao ? ` (extração falhou: ${r.erroExtracao})` : ''}.`;
          ok++;
        } catch (e) { linha.className = 'alerta alerta-erro'; linha.textContent = `${f.name}: ${e.message}`; }
      }
      if (ok) { toast(`${plural(ok, 'arquivo enviado', 'arquivos enviados')}.`); if (aoTerminar) aoTerminar(); else location.hash = `#/materiais/${id}`; }
    } catch (e) { toastErro(e); }
  }
  return h('section.card.pilha', materialId ? null : h('div.grade-2', h('label.campo', h('span', 'Nome (opcional)'), titulo), h('label.campo', h('span', 'Data da aula (opcional)'), data, h('small', 'Com a data, o curso mostra "Seu professor trabalhou este assunto em…".'))), zona, input, status);
}

async function detalhe(pag, id) {
  const d = await api.get(`/api/materiais/${encodeURIComponent(id)}`);
  const m = d.material;
  const titulo = h('input.entrada', { value: m.titulo, 'aria-label': 'Nome do material', style: { fontSize: 'var(--t-lg)', fontWeight: 700 } });
  const data = h('input.entrada', { type: 'date', value: m.data || '', 'aria-label': 'Data da aula', style: { width: 'auto' } });
  const salvarMeta = async () => { try { await api.put(`/api/materiais/${id}`, { titulo: titulo.value, data: data.value || null }); toast('Salvo.'); } catch (e) { toastErro(e); } };
  titulo.addEventListener('change', salvarMeta); data.addEventListener('change', salvarMeta);
  pag.append(h('div.pilha-sm', h('a.sutil', { href: '#/materiais', style: { textDecoration: 'none' } }, '← Materiais'), h('h1.sr-only', m.titulo), titulo,
    h('div.linha-flex', data, m.dataComprovada ? h('span.sutil', 'Data informada por você') : h('span.sutil', 'Sem data'),
      h('button.btn.btn-perigo', { type: 'button', style: { marginLeft: 'auto' }, onclick: async () => {
        if (!(await confirmar({ titulo: 'Excluir este material?', texto: 'Todos os arquivos, textos extraídos e exercícios dele serão apagados. Cartões e post-its já criados continuam.', ok: 'Excluir material', perigo: true }))) return;
        try { await api.del(`/api/materiais/${id}?confirmar=1`); toast('Material excluído.'); location.hash = '#/materiais'; } catch (e) { toastErro(e); }
      } }, icone('lixo'), 'Excluir'))));

  // ciclo
  pag.append(h('p.sutil', 'Material → Exercícios → Suas respostas → O que ficou confuso → Mais exercícios'));

  // arquivos
  const arqs = h('section.card.pilha', h('h2', 'Arquivos'));
  for (const a of m.arquivos) {
    const url = `/api/materiais/${id}/arquivos/${encodeURIComponent(a.nome)}`;
    const linha = h('div.pilha-sm', { style: { borderBottom: '1px solid var(--linha)', paddingBottom: '12px' } },
      h('div.linha-flex', { style: { justifyContent: 'space-between' } },
        h('div', h('b', a.original), h('p.sutil', `${a.tipo} · ${(a.tamanho / 1024 / 1024).toFixed(1)} MB${a.possivelRespondido ? ' · parece atividade respondida' : ''}${a.extraido ? ' · texto extraído' : ''}`)),
        h('div.linha-flex', h('a.btn.btn-fantasma', { href: url, target: '_blank', rel: 'noopener' }, 'Abrir'),
          h('button.btn.btn-fantasma.btn-icone', { type: 'button', 'aria-label': `Remover ${a.original}`, onclick: async () => {
            if (!(await confirmar({ titulo: `Remover ${a.original}?`, ok: 'Remover', perigo: true }))) return;
            try { await api.del(`/api/materiais/${id}/arquivos/${encodeURIComponent(a.nome)}?confirmar=1`); location.hash = `#/materiais/${id}?t=${Date.now()}`; } catch (e) { toastErro(e); }
          } }, icone('lixo')))));
    if (a.tipo === 'audio') linha.append(h('audio', { controls: true, preload: 'metadata', src: url, style: { width: '100%' } }), h('p.sutil', 'Use os controles para avançar, voltar e mudar a velocidade (menu do player). Transcrição automática não está disponível neste PC.'), velocidade());
    if (a.tipo === 'imagem') linha.append(h('img', { src: url, alt: `Imagem: ${a.original}`, loading: 'lazy', style: { maxHeight: '320px', borderRadius: '12px', objectFit: 'contain' } }));
    arqs.append(linha);
  }
  arqs.append(zonaEnvio(id, () => { location.hash = `#/materiais/${id}?t=${Date.now()}`; }));
  pag.append(arqs);

  // análise
  const an = h('section.card.pilha', h('div.secao-titulo', h('h2', 'Análise'),
    h('button.btn.btn-primario', { type: 'button', disabled: d.analisando || !m.arquivos.length, onclick: async (e) => {
      const b = e.currentTarget; b.disabled = true;
      try { await api.post(`/api/materiais/${id}/analisar`); toast('Análise na fila. O conteúdo dos arquivos vai para o serviço de IA do Claude.'); } catch (er) { toastErro(er); b.disabled = false; }
    } }, d.analisando ? 'Analisando…' : m.analise ? 'Analisar de novo' : 'Analisar com o Claude')));
  const r = d.resumos[0];
  if (r) {
    an.append(h('div.leitura', textoRico(r.resumo)));
    if (m.assuntos?.length) an.append(h('div', h('p', h('b', 'Assuntos (toque para praticar)')), h('div.opcoes-chip', m.assuntos.map((s) => h('button.chip.chip-lilas', { type: 'button', onclick: async (e) => { const b = e.currentTarget; b.disabled = true; try { await api.post('/api/reforco', { assuntos: [s], quantidade: 8, origemRef: `mat:${id}` }); toast('Exercícios sobre esse assunto na fila.'); } catch (er) { toastErro(er); } } }, assuntoLegivel(s))))));
    if (r.respostasEncontradas?.length) an.append(h('details', h('summary', `Respostas encontradas nos arquivos (${r.respostasEncontradas.length})`),
      h('ul.lista-simples', r.respostasEncontradas.map((x) => h('li', { style: { display: 'block' } }, h('p', x.enunciado), h('p', { lang: 'es' }, h('b', x.resposta), x.correta === true ? ' · certa' : x.correta === false ? ' · com erro' : ''), x.comentario ? h('p.sutil', x.comentario) : null)))));
    if (r.erros?.length) an.append(h('div', h('p', h('b', 'O que ficou confuso')), h('ul.pilha-sm', { style: { paddingLeft: '1.1em', margin: 0 } }, r.erros.map((x) => h('li', h('b', assuntoLegivel(x.assunto)), ': ', x.explicacao, x.correcao ? h('span', { lang: 'es' }, ` (${x.resposta || ''} → ${x.correcao})`) : null)))));
    if (m.aulasRelacionadas?.length) an.append(h('div', h('p', h('b', 'Aulas do curso relacionadas')), h('ul.lista-simples', m.aulasRelacionadas.map((a) => h('li', h('a', { href: `#/aula/${a.id}` }, a.titulo))))));
    an.append(h('p.sutil', `Análise de ${dataBr(r.criadoEm)}. A identificação de erros é uma inferência a partir dos arquivos e não presume quem escreveu as respostas.`));
  } else if (!d.analisando) {
    an.append(h('p.texto-2', 'Sem análise ainda. Ela gera resumo, assuntos, erros encontrados, post-it, cartões e exercícios inéditos no estilo do professor.'));
  }
  pag.append(an);

  if (d.conjuntos.length) pag.append(h('section.card', h('h2', 'Exercícios'), h('ul.lista-simples', d.conjuntos.map((c) => h('li', h('span', c.titulo, h('span.sutil', ` · ${c.n} exercícios · ${c.tentativas} respostas`)), h('a.btn', { href: `#/conjunto?ref=${encodeURIComponent(c.ref)}` }, 'Fazer'))))));
  if (d.texto) pag.append(h('details.card', h('summary', { style: { cursor: 'pointer' } }, h('b', 'Texto extraído')), h('div.texto-extraido', d.texto)));

  return aoMudarTarefa((t, { emEdicao }) => { if (!emEdicao && t.ultimas.some((x) => x.tipo === 'analise-material' && x.params?.materialId === id)) location.hash = `#/materiais/${id}?t=${Date.now()}`; });
}

function velocidade() {
  return h('div.linha-flex', h('span.sutil', 'Velocidade:'), [0.75, 1, 1.25].map((v) => h('button.btn.btn-fantasma', { type: 'button', onclick: (e) => { const a = e.currentTarget.closest('.pilha-sm').querySelector('audio'); a.playbackRate = v; } }, `${v}x`)),
    h('button.btn.btn-fantasma', { type: 'button', onclick: (e) => { const a = e.currentTarget.closest('.pilha-sm').querySelector('audio'); a.currentTime = Math.max(0, a.currentTime - 10); } }, '−10 s'),
    h('button.btn.btn-fantasma', { type: 'button', onclick: (e) => { const a = e.currentTarget.closest('.pilha-sm').querySelector('audio'); a.currentTime += 10; } }, '+10 s'));
}
