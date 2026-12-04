// Utilitários do gerador do catálogo
const MOD = { ac: 'aula-completa', vn: 'video-nativos', ld: 'leitura-discussao', cs: 'cultura-sociedade', es: 'escrita', po: 'podcast', cf: 'completar-frases', lg: 'laboratorio-gramatica' };
const COMP = { gr: 'gramatica', lx: 'lexico', le: 'leitura', ca: 'compreensao-auditiva', es: 'escrita', io: 'interacao-oral', pr: 'pragmatica', cu: 'cultura' };
const TRILHA_PADRAO = { ac: 'estudo', lg: 'estudo', cf: 'fluencia', ld: 'input', vn: 'input', po: 'input', cs: 'input', es: 'producao' };

const CV = 'CEFR Companion Volume (2020) — ';
const REF_FIXAS = {
  rc: 'PCIC — Referentes culturales',
  sc: 'PCIC — Saberes y comportamientos socioculturales',
  hi: 'PCIC — Habilidades y actitudes interculturales',
  ga: CV + 'Grammatical accuracy',
  vr: CV + 'Vocabulary range',
  vc: CV + 'Vocabulary control',
  oc: CV + 'Orthographic control',
  cc: CV + 'Coherence and cohesion',
  sa: CV + 'Sociolinguistic appropriateness',
  fl: CV + 'Flexibility',
  td: CV + 'Thematic development',
  pp: CV + 'Propositional precision',
  sf: CV + 'Spoken fluency',
  ria: CV + 'Reading for information and argument',
  orc: CV + 'Overall reading comprehension',
  ram: CV + 'Listening to audio media and recordings',
  tv: CV + 'Watching TV, film and video',
  ucp: CV + 'Understanding conversation between other people',
  lla: CV + 'Listening as a member of a live audience',
  re: CV + 'Reports and essays',
  co: CV + 'Correspondence',
  fd: CV + 'Formal discussion (meetings)',
  id: CV + 'Informal discussion (with friends)',
  goc: CV + 'Goal-oriented co-operation',
  ogs: CV + 'Obtaining goods and services',
  smc: CV + 'Sustained monologue: putting a case (e.g. in a debate)',
  aa: CV + 'Addressing audiences',
  ptw: CV + 'Processing text in writing',
  pts: CV + 'Processing text in speech',
  acl: CV + 'Analysis and criticism of creative texts (including literature)',
  prl: CV + 'Expressing a personal response to creative texts (including literature)',
  ici: CV + 'Identifying cues and inferring',
  bpr: CV + 'Building on pluricultural repertoire',
  cw: CV + 'Creative writing',
  tt: CV + 'Taking the floor',
  nt: CV + 'Note-taking',
  sLect: 'SIELE — Comprensión de lectura',
  sAud: 'SIELE — Comprensión auditiva',
  sEsc: 'SIELE — Expresión e interacción escritas',
  sOral: 'SIELE — Expresión e interacción orales',
};
const PCIC_NIVEL = { g: 'Gramática', f: 'Funciones', t: 'Tácticas y estrategias pragmáticas', gen: 'Géneros discursivos y productos textuales', ne: 'Nociones específicas', ng: 'Nociones generales', ort: 'Ortografía' };
const DELE = {
  B2: {
    dLect: 'DELE B2 — Prueba de comprensión de lectura',
    dAud: 'DELE B2 — Prueba de comprensión auditiva',
    dEsc: 'DELE B2 — Prueba de expresión e interacción escritas',
    dOral: 'DELE B2 — Prueba de expresión e interacción orales',
  },
  C1: {
    dLect: 'DELE C1 — Prueba de comprensión de lectura y uso de la lengua',
    dAud: 'DELE C1 — Prueba de comprensión auditiva y uso de la lengua',
    dEsc: 'DELE C1 — Prueba de destrezas integradas: comprensión auditiva y expresión e interacción escritas',
    dOral: 'DELE C1 — Prueba de destrezas integradas: comprensión de lectura y expresión e interacción orales',
  },
  C2: {
    dLect: 'DELE C2 — Prueba de uso de la lengua, comprensión de lectura y auditiva',
    dAud: 'DELE C2 — Prueba de uso de la lengua, comprensión de lectura y auditiva',
    dEsc: 'DELE C2 — Prueba de destrezas integradas: comprensión auditiva y de lectura, y expresión e interacción escritas',
    dOral: 'DELE C2 — Prueba de destrezas integradas: comprensión de lectura y expresión e interacción orales',
  },
};

function ref(code, nivel) {
  if (PCIC_NIVEL[code]) return `PCIC — ${PCIC_NIVEL[code]} ${nivel}`;
  if (REF_FIXAS[code]) return REF_FIXAS[code];
  if (DELE[nivel][code]) return DELE[nivel][code];
  throw new Error('ref desconhecida: ' + code);
}

const sp = (s) => (s || '').split(/\s+/).filter(Boolean);

// L(titulo, modelo, comps, duracao, foco, descricao, objetivos, refs, tags, opts{pre, tr})
function L(titulo, modelo, comps, dur, foco, descricao, objetivos, refs = '', tags = '', opts = {}) {
  return { titulo, modelo, comps, dur, foco, descricao, objetivos, refs, tags, opts };
}
// M(titulo, area, descricao, refsPadrao, tagsPadrao, aulas)
function M(titulo, area, descricao, refs, tags, aulas) {
  return { titulo, area, descricao, refs, tags, aulas };
}

function construir(nivel, modulos) {
  const pref = nivel.toLowerCase();
  const outMods = [];
  const outAulas = [];
  let ordem = 0;
  modulos.forEach((m, mi) => {
    const mid = `${pref}-m${String(mi + 1).padStart(2, '0')}`;
    outMods.push({ id: mid, nivel, ordem: mi + 1, titulo: m.titulo, descricao: m.descricao, area: m.area });
    m.aulas.forEach((a, ai) => {
      ordem++;
      const id = `${mid}-a${String(ai + 1).padStart(2, '0')}`;
      if (!MOD[a.modelo]) throw new Error('modelo ' + a.modelo + ' em ' + id);
      const comps = sp(a.comps).map((c) => { if (!COMP[c]) throw new Error('comp ' + c + ' em ' + id); return COMP[c]; });
      const refs = [...new Set([...sp(m.refs), ...sp(a.refs)])].map((c) => ref(c, nivel));
      const trilha = a.opts.tr || TRILHA_PADRAO[a.modelo];
      const tags = [...new Set([...sp(m.tags), ...sp(a.tags), 'trilha-' + trilha])];
      const pre = sp(a.opts.pre).map((p) => (/^a\d\d$/.test(p) ? `${mid}-${p}` : p));
      const objetivos = a.objetivos.map((o, i) => (i === 0 ? 'Ao final, você consegue ' : 'Você consegue ') + o + (o.endsWith('.') ? '' : '.'));
      outAulas.push({
        id, slug: id, ordem, titulo: a.titulo, nivel, modulo: mid,
        descricao: a.descricao, objetivos, foco: a.foco, competencias: comps,
        preRequisitos: pre, modelo: MOD[a.modelo], duracaoEstimada: a.dur,
        referenciasPedagogicas: refs, tags, prof: null,
      });
    });
  });
  return { modulos: outMods, aulas: outAulas };
}

module.exports = { L, M, construir };
