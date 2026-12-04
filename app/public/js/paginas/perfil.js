// Perfil e preferências; exportar, backup e restauração confirmada. Sem nivelamento.
import { api } from '../api.js';
import { h, icone, toast, toastErro, confirmar, nivelEl } from '../ui.js';
import { atualizarPerfil } from '../app.js';
import { vozesEspanhol, falar } from '../voz.js';

const DIAS = [['1', 'Seg'], ['2', 'Ter'], ['3', 'Qua'], ['4', 'Qui'], ['5', 'Sex'], ['6', 'Sáb'], ['0', 'Dom']];

export async function render(pag) {
  const { perfil: p, numeros: n } = await api.get('/api/perfil');
  const pr = p.preferencias;
  pag.append(h('div.pagina-cabecalho', h('div.linha-flex',
    h('span.avatar', { style: { width: '72px', height: '72px', fontSize: '28px' } }, p.temFoto ? h('img', { src: `/api/perfil/foto?t=${Date.now()}`, alt: '' }) : p.nome.charAt(0)),
    h('div', h('h1', p.nome), h('p.linha-flex', nivelEl(p.nivelCurricular), h('span.sutil', `nível curricular atual · desde ${new Date(p.criadoEm).toLocaleDateString('pt-BR')}`))))));
  pag.append(h('section.card', h('div.grade-3',
    ...[['XP', n.xp], ['Dias de estudo', n.diasEstudados], ['Dias seguidos', n.diasSeguidos], ['Cartões', n.cartoes], ['Materiais', n.materiais], ['Avaliações', n.avaliacoes]].map(([k, v]) => h('div.metrica', h('b.num', String(v)), h('span', k))))));

  const campo = (rot, el, dica) => h('label.campo', h('span', rot), el, dica ? h('small', dica) : null);
  const f = {
    nome: h('input.entrada', { value: p.nome, maxlength: '80' }),
    minutos: h('select.entrada', [15, 20, 30, 45, 60, 90, 120].map((m) => h('option', { value: m, selected: p.disponibilidade.minutosPorDia === m }, `${m} min`))),
    metaXP: h('input.entrada', { type: 'number', min: '10', max: '1000', step: '10', value: pr.metaXP }),
    novos: h('input.entrada', { type: 'number', min: '0', max: '50', value: pr.novosPorDia }),
    minRev: h('input.entrada', { type: 'number', min: '5', max: '90', value: pr.minutosRevisao }),
    retencao: h('select.entrada', [[0.85, '85% (menos revisões)'], [0.9, '90% (padrão)'], [0.93, '93%'], [0.95, '95% (mais revisões)']].map(([v, t]) => h('option', { value: v, selected: Math.abs(pr.retencao - v) < 0.001 }, t))),
    lembrete: h('input.entrada', { type: 'time', value: p.notificacoes.hora }),
    lembreteAtivo: h('input', { type: 'checkbox', checked: p.notificacoes.ativo }),
    sons: h('input', { type: 'checkbox', checked: pr.sons }),
    voz: h('select.entrada', h('option', { value: '' }, 'Automática'), vozesEspanhol().map((v) => h('option', { value: v.name, selected: pr.voz === v.name }, `${v.name} (${v.lang})`))),
    velVoz: h('input', { type: 'range', min: '0.6', max: '1.3', step: '0.05', value: pr.velocidadeVoz, 'aria-label': 'Velocidade da voz' }),
    idioma: h('select.entrada', [['pt', 'Português'], ['misto', 'Português com termos em espanhol'], ['es', 'Espanhol']].map(([v, t]) => h('option', { value: v, selected: pr.idiomaCorrecoes === v }, t))),
    auto: h('input', { type: 'checkbox', checked: pr.geracaoAutomatica }),
    limite: h('input.entrada', { type: 'number', min: '0', max: '20', value: pr.limiteGeracoesDia }),
    interesses: h('input.entrada', { value: p.interesses.join(', ') }),
    objetivos: h('textarea.entrada', { rows: '2' }, [p.objetivos.join(', '), p.objetivosTexto].filter(Boolean).join('\n')),
    variantes: h('input.entrada', { value: p.exposicaoVariantes.join(', ') }),
    dificuldades: h('textarea.entrada', { rows: '2' }, p.dificuldades),
    professor: h('input', { type: 'checkbox', checked: p.professor.tem }),
    profFreq: h('input.entrada', { value: p.professor.frequencia, placeholder: 'Frequência das aulas' }),
  };
  const dias = h('div.dias', DIAS.map(([v, t]) => h('label.chip-opcao', h('input', { type: 'checkbox', value: v, checked: p.disponibilidade.dias.includes(Number(v)) }), h('span', t))));
  const ouvirVoz = h('button.btn.btn-fantasma', { type: 'button', onclick: () => { atualizarPreviewVoz(); falar('Hoy vamos a repasar el subjuntivo.'); } }, icone('som'), 'Testar voz');
  function atualizarPreviewVoz() { import('../voz.js').then((m) => m.configurarVoz(f.voz.value, Number(f.velVoz.value))); }

  const form = h('form.pilha', { novalidate: true },
    h('section.card.pilha', h('h2', 'Plano e metas'),
      campo('Nome', f.nome),
      h('fieldset.campo', h('legend', 'Dias de estudo'), dias),
      h('div.grade-2', campo('Tempo por dia', f.minutos), campo('Meta diária de XP', f.metaXP)),
      h('div.grade-2', campo('Máximo de palavras novas por dia', f.novos, 'Se houver acúmulo de revisões, entram menos automaticamente.'), campo('Minutos de revisão por dia', f.minRev)),
      campo('Retenção-alvo do FSRS', f.retencao, 'Quanto maior, mais revisões e mais segurança de lembrar.'),
      h('div.grade-2', campo('Lembrete diário', f.lembrete), h('label.interruptor', h('span', 'Lembrete ativo'), f.lembreteAtivo))),
    h('section.card.pilha', h('h2', 'Conteúdo'),
      campo('Objetivos', f.objetivos), campo('Interesses (separe por vírgula)', f.interesses),
      campo('Variedades que quer ouvir mais', f.variantes), campo('Dificuldades percebidas', f.dificuldades),
      h('label.interruptor', h('span', 'Tenho professor particular'), f.professor), f.profFreq,
      campo('Idioma das correções', f.idioma)),
    h('section.card.pilha', h('h2', 'Som, voz e preparação'),
      h('label.interruptor', h('span', 'Sons de clique, acerto e conclusão'), f.sons),
      h('div.grade-2', campo('Voz de leitura (espanhol)', f.voz, vozesEspanhol().length ? '' : 'Nenhuma voz em espanhol encontrada neste navegador.'), h('div.campo', h('span', 'Velocidade da voz'), f.velVoz, ouvirVoz)),
      h('label.interruptor', h('span', 'Preparar as próximas aulas automaticamente'), f.auto),
      campo('Limite de gerações automáticas por dia', f.limite, 'Cada geração usa o seu plano do Claude e envia o pedido ao serviço de IA. Pedidos que você faz à mão não contam.')),
    h('div.linha-flex', h('button.btn.btn-primario.btn-grande', { type: 'submit' }, 'Salvar preferências')));
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const lista = (s) => s.split(',').map((x) => x.trim()).filter(Boolean);
    const [objLinha, ...objResto] = f.objetivos.value.split('\n');
    try {
      await api.put('/api/perfil', {
        nome: f.nome.value, objetivos: lista(objLinha || ''), objetivosTexto: objResto.join('\n'), interesses: lista(f.interesses.value),
        exposicaoVariantes: lista(f.variantes.value), dificuldades: f.dificuldades.value,
        professor: { tem: f.professor.checked, frequencia: f.profFreq.value, nome: p.professor.nome, observacoes: p.professor.observacoes },
        disponibilidade: { dias: [...dias.querySelectorAll('input:checked')].map((i) => Number(i.value)), minutosPorDia: Number(f.minutos.value), horarios: p.disponibilidade.horarios },
        notificacoes: { ativo: f.lembreteAtivo.checked, hora: f.lembrete.value },
        preferencias: { metaXP: Number(f.metaXP.value), novosPorDia: Number(f.novos.value), minutosRevisao: Number(f.minRev.value), retencao: Number(f.retencao.value), sons: f.sons.checked, voz: f.voz.value, velocidadeVoz: Number(f.velVoz.value), idiomaCorrecoes: f.idioma.value, geracaoAutomatica: f.auto.checked, limiteGeracoesDia: Number(f.limite.value) },
      });
      await atualizarPerfil();
      if (f.lembreteAtivo.checked && 'Notification' in window && Notification.permission === 'default') Notification.requestPermission().catch(() => {});
      toast('Preferências salvas.');
    } catch (er) { toastErro(er); }
  });
  pag.append(form);

  // foto
  const foto = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp', hidden: true, onchange: async (e) => {
    const arq = e.target.files[0]; if (!arq) return;
    try { await api.enviarArquivo('/api/perfil/foto', arq, arq.name); await atualizarPerfil(); toast('Foto atualizada.'); location.hash = `#/perfil?t=${Date.now()}`; } catch (er) { toastErro(er); }
  } });
  pag.append(h('section.card.pilha', h('h2', 'Foto e dados'),
    h('div.linha-flex', foto, h('button.btn', { type: 'button', onclick: () => foto.click() }, 'Trocar foto'),
      p.temFoto ? h('button.btn.btn-fantasma', { type: 'button', onclick: async () => { try { await api.del('/api/perfil/foto'); await atualizarPerfil(); location.hash = `#/perfil?t=${Date.now()}`; } catch (er) { toastErro(er); } } }, 'Remover foto') : null),
    h('p.texto-2', 'Seus dados ficam na pasta "dados" do projeto, no seu PC. Um backup automático é feito uma vez por dia na pasta "backups" (sem os arquivos originais dos materiais, que ficam em dados/materiais). "Exportar meus dados" leva cartões, histórico, aulas preparadas, erros, post-its e progresso. Quando o Claude prepara aulas, corrige ou analisa materiais, o conteúdo necessário é enviado ao serviço de IA.'),
    h('div.linha-flex',
      h('a.btn', { href: '/api/exportar', download: '' }, 'Exportar meus dados'),
      h('button.btn', { type: 'button', onclick: async () => { try { const r = await api.post('/api/backup'); toast(`Backup criado: ${r.pasta}`); } catch (er) { toastErro(er); } } }, 'Fazer backup agora'),
      restaurar())));
}

function restaurar() {
  const inp = h('input', { type: 'file', accept: 'application/json,.json', hidden: true });
  inp.addEventListener('change', async () => {
    const arq = inp.files[0]; if (!arq) return;
    let pacote;
    try { pacote = JSON.parse(await arq.text()); } catch { toast('Arquivo inválido.', { tipo: 'erro' }); return; }
    if (!(await confirmar({ titulo: 'Restaurar este backup?', texto: `Os dados atuais serão substituídos pelos de ${pacote.exportadoEm ? new Date(pacote.exportadoEm).toLocaleString('pt-BR') : 'arquivo'}. Antes disso, faço um backup do estado atual.`, ok: 'Restaurar', perigo: true }))) return;
    try {
      const r = await api.post('/api/restaurar', { confirmar: true, pacote });
      toast(`Restaurado. Backup anterior em ${r.backupAnterior}.`);
      setTimeout(() => location.reload(), 800);
    } catch (e) { toastErro(e); }
  });
  return h('span', inp, h('button.btn.btn-fantasma', { type: 'button', onclick: () => inp.click() }, 'Restaurar backup'));
}
