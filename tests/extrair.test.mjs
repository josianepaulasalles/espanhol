// scripts/extrair.py: DOCX e PPTX gerados aqui mesmo (zip mínimo), texto, tabela e imagem.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'espanhol-extrair-'));
const PY = process.env.ESPANHOL_PYTHON || 'python';

function criarZip(arquivo, entradas) {
  const codigo = `import zipfile,sys,json\nz=zipfile.ZipFile(sys.argv[1],'w')\nfor n,c in json.loads(sys.argv[2]).items():\n    z.writestr(n, bytes.fromhex(c) if n.endswith('.png') else c)\nz.close()`;
  const r = spawnSync(PY, ['-I', '-c', codigo, arquivo, JSON.stringify(entradas)]);
  assert.equal(r.status, 0, String(r.stderr));
}

const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
test('DOCX: títulos, parágrafos, tabela e imagem', () => {
  const docx = path.join(dir, 'Aula (DONE).docx');
  criarZip(docx, {
    '[Content_Types].xml': '<Types/>',
    'word/document.xml': `<w:document ${W}><w:body>
      <w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Subjuntivo</w:t></w:r></w:p>
      <w:p><w:r><w:t>Ojalá que llueva.</w:t></w:r></w:p>
      <w:tbl><w:tr><w:tc><w:p><w:r><w:t>Indicativo</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Subjuntivo</w:t></w:r></w:p></w:tc></w:tr>
      <w:tr><w:tc><w:p><w:r><w:t>es</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>sea</w:t></w:r></w:p></w:tc></w:tr></w:tbl>
    </w:body></w:document>`,
    'word/media/image1.png': '89504e470d0a1a0a',
  });
  const saida = path.join(dir, 'mat1');
  fs.mkdirSync(saida);
  const r = spawnSync(PY, ['-I', 'scripts/extrair.py', docx, saida]);
  assert.equal(r.status, 0, String(r.stderr));
  const md = fs.readFileSync(path.join(saida, 'texto.md'), 'utf8');
  assert.match(md, /## Subjuntivo/);
  assert.match(md, /Ojalá que llueva\./);
  assert.match(md, /\| Indicativo \| Subjuntivo \|/);
  assert.equal(fs.readdirSync(path.join(saida, 'arquivos', 'img')).length, 1);
});

test('PPTX: slides em ordem numérica', () => {
  const pptx = path.join(dir, 'slides.pptx');
  const A = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
  const slide = (t) => `<p:sld ${A}><p:cSld><p:spTree><p:sp><p:txBody><a:p><a:r><a:t>${t}</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld></p:sld>`;
  criarZip(pptx, { 'ppt/slides/slide10.xml': slide('Décimo'), 'ppt/slides/slide2.xml': slide('Segundo'), 'ppt/slides/slide1.xml': slide('Primero') });
  const saida = path.join(dir, 'mat2');
  fs.mkdirSync(saida);
  const r = spawnSync(PY, ['-I', 'scripts/extrair.py', pptx, saida]);
  assert.equal(r.status, 0, String(r.stderr));
  const md = fs.readFileSync(path.join(saida, 'texto.md'), 'utf8');
  assert.ok(md.indexOf('Primero') < md.indexOf('Segundo') && md.indexOf('Segundo') < md.indexOf('Décimo'));
});

test('ZIP com caminho interno suspeito é recusado', () => {
  const mau = path.join(dir, 'mau.docx');
  criarZip(mau, { '../../fora.txt': 'x', 'word/document.xml': `<w:document ${W}/>` });
  const saida = path.join(dir, 'mat3');
  fs.mkdirSync(saida);
  const r = spawnSync(PY, ['-I', 'scripts/extrair.py', mau, saida]);
  assert.notEqual(r.status, 0);
  assert.match(String(r.stderr), /suspeito/);
});

test('XML com DTD (expansão de entidades) é recusado', () => {
  const mau = path.join(dir, 'dtd.docx');
  criarZip(mau, { 'word/document.xml': '<!DOCTYPE x [<!ENTITY a "aaaa">]><x>&a;</x>' });
  const saida = path.join(dir, 'mat4');
  fs.mkdirSync(saida);
  const r = spawnSync(PY, ['-I', 'scripts/extrair.py', mau, saida]);
  assert.notEqual(r.status, 0);
});
