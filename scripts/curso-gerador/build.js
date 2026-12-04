const fs = require('fs');
const { construir } = require('./lib');
const niveis = [
  { id: 'B2', titulo: 'B2 — Avançado', descricao: 'Ponto de partida do curso. Sistema verbal completo, indicativo e subjuntivo, contraste com o português, pragmática básica e tarefas comunicativas do trabalho e da vida social, com textos e áudios autênticos.', horasGuiadasHipotese: 190 },
  { id: 'C1', titulo: 'C1 — Domínio operativo eficaz', descricao: 'Espontaneidade, precisão e flexibilidade: subjuntivo avançado, concessão e condição, nominalização, precisão lexical, registros, implícitos e comunicação profissional com autonomia.', horasGuiadasHipotese: 190 },
  { id: 'C2', titulo: 'C2 — Maestria', descricao: 'Precisão e naturalidade em praticamente qualquer situação: sintaxe complexa, nuances de modo e tempo, retórica, semântica fina, variação sociolinguística, literatura e mediação especializada.', horasGuiadasHipotese: 190 },
];
const out = { versao: 1, atualizadoEm: '2026-12-04', niveis, modulos: [], aulas: [] };
for (const [nivel, arq] of [['B2', './b2'], ['C1', './c1'], ['C2', './c2']]) {
  const r = construir(nivel, require(arq));
  out.modulos.push(...r.modulos); out.aulas.push(...r.aulas);
}
fs.writeFileSync(process.argv[2], JSON.stringify(out, null, 2) + '\n', 'utf8');
// estatísticas
const cnt = (f) => out.aulas.reduce((m, a) => { for (const k of [].concat(f(a))) m[k] = (m[k] || 0) + 1; return m; }, {});
console.log('aulas por nivel', cnt((a) => a.nivel));
console.log('modulos', out.modulos.length, cnt.call(null, () => []));
for (const n of ['B2','C1','C2']) console.log(n, 'modelos', cnt((a) => a.nivel === n ? a.modelo : []));
console.log('modelos total', cnt((a) => a.modelo));
console.log('competencias', cnt((a) => a.competencias));
console.log('trilhas', cnt((a) => a.tags.filter((t) => t.startsWith('trilha-'))));
for (const n of ['B2','C1','C2']) console.log(n, 'trilhas', cnt((a) => a.nivel === n ? a.tags.filter((t) => t.startsWith('trilha-')) : []));
const mins = out.aulas.reduce((s,a)=>s+a.duracaoEstimada,0); console.log('minutos', mins, (mins/60).toFixed(1)+'h');
for (const n of ['B2','C1','C2']) { const m = out.aulas.filter(a=>a.nivel===n).reduce((s,a)=>s+a.duracaoEstimada,0); console.log(n, m, (m/60).toFixed(1)+'h'); }
console.log('mod sizes', out.modulos.map(m => m.id + ':' + out.aulas.filter(a => a.modulo === m.id).length).join(' '));
const refs = cnt((a)=>a.referenciasPedagogicas); console.log(Object.keys(refs).length, 'refs distintas');
