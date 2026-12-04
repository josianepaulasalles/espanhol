// Validação dos formatos de app/esquemas.md. Cada função lança ErroValidacao
// com a lista de problemas; nada inválido é gravado nem mostrado.
import { RE_ID, RE_SLUG } from '../util/seguranca.mjs';

export class ErroValidacao extends Error {
  constructor(problemas) {
    super('Validação falhou: ' + problemas.slice(0, 8).join('; '));
    this.problemas = problemas;
    this.status = 422;
  }
}

export const NIVEIS = ['B2', 'C1', 'C2'];
export const COMPETENCIAS = ['gramatica', 'lexico', 'leitura', 'compreensao-auditiva', 'escrita', 'interacao-oral', 'pragmatica', 'cultura'];
export const MODELOS = ['aula-completa', 'video-nativos', 'leitura-discussao', 'cultura-sociedade', 'escrita', 'podcast', 'completar-frases', 'laboratorio-gramatica'];
export const TIPOS_EXERCICIO = ['multipla', 'selecao', 'vf', 'lacuna', 'ordenar', 'associar', 'corrigir-erro', 'conjugacao', 'transformacao', 'traducao', 'aberta'];
export const CLASSES = ['substantivo', 'verbo', 'adjetivo', 'adverbio', 'preposicao', 'conjuncao', 'conector', 'expressao', 'locucao-verbal', 'colocacao', 'pronome'];
export const REGISTROS = ['formal', 'neutro', 'coloquial', 'vulgar', 'tecnico', 'literario'];
export const CORES_POSTIT = ['amarelo', 'rosa', 'menta', 'lilas', 'ciano'];
export const TIPOS_ERRO = ['gramatica', 'lexico', 'ortografia', 'acentuacao', 'interferencia-pt', 'registro', 'coesao', 'coerencia', 'pragmatica', 'compreensao'];

class V {
  constructor() { this.p = []; }
  erro(c, msg) { this.p.push(`${c}: ${msg}`); }
  str(o, k, c, { opc = false, max = 20000, min = 1 } = {}) {
    const v = o?.[k];
    if (v === undefined || v === null) { if (!opc) this.erro(c + '.' + k, 'obrigatório'); return; }
    if (typeof v !== 'string') return this.erro(c + '.' + k, 'deve ser texto');
    if (v.trim().length < min && !opc) this.erro(c + '.' + k, 'vazio');
    if (v.length > max) this.erro(c + '.' + k, `maior que ${max}`);
  }
  arr(o, k, c, { opc = false, min = 0, max = 500, item } = {}) {
    const v = o?.[k];
    if (v === undefined || v === null) { if (!opc) this.erro(c + '.' + k, 'obrigatório'); return []; }
    if (!Array.isArray(v)) { this.erro(c + '.' + k, 'deve ser lista'); return []; }
    if (v.length < min) this.erro(c + '.' + k, `mínimo ${min}`);
    if (v.length > max) this.erro(c + '.' + k, `máximo ${max}`);
    if (item) v.forEach((x, i) => item(x, `${c}.${k}[${i}]`));
    return v;
  }
  enumv(o, k, lista, c, { opc = false } = {}) {
    const v = o?.[k];
    if (v === undefined || v === null) { if (!opc) this.erro(c + '.' + k, 'obrigatório'); return; }
    if (!lista.includes(v)) this.erro(c + '.' + k, `valor inválido "${v}"`);
  }
  num(o, k, c, { opc = false, min = -Infinity, max = Infinity } = {}) {
    const v = o?.[k];
    if (v === undefined || v === null) { if (!opc) this.erro(c + '.' + k, 'obrigatório'); return; }
    if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max) this.erro(c + '.' + k, 'número inválido');
  }
  obj(o, k, c, { opc = false } = {}) {
    const v = o?.[k];
    if (v === undefined || v === null) { if (!opc) this.erro(c + '.' + k, 'obrigatório'); return null; }
    if (typeof v !== 'object' || Array.isArray(v)) { this.erro(c + '.' + k, 'deve ser objeto'); return null; }
    return v;
  }
  fim() { if (this.p.length) throw new ErroValidacao(this.p); }
}

const textoLista = (v, c) => (x, cc) => { if (typeof x !== 'string' || !x.trim()) v.erro(cc, 'texto vazio'); };

// ---------- Exercício ----------
export function checarExercicio(v, e, c) {
  if (!e || typeof e !== 'object') return v.erro(c, 'exercício inválido');
  if (typeof e.id !== 'string' || !RE_ID.test(e.id)) v.erro(c + '.id', 'id inválido');
  v.enumv(e, 'tipo', TIPOS_EXERCICIO, c);
  v.str(e, 'enunciado', c, { max: 600 });
  v.str(e, 'assunto', c, { max: 80 });
  v.enumv(e, 'competencia', COMPETENCIAS, c);
  v.enumv(e, 'nivel', NIVEIS, c);
  v.str(e, 'explicacao', c, { max: 2000 });
  v.str(e, 'exemplo', c, { opc: true, max: 600 });
  const listaAceitas = (k) => v.arr(e, k, c, { min: 1, item: textoLista(v) });
  switch (e.tipo) {
    case 'multipla': {
      v.str(e, 'pergunta', c, { max: 1000 });
      const op = v.arr(e, 'opcoes', c, { min: 2, max: 8, item: textoLista(v) });
      if (!Number.isInteger(e.correta) || e.correta < 0 || e.correta >= op.length) v.erro(c + '.correta', 'índice inválido');
      break;
    }
    case 'selecao': {
      v.str(e, 'pergunta', c, { max: 1000 });
      const op = v.arr(e, 'opcoes', c, { min: 2, max: 10, item: textoLista(v) });
      const cs = v.arr(e, 'corretas', c, { min: 1 });
      if (cs.some((i) => !Number.isInteger(i) || i < 0 || i >= op.length)) v.erro(c + '.corretas', 'índice inválido');
      break;
    }
    case 'vf':
      v.str(e, 'afirmacao', c, { max: 1000 });
      if (typeof e.correta !== 'boolean') v.erro(c + '.correta', 'deve ser true/false');
      break;
    case 'lacuna': {
      v.str(e, 'texto', c, { max: 3000 });
      const n = String(e.texto || '').split('___').length - 1;
      const rs = v.arr(e, 'respostas', c, { min: 1 });
      if (n < 1) v.erro(c + '.texto', 'sem ___');
      if (rs.length !== n) v.erro(c + '.respostas', `esperava ${n} listas, veio ${rs.length}`);
      rs.forEach((r, i) => { if (!Array.isArray(r) || !r.length || r.some((x) => typeof x !== 'string')) v.erro(`${c}.respostas[${i}]`, 'lista de aceitas inválida'); });
      break;
    }
    case 'ordenar':
      v.arr(e, 'itens', c, { min: 2, max: 15, item: textoLista(v) });
      break;
    case 'associar': {
      const ps = v.arr(e, 'pares', c, { min: 2, max: 10 });
      ps.forEach((p, i) => { if (!Array.isArray(p) || p.length !== 2 || p.some((x) => typeof x !== 'string' || !x.trim())) v.erro(`${c}.pares[${i}]`, 'par inválido'); });
      break;
    }
    case 'corrigir-erro':
      v.str(e, 'frase', c, { max: 1000 });
      listaAceitas('respostas');
      break;
    case 'conjugacao':
      v.str(e, 'frase', c, { max: 1000 });
      v.str(e, 'verbo', c, { max: 60 });
      listaAceitas('respostas');
      if (!String(e.frase || '').includes('___')) v.erro(c + '.frase', 'sem ___');
      break;
    case 'transformacao':
      v.str(e, 'frase', c, { max: 1000 });
      v.str(e, 'instrucao', c, { max: 400 });
      listaAceitas('respostas');
      break;
    case 'traducao':
      v.str(e, 'frase', c, { max: 1000 });
      listaAceitas('respostas');
      break;
    case 'aberta':
      v.str(e, 'pergunta', c, { max: 2000 });
      v.arr(e, 'criterios', c, { min: 1, item: textoLista(v) });
      v.str(e, 'respostaModelo', c, { max: 4000 });
      v.num(e, 'palavrasMin', c, { opc: true, min: 0, max: 2000 });
      break;
    default: break;
  }
}

export function validarExercicios(lista, c = 'exercicios') {
  const v = new V();
  if (!Array.isArray(lista)) v.erro(c, 'deve ser lista');
  else {
    const ids = new Set();
    lista.forEach((e, i) => {
      checarExercicio(v, e, `${c}[${i}]`);
      if (ids.has(e?.id)) v.erro(`${c}[${i}].id`, 'repetido');
      ids.add(e?.id);
    });
  }
  v.fim();
  return lista;
}

// ---------- Cartão ----------
export function checarCartaoNovo(v, k, c) {
  if (!k || typeof k !== 'object') return v.erro(c, 'cartão inválido');
  v.str(k, 'palavra', c, { max: 120 });
  v.str(k, 'significadoPt', c, { max: 400 });
  v.str(k, 'exemplo', c, { max: 600 });
  v.enumv(k, 'classe', CLASSES, c);
  v.enumv(k, 'nivel', NIVEIS, c);
  v.str(k, 'definicaoEs', c, { opc: true, max: 600 });
  v.str(k, 'sentido', c, { opc: true, max: 200 });
  v.str(k, 'lacuna', c, { opc: true, max: 600 });
  v.str(k, 'respostaLacuna', c, { opc: true, max: 120 });
  if (k.lacuna && !String(k.lacuna).includes('___')) v.erro(c + '.lacuna', 'sem ___');
  if (k.lacuna && !k.respostaLacuna) v.erro(c + '.respostaLacuna', 'obrigatória quando há lacuna');
  v.enumv(k, 'registro', REGISTROS, c, { opc: true });
  for (const campo of ['sinonimos', 'antonimos', 'colocacoes', 'errosComuns', 'tags']) {
    v.arr(k, campo, c, { opc: true, max: 30, item: textoLista(v) });
  }
}

export function validarCartoesNovos(lista, c = 'cartoes') {
  const v = new V();
  if (!Array.isArray(lista)) v.erro(c, 'deve ser lista');
  else lista.forEach((k, i) => checarCartaoNovo(v, k, `${c}[${i}]`));
  v.fim();
  return lista;
}

export function validarArquivoCartoes(d) {
  const v = new V();
  const lista = v.arr(d, 'cartoes', 'cartoes.json', { max: 100000 });
  const ids = new Set();
  lista.forEach((k, i) => {
    const c = `cartoes[${i}]`;
    if (typeof k.id !== 'string' || !RE_ID.test(k.id)) v.erro(c + '.id', 'id inválido');
    if (ids.has(k.id)) v.erro(c + '.id', 'repetido');
    ids.add(k.id);
    checarCartaoNovo(v, k, c);
    if (!k.fsrs || typeof k.fsrs !== 'object') v.erro(c + '.fsrs', 'obrigatório');
    else if (isNaN(Date.parse(k.fsrs.due))) v.erro(c + '.fsrs.due', 'data inválida');
  });
  v.fim();
  return d;
}

// ---------- Post-it original ----------
export function checarPostit(v, p, c) {
  if (!p || typeof p !== 'object') return v.erro(c, 'post-it inválido');
  v.str(p, 'titulo', c, { max: 160 });
  v.str(p, 'regra', c, { max: 600 });
  v.str(p, 'explicacao', c, { opc: true, max: 2000 });
  v.arr(p, 'exemplos', c, { min: 1, max: 8, item: textoLista(v) });
  v.str(p, 'cuidado', c, { opc: true, max: 600 });
  v.arr(p, 'palavrasChave', c, { opc: true, max: 15, item: textoLista(v) });
  v.str(p, 'assunto', c, { opc: true, max: 80 });
  v.enumv(p, 'nivel', NIVEIS, c, { opc: true });
}

// ---------- Aula ----------
function perguntas(v, o, k, c, opc = true) {
  v.arr(o, k, c, {
    opc, max: 12,
    item: (x, cc) => { v.str(x, 'pergunta', cc, { max: 600 }); v.str(x, 'resposta', cc, { max: 2000 }); },
  });
}

export function validarAula(a, slugEsperado) {
  const v = new V();
  const c = 'aula';
  if (!a || typeof a !== 'object') { v.erro(c, 'não é objeto'); v.fim(); }
  if (typeof a.slug !== 'string' || !RE_SLUG.test(a.slug)) v.erro(c + '.slug', 'inválido');
  if (slugEsperado && a.slug !== slugEsperado) v.erro(c + '.slug', `esperava ${slugEsperado}`);
  v.enumv(a, 'modelo', MODELOS, c);
  v.enumv(a, 'nivel', NIVEIS, c);
  v.str(a, 'titulo', c, { max: 200 });
  v.str(a, 'resumo', c, { opc: true, max: 600 });
  let partes = 0;
  const ent = v.obj(a, 'entender', c, { opc: true });
  if (ent) {
    partes++;
    v.str(ent, 'intro', c + '.entender', { opc: true, max: 1200 });
    v.arr(ent, 'secoes', c + '.entender', {
      min: 1, max: 8,
      item: (s, cc) => {
        v.str(s, 'titulo', cc, { max: 200 });
        v.str(s, 'texto', cc, { max: 2500 });
        if (s.tabela) {
          if (!Array.isArray(s.tabela.cabecalho) || !Array.isArray(s.tabela.linhas)) v.erro(cc + '.tabela', 'formato inválido');
        }
        v.arr(s, 'exemplos', cc, { opc: true, max: 12, item: (x, c3) => v.str(x, 'es', c3, { max: 600 }) });
      },
    });
    v.arr(ent, 'erros', c + '.entender', {
      opc: true, max: 8,
      item: (x, cc) => { v.str(x, 'nao', cc); v.str(x, 'sim', cc); v.str(x, 'porque', cc); },
    });
    v.str(ent, 'regra', c + '.entender', { opc: true, max: 600 });
  }
  const ler = v.obj(a, 'ler', c, { opc: true });
  if (ler) {
    partes++;
    v.str(ler, 'titulo', c + '.ler', { max: 200 });
    v.str(ler, 'texto', c + '.ler', { max: 12000 });
    perguntas(v, ler, 'perguntas', c + '.ler');
  }
  const vc = v.obj(a, 'verEmCena', c, { opc: true });
  if (vc) {
    partes++;
    v.arr(vc, 'videos', c + '.verEmCena', {
      max: 4,
      item: (x, cc) => {
        if (typeof x.id !== 'string' || !/^[A-Za-z0-9_-]{11}$/.test(x.id)) v.erro(cc + '.id', 'id de vídeo inválido');
        v.str(x, 'titulo', cc, { max: 300 });
        v.str(x, 'canal', cc, { max: 200 });
        v.str(x, 'verificadoEm', cc, { max: 30 });
        v.num(x, 'inicio', cc, { opc: true, min: 0 });
        v.num(x, 'fim', cc, { opc: true, min: 0 });
        perguntas(v, x, 'perguntas', cc);
      },
    });
  }
  const ouv = v.obj(a, 'ouvir', c, { opc: true });
  if (ouv) {
    partes++;
    perguntas(v, ouv, 'perguntasGerais', c + '.ouvir');
    perguntas(v, ouv, 'perguntasEspecificas', c + '.ouvir');
  }
  const dis = v.obj(a, 'discutir', c, { opc: true });
  if (dis) { partes++; v.arr(dis, 'perguntas', c + '.discutir', { min: 1, max: 10, item: textoLista(v) }); }
  const esc = v.obj(a, 'escrever', c, { opc: true });
  if (esc) {
    partes++;
    v.str(esc, 'situacao', c + '.escrever', { max: 2000 });
    v.str(esc, 'tarefa', c + '.escrever', { max: 2000 });
  }
  const pr = v.obj(a, 'praticar', c, { opc: true });
  if (pr) {
    partes++;
    const lista = v.arr(pr, 'exercicios', c + '.praticar', { min: 1, max: 40 });
    const ids = new Set();
    lista.forEach((e, i) => {
      checarExercicio(v, e, `${c}.praticar.exercicios[${i}]`);
      if (ids.has(e?.id)) v.erro(`${c}.praticar.exercicios[${i}].id`, 'repetido');
      ids.add(e?.id);
    });
  }
  const g = v.obj(a, 'guardar', c, { opc: true });
  if (g) {
    if (g.postit) checarPostit(v, g.postit, c + '.guardar.postit');
    v.arr(g, 'cartoes', c + '.guardar', { opc: true, max: 20, item: (k, cc) => checarCartaoNovo(v, k, cc) });
  }
  if (partes < 2) v.erro(c, 'aula precisa de ao menos duas partes');
  v.fim();
  return a;
}

// ---------- Catálogo ----------
export function validarCurso(cur) {
  const v = new V();
  const mods = v.arr(cur, 'modulos', 'curso', { min: 1, max: 1000 });
  const aulas = v.arr(cur, 'aulas', 'curso', { min: 1, max: 5000 });
  const idsMod = new Set(mods.map((m) => m.id));
  const ids = new Set();
  aulas.forEach((a, i) => {
    const c = `aulas[${i}]`;
    if (typeof a.id !== 'string' || !RE_SLUG.test(a.id)) v.erro(c + '.id', 'inválido');
    if (ids.has(a.id)) v.erro(c + '.id', 'repetido');
    ids.add(a.id);
    if (!idsMod.has(a.modulo)) v.erro(c + '.modulo', 'inexistente');
    v.enumv(a, 'nivel', NIVEIS, c);
    v.enumv(a, 'modelo', MODELOS, c);
    v.str(a, 'titulo', c, { max: 200 });
    (a.competencias || []).forEach((k) => { if (!COMPETENCIAS.includes(k)) v.erro(c + '.competencias', `inválida ${k}`); });
  });
  v.fim();
  return cur;
}

// ---------- Respostas do Claude ----------
export function validarCorrecaoAberta(r) {
  const v = new V();
  v.enumv(r, 'resultado', ['certo', 'parcial', 'errado'], 'correcao');
  v.num(r, 'nota', 'correcao', { min: 0, max: 100 });
  v.arr(r, 'rubrica', 'correcao', {
    opc: true, max: 12,
    item: (x, cc) => { v.str(x, 'criterio', cc, { max: 80 }); v.num(x, 'nota', cc, { min: 0, max: 4 }); },
  });
  v.arr(r, 'correcoes', 'correcao', {
    opc: true, max: 40,
    item: (x, cc) => {
      v.str(x, 'trecho', cc, { max: 600 });
      v.str(x, 'sugestao', cc, { max: 600, min: 0 });
      v.str(x, 'explicacao', cc, { max: 1200 });
      v.str(x, 'assunto', cc, { opc: true, max: 80 });
    },
  });
  v.str(r, 'comentarioGeral', 'correcao', { max: 3000 });
  v.str(r, 'versaoCorrigida', 'correcao', { opc: true, max: 12000 });
  v.str(r, 'versaoNatural', 'correcao', { opc: true, max: 12000 });
  v.fim();
  return r;
}

export function validarReforco(r) {
  const v = new V();
  v.str(r, 'titulo', 'reforco', { max: 200 });
  v.str(r, 'explicacao', 'reforco', { max: 4000 });
  if (r.postit) checarPostit(v, r.postit, 'reforco.postit');
  const ex = v.arr(r, 'exercicios', 'reforco', { min: 3, max: 30 });
  const ids = new Set();
  ex.forEach((e, i) => { checarExercicio(v, e, `reforco.exercicios[${i}]`); if (ids.has(e?.id)) v.erro(`reforco.exercicios[${i}].id`, 'repetido'); ids.add(e?.id); });
  v.arr(r, 'cartoes', 'reforco', { opc: true, max: 20, item: (k, cc) => checarCartaoNovo(v, k, cc) });
  v.fim();
  return r;
}

export function validarExplicacao(r) {
  const v = new V();
  v.str(r, 'titulo', 'explicacao', { max: 200 });
  v.str(r, 'explicacao', 'explicacao', { max: 8000 });
  v.arr(r, 'exemplos', 'explicacao', { opc: true, max: 12, item: (x, cc) => v.str(x, 'es', cc) });
  v.fim();
  return r;
}

export function validarAnaliseMaterial(r) {
  const v = new V();
  v.str(r, 'titulo', 'analise', { max: 200 });
  v.str(r, 'resumo', 'analise', { max: 6000 });
  v.arr(r, 'assuntos', 'analise', { max: 30, item: textoLista(v) });
  v.arr(r, 'erros', 'analise', {
    opc: true, max: 60,
    item: (x, cc) => { v.str(x, 'assunto', cc, { max: 80 }); v.str(x, 'explicacao', cc, { max: 1500 }); },
  });
  if (r.postit) checarPostit(v, r.postit, 'analise.postit');
  v.arr(r, 'cartoes', 'analise', { opc: true, max: 30, item: (k, cc) => checarCartaoNovo(v, k, cc) });
  const ex = v.arr(r, 'exercicios', 'analise', { opc: true, max: 40 });
  ex.forEach((e, i) => checarExercicio(v, e, `analise.exercicios[${i}]`));
  v.fim();
  return r;
}

export function validarAvaliacao(r) {
  const v = new V();
  v.str(r, 'titulo', 'avaliacao', { max: 200 });
  v.enumv(r, 'nivel', NIVEIS, 'avaliacao');
  const secoes = v.arr(r, 'secoes', 'avaliacao', { min: 2, max: 10 });
  const ids = new Set();
  secoes.forEach((s, i) => {
    v.enumv(s, 'competencia', COMPETENCIAS, `avaliacao.secoes[${i}]`);
    v.arr(s, 'exercicios', `avaliacao.secoes[${i}]`, { min: 1, max: 20 }).forEach((e, j) => {
      checarExercicio(v, e, `avaliacao.secoes[${i}].exercicios[${j}]`);
      if (ids.has(e?.id)) v.erro(`avaliacao.secoes[${i}].exercicios[${j}].id`, 'repetido');
      ids.add(e?.id);
    });
  });
  v.fim();
  return r;
}

export function validarVersao(d, nome) {
  if (!d || typeof d !== 'object' || Array.isArray(d)) throw new ErroValidacao([`${nome}: raiz deve ser objeto`]);
  if (typeof d.versao !== 'number') throw new ErroValidacao([`${nome}: falta versao`]);
  return d;
}
