// Perfil e preferências. Não há nível a perguntar: B2 é o ponto de partida.
import { ler, atualizar } from '../util/armazenamento.mjs';
import { FUSO_PADRAO, fusoValido, agoraISO } from '../util/tempo.mjs';

export const ARQ = 'perfil.json';

export function perfilPadrao() {
  return {
    versao: 1,
    configurado: false,
    criadoEm: null,
    nome: '',
    temFoto: false,
    objetivos: [],
    objetivosTexto: '',
    situacoes: [],
    professor: { tem: false, nome: '', frequencia: '', observacoes: '' },
    disponibilidade: { dias: [1, 2, 3, 4, 5], minutosPorDia: 45, horarios: [] },
    interesses: [],
    certificacoes: [],
    dificuldades: '',
    variante: 'internacional',
    exposicaoVariantes: [],
    notificacoes: { ativo: true, hora: '19:00' },
    nivelCurricular: 'B2',
    preferencias: {
      metaXP: 50,
      novosPorDia: 10,
      minutosRevisao: 15,
      sons: true,
      voz: '',
      velocidadeVoz: 0.95,
      idiomaCorrecoes: 'pt',
      retencao: 0.9,
      geracaoAutomatica: true,
      limiteGeracoesDia: 3,
      fuso: FUSO_PADRAO,
      tema: 'claro',
    },
  };
}

export async function obter() {
  const p = await ler(ARQ, perfilPadrao);
  // garante campos novos em perfis antigos (migração leve)
  const base = perfilPadrao();
  return { ...base, ...p, preferencias: { ...base.preferencias, ...(p.preferencias || {}) },
    disponibilidade: { ...base.disponibilidade, ...(p.disponibilidade || {}) },
    professor: { ...base.professor, ...(p.professor || {}) },
    notificacoes: { ...base.notificacoes, ...(p.notificacoes || {}) } };
}

export async function fuso() {
  const p = await obter();
  return p.preferencias.fuso || FUSO_PADRAO;
}

const lista = (v, max = 30, tam = 120) => (Array.isArray(v) ? v : [])
  .map((x) => String(x).trim().slice(0, tam)).filter(Boolean).slice(0, max);
const texto = (v, tam = 2000) => String(v ?? '').slice(0, tam);
const limitar = (v, min, max, padrao) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : padrao;
};

/** Aplica só campos conhecidos, com limites. */
export function limpar(entrada, atual) {
  const p = structuredClone(atual);
  const e = entrada || {};
  if ('nome' in e) p.nome = texto(e.nome, 80).trim();
  if ('objetivos' in e) p.objetivos = lista(e.objetivos);
  if ('objetivosTexto' in e) p.objetivosTexto = texto(e.objetivosTexto, 1000);
  if ('situacoes' in e) p.situacoes = lista(e.situacoes);
  if (e.professor) {
    p.professor = {
      tem: !!e.professor.tem,
      nome: texto(e.professor.nome, 80),
      frequencia: texto(e.professor.frequencia, 120),
      observacoes: texto(e.professor.observacoes, 1000),
    };
  }
  if (e.disponibilidade) {
    const d = e.disponibilidade;
    p.disponibilidade = {
      dias: [...new Set((Array.isArray(d.dias) ? d.dias : []).map(Number).filter((x) => x >= 0 && x <= 6))].sort(),
      minutosPorDia: limitar(d.minutosPorDia, 10, 240, 45),
      horarios: lista(d.horarios, 5, 20),
    };
  }
  if ('interesses' in e) p.interesses = lista(e.interesses);
  if ('certificacoes' in e) p.certificacoes = lista(e.certificacoes, 10);
  if ('dificuldades' in e) p.dificuldades = texto(e.dificuldades, 1500);
  if ('variante' in e) p.variante = texto(e.variante, 40) || 'internacional';
  if ('exposicaoVariantes' in e) p.exposicaoVariantes = lista(e.exposicaoVariantes, 10);
  if (e.notificacoes) {
    p.notificacoes = {
      ativo: !!e.notificacoes.ativo,
      hora: /^\d{2}:\d{2}$/.test(e.notificacoes.hora) ? e.notificacoes.hora : p.notificacoes.hora,
    };
  }
  if (e.preferencias) {
    const q = e.preferencias;
    const pr = p.preferencias;
    if ('metaXP' in q) pr.metaXP = limitar(q.metaXP, 10, 1000, 50);
    if ('novosPorDia' in q) pr.novosPorDia = limitar(q.novosPorDia, 0, 50, 10);
    if ('minutosRevisao' in q) pr.minutosRevisao = limitar(q.minutosRevisao, 5, 90, 15);
    if ('sons' in q) pr.sons = !!q.sons;
    if ('voz' in q) pr.voz = texto(q.voz, 120);
    if ('velocidadeVoz' in q) pr.velocidadeVoz = limitar(q.velocidadeVoz, 0.5, 1.5, 0.95);
    if ('idiomaCorrecoes' in q && ['pt', 'es', 'misto'].includes(q.idiomaCorrecoes)) pr.idiomaCorrecoes = q.idiomaCorrecoes;
    if ('retencao' in q) pr.retencao = limitar(q.retencao, 0.8, 0.97, 0.9);
    if ('geracaoAutomatica' in q) pr.geracaoAutomatica = !!q.geracaoAutomatica;
    if ('limiteGeracoesDia' in q) pr.limiteGeracoesDia = limitar(q.limiteGeracoesDia, 0, 20, 3);
    if ('fuso' in q && fusoValido(q.fuso)) pr.fuso = q.fuso;
  }
  return p;
}

export async function salvar(entrada) {
  const { dados } = await atualizar(ARQ, perfilPadrao, (atual) => limpar(entrada, { ...perfilPadrao(), ...atual }));
  return dados;
}

/** Conclui a configuração inicial. Não pergunta nível nem aplica teste. */
export async function concluirConfiguracao(entrada) {
  const { dados } = await atualizar(ARQ, perfilPadrao, (atual) => {
    const p = limpar(entrada, { ...perfilPadrao(), ...atual });
    if (!p.configurado) {
      p.configurado = true;
      p.criadoEm = agoraISO();
      p.nivelCurricular = 'B2';
    }
    return p;
  });
  return dados;
}

export async function marcarFoto(tem) {
  const { dados } = await atualizar(ARQ, perfilPadrao, (p) => { p.temFoto = !!tem; });
  return dados;
}
