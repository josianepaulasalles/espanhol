// Sessão diária de flashcards (FSRS no servidor). Prioriza recuperação ativa.
import { api, novoIdLocal } from '../api.js';
import { h, icone, limpar, barra, toast, toastErro, plural } from '../ui.js';
import { som, confete, seloXP } from '../efeitos.js';
import { falar, temVoz } from '../voz.js';
import { marcarEdicao } from '../app.js';

const NOTAS = [[1, 'Não lembrei'], [2, 'Difícil'], [3, 'Lembrei'], [4, 'Fácil']];
const MAX_APARICOES = 3;

function escolherModo(c) {
  if (c.fsrs.state === 0) return 'reconhecimento';
  const opcoes = [['recuperacao', 40]];
  if (c.lacuna && c.respostaLacuna) opcoes.push(['lacuna', 25]);
  opcoes.push(['reconhecimento', 15]);
  if (temVoz()) opcoes.push(['auditivo', 10]);
  const col = (c.colocacoes || []).find((x) => normal(x).includes(normal(c.palavra).split(' ')[0]) && normal(x) !== normal(c.palavra));
  if (col) opcoes.push(['colocacao', 10]);
  // erro recente: força recuperação ativa ou lacuna
  if ((c.stats?.errosRecentes || []).length && Math.random() < 0.6) return c.lacuna ? 'lacuna' : 'recuperacao';
  const total = opcoes.reduce((s, [, p]) => s + p, 0);
  let r = Math.random() * total;
  for (const [m, p] of opcoes) { if ((r -= p) <= 0) return m; }
  return 'recuperacao';
}
const normal = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

const NOMES_MODO = {
  reconhecimento: 'Reconhecimento · espanhol → significado',
  recuperacao: 'Recuperação ativa · significado → espanhol',
  lacuna: 'Lacuna no contexto',
  auditivo: 'Compreensão auditiva',
  colocacao: 'Complete a colocação',
};

export async function iniciarSessao(raiz, { extra = false } = {}) {
  const dados = await api.get(`/api/revisao/hoje${extra ? '?extra=1' : ''}`);
  const fila = dados.cartoes.map((c) => ({ c, vezes: 0 }));
  const total = fila.length;
  let feitos = 0; let acertos = 0; let erros = 0; let xp = 0;
  const inicio = Date.now();
  marcarEdicao(true);

  const topo = h('div.sessao-topo');
  const area = h('div');
  const sessao = h('div.sessao', topo, area);
  limpar(raiz).append(sessao);

  if (!total) {
    marcarEdicao(false);
    area.append(h('div.card.resumo-revisao', icone('certo'), h('h2', 'Nada para revisar agora'),
      h('p.texto-2', dados.contagem.novosDisponiveis ? `Suas revisões de hoje estão em dia. Há ${dados.contagem.novosDisponiveis} palavras novas no banco; o limite diário é ${dados.contagem.limiteNovos}.` : 'Suas revisões estão em dia.'),
      h('div.linha-flex', { style: { justifyContent: 'center' } }, h('a.btn.btn-escuro', { href: '#/revisar/sessao?extra=1' }, 'Sessão extra com palavras novas'), h('a.btn', { href: '#/vocabulario?filtro=dificeis' }, 'Palavras difíceis'))));
    return () => {};
  }

  function desenharTopo() {
    limpar(topo).append(
      h('a.btn.btn-fantasma.btn-icone', { href: '#/revisar', 'aria-label': 'Sair da revisão' }, icone('fechar')),
      barra(feitos / Math.max(1, feitos + fila.length)),
      h('span.sutil.num', { 'aria-live': 'polite' }, `${fila.length} restantes`));
  }

  let teclas = null;
  function proximo() {
    desenharTopo();
    if (!fila.length) return fim();
    const item = fila.shift();
    item.vezes++;
    mostrar(item);
  }

  function mostrar(item) {
    const c = item.c;
    const modo = escolherModo(c);
    const t0 = Date.now();
    // um id por cartão mostrado: reenviar depois de falha de rede não conta duas vezes
    const idRevisao = novoIdLocal('rv');
    let respondido = false; let virado = false; let sugerida = null; let digitado = null;
    const ficha = h('article.ficha', { 'aria-live': 'polite', 'aria-label': 'Cartão' });
    const tags = h('div.ficha-modo', h('span', NOMES_MODO[modo]),
      c.fsrs.state === 0 ? h('span.chip.chip-lilas', 'nova') : null,
      c.estadoNome === 'reaprendendo' ? h('span.chip.chip-coral', 'reaprendendo') : null,
      c.falsoCognato ? h('span.chip.chip-amarelo', 'falso cognato') : null);
    ficha.append(tags);
    // na frente, o áudio só aparece quando não entrega a resposta
    const botaoOuvir = () => h('button.btn.btn-fantasma.btn-icone.ouvir', { type: 'button', 'aria-label': 'Ouvir', onclick: () => falar(modo === 'lacuna' ? c.lacuna.replace('___', c.respostaLacuna) : c.palavra) }, icone('som'));
    if (temVoz() && (modo === 'reconhecimento' || modo === 'auditivo')) ficha.append(botaoOuvir());

    // frente
    let esperadoModo = modo;
    if (modo === 'reconhecimento') ficha.append(h('p.ficha-palavra', { lang: 'es' }, c.palavra), c.fsrs.state !== 0 && c.classe ? h('p.sutil', c.classe.replace(/-/g, ' ')) : null);
    if (modo === 'recuperacao') ficha.append(h('p.ficha-pista', c.significadoPt), c.definicaoEs ? h('p.ficha-frase', { lang: 'es' }, c.definicaoEs) : null, h('p.sutil', 'Como se diz em espanhol?'));
    if (modo === 'lacuna') {
      const partes = c.lacuna.split('___');
      ficha.append(h('p.ficha-frase', { lang: 'es' }, partes[0], h('span.lacuna-vazia', { 'aria-label': 'lacuna' }), partes.slice(1).join('___')), h('p.sutil', `Dica: ${c.significadoPt}`));
    }
    if (modo === 'auditivo') {
      ficha.append(h('p.ficha-pista', 'Ouça e diga o significado.'), h('button.btn.btn-escuro', { type: 'button', onclick: () => falar(c.palavra) }, icone('som'), 'Ouvir de novo'));
      setTimeout(() => falar(c.palavra), 250);
      esperadoModo = 'auditivo';
    }
    if (modo === 'colocacao') {
      const col = (c.colocacoes || []).find((x) => normal(x).includes(normal(c.palavra).split(' ')[0]) && normal(x) !== normal(c.palavra));
      const vazado = col.replace(new RegExp(c.palavra.split(' ')[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'), '___');
      ficha.append(h('p.ficha-frase', { lang: 'es' }, vazado.includes('___') ? vazado : `${col.split(' ')[0]} ___`), h('p.sutil', `Complete com a palavra que significa: ${c.significadoPt}`));
      esperadoModo = 'recuperacao';
    }

    // resposta digitada (opcional)
    // Digitar só nos modos em espanhol (resposta exata, corrigida automaticamente).
    // Reconhecimento e áudio pedem o significado com as suas palavras: autoavaliação.
    const escreve = !(modo === 'reconhecimento' || modo === 'auditivo');
    const entrada = h('input.entrada', { type: 'text', placeholder: 'Digite em espanhol e tecle Enter (opcional)', 'aria-label': 'Sua resposta em espanhol', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', lang: 'es', hidden: !escreve });
    const resultadoDigitado = h('p', { 'aria-live': 'polite' });
    const mostrarBtn = h('button.btn.btn-escuro.btn-grande.btn-bloco', { type: 'button' }, 'Mostrar resposta');
    const frente = h('div.pilha-sm', entrada, resultadoDigitado, mostrarBtn);
    // resposta digitada: a nota sai da correção (certo = Lembrei, acento = Difícil, errado = Não lembrei)
    let notaAuto = null;
    const continuarBtn = h('button.btn.btn-escuro.btn-grande.btn-bloco.continuar-fixo', { type: 'button', hidden: true, onclick: () => avaliar(notaAuto) }, 'Continuar');
    ficha.append(frente);

    const notas = h('div.notas', { role: 'group', 'aria-label': 'Como foi?', hidden: true }, NOTAS.map(([n, t]) => h('button.nota', { type: 'button', class: `nota-${n}`, dataset: { nota: n }, onclick: () => avaliar(n) }, t, h('small', `tecla ${n}`))));

    async function virar() {
      if (virado) return;
      virado = true;
      som.virar();
      if (entrada.value.trim()) {
        digitado = entrada.value.trim();
        try {
          const r = await api.post('/api/revisao/digitada', { cartaoId: c.id, resposta: digitado, modo: esperadoModo });
          sugerida = r.notaSugerida;
          notaAuto = r.notaSugerida;
          resultadoDigitado.className = r.resultado === 'certo' ? 'alerta alerta-certo' : r.resultado === 'acento' ? 'alerta alerta-aviso' : 'alerta alerta-erro';
          resultadoDigitado.textContent = r.resultado === 'certo' ? 'Certo.' : r.resultado === 'acento' ? `Quase: faltou o acento (${r.esperado}). Conta como difícil.` : `Errado. O certo é: ${r.esperado}. Ele volta daqui a pouco.`;
          if (r.resultado === 'certo') som.acerto(); else som.erro();
        } catch { /* sem sugestão */ }
      }
      entrada.disabled = true;
      mostrarBtn.remove();
      ficha.append(verso(c, modo));
      if (temVoz() && !ficha.querySelector('.ouvir')) ficha.append(botaoOuvir());
      if (notaAuto) {
        continuarBtn.hidden = false;
        continuarBtn.focus({ preventScroll: true });
        return;
      }
      notas.hidden = false;
      notas.querySelectorAll('.nota').forEach((b) => b.classList.toggle('sugerida', Number(b.dataset.nota) === sugerida));
      (notas.querySelector('.sugerida') || notas.querySelector('.nota-3')).focus({ preventScroll: true });
    }
    mostrarBtn.addEventListener('click', virar);
    entrada.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); virar(); } });

    async function avaliar(nota) {
      if (respondido) return;
      respondido = true;
      notas.querySelectorAll('button').forEach((b) => { b.disabled = true; });
      continuarBtn.disabled = true;
      try {
        const r = await api.post('/api/revisao', { cartaoId: c.id, nota, modo, tempoMs: Date.now() - t0, idRevisao, resposta: digitado, repsAntes: c.fsrs.reps });
        if (r.desatualizado) {
          toast('Este cartão já foi revisado em outro aparelho; pulei para o próximo.');
          proximo();
          return;
        }
        feitos++;
        if (nota === 1) erros++; else acertos++;
        if (!notaAuto) { if (nota === 1) som.erro(); else som.acerto(); } // digitada já tocou o som na correção
        if (r.xpGanho) { xp += r.xpGanho; seloXP(r.xpGanho, notas); }
        if (r.metaAtingidaAgora) { confete(); toast('Meta de XP do dia atingida.'); }
        // erro ou aprendizagem curta: volta nesta sessão, com limite para não repetir indefinidamente
        if (r.reapresentar && item.vezes < MAX_APARICOES) {
          const pos = Math.min(fila.length, 3 + Math.floor(Math.random() * 3));
          fila.splice(pos, 0, { c: r.cartao, vezes: item.vezes });
        }
        proximo();
      } catch (e) {
        respondido = false;
        notas.querySelectorAll('button').forEach((b) => { b.disabled = false; });
        continuarBtn.disabled = false;
        toastErro(e);
      }
    }

    teclas = (e) => {
      if (e.target === entrada && !virado) return;
      if (!virado && (e.key === ' ' || e.key === 'Enter') && e.target !== entrada) { e.preventDefault(); virar(); return; }
      if (virado && notaAuto) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); avaliar(notaAuto); } return; }
      if (virado && ['1', '2', '3', '4'].includes(e.key)) { e.preventDefault(); avaliar(Number(e.key)); }
    };
    limpar(area).append(h('div.pilha', ficha, notas, continuarBtn));
    if (escreve) entrada.focus({ preventScroll: true }); else mostrarBtn.focus({ preventScroll: true });
  }

  function fim() {
    marcarEdicao(false);
    som.conclusao();
    confete();
    const min = Math.max(1, Math.round((Date.now() - inicio) / 60000));
    limpar(topo);
    limpar(area).append(h('div.card.resumo-revisao',
      h('div.anel.completo', { style: { '--p': 100 } }, h('span', String(feitos))),
      h('h2', 'Revisão concluída'),
      h('p.texto-2', `${plural(feitos, 'resposta', 'respostas')} em ${min} min · ${acertos} lembradas · ${erros} para reaprender · +${xp} XP`),
      erros ? h('p.sutil', 'As que você não lembrou voltam em intervalos curtos, como manda o FSRS.') : null,
      h('div.linha-flex', { style: { justifyContent: 'center' } },
        h('a.btn.btn-escuro', { href: '#/inicio' }, 'Voltar ao início'),
        h('a.btn', { href: '#/vocabulario?filtro=dificeis' }, 'Palavras que preciso reforçar'),
        h('a.btn.btn-fantasma', { href: `#/revisar/sessao?extra=1&t=${Date.now()}` }, 'Sessão extra'))));
  }

  const ouvinte = (e) => teclas?.(e);
  document.addEventListener('keydown', ouvinte);
  proximo();
  return () => { document.removeEventListener('keydown', ouvinte); marcarEdicao(false); };
}

function verso(c, modo) {
  const dl = h('dl');
  const linha = (k, v, es = false) => { if (v && (!Array.isArray(v) || v.length)) dl.append(h('dt', k), h('dd', es ? { lang: 'es' } : {}, Array.isArray(v) ? v.join(' · ') : v)); };
  linha('Significado', c.significadoPt);
  linha('Definição', c.definicaoEs, true);
  linha('Classe', [c.classe?.replace(/-/g, ' '), c.genero === 'm' ? 'masculino' : c.genero === 'f' ? 'feminino' : null, c.plural ? `plural: ${c.plural}` : null].filter(Boolean).join(', '));
  linha('Colocações', c.colocacoes, true);
  linha('Sinônimos', c.sinonimos, true);
  linha('Antônimos', c.antonimos, true);
  if (c.registro && c.registro !== 'neutro') linha('Registro', c.registro);
  if (c.variante && c.variante !== 'general') linha('Variante', c.variante);
  return h('div.ficha-verso',
    modo !== 'reconhecimento' ? h('p.ficha-palavra', { lang: 'es', style: { fontSize: 'var(--t-xl)' } }, c.palavra) : null,
    h('p.ficha-frase', { lang: 'es' }, c.exemplo), c.exemploPt ? h('p.sutil', c.exemploPt) : null,
    dl,
    c.falsoCognato && c.notaFalsoCognato ? h('p.ficha-aviso', h('b', 'Falso cognato: '), c.notaFalsoCognato) : null,
    c.errosComuns?.length ? h('p.ficha-aviso', h('b', 'Cuidado: '), c.errosComuns.join(' ')) : null);
}
