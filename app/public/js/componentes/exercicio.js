// Renderiza um exercício de qualquer tipo, envia a resposta e mostra o feedback.
import { api, novoIdLocal } from '../api.js';
import { h, icone, limpar, toastErro, toast, assuntoLegivel, NOMES_COMPETENCIA, autosave, textoRico } from '../ui.js';
import { som, seloXP, confete } from '../efeitos.js';
import { aoMudarTarefa, marcarEdicao } from '../app.js';

const TIPOS = {
  multipla: 'Múltipla escolha', selecao: 'Seleção múltipla', vf: 'Verdadeiro ou falso', lacuna: 'Lacunas',
  ordenar: 'Ordenar', associar: 'Associar', 'corrigir-erro': 'Corrigir o erro', conjugacao: 'Conjugação',
  transformacao: 'Transformação', traducao: 'Tradução contextual', aberta: 'Resposta aberta',
};
const TIPOS_ERRO = {
  gramatica: 'gramática', lexico: 'vocabulário', ortografia: 'ortografia', acentuacao: 'acentuação',
  'interferencia-pt': 'interferência do português', registro: 'registro', coesao: 'coesão', coerencia: 'coerência',
  pragmatica: 'pragmática', compreensao: 'compreensão',
};

function embaralhar(lista, semente) {
  const a = [...lista];
  let s = 0; for (const c of String(semente)) s = (s * 31 + c.charCodeAt(0)) >>> 0;
  for (let i = a.length - 1; i > 0; i--) { s = (s * 1103515245 + 12345) >>> 0; const j = s % (i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  // garante que não venha já na ordem certa
  if (a.length > 1 && a.every((x, i) => x === lista[i])) a.push(a.shift());
  return a;
}

/**
 * Cria o cartão do exercício.
 * opcoes: { ref, numero, total, tentativaAnterior, aoResponder(resultado) }
 */
export function criarExercicio(ex, { ref, numero, total, tentativaAnterior, aoResponder } = {}) {
  const raiz = h('article.exercicio', { 'aria-labelledby': `ex-${ex.id}-t` });
  const cabeca = h('div.exercicio-cabeca',
    h('span', numero ? `${numero}${total ? ` de ${total}` : ''} · ${TIPOS[ex.tipo] || ex.tipo}` : TIPOS[ex.tipo]),
    h('span', NOMES_COMPETENCIA[ex.competencia] || ''));
  const enunciado = h('p.enunciado#ex-' + ex.id + '-t', ex.enunciado);
  const corpo = h('div.pilha-sm');
  const feedback = h('div', { 'aria-live': 'polite' });
  const acoes = h('div.linha-flex');
  raiz.append(cabeca, enunciado, corpo, acoes, feedback);

  let obter = () => null;
  let marcarResultado = () => {};
  let rascunho = null;

  switch (ex.tipo) {
    case 'multipla': case 'selecao': {
      const multi = ex.tipo === 'selecao';
      corpo.append(h('p.pergunta', { lang: 'es' }, ex.pergunta));
      const grupo = h('div.alternativas', { role: multi ? 'group' : 'radiogroup', 'aria-labelledby': `ex-${ex.id}-t` });
      const inputs = ex.opcoes.map((op, i) => {
        const inp = h('input', { type: multi ? 'checkbox' : 'radio', name: `ex-${ex.id}`, value: String(i) });
        grupo.append(h('label.alternativa', inp, h('span', { lang: 'es' }, op)));
        return inp;
      });
      corpo.append(grupo);
      obter = () => (multi ? inputs.filter((x) => x.checked).map((x) => Number(x.value)) : (inputs.find((x) => x.checked) ? Number(inputs.find((x) => x.checked).value) : null));
      marcarResultado = () => {
        const certas = multi ? ex.corretas : [ex.correta];
        inputs.forEach((inp, i) => {
          const l = inp.closest('label');
          if (certas.includes(i)) l.classList.add('correta');
          else if (inp.checked) l.classList.add('incorreta');
          inp.disabled = true;
        });
      };
      break;
    }
    case 'vf': {
      corpo.append(h('p.pergunta', { lang: 'es' }, ex.afirmacao));
      const grupo = h('div.alternativas', { role: 'radiogroup' });
      const v = h('input', { type: 'radio', name: `ex-${ex.id}`, value: 'v' });
      const f = h('input', { type: 'radio', name: `ex-${ex.id}`, value: 'f' });
      grupo.append(h('label.alternativa', v, h('span', 'Verdadeiro')), h('label.alternativa', f, h('span', 'Falso')));
      corpo.append(grupo);
      obter = () => (v.checked ? true : f.checked ? false : null);
      marcarResultado = () => { [v, f].forEach((x) => { x.disabled = true; }); (ex.correta ? v : f).closest('label').classList.add('correta'); const marc = v.checked ? v : f; if ((marc === v) !== ex.correta) marc.closest('label').classList.add('incorreta'); };
      break;
    }
    case 'lacuna': {
      const partes = ex.texto.split('___');
      const p = h('p.texto-lacunas', { lang: 'es' });
      const inputs = [];
      partes.forEach((t, i) => {
        p.append(t);
        if (i < partes.length - 1) {
          const inp = h('input.lacuna', { type: 'text', 'aria-label': `Lacuna ${i + 1}`, autocapitalize: 'off', autocomplete: 'off', spellcheck: 'false', size: '8' });
          inputs.push(inp); p.append(inp);
        }
      });
      corpo.append(p);
      if (ex.dica) corpo.append(h('p.sutil', `Dica: ${ex.dica}`));
      obter = () => (inputs.some((x) => !x.value.trim()) ? null : inputs.map((x) => x.value));
      marcarResultado = (r) => inputs.forEach((inp, i) => { inp.disabled = true; const d = r.detalhes?.[i]; inp.classList.add(d === 'certo' ? 'certo' : d === 'acento' ? 'quase' : 'errado'); });
      break;
    }
    case 'ordenar': {
      const itens = embaralhar(ex.itens, ex.id);
      const lista = h('ol.ordenar', { 'aria-label': 'Itens para ordenar' });
      const desenhar = () => {
        limpar(lista);
        itens.forEach((it, i) => lista.append(h('li', h('span', { lang: 'es' }, it),
          h('button.btn.btn-fantasma.btn-icone', { type: 'button', 'aria-label': `Subir: ${it}`, disabled: i === 0, onclick: () => { [itens[i - 1], itens[i]] = [itens[i], itens[i - 1]]; desenhar(); lista.children[i - 1]?.querySelector('button')?.focus(); } }, icone('cima')),
          h('button.btn.btn-fantasma.btn-icone', { type: 'button', 'aria-label': `Descer: ${it}`, disabled: i === itens.length - 1, onclick: () => { [itens[i + 1], itens[i]] = [itens[i], itens[i + 1]]; desenhar(); lista.children[i + 1]?.querySelectorAll('button')[1]?.focus(); } }, icone('baixo')))));
      };
      desenhar();
      corpo.append(lista);
      obter = () => [...itens];
      marcarResultado = () => lista.querySelectorAll('button').forEach((b) => { b.disabled = true; });
      break;
    }
    case 'associar': {
      const direitas = embaralhar(ex.pares.map((p) => p[1]), ex.id + 'd');
      const wrap = h('div.associar'); corpo.append(wrap);
      const sels = ex.pares.map(([esq]) => {
        const s = h('select.entrada', { 'aria-label': `Par de: ${esq}` }, h('option', { value: '' }, 'Escolha…'), direitas.map((d) => h('option', { value: d }, d)));
        wrap.append(h('label', h('span', { lang: 'es' }, esq), s));
        return [esq, s];
      });
      obter = () => (sels.some(([, s]) => !s.value) ? null : Object.fromEntries(sels.map(([e, s]) => [e, s.value])));
      marcarResultado = (r) => sels.forEach(([, s], i) => { s.disabled = true; s.style.borderColor = r.detalhes?.[i] ? 'var(--certo)' : 'var(--erro)'; });
      break;
    }
    case 'corrigir-erro': case 'conjugacao': case 'transformacao': case 'traducao': {
      const textoBase = ex.tipo === 'conjugacao' ? `${ex.frase}  (${ex.verbo})` : ex.frase;
      corpo.append(h('p.pergunta', { lang: ex.tipo === 'traducao' ? 'pt-BR' : 'es' }, textoBase));
      if (ex.instrucao) corpo.append(h('p.sutil', ex.instrucao));
      const ehCurto = ex.tipo === 'conjugacao';
      const inp = ehCurto
        ? h('input.entrada', { type: 'text', autocapitalize: 'off', autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Sua resposta', lang: 'es' })
        : h('textarea.entrada', { rows: '2', 'aria-label': 'Sua resposta', lang: 'es', style: { minHeight: '72px' } });
      corpo.append(inp);
      obter = () => (inp.value.trim() ? inp.value : null);
      marcarResultado = () => { inp.disabled = true; };
      break;
    }
    case 'aberta': {
      corpo.append(h('p.pergunta', { style: { whiteSpace: 'pre-wrap' } }, ex.pergunta));
      if (ex.criterios?.length) corpo.append(h('p.sutil', `Será avaliado: ${ex.criterios.map((c) => assuntoLegivel(c)).join(', ')}. Pronúncia não é avaliada.`));
      const ta = h('textarea.entrada', { rows: '6', 'aria-label': 'Sua resposta', lang: 'es', spellcheck: 'true' });
      const contagem = h('span.sutil');
      const salvo = h('span.sutil', { 'aria-live': 'polite' });
      const chave = `${ref}:${ex.id}`.replace(/[^a-z0-9:._-]/gi, '-').slice(0, 150);
      rascunho = autosave((v) => api.put(`/api/rascunhos/${encodeURIComponent(chave)}`, { texto: v }), { indicador: salvo });
      api.get(`/api/rascunhos/${encodeURIComponent(chave)}`).then((r) => { if (r?.texto && !ta.value) { ta.value = r.texto; rascunho.definirInicial(r.texto); atualizarContagem(); } }).catch(() => {});
      const atualizarContagem = () => { const n = ta.value.trim().split(/\s+/).filter(Boolean).length; contagem.textContent = `${n} palavras${ex.palavrasMin ? ` (mínimo ${ex.palavrasMin})` : ''}`; };
      let editando = false;
      ta.addEventListener('input', () => { atualizarContagem(); rascunho.agendar(ta.value); if (!editando) { editando = true; marcarEdicao(true); } });
      ta.addEventListener('blur', () => { rascunho.agora(); });
      corpo.append(ta, h('div.linha-flex', contagem, salvo));
      if (ex.competencia === 'interacao-oral') corpo.append(gravador());
      obter = () => (ta.value.trim() ? ta.value : null);
      marcarResultado = () => { if (editando) { marcarEdicao(false); editando = false; } };
      break;
    }
    default:
      corpo.append(h('p.sutil', 'Tipo de exercício não suportado.'));
  }

  const btn = h('button.btn.btn-escuro', { type: 'button' }, ex.tipo === 'aberta' ? 'Enviar para correção' : 'Verificar');
  acoes.append(btn);

  // um id por tentativa: reenviar depois de falha de rede não registra duas vezes
  const idTentativa = novoIdLocal('t');
  async function enviar() {
    const resposta = obter();
    if (resposta === null || (Array.isArray(resposta) && !resposta.length)) {
      toast('Responda antes de verificar.');
      return;
    }
    btn.disabled = true;
    try {
      const r = await api.post('/api/exercicios/responder', { ref, exercicioId: ex.id, resposta, idTentativa });
      marcarResultado(r);
      if (rascunho && r.resultado === 'pendente') api.del(`/api/rascunhos/${encodeURIComponent(`${ref}:${ex.id}`.replace(/[^a-z0-9:._-]/gi, '-').slice(0, 150))}`).catch(() => {});
      mostrarFeedback(r);
      if (r.resultado === 'certo') som.acerto(); else if (r.resultado !== 'pendente') som.erro();
      if (r.xpGanho) seloXP(r.xpGanho, btn);
      if (r.metaAtingidaAgora) { confete(); som.conclusao(); toast('Meta de XP do dia atingida.'); }
      btn.remove();
      aoResponder?.(r);
    } catch (e) {
      btn.disabled = false;
      toastErro(e);
    }
  }
  btn.addEventListener('click', enviar);
  raiz.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !btn.disabled) enviar(); });

  function mostrarFeedback(r) {
    limpar(feedback);
    feedback.append(blocoFeedback(ex, r, { ref }));
    if (r.resultado === 'pendente') acompanharCorrecao(r);
  }

  function acompanharCorrecao(r) {
    const parar = aoMudarTarefa(async () => {
      try {
        const t = await api.get(`/api/tentativas/${r.id}`);
        if (t.correcao) {
          parar();
          limpar(feedback).append(blocoFeedback(ex, { ...t, exercicio: ex }, { ref }));
          if (t.resultado === 'certo') som.acerto();
          aoResponder?.(t);
        }
      } catch { /* tenta no próximo ciclo */ }
    });
  }

  if (tentativaAnterior) {
    marcarResultado(tentativaAnterior);
    preencherAnterior(tentativaAnterior);
    btn.remove();
    acoes.append(h('button.btn.btn-fantasma', { type: 'button', onclick: () => { const novo = criarExercicio(ex, { ref, numero, total, aoResponder }); raiz.replaceWith(novo); novo.querySelector('input, textarea, select')?.focus(); } }, 'Tentar de novo'));
    mostrarFeedback(tentativaAnterior);
  }

  function preencherAnterior(t) {
    const r = t.resposta;
    if (ex.tipo === 'aberta' || ['corrigir-erro', 'conjugacao', 'transformacao', 'traducao'].includes(ex.tipo)) {
      const c = corpo.querySelector('textarea, input'); if (c) { c.value = typeof r === 'string' ? r : t.respostaTexto; c.disabled = true; }
    } else if (ex.tipo === 'lacuna' && Array.isArray(r)) {
      corpo.querySelectorAll('input.lacuna').forEach((inp, i) => { inp.value = r[i] ?? ''; });
    } else if (ex.tipo === 'multipla') {
      const inp = corpo.querySelector(`input[value="${Number(r)}"]`); if (inp) inp.checked = true;
    } else if (ex.tipo === 'selecao' && Array.isArray(r)) {
      r.forEach((i) => { const inp = corpo.querySelector(`input[value="${Number(i)}"]`); if (inp) inp.checked = true; });
    }
  }

  return raiz;
}

/** Bloco de feedback: resultado, sua resposta, esperada, explicação, assunto, tipo de erro, exemplo. */
export function blocoFeedback(ex, r, { ref } = {}) {
  const res = r.resultado;
  const titulo = { certo: 'Certo', parcial: res === 'parcial' && r.tipoErro === 'acentuacao' ? 'Quase: confira os acentos' : 'Parcialmente certo', errado: 'Ainda não', pendente: 'Enviado para correção' }[res];
  const ic = { certo: 'certo', parcial: 'quase', errado: 'errado', pendente: 'relogio' }[res];
  const caixa = h('div.feedback', { class: res, role: 'status' }, h('h4', icone(ic), titulo));
  if (res === 'pendente' && !r.correcao) {
    caixa.append(h('p', 'O Claude está lendo sua resposta. Você pode continuar; a correção aparece aqui quando ficar pronta.'),
      h('p.sutil', 'Se a correção demorar (por exemplo, quando a cota do plano do Claude acaba), ela fica na fila e é refeita depois. Sua resposta está guardada.'),
      h('div', h('button.btn.btn-fantasma', { type: 'button', onclick: async (e) => {
        const b = e.currentTarget; b.disabled = true;
        try { await api.post('/api/exercicios/analisar', { idTentativa: r.id }); toast('Correção pedida de novo.'); } catch (er) { toastErro(er); b.disabled = false; }
      } }, 'Pedir correção de novo')));
    return caixa;
  }
  const dl = h('dl');
  if (r.respostaTexto && ex.tipo !== 'aberta') dl.append(h('dt', 'Sua resposta'), h('dd', { lang: 'es' }, r.respostaTexto));
  if (res !== 'certo' && r.esperado && ex.tipo !== 'aberta') dl.append(h('dt', 'Resposta esperada'), h('dd', { lang: 'es' }, r.esperado));
  if (ex.respostas?.length > 1 && res === 'certo' && ['traducao', 'transformacao', 'corrigir-erro'].includes(ex.tipo)) dl.append(h('dt', 'Também valem'), h('dd', { lang: 'es' }, ex.respostas.slice(0, 4).join(' · ')));
  dl.append(h('dt', 'Assunto'), h('dd', assuntoLegivel(ex.assunto)));
  if (r.tipoErro && res !== 'certo') dl.append(h('dt', 'Tipo de erro'), h('dd', TIPOS_ERRO[r.tipoErro] || r.tipoErro));
  caixa.append(dl);
  if (ex.explicacao && ex.tipo !== 'aberta') caixa.append(h('div', textoRico(ex.explicacao)));
  if (ex.exemplo && res !== 'certo') caixa.append(h('p', h('b', 'Outro exemplo: '), h('span', { lang: 'es' }, ex.exemplo)));
  if (r.correcao) caixa.append(blocoCorrecao(r.correcao, r.respostaTexto));
  if (r.podeAnalisar && !r.correcao) {
    caixa.append(h('p.sutil', 'Sua resposta pode estar certa de outro jeito.'),
      h('div', h('button.btn', { type: 'button', onclick: async (e) => {
        e.currentTarget.disabled = true;
        try { await api.post('/api/exercicios/analisar', { idTentativa: r.id }); toast('Pedido enviado. A análise aparece em instantes.'); } catch (er) { toastErro(er); }
      } }, 'Pedir análise ao Claude')));
  }
  if (res !== 'certo') {
    caixa.append(h('div.acoes-pos',
      h('button.btn', { type: 'button', onclick: (e) => pedirReforco(ex, ref, e.currentTarget) }, 'Praticar mais isso'),
      h('button.btn.btn-fantasma', { type: 'button', onclick: (e) => pedirExplicacao(ex, r, e.currentTarget) }, 'Explicar de outra forma')));
  }
  return caixa;
}

/** Correção do Claude: rubrica, trechos destacados, versão corrigida e mais natural. */
export function blocoCorrecao(c, original) {
  const box = h('div.pilha-sm');
  box.append(h('p', h('b', `Nota ${c.nota}/100. `), c.comentarioGeral));
  if (c.rubrica?.length) {
    box.append(h('div.rubrica', c.rubrica.map((x) => h('div', h('span', assuntoLegivel(x.criterio)), h('div.barra', h('i', { style: { width: `${(x.nota / 4) * 100}%` } })), h('span.num', `${x.nota}/4`)))));
  }
  if (c.correcoes?.length && original) {
    // destaca os trechos com erro no texto original
    const p = h('p', { lang: 'es', style: { whiteSpace: 'pre-wrap' } });
    let resto = original;
    const ordenadas = c.correcoes.filter((x) => x.trecho && original.includes(x.trecho));
    while (resto) {
      let melhor = null;
      for (const x of ordenadas) { const i = resto.indexOf(x.trecho); if (i !== -1 && (!melhor || i < melhor.i)) melhor = { i, x }; }
      if (!melhor) { p.append(resto); break; }
      p.append(resto.slice(0, melhor.i), h('mark.correcao-trecho', { title: melhor.x.sugestao }, melhor.x.trecho));
      resto = resto.slice(melhor.i + melhor.x.trecho.length);
    }
    box.append(h('h4', 'Seu texto'), p);
    box.append(h('ul.pilha-sm', { style: { paddingLeft: '1.1em', margin: 0 } }, c.correcoes.map((x) => h('li',
      h('span.correcao-trecho', { lang: 'es' }, x.trecho), ' → ', h('b', { lang: 'es' }, x.sugestao || '(remover)'), '. ', x.explicacao,
      x.tipoErro ? h('span.sutil', ` (${TIPOS_ERRO[x.tipoErro] || x.tipoErro})`) : null))));
  }
  if (c.versaoCorrigida || c.versaoNatural) {
    box.append(h('div.versoes',
      c.versaoCorrigida ? h('div', h('b', 'Versão corrigida'), h('p', { lang: 'es' }, c.versaoCorrigida)) : null,
      c.versaoNatural ? h('div', h('b', 'Versão mais natural'), h('p', { lang: 'es' }, c.versaoNatural)) : null));
  }
  return box;
}

export async function pedirReforco(ex, ref, botao, extra = {}) {
  if (botao) botao.disabled = true;
  try {
    await api.post('/api/reforco', { assuntos: [ex.assunto], quantidade: 8, origemRef: ref, ...extra });
    toast('Pedido de reforço na fila. Aviso quando os exercícios novos estiverem prontos.');
  } catch (e) { toastErro(e); if (botao) botao.disabled = false; }
}

export async function pedirExplicacao(ex, r, botao) {
  if (botao) botao.disabled = true;
  try {
    const t = await api.post('/api/explicar', { assunto: ex.assunto, contexto: { exercicio: { enunciado: ex.enunciado, pergunta: ex.pergunta || ex.frase || ex.texto || ex.afirmacao, explicacao: ex.explicacao }, resposta: r.respostaTexto, esperado: r.esperado } });
    toast('Explicação pedida. Ela aparece em Revisar → Explicações.', { acao: { texto: 'Ver', fn: () => { location.hash = '#/revisar/explicacoes'; } } });
    return t;
  } catch (e) { toastErro(e); if (botao) botao.disabled = false; }
  return null;
}

/** Gravação de voz para prática oral (fica só no navegador; não é enviada nem avaliada). */
function gravador() {
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) return h('p.sutil', 'Gravação de voz indisponível neste navegador.');
  const area = h('div.linha-flex');
  let rec = null; let partes = []; let url = null;
  const audio = h('audio', { controls: true, hidden: true });
  const botao = h('button.btn', { type: 'button' }, icone('microfone'), 'Gravar resposta falada');
  botao.addEventListener('click', async () => {
    if (rec?.state === 'recording') { rec.stop(); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      rec = new MediaRecorder(stream); partes = [];
      rec.ondataavailable = (e) => partes.push(e.data);
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        if (url) URL.revokeObjectURL(url);
        url = URL.createObjectURL(new Blob(partes, { type: rec.mimeType }));
        audio.src = url; audio.hidden = false;
        limpar(botao).append(icone('microfone'), 'Gravar de novo');
      };
      rec.start();
      limpar(botao).append(icone('parar'), 'Parar gravação');
    } catch { toast('Não foi possível usar o microfone.'); }
  });
  area.append(botao, audio, h('span.sutil', 'A gravação fica só neste aparelho e serve para você se ouvir.'));
  return area;
}
