// Conjunto de exercícios avulso: reforço, revisão cumulativa, avaliação, material.
import { api } from '../api.js';
import { h, limpar, toastErro, textoRico, dataBr, plural } from '../ui.js';
import { criarExercicio } from '../componentes/exercicio.js';
import { analiseConjunto } from './aula.js';
import { confete, som, seloXP } from '../efeitos.js';

const NOMES = { reforco: 'Reforço personalizado', 'revisao-cumulativa': 'Revisão cumulativa', avaliacao: 'Avaliação do módulo', material: 'Exercícios do material' };

export async function render(pag, rota) {
  const ref = rota.params.get('ref') || '';
  const c = await api.get(`/api/conjunto?ref=${encodeURIComponent(ref)}`);
  pag.append(h('div.pagina-cabecalho', h('div',
    h('a.sutil', { href: c.tipo === 'material' ? `#/materiais/${c.materialId}` : '#/revisar', style: { textDecoration: 'none' } }, '← Voltar'),
    h('h1', c.titulo), h('p', `${NOMES[c.tipo] || 'Exercícios'} · ${plural(c.exercicios.length, 'exercício', 'exercícios')}${c.criadoEm ? ` · ${dataBr(c.criadoEm)}` : ''}`))));
  if (c.tipo === 'avaliacao') pag.append(h('p.alerta.alerta-info', 'Avaliação interna da plataforma, inspirada no formato DELE/SIELE. Não é certificação oficial. Pronúncia não é avaliada.'));
  if (c.explicacao) pag.append(h('div.card.leitura', textoRico(c.explicacao)));
  const ultima = new Map();
  for (const t of c.tentativas) ultima.set(t.exercicioId, t);
  const respondidos = new Set(ultima.keys());
  const status = h('p.sutil', { 'aria-live': 'polite' });
  const atualizar = () => { status.textContent = `${respondidos.size} de ${c.exercicios.length} respondidos.`; };
  atualizar();
  pag.append(status);
  c.exercicios.forEach((ex, i) => pag.append(criarExercicio(ex, { ref, numero: i + 1, total: c.exercicios.length, tentativaAnterior: ultima.get(ex.id), aoResponder: () => { respondidos.add(ex.id); atualizar(); } })));
  const resultado = h('div', { 'aria-live': 'polite' });
  pag.append(h('div', h('button.btn.btn-primario.btn-grande', { type: 'button', onclick: async (e) => {
    const b = e.currentTarget; b.disabled = true;
    try {
      const r = await api.post('/api/conjuntos/finalizar', { ref });
      limpar(resultado).append(analiseConjunto(r, { titulo: c.titulo, guardar: null }, ''));
      if (r.xpGanho) seloXP(r.xpGanho, b);
      if (r.pontuacao >= 70) { confete(); som.conclusao(); }
    } catch (er) { toastErro(er); }
    b.disabled = false;
  } }, 'Ver minha análise')), resultado);
}
