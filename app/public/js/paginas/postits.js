// Post-its: meus (editáveis, autosave) e originais (imutáveis).
import { api } from '../api.js';
import { h, icone, limpar, vazio, toast, toastErro, confirmar, autosave, dataBr, assuntoLegivel } from '../ui.js';
import { marcarEdicao } from '../app.js';

const CORES = ['amarelo', 'rosa', 'menta', 'lilas', 'ciano'];
const HEX = { amarelo: '#FFF6C7', rosa: '#FFE6EF', menta: '#E0F6E9', lilas: '#ECE6FF', ciano: '#DFF4F8' };
let filtro = { busca: '', cor: '', favoritos: false, aba: 'meus' };

export async function render(pag, rota) {
  let d = await api.get('/api/postits');
  if (rota.params.get('original')) filtro.aba = 'originais';
  pag.append(h('div.pagina-cabecalho', h('div', h('h1', 'Post-its'), h('p', 'Os originais nascem das aulas e análises e nunca mudam. Copie para "Meus post-its" e edite à vontade.')),
    h('div.linha-flex', h('button.btn.btn-primario', { type: 'button', onclick: novo }, icone('mais-simples'), 'Novo post-it'), h('button.btn', { type: 'button', onclick: () => window.print() }, icone('imprimir'), 'Imprimir'))));
  const controles = h('div.filtros.nao-imprimir');
  const mural = h('div.mural');
  pag.append(controles, mural);

  function desenhar() {
    limpar(controles).append(
      h('div.opcoes-chip', h('button.chip', { type: 'button', class: filtro.aba === 'meus' ? 'chip-coral' : '', 'aria-pressed': String(filtro.aba === 'meus'), onclick: () => { filtro.aba = 'meus'; desenhar(); } }, `Meus (${d.meus.length})`),
        h('button.chip', { type: 'button', class: filtro.aba === 'originais' ? 'chip-coral' : '', 'aria-pressed': String(filtro.aba === 'originais'), onclick: () => { filtro.aba = 'originais'; desenhar(); } }, `Originais (${d.originais.length})`)),
      h('input.entrada', { type: 'search', placeholder: 'Buscar', 'aria-label': 'Buscar post-its', value: filtro.busca, style: { width: 'auto', flex: 1, minWidth: '160px' }, oninput: (e) => { filtro.busca = e.target.value; desenharMural(); } }),
      filtro.aba === 'meus' ? h('select.entrada', { 'aria-label': 'Cor', style: { width: 'auto' }, onchange: (e) => { filtro.cor = e.target.value; desenharMural(); } }, [['', 'Todas as cores'], ...CORES.map((c) => [c, c])].map(([v, t]) => h('option', { value: v, selected: filtro.cor === v }, t))) : null,
      filtro.aba === 'meus' ? h('label.interruptor', { style: { gap: '8px' } }, h('span.sutil', 'Só favoritos'), h('input', { type: 'checkbox', checked: filtro.favoritos, onchange: (e) => { filtro.favoritos = e.target.checked; desenharMural(); } })) : null);
    desenharMural();
  }

  function desenharMural() {
    limpar(mural);
    const q = filtro.busca.toLowerCase();
    if (filtro.aba === 'originais') {
      const lista = d.originais.filter((o) => !q || `${o.titulo} ${o.regra} ${o.assunto}`.toLowerCase().includes(q)).reverse();
      if (!lista.length) { mural.append(vazio({ titulo: 'Nenhum original ainda', texto: 'Eles aparecem quando as aulas ficam prontas e depois das análises.' })); return; }
      for (const o of lista) {
        mural.append(h('article.postit.postit-amarelo', { id: `o-${o.id}` }, h('h3', o.titulo), h('p', h('b', o.regra)), o.explicacao ? h('p.corpo', o.explicacao) : null,
          h('ul.corpo', { lang: 'es', style: { paddingLeft: '1.1em', margin: 0 } }, (o.exemplos || []).map((x) => h('li', x))),
          o.cuidado ? h('p.corpo', h('b', 'Cuidado: '), o.cuidado) : null,
          h('p.sutil', `${assuntoLegivel(o.assunto)} · ${o.nivel} · ${dataBr(o.criadoEm)}`),
          h('div.postit-rodape.nao-imprimir', h('button.btn.btn-fantasma', { type: 'button', onclick: async () => { try { await api.post('/api/postits/copiar', { originalId: o.id }); d = await api.get('/api/postits'); toast('Copiado para Meus post-its.'); filtro.aba = 'meus'; desenhar(); } catch (e) { toastErro(e); } } }, icone('copiar'), 'Copiar para os meus'))));
      }
      return;
    }
    const lista = d.meus.filter((p) => (!filtro.cor || p.cor === filtro.cor) && (!filtro.favoritos || p.favorito) && (!q || `${p.titulo} ${p.html}`.toLowerCase().includes(q)));
    if (!lista.length) { mural.append(vazio({ titulo: 'Nenhum post-it seu aqui', texto: 'Copie um original ou crie um do zero.', acao: h('button.btn.btn-primario', { type: 'button', onclick: novo }, 'Novo post-it') })); return; }
    for (const p of lista) mural.append(postitEditavel(p, async () => { d = await api.get('/api/postits'); desenhar(); }, d.originais));
  }

  async function novo() {
    try { await api.post('/api/postits', { titulo: 'Novo post-it', html: '<p>Escreva aqui.</p>', cor: 'amarelo' }); d = await api.get('/api/postits'); filtro.aba = 'meus'; desenhar(); mural.querySelector('.corpo')?.focus(); } catch (e) { toastErro(e); }
  }
  desenhar();
  const alvo = rota.params.get('id') || rota.params.get('original');
  if (alvo) setTimeout(() => document.getElementById(`${rota.params.get('id') ? 'p' : 'o'}-${alvo}`)?.scrollIntoView({ block: 'center' }), 50);
}

function postitEditavel(p, recarregar, originais) {
  const salvo = h('span.estado-salvo', { 'aria-live': 'polite' }, 'Salvo');
  const titulo = h('h3', { contenteditable: 'true', spellcheck: 'true', 'aria-label': 'Título do post-it' }, p.titulo);
  const corpo = h('div.corpo', { contenteditable: 'true', spellcheck: 'true', role: 'textbox', 'aria-multiline': 'true', 'aria-label': 'Texto do post-it' });
  const tpl = document.createElement('template');
  tpl.innerHTML = p.html; // vem sanitizado do servidor (sem atributos, lista branca)
  corpo.append(tpl.content);
  let editando = false;
  const as = autosave(async () => { await api.put(`/api/postits/${p.id}`, { titulo: titulo.textContent.trim() || 'Sem título', html: corpo.innerHTML }); }, { indicador: salvo, atraso: 800 });
  const mudou = () => { if (!editando) { editando = true; marcarEdicao(true); } as.agendar(`${titulo.textContent}|${corpo.innerHTML}`); };
  titulo.addEventListener('input', mudou); corpo.addEventListener('input', mudou);
  const sair = () => { as.agora().finally(() => { if (editando) { editando = false; marcarEdicao(false); } }); };
  titulo.addEventListener('blur', sair); corpo.addEventListener('blur', sair);
  corpo.addEventListener('paste', (e) => { e.preventDefault(); document.execCommand('insertText', false, e.clipboardData.getData('text/plain')); });
  const card = h('article.postit', { class: `postit-${p.cor}`, id: `p-${p.id}` }, titulo, corpo,
    h('div.postit-rodape.nao-imprimir', salvo,
      h('div.cores', { role: 'group', 'aria-label': 'Cor' }, CORES.map((c) => h('button', { type: 'button', 'aria-label': `Cor ${c}`, 'aria-pressed': String(p.cor === c), style: { background: HEX[c] }, onclick: async () => { try { await api.put(`/api/postits/${p.id}`, { cor: c }); p.cor = c; card.className = `postit postit-${c}`; card.querySelectorAll('.cores button').forEach((b) => b.setAttribute('aria-pressed', String(b.getAttribute('aria-label') === `Cor ${c}`))); } catch (e) { toastErro(e); } } }))),
      h('button.btn.btn-fantasma.btn-icone', { type: 'button', 'aria-label': p.favorito ? 'Tirar dos favoritos' : 'Favoritar', 'aria-pressed': String(!!p.favorito), style: { color: p.favorito ? 'var(--coral-escuro)' : '' }, onclick: async () => { try { await api.put(`/api/postits/${p.id}`, { favorito: !p.favorito }); recarregar(); } catch (e) { toastErro(e); } } }, icone('estrela')),
      p.originalId ? h('button.btn.btn-fantasma', { type: 'button', onclick: () => verOriginal(p, originais) }, 'Original') : null,
      p.originalId ? h('button.btn.btn-fantasma', { type: 'button', onclick: async () => { if (await confirmar({ titulo: 'Restaurar o original?', texto: 'Suas edições neste post-it serão substituídas pelo texto original.', ok: 'Restaurar' })) { try { await api.post(`/api/postits/${p.id}/restaurar`); toast('Original restaurado.'); recarregar(); } catch (e) { toastErro(e); } } } }, 'Restaurar') : null,
      h('button.btn.btn-fantasma.btn-icone', { type: 'button', 'aria-label': 'Excluir post-it', onclick: async () => { if (await confirmar({ titulo: 'Excluir este post-it?', texto: p.originalId ? 'O original continua guardado.' : 'Isso não pode ser desfeito.', ok: 'Excluir', perigo: true })) { try { await api.del(`/api/postits/${p.id}?confirmar=1`); toast('Post-it excluído.'); recarregar(); } catch (e) { toastErro(e); } } } }, icone('lixo'))));
  return card;
}

function verOriginal(p, originais) {
  const o = originais.find((x) => x.id === p.originalId);
  if (!o) { toast('Original não encontrado.'); return; }
  location.hash = `#/postits?original=${o.id}`;
}
