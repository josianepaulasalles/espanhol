// Configuração inicial: coleta objetivos, disponibilidade e preferências.
// Não pergunta nível nem aplica teste: o ponto de partida é B2.
import { api } from '../api.js';
import { h, icone, limpar, toastErro } from '../ui.js';

const OBJETIVOS = ['Trabalho e carreira', 'Reuniões e negociação', 'Certificação (DELE/SIELE)', 'Morar ou estudar fora', 'Viagens', 'Ler literatura e imprensa', 'Séries, filmes e podcasts', 'Conversar com nativos com naturalidade', 'Escrever melhor'];
const SITUACOES = ['Reuniões', 'E-mails profissionais', 'Apresentações', 'Ligações e videochamadas', 'Conversas informais', 'Notícias e artigos', 'Redes sociais', 'Atendimento a clientes', 'Aulas com o professor'];
const INTERESSES = ['Tecnologia', 'Negócios e economia', 'Marketing e comunicação', 'Política e sociedade', 'Ciência', 'Saúde e bem-estar', 'Cultura e artes', 'Literatura', 'Cinema e séries', 'Música', 'Gastronomia', 'Viagens', 'Meio ambiente', 'Psicologia', 'Esportes', 'História'];
const VARIANTES = ['Espanha', 'México', 'Argentina', 'Colômbia', 'Chile', 'Peru', 'Caribe'];
const DIAS = [['1', 'Seg'], ['2', 'Ter'], ['3', 'Qua'], ['4', 'Qui'], ['5', 'Sex'], ['6', 'Sáb'], ['0', 'Dom']];

function chips(nome, opcoes, marcados = [], tipo = 'checkbox') {
  return h('div.opcoes-chip', opcoes.map((o) => {
    const [valor, rotulo] = Array.isArray(o) ? o : [o, o];
    return h('label.chip-opcao', h('input', { type: tipo, name: nome, value: valor, checked: marcados.includes(valor) }), h('span', rotulo));
  }));
}
const marcados = (form, nome) => [...form.querySelectorAll(`input[name="${nome}"]:checked`)].map((i) => i.value);

export async function render(raiz, aoConcluir) {
  let passo = 0;
  let foto = null;
  const dados = {};
  const total = 4;
  const casca = h('div.boas-vindas');
  const card = h('div.card');
  casca.append(card);
  raiz.append(casca);

  const etapas = [
    () => h('div.pilha',
      h('div', h('h1', '¡Hola! Vamos montar o seu plano.'), h('p.texto-2', { style: { marginTop: '8px' } }, 'Seu ponto de partida é o B2 — sem teste de nível. Em seguida você já entra na primeira aula. Tudo aqui pode ser mudado depois no Perfil.')),
      h('label.campo', h('span', 'Como você quer ser chamada?'), h('input.entrada', { name: 'nome', value: dados.nome || 'Josiane', autocomplete: 'given-name', required: true, maxlength: '80' })),
      h('label.campo', h('span', 'Foto (opcional)'), h('input', { type: 'file', name: 'foto', accept: 'image/png,image/jpeg,image/webp', onchange: (e) => { foto = e.target.files[0] || null; } }), h('small', 'PNG, JPG ou WebP até 3 MB. Fica só no seu PC.'))),
    () => h('div.pilha',
      h('h2', 'Para que você quer o espanhol?'),
      h('fieldset.campo', h('legend', 'Objetivos'), chips('objetivos', OBJETIVOS, dados.objetivos || [])),
      h('label.campo', h('span', 'Quer contar mais? (opcional)'), h('textarea.entrada', { name: 'objetivosTexto', rows: '3', placeholder: 'Ex.: apresentar resultados para clientes do Chile sem travar.' }, dados.objetivosTexto || '')),
      h('fieldset.campo', h('legend', 'Situações em que você usa ou vai usar'), chips('situacoes', SITUACOES, dados.situacoes || []))),
    () => h('div.pilha',
      h('h2', 'Seu tempo de estudo'),
      h('fieldset.campo', h('legend', 'Dias da semana'), h('div.dias', [...chips('dias', DIAS, (dados.dias || ['1', '2', '3', '4', '5']).map(String)).childNodes])),
      h('label.campo', h('span', 'Tempo por dia'), h('select.entrada', { name: 'minutos' }, [20, 30, 45, 60, 90].map((m) => h('option', { value: m, selected: (dados.minutos || 45) === m }, `${m} minutos`)))),
      h('fieldset.campo', h('legend', 'Horários que costumam funcionar'), chips('horarios', ['Manhã', 'Almoço', 'Tarde', 'Noite'], dados.horarios || [])),
      h('label.campo', h('span', 'Lembrete diário'), h('input.entrada', { type: 'time', name: 'hora', value: dados.hora || '19:00' }), h('small', 'O Início mostra a revisão do dia. Notificação do navegador só funciona no computador, com permissão.')),
      h('p.sutil', 'Mesmo nos dias sem aula, a revisão de vocabulário continua (10 a 15 minutos).')),
    () => h('div.pilha',
      h('h2', 'O que torna o estudo seu'),
      h('fieldset.campo', h('legend', 'Interesses (os textos e exemplos usam esses temas)'), chips('interesses', INTERESSES, dados.interesses || [])),
      h('fieldset.campo', h('legend', 'Professor particular'),
        h('label.interruptor', h('span', 'Tenho aulas com um professor'), h('input', { type: 'checkbox', name: 'temProfessor', checked: !!dados.temProfessor })),
        h('input.entrada', { name: 'professorFrequencia', placeholder: 'Frequência (ex.: 1 vez por semana) — opcional', value: dados.professorFrequencia || '' })),
      h('fieldset.campo', h('legend', 'Certificação em vista (opcional)'), chips('certificacoes', ['DELE B2', 'DELE C1', 'DELE C2', 'SIELE'], dados.certificacoes || [])),
      h('label.campo', h('span', 'Dificuldades que você já percebe (opcional)'), h('textarea.entrada', { name: 'dificuldades', rows: '2', placeholder: 'Ex.: subjuntivo, por/para, falsos cognatos…' }, dados.dificuldades || '')),
      h('fieldset.campo', h('legend', 'Variedades que você quer ouvir mais'), chips('variantes', VARIANTES, dados.variantes || []), h('small', 'A base é o espanhol de circulação internacional.')),
      h('label.campo', h('span', 'Idioma das correções'), h('select.entrada', { name: 'idiomaCorrecoes' },
        h('option', { value: 'pt' }, 'Português'), h('option', { value: 'misto' }, 'Português com termos em espanhol'), h('option', { value: 'es' }, 'Espanhol')))),
  ];

  function coletar(form) {
    const f = (n) => form.querySelector(`[name="${n}"]`);
    if (passo === 0) { dados.nome = f('nome').value.trim(); }
    if (passo === 1) { dados.objetivos = marcados(form, 'objetivos'); dados.objetivosTexto = f('objetivosTexto').value; dados.situacoes = marcados(form, 'situacoes'); }
    if (passo === 2) { dados.dias = marcados(form, 'dias').map(Number); dados.minutos = Number(f('minutos').value); dados.horarios = marcados(form, 'horarios'); dados.hora = f('hora').value; }
    if (passo === 3) {
      dados.interesses = marcados(form, 'interesses'); dados.temProfessor = f('temProfessor').checked; dados.professorFrequencia = f('professorFrequencia').value;
      dados.certificacoes = marcados(form, 'certificacoes'); dados.dificuldades = f('dificuldades').value; dados.variantes = marcados(form, 'variantes'); dados.idiomaCorrecoes = f('idiomaCorrecoes').value;
    }
  }

  function desenhar() {
    limpar(card);
    const form = h('form.pilha', { novalidate: true });
    const erro = h('p.alerta.alerta-erro', { hidden: true, role: 'alert' });
    form.append(
      h('div.passos', { 'aria-label': `Etapa ${passo + 1} de ${total}` }, Array.from({ length: total }, (_, i) => h('i', { class: i <= passo ? 'feito' : '' }))),
      etapas[passo](), erro,
      h('div.linha-flex', { style: { justifyContent: 'space-between' } },
        passo > 0 ? h('button.btn.btn-fantasma', { type: 'button', onclick: () => { coletar(form); passo--; desenhar(); } }, icone('voltar'), 'Voltar') : h('span'),
        h('button.btn.btn-primario.btn-grande', { type: 'submit' }, passo < total - 1 ? 'Continuar' : 'Começar a primeira aula', icone('seta'))));
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      coletar(form);
      if (passo === 0 && !dados.nome) { erro.hidden = false; erro.textContent = 'Escreva como quer ser chamada.'; form.querySelector('[name="nome"]').setAttribute('aria-invalid', 'true'); return; }
      if (passo === 2 && !dados.dias.length) { erro.hidden = false; erro.textContent = 'Escolha ao menos um dia da semana.'; return; }
      if (passo < total - 1) { passo++; desenhar(); return; }
      const btn = form.querySelector('button[type="submit"]');
      btn.disabled = true; btn.textContent = 'Preparando seu plano…';
      try {
        await api.post('/api/perfil/configurar', {
          nome: dados.nome, objetivos: dados.objetivos, objetivosTexto: dados.objetivosTexto, situacoes: dados.situacoes,
          professor: { tem: dados.temProfessor, frequencia: dados.professorFrequencia },
          disponibilidade: { dias: dados.dias, minutosPorDia: dados.minutos, horarios: dados.horarios },
          interesses: dados.interesses, certificacoes: dados.certificacoes, dificuldades: dados.dificuldades,
          variante: 'internacional', exposicaoVariantes: dados.variantes,
          notificacoes: { ativo: true, hora: dados.hora || '19:00' },
          preferencias: { idiomaCorrecoes: dados.idiomaCorrecoes, fuso: Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Sao_Paulo' },
        });
        if (foto) await api.enviarArquivo('/api/perfil/foto', foto, foto.name).catch(() => {});
        await aoConcluir();
      } catch (er) {
        btn.disabled = false; btn.textContent = 'Começar a primeira aula';
        toastErro(er);
      }
    });
    card.append(form);
    form.querySelector('input, textarea, select')?.focus();
  }
  desenhar();
}
