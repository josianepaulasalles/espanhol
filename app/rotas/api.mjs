// Rotas da API JSON.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { DADOS, LIMITES } from '../config.mjs';
import { lerJson, lerCorpo, json } from '../util/http.mjs';
import { validarId, RE_SLUG } from '../util/seguranca.mjs';
import { ler as lerDados, gravar, backup } from '../util/armazenamento.mjs';
import * as perfil from '../servicos/perfil.mjs';
import * as diario from '../servicos/diario.mjs';
import * as cartoes from '../servicos/cartoes.mjs';
import * as curso from '../servicos/curso.mjs';
import * as exercicios from '../servicos/exercicios.mjs';
import * as erros from '../servicos/erros.mjs';
import * as postits from '../servicos/postits.mjs';
import * as plano from '../servicos/plano.mjs';
import * as fila from '../servicos/fila.mjs';
import * as materiais from '../servicos/materiais.mjs';
import * as busca from '../servicos/busca.mjs';
import * as rascunhos from '../servicos/rascunhos.mjs';
import * as videos from '../servicos/videos.mjs';
import { analises } from '../servicos/tarefas.mjs';
import { conferirAssinatura } from '../servicos/materiais.mjs';
import { validarVersao, ErroValidacao } from '../servicos/validadores.mjs';

const rotas = [];
const r = (metodo, padrao, fn) => {
  const nomes = [];
  const re = new RegExp('^' + padrao.replace(/:([a-zA-Z]+)/g, (_, n) => { nomes.push(n); return '([^/]+)'; }) + '$');
  rotas.push({ metodo, re, nomes, fn });
};

const slug = (s) => { if (!RE_SLUG.test(s)) throw Object.assign(new Error('slug inválido'), { status: 400 }); return s; };
const naoEncontrado = (msg = 'Não encontrado') => Object.assign(new Error(msg), { status: 404 });

// ---------- estado geral / perfil ----------
r('GET', '/api/saude', async () => ({ ok: true, hora: new Date().toISOString() }));

r('GET', '/api/estado', async () => {
  const p = await perfil.obter();
  return { configurado: p.configurado, nome: p.nome, temFoto: p.temFoto, preferencias: p.preferencias, nivel: p.nivelCurricular };
});

r('GET', '/api/perfil', async () => {
  const p = await perfil.obter();
  const res = await diario.resumo();
  const met = await cartoes.metricas();
  const mats = await materiais.listar();
  const avs = await exercicios.avaliacoes();
  return { perfil: p, numeros: { xp: res.totalXP, diasEstudados: res.diasEstudados, diasSeguidos: res.diasSeguidos, cartoes: met.total, materiais: mats.length, avaliacoes: avs.length } };
});

r('PUT', '/api/perfil', async ({ req }) => perfil.salvar(await lerJson(req)));

r('POST', '/api/perfil/configurar', async ({ req }) => {
  const p = await perfil.concluirConfiguracao(await lerJson(req));
  const banco = await cartoes.importarBancoInicial();
  fila.agendarTick(100);
  return { perfil: p, banco };
});

r('POST', '/api/perfil/foto', async ({ req }) => {
  const buf = await lerCorpo(req, LIMITES.foto);
  const ext = conferirAssinatura('.png', buf) ? '.png' : conferirAssinatura('.jpg', buf) ? '.jpg' : conferirAssinatura('.webp', buf) ? '.webp' : null;
  if (!ext) throw Object.assign(new Error('Use uma imagem PNG, JPG ou WebP de até 3 MB.'), { status: 415 });
  for (const e of ['.png', '.jpg', '.webp']) await fsp.rm(path.join(DADOS, 'foto' + e), { force: true });
  await fsp.mkdir(DADOS, { recursive: true });
  await fsp.writeFile(path.join(DADOS, 'foto' + ext), buf);
  await perfil.marcarFoto(true);
  return { ok: true };
});

r('DELETE', '/api/perfil/foto', async () => {
  for (const e of ['.png', '.jpg', '.webp']) await fsp.rm(path.join(DADOS, 'foto' + e), { force: true });
  await perfil.marcarFoto(false);
  return { ok: true };
});

r('GET', '/api/perfil/foto', async ({ res }) => {
  for (const [e, mime] of [['.png', 'image/png'], ['.jpg', 'image/jpeg'], ['.webp', 'image/webp']]) {
    const p = path.join(DADOS, 'foto' + e);
    if (fs.existsSync(p)) {
      res.writeHead(200, { 'Content-Type': mime, 'Cache-Control': 'no-cache' });
      fs.createReadStream(p).pipe(res);
      return undefined;
    }
  }
  throw naoEncontrado();
});

// ---------- início ----------
r('GET', '/api/inicio', async () => {
  const p = await perfil.obter();
  const [res, prev, planoHoje, frag, dif, prog] = await Promise.all([
    diario.resumo(), cartoes.previsaoHoje(), plano.hoje(), erros.frageis(6), cartoes.dificeis(6), curso.progresso(),
  ]);
  const vg = await curso.visaoGeral(await fila.mapaAulas());
  const continuar = vg.aulas.filter((a) => a.estado === 'em-andamento')
    .concat(vg.aulas.filter((a) => ['pronta', 'na-fila', 'preparando', 'a-preparar'].includes(a.estado)).slice(0, 3))
    .slice(0, 4)
    .map((a) => ({ ...a, secoesVistas: prog.aulas[a.id]?.secoesVistas || [] }));
  const lembrar = await postits.paraRelembrar(frag.map((e) => e.assunto), vg.proxima?.tags?.[0]);
  const tent = await exercicios.todasTentativas();
  const ultimasAnalises = tent.filter((t) => t.correcao).sort((a, b) => String(b.corrigidaEm).localeCompare(String(a.corrigidaEm))).slice(0, 3)
    .map((t) => ({ id: t.id, ref: t.ref, exercicioId: t.exercicioId, resultado: t.resultado, nota: t.correcao.nota, comentario: t.correcao.comentarioGeral, em: t.corrigidaEm }));
  const est = await exercicios.estatisticas();
  return {
    nome: p.nome, temFoto: p.temFoto, nivel: p.nivelCurricular,
    diario: res, revisao: prev, plano: planoHoje, frageis: frag, dificeis: dif,
    continuar, proxima: vg.proxima, percurso: { porNivel: vg.porNivel, total: vg.total, concluidas: vg.concluidas },
    lembrar, ultimasAnalises, competencias: est.porCompetencia,
  };
});

r('GET', '/api/inicio-resumo-leve', async () => {
  const [res, prev] = await Promise.all([diario.resumo(), cartoes.previsaoHoje()]);
  return { diasSeguidos: res.diasSeguidos, revisaoTotal: prev.total, xpHoje: res.diaAtual.xp, metaXP: res.metaXP };
});

// ---------- plano ----------
r('GET', '/api/plano/hoje', async () => plano.hoje());
r('GET', '/api/plano/semana', async () => plano.semana());
r('POST', '/api/plano/item', async ({ req }) => {
  const b = await lerJson(req);
  await plano.marcar(b.id, { feito: b.feito ?? null, adiar: b.adiar ?? null });
  return plano.hoje();
});

// ---------- curso e aulas ----------
r('GET', '/api/curso', async () => {
  const vg = await curso.visaoGeral(await fila.mapaAulas());
  const datas = await materiais.datasDoProfessor();
  vg.aulas = vg.aulas.map((a) => ({ ...a, professor: datas[a.id] || null }));
  return vg;
});

r('GET', '/api/aulas/:slug', async ({ p }) => {
  const s = slug(p.slug);
  const cat = await curso.aulaCatalogo(s);
  if (!cat) throw naoEncontrado('Aula não existe no catálogo');
  const aula = await curso.obterAula(s);
  const vg = await curso.visaoGeral(await fila.mapaAulas());
  const info = vg.aulas.find((a) => a.id === s);
  const prog = (await curso.progresso()).aulas[s] || null;
  const idx = vg.aulas.findIndex((a) => a.id === s);
  const datas = await materiais.datasDoProfessor();
  return {
    catalogo: cat, aula, estado: info.estado, progresso: prog,
    anterior: vg.aulas[idx - 1] ? { id: vg.aulas[idx - 1].id, titulo: vg.aulas[idx - 1].titulo } : null,
    seguinte: vg.aulas[idx + 1] ? { id: vg.aulas[idx + 1].id, titulo: vg.aulas[idx + 1].titulo } : null,
    tentativas: aula ? await exercicios.tentativasDo(`aula:${s}`) : [],
    professor: datas[s] || null,
  };
});

r('POST', '/api/aulas/:slug/preparar', async ({ p }) => {
  const s = slug(p.slug);
  if (!(await curso.aulaCatalogo(s))) throw naoEncontrado();
  if (curso.aulaPronta(s)) return { jaPronta: true };
  return fila.enfileirar('preparar-aula', { slug: s }, { origem: 'manual', chave: `aula:${s}` });
});

r('POST', '/api/aulas/:slug/estado', async ({ p, req }) => {
  const s = slug(p.slug);
  const { estado, secaoVista } = await lerJson(req);
  if (secaoVista) return curso.marcar(s, { secaoVista: String(secaoVista).slice(0, 20) });
  if (!['em-andamento', 'pulada', 'a-fazer', 'feita'].includes(estado)) throw Object.assign(new Error('estado inválido'), { status: 400 });
  if (estado === 'feita') {
    const prog = (await curso.progresso()).aulas[s];
    if (!prog || (prog.melhorPontuacao ?? 0) < 70) throw Object.assign(new Error('A aula é concluída ao atingir 70% nos exercícios. Se você já domina o assunto, use "Já sei isso".'), { status: 409 });
  }
  const r2 = await curso.marcar(s, { estado: estado === 'a-fazer' ? 'em-andamento' : estado });
  if (estado === 'pulada') await diario.registrar(`aula-pulada:${s}`, {});
  return r2;
});

r('POST', '/api/aulas/:slug/cartoes', async ({ p }) => {
  const s = slug(p.slug);
  const aula = await curso.obterAula(s);
  if (!aula) throw naoEncontrado('Aula ainda não preparada');
  const lista = aula.guardar?.cartoes || [];
  const res = await cartoes.adicionar(lista, { tipo: 'aula', ref: s });
  return { criados: res.criados.length, duplicados: res.duplicados.length };
});

r('POST', '/api/aulas/:slug/postit', async ({ p }) => {
  const s = slug(p.slug);
  const o = await postits.original(`po-aula-${s}`);
  if (!o) throw naoEncontrado('Post-it da aula não encontrado');
  return postits.copiarOriginal(o.id);
});

r('GET', '/api/aulas/:slug/videos/buscar', async ({ p, url }) => {
  const s = slug(p.slug);
  const cat = await curso.aulaCatalogo(s);
  if (!cat) throw naoEncontrado();
  const q = (url.searchParams.get('q') || `${cat.foco || cat.titulo} español`).slice(0, 100);
  try {
    return { candidatos: await videos.buscar(q, 8), termo: q };
  } catch (e) {
    throw Object.assign(new Error('Não consegui buscar vídeos agora (yt-dlp): ' + e.message.slice(0, 160)), { status: 503 });
  }
});

r('POST', '/api/aulas/:slug/videos', async ({ p, req }) => {
  const s = slug(p.slug);
  const { id, remover, tipo, objetivo, perguntas } = await lerJson(req);
  const aula = await curso.obterAula(s);
  if (!aula) throw naoEncontrado('Aula ainda não preparada');
  aula.verEmCena = aula.verEmCena || { videos: [] };
  aula.verEmCena.videos = aula.verEmCena.videos || [];
  if (remover) {
    aula.verEmCena.videos = aula.verEmCena.videos.filter((v) => v.id !== remover);
  } else {
    if (!/^[A-Za-z0-9_-]{11}$/.test(id || '')) throw Object.assign(new Error('id inválido'), { status: 400 });
    // confirma de novo com o yt-dlp: nada entra sem verificação real
    const m = await videos.verificar(id).catch((e) => { throw Object.assign(new Error('Vídeo não confirmado: ' + e.message.slice(0, 120)), { status: 422 }); });
    if (!m.incorporavel) throw Object.assign(new Error('Este vídeo não permite incorporação. Escolha outro.'), { status: 422 });
    aula.verEmCena.videos = [
      { id, titulo: m.titulo, canal: m.canal, urlOriginal: `https://www.youtube.com/watch?v=${id}`, duracao: m.duracao, inicio: 0, fim: m.duracao, objetivo: String(objetivo || 'Vídeo escolhido por você.').slice(0, 600), verificadoEm: new Date().toISOString().slice(0, 10), legendas: 'não conferidas',
        tipo: tipo === 'vida-real' ? 'vida-real' : 'explicacao',
        perguntas: (Array.isArray(perguntas) ? perguntas : []).filter((q) => q && q.pergunta && q.resposta).slice(0, 6).map((q) => ({ pergunta: String(q.pergunta).slice(0, 600), resposta: String(q.resposta).slice(0, 2000) })) },
      ...aula.verEmCena.videos.filter((v) => v.id !== id),
    ].slice(0, 3);
  }
  await curso.gravarAula(s, aula, aula.origem || 'claude');
  return aula.verEmCena;
});

r('POST', '/api/modulos/:id/avaliacao', async ({ p }) => {
  const id = slug(p.id);
  return fila.enfileirar('avaliacao', { moduloId: id }, { origem: 'manual', chave: `avaliacao:${id}` });
});

// ---------- revisão de vocabulário ----------
r('GET', '/api/revisao/hoje', async ({ url }) => cartoes.sessaoDeHoje({ extra: url.searchParams.get('extra') === '1' }));
r('POST', '/api/revisao', async ({ req }) => cartoes.revisar(await lerJson(req)));
r('POST', '/api/revisao/digitada', async ({ req }) => {
  const b = await lerJson(req);
  const c = await cartoes.obter(validarId(b.cartaoId, 'cartaoId'));
  if (!c) throw naoEncontrado('Cartão não encontrado');
  return cartoes.corrigirDigitada(c, String(b.resposta || '').slice(0, 300), String(b.modo || ''));
});

// ---------- cartões ----------
r('GET', '/api/cartoes', async ({ url }) => {
  const q = Object.fromEntries(url.searchParams);
  return cartoes.biblioteca({ filtro: q.filtro, busca: q.busca || '', nivel: q.nivel || '', tag: q.tag || '', origem: q.origem || '' });
});
r('GET', '/api/cartoes/metricas', async () => cartoes.metricas());
r('GET', '/api/cartoes/dificeis', async () => cartoes.dificeis(30));
r('POST', '/api/cartoes', async ({ req }) => {
  const b = await lerJson(req);
  const lista = Array.isArray(b.cartoes) ? b.cartoes : [b.cartao || b];
  const origem = ['manual', 'leitura', 'aula', 'erro', 'material', 'video', 'podcast', 'correcao'].includes(b.origem?.tipo) ? b.origem : { tipo: 'manual', ref: null };
  const res = await cartoes.adicionar(lista.slice(0, 50), { tipo: origem.tipo, ref: origem.ref ? String(origem.ref).slice(0, 100) : null });
  return { criados: res.criados, duplicados: res.duplicados };
});
r('GET', '/api/cartoes/:id/historico', async ({ p }) => cartoes.historicoCartao(validarId(p.id)));
r('PUT', '/api/cartoes/:id', async ({ p, req }) => cartoes.editar(validarId(p.id), await lerJson(req)));
r('DELETE', '/api/cartoes/:id', async ({ p, url }) => {
  if (url.searchParams.get('confirmar') !== '1') throw Object.assign(new Error('Confirme a exclusão'), { status: 400 });
  return cartoes.excluir(validarId(p.id));
});
r('POST', '/api/vocabulario/gerar', async ({ req }) => {
  const b = await lerJson(req);
  return fila.enfileirar('vocabulario', { tema: String(b.tema || '').slice(0, 120), nivel: ['B2', 'C1', 'C2'].includes(b.nivel) ? b.nivel : 'B2', quantidade: Number(b.quantidade) || 15 });
});

// ---------- exercícios e conjuntos ----------
r('POST', '/api/exercicios/responder', async ({ req }) => {
  const b = await lerJson(req);
  const t = await exercicios.responder({ ref: String(b.ref || ''), exercicioId: String(b.exercicioId || ''), resposta: b.resposta, idTentativa: b.idTentativa });
  if (t.resultado === 'pendente' && !t.duplicado) {
    const tarefa = await fila.enfileirar('corrigir-aberta', { tentativaId: t.id }, { origem: 'manual', chave: `corrigir:${t.id}` });
    return { ...t, tarefaId: tarefa.id };
  }
  return t;
});
r('POST', '/api/exercicios/analisar', async ({ req }) => {
  const { idTentativa } = await lerJson(req);
  const t = await exercicios.obterTentativa(String(idTentativa || ''));
  if (!t) throw naoEncontrado('Tentativa não encontrada');
  return fila.enfileirar('corrigir-aberta', { tentativaId: t.id }, { origem: 'manual', chave: `corrigir:${t.id}` });
});
r('GET', '/api/tentativas/:id', async ({ p }) => {
  const t = await exercicios.obterTentativa(String(p.id));
  if (!t) throw naoEncontrado();
  return t;
});
r('GET', '/api/conjunto', async ({ url }) => {
  const ref = url.searchParams.get('ref') || '';
  const c = await exercicios.carregarConjunto(ref);
  if (!c) throw naoEncontrado('Conjunto não encontrado');
  return { ...c, tentativas: await exercicios.tentativasDo(ref) };
});
r('GET', '/api/conjuntos', async ({ url }) => (await exercicios.listarConjuntos(url.searchParams.get('tipo') || '')).map((c) => ({ ref: c.ref, id: c.id, tipo: c.tipo, titulo: c.titulo, criadoEm: c.criadoEm, n: c.exercicios.length, origem: c.origem })));
r('POST', '/api/conjuntos/finalizar', async ({ req }) => exercicios.finalizar(String((await lerJson(req)).ref || '')));
r('POST', '/api/revisao-cumulativa', async () => {
  const c = await exercicios.montarRevisaoCumulativa(12);
  if (!c) throw Object.assign(new Error('Ainda não há exercícios feitos para revisar. Comece pela primeira aula.'), { status: 409 });
  return { ref: c.ref };
});
r('POST', '/api/reforco', async ({ req }) => {
  const b = await lerJson(req);
  const assuntos = (Array.isArray(b.assuntos) ? b.assuntos : []).map((x) => String(x).slice(0, 80)).slice(0, 6);
  const cartaoIds = (Array.isArray(b.cartaoIds) ? b.cartaoIds : []).map(String).filter((x) => /^[a-z0-9-]{3,80}$/.test(x)).slice(0, 15);
  return fila.enfileirar('reforco', {
    assuntos, cartaoIds, quantidade: Number(b.quantidade) || 10,
    dificuldade: ['mais-facil', 'igual', 'mais-dificil'].includes(b.dificuldade) ? b.dificuldade : 'igual',
    tipos: (Array.isArray(b.tipos) ? b.tipos : []).map(String).slice(0, 6),
    competencia: String(b.competencia || '').slice(0, 30), foco: String(b.foco || '').slice(0, 200),
    origemRef: b.origemRef ? String(b.origemRef).slice(0, 120) : null,
  });
});
r('POST', '/api/explicar', async ({ req }) => {
  const b = await lerJson(req);
  const ctx = b.contexto ? JSON.stringify(b.contexto) : null;
  const contexto = !ctx ? null : ctx.length <= 6000 ? b.contexto : { resumo: ctx.slice(0, 6000) };
  return fila.enfileirar('explicar', { assunto: String(b.assunto || '').slice(0, 80), contexto, pergunta: String(b.pergunta || '').slice(0, 1000) });
});
r('GET', '/api/analises', async () => analises());
r('GET', '/api/erros', async () => ({ erros: await erros.listar(), resumo: await erros.resumo(), frageis: await erros.frageis(10) }));

// ---------- post-its ----------
r('GET', '/api/postits', async () => ({ meus: await postits.meus(), originais: await postits.originais() }));
r('POST', '/api/postits', async ({ req }) => postits.criar(await lerJson(req)));
r('POST', '/api/postits/copiar', async ({ req }) => {
  const b = await lerJson(req);
  return postits.copiarOriginal(validarId(b.originalId, 'originalId'), b.cor);
});
r('PUT', '/api/postits/:id', async ({ p, req }) => postits.editar(validarId(p.id), await lerJson(req)));
r('POST', '/api/postits/:id/restaurar', async ({ p }) => postits.restaurar(validarId(p.id)));
r('DELETE', '/api/postits/:id', async ({ p, url }) => {
  if (url.searchParams.get('confirmar') !== '1') throw Object.assign(new Error('Confirme a exclusão'), { status: 400 });
  return postits.excluir(validarId(p.id));
});

// ---------- materiais ----------
r('GET', '/api/materiais', async () => materiais.listar());
r('POST', '/api/materiais', async ({ req }) => materiais.criar(await lerJson(req)));
r('GET', '/api/materiais/:id', async ({ p }) => {
  const id = validarId(p.id);
  const m = await materiais.obter(id);
  if (!m) throw naoEncontrado();
  const conjs = [];
  for (const c of m.conjuntos || []) {
    const ref = `mat:${id}:${c}`;
    const conj = await exercicios.carregarConjunto(ref);
    if (conj) conjs.push({ ref, titulo: conj.titulo, n: conj.exercicios.length, tentativas: (await exercicios.tentativasDo(ref)).length });
  }
  const tarefas = (await fila.estado());
  const analisando = [tarefas.atual, ...tarefas.proximas].some((t) => t && t.tipo === 'analise-material' && t.params?.materialId === id);
  return { material: m, texto: (await materiais.texto(id)).slice(0, 200000), resumos: await materiais.resumos(id), conjuntos: conjs, analisando };
});
r('PUT', '/api/materiais/:id', async ({ p, req }) => materiais.atualizarMeta(validarId(p.id), await lerJson(req)));
r('DELETE', '/api/materiais/:id', async ({ p, url }) => {
  if (url.searchParams.get('confirmar') !== '1') throw Object.assign(new Error('Confirme a exclusão'), { status: 400 });
  await materiais.excluir(validarId(p.id));
  return { ok: true };
});
r('POST', '/api/materiais/:id/arquivos', async ({ p, req }) => {
  const id = validarId(p.id);
  let nome;
  try { nome = decodeURIComponent(String(req.headers['x-nome-arquivo'] || '')); } catch { nome = ''; }
  if (!nome) throw Object.assign(new Error('Falta o nome do arquivo'), { status: 400 });
  const buf = await lerCorpo(req, LIMITES.upload);
  return materiais.adicionarArquivo(id, nome.slice(0, 200), buf);
});
r('DELETE', '/api/materiais/:id/arquivos/:nome', async ({ p, url }) => {
  if (url.searchParams.get('confirmar') !== '1') throw Object.assign(new Error('Confirme a exclusão'), { status: 400 });
  return materiais.removerArquivo(validarId(p.id), decodeURIComponent(p.nome));
});
r('GET', '/api/materiais/:id/arquivos/:nome', async ({ p, req, res }) => {
  const { caminho, mime } = await materiais.caminhoArquivo(validarId(p.id), decodeURIComponent(p.nome));
  servirArquivo(req, res, caminho, mime);
  return undefined;
});
r('GET', '/api/materiais/:id/img/:nome', async ({ p, req, res }) => {
  const { caminho, mime } = await materiais.caminhoArquivo(validarId(p.id), path.join('img', path.basename(decodeURIComponent(p.nome))));
  servirArquivo(req, res, caminho, mime);
  return undefined;
});
r('POST', '/api/materiais/:id/analisar', async ({ p }) => {
  const id = validarId(p.id);
  const m = await materiais.obter(id);
  if (!m) throw naoEncontrado();
  if (!m.arquivos.length) throw Object.assign(new Error('Adicione ao menos um arquivo antes de analisar.'), { status: 409 });
  return fila.enfileirar('analise-material', { materialId: id }, { origem: 'manual', chave: `material:${id}` });
});

// ---------- fila ----------
r('GET', '/api/tarefa', async () => fila.estado());
r('GET', '/api/tarefa/:id', async ({ p }) => {
  const t = await fila.obterTarefa(validarId(p.id));
  if (!t) throw naoEncontrado();
  return t;
});
r('POST', '/api/tarefa/:id/cancelar', async ({ p }) => { await fila.cancelar(validarId(p.id)); return fila.estado(); });
r('POST', '/api/tarefa/:id/priorizar', async ({ p }) => { await fila.priorizar(validarId(p.id)); return fila.estado(); });
r('POST', '/api/fila/pausar', async ({ req }) => { await fila.pausarAutomatico(!!(await lerJson(req)).pausar); return fila.estado(); });

// ---------- busca, diário, rascunhos ----------
r('GET', '/api/busca', async ({ url }) => busca.buscar(String(url.searchParams.get('q') || '').slice(0, 80)));
r('POST', '/api/diario/tempo', async ({ req }) => { await diario.somarMinutos((await lerJson(req)).minutos); return { ok: true }; });
r('GET', '/api/rascunhos/:chave', async ({ p }) => (await rascunhos.obter(decodeURIComponent(p.chave))) || {});
r('PUT', '/api/rascunhos/:chave', async ({ p, req }) => rascunhos.salvar(decodeURIComponent(p.chave), (await lerJson(req)).texto));
r('DELETE', '/api/rascunhos/:chave', async ({ p }) => { await rascunhos.apagar(decodeURIComponent(p.chave)); return { ok: true }; });

// ---------- evolução ----------
r('GET', '/api/evolucao', async () => {
  const [hist, res, met, est, errosResumo, frag, avs, vg, tent] = await Promise.all([
    diario.historico(56), diario.resumo(), cartoes.metricas(), exercicios.estatisticas(), erros.resumo(), erros.frageis(8),
    exercicios.avaliacoes(), curso.visaoGeral(), exercicios.todasTentativas(),
  ]);
  const escritas = tent.filter((t) => (t.exercicioId === 'escrever' || t.tipo === 'aberta') && t.correcao)
    .map((t) => ({ id: t.id, ref: t.ref, exercicioId: t.exercicioId, nota: t.correcao.nota, resultado: t.resultado, em: t.corrigidaEm || t.em, palavras: String(t.respostaTexto || '').split(/\s+/).filter(Boolean).length }))
    .sort((a, b) => String(a.em).localeCompare(String(b.em)));
  return { historico: hist, resumo: res, vocabulario: met, exercicios: est, erros: errosResumo, frageis: frag, avaliacoes: avs, percurso: { porNivel: vg.porNivel, total: vg.total, concluidas: vg.concluidas }, escritas };
});

// ---------- exportar, backup, restaurar ----------
const ARQUIVOS_DADOS = ['perfil.json', 'plano.json', 'progresso.json', 'cartoes.json', 'meus-postits.json', 'postits-originais.json', 'tentativas.json', 'erros.json', 'avaliacoes.json', 'diario.json', 'fila.json', 'tarefa.json', 'historico-tarefas.json', 'conjuntos.json', 'rascunhos.json', 'analises.json'];

r('GET', '/api/exportar', async ({ res }) => {
  const pacote = { formato: 'espanhol-josiane', versao: 1, exportadoEm: new Date().toISOString(), arquivos: {} };
  for (const a of ARQUIVOS_DADOS) {
    const d = await lerDados(a, null);
    if (d) pacote.arquivos[a] = d;
  }
  // histórico de revisões (arquivos mensais) e aulas preparadas também vão no pacote;
  // os arquivos brutos dos materiais (PDF, áudio) não: estão na pasta dados/materiais
  pacote.revisoes = await cartoes.lerRevisoes();
  pacote.aulas = {};
  const cat = await curso.catalogo();
  for (const a of cat.aulas) {
    const aula = curso.aulaPronta(a.id) ? await curso.obterAula(a.id) : null;
    if (aula) pacote.aulas[a.id] = aula;
  }
  const corpo = JSON.stringify(pacote, null, 1);
  res.writeHead(200, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Disposition': `attachment; filename="espanhol-dados-${new Date().toISOString().slice(0, 10)}.json"`,
    'Cache-Control': 'no-store',
  });
  res.end(corpo);
  return undefined;
});

r('POST', '/api/backup', async () => ({ pasta: path.basename(await backup('manual')) }));

r('POST', '/api/restaurar', async ({ req }) => {
  const buf = await lerCorpo(req, 60 * 1024 * 1024);
  let b;
  try { b = JSON.parse(buf.toString('utf8')); } catch { throw Object.assign(new Error('Arquivo de backup inválido'), { status: 400 }); }
  if (b.confirmar !== true) throw Object.assign(new Error('Confirme a restauração'), { status: 400 });
  const pacote = b.pacote;
  if (pacote?.formato !== 'espanhol-josiane' || typeof pacote.arquivos !== 'object') throw Object.assign(new Error('Este arquivo não é um backup desta plataforma.'), { status: 400 });
  const nomes = Object.keys(pacote.arquivos).filter((n) => ARQUIVOS_DADOS.includes(n));
  if (!nomes.length) throw Object.assign(new Error('Backup sem dados reconhecidos'), { status: 400 });
  for (const n of nomes) validarVersao(pacote.arquivos[n], n);
  if (pacote.arquivos['cartoes.json']) {
    const { validarArquivoCartoes } = await import('../servicos/validadores.mjs');
    validarArquivoCartoes(pacote.arquivos['cartoes.json']);
  }
  const antes = await backup('antes-de-restaurar');
  for (const n of nomes) await gravar(n, pacote.arquivos[n]);
  let revisoes = 0; let aulas = 0;
  if (Array.isArray(pacote.revisoes)) {
    // o histórico atual já está no backup acima; substitui pelos do pacote
    await fsp.rm(path.join(DADOS, 'revisoes'), { recursive: true, force: true });
    await gravar('revisoes.json', { versao: 1, revisoes: pacote.revisoes.filter((r) => r && typeof r.id === 'string' && typeof r.em === 'string') });
    revisoes = await cartoes.migrarRevisoes();
  }
  for (const [slug, aula] of Object.entries(pacote.aulas || {})) {
    if (!RE_SLUG.test(slug) || !(await curso.aulaCatalogo(slug))) continue;
    try { await curso.gravarAula(slug, aula, aula.origem === 'construcao' ? 'construcao' : 'claude'); aulas++; } catch { /* aula inválida no pacote: ignora */ }
  }
  return { restaurados: nomes, revisoes, aulas, backupAnterior: path.basename(antes) };
});

// ---------- despacho ----------
function servirArquivo(req, res, caminho, mime) {
  const st = fs.statSync(caminho);
  const range = req.headers.range;
  const base = { 'Content-Type': mime, 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, max-age=300', 'X-Content-Type-Options': 'nosniff' };
  if (mime.startsWith('text/') || mime === 'application/octet-stream') base['Content-Disposition'] = 'attachment';
  if (range) {
    const m = /bytes=(\d*)-(\d*)/.exec(range);
    let ini = m && m[1] ? Number(m[1]) : 0;
    let fim = m && m[2] ? Number(m[2]) : st.size - 1;
    if (!m || ini > fim || fim >= st.size) { res.writeHead(416, { 'Content-Range': `bytes */${st.size}` }); res.end(); return; }
    res.writeHead(206, { ...base, 'Content-Range': `bytes ${ini}-${fim}/${st.size}`, 'Content-Length': fim - ini + 1 });
    fs.createReadStream(caminho, { start: ini, end: fim }).pipe(res);
    return;
  }
  res.writeHead(200, { ...base, 'Content-Length': st.size });
  fs.createReadStream(caminho).pipe(res);
}

export async function despachar(req, res, url) {
  for (const rt of rotas) {
    if (rt.metodo !== req.method) continue;
    const m = rt.re.exec(url.pathname);
    if (!m) continue;
    const p = {};
    rt.nomes.forEach((n, i) => { p[n] = m[i + 1]; });
    const resultado = await rt.fn({ req, res, url, p });
    if (resultado !== undefined && !res.headersSent) json(res, 200, resultado ?? null);
    return true;
  }
  return false;
}

export { ErroValidacao };
