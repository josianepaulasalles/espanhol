#!/usr/bin/env python3
"""Extrai texto, tabelas e imagens de DOCX e PPTX usando só a biblioteca padrão.

Uso: python -I scripts/extrair.py <arquivo.docx|pptx> <pasta-de-saida-do-material>

Escreve (anexa) em <saida>/texto.md e salva imagens em <saida>/arquivos/img/.
Preserva a ordem do documento, títulos, tabelas e a sequência de slides.
O conteúdo dos arquivos é tratado como dado, nunca executado.
"""
import os
import re
import sys
import zipfile
import posixpath
import xml.etree.ElementTree as ET

MAX_ENTRADAS = 5000
MAX_TOTAL = 250 * 1024 * 1024  # descompactado
MAX_XML = 40 * 1024 * 1024
EXT_IMG = {'.png', '.jpg', '.jpeg', '.gif', '.bmp', '.webp', '.emf', '.wmf', '.tif', '.tiff'}

NS = {
    'w': 'http://schemas.openxmlformats.org/wordprocessingml/2006/main',
    'a': 'http://schemas.openxmlformats.org/drawingml/2006/main',
    'p': 'http://schemas.openxmlformats.org/presentationml/2006/main',
}
W = '{%s}' % NS['w']
A = '{%s}' % NS['a']
P = '{%s}' % NS['p']


def falhar(msg):
    sys.stderr.write(msg + '\n')
    sys.exit(2)


def abrir_seguro(caminho):
    try:
        z = zipfile.ZipFile(caminho)
    except zipfile.BadZipFile:
        falhar('Arquivo não é um ZIP válido (DOCX/PPTX).')
    infos = z.infolist()
    if len(infos) > MAX_ENTRADAS:
        falhar('Arquivo com entradas demais.')
    total = 0
    for i in infos:
        nome = i.filename
        if nome.startswith('/') or '..' in nome.split('/') or ':' in nome:
            falhar('Arquivo com caminho interno suspeito.')
        total += i.file_size
        if total > MAX_TOTAL:
            falhar('Conteúdo descompactado grande demais.')
    return z


def ler_xml(z, nome):
    info = z.getinfo(nome)
    if info.file_size > MAX_XML:
        falhar('XML interno grande demais: ' + nome)
    dados = z.read(nome)
    # bloqueia DTD/entidades (defesa contra expansão de entidades)
    if b'<!DOCTYPE' in dados[:2048] or b'<!ENTITY' in dados:
        falhar('XML com DTD não é aceito.')
    return ET.fromstring(dados)


def limpar_celula(t):
    return t.replace('|', '\\|').replace('\n', ' ').strip()


def tabela_md(linhas):
    if not linhas:
        return ''
    larg = max(len(l) for l in linhas)
    linhas = [l + [''] * (larg - len(l)) for l in linhas]
    out = ['| ' + ' | '.join(limpar_celula(c) for c in linhas[0]) + ' |',
           '|' + '---|' * larg]
    for l in linhas[1:]:
        out.append('| ' + ' | '.join(limpar_celula(c) for c in l) + ' |')
    return '\n'.join(out)


# ---------------- DOCX ----------------
def texto_paragrafo_w(p):
    partes = []
    for el in p.iter():
        if el.tag == W + 't' and el.text:
            partes.append(el.text)
        elif el.tag == W + 'tab':
            partes.append('\t')
        elif el.tag in (W + 'br', W + 'cr'):
            partes.append('\n')
    return ''.join(partes)


def estilo_titulo(p):
    ppr = p.find(W + 'pPr')
    if ppr is None:
        return 0
    st = ppr.find(W + 'pStyle')
    if st is None:
        return 0
    val = st.get(W + 'val', '')
    m = re.search(r'(?:Heading|Ttulo|Titulo|Título)\s*(\d)', val, re.I)
    if m:
        return min(int(m.group(1)), 4)
    if val.lower() in ('title', 'titulo', 'título'):
        return 1
    return 0


def lista_w(p):
    ppr = p.find(W + 'pPr')
    return ppr is not None and ppr.find(W + 'numPr') is not None


def docx(z):
    raiz = ler_xml(z, 'word/document.xml')
    corpo = raiz.find(W + 'body')
    blocos = []
    if corpo is None:
        return blocos
    for el in corpo:
        if el.tag == W + 'p':
            t = texto_paragrafo_w(el).strip()
            if not t:
                continue
            nivel = estilo_titulo(el)
            if nivel:
                blocos.append('#' * (nivel + 1) + ' ' + t)
            elif lista_w(el):
                blocos.append('- ' + t)
            else:
                blocos.append(t)
        elif el.tag == W + 'tbl':
            linhas = []
            for tr in el.iter(W + 'tr'):
                linha = []
                for tc in tr.findall(W + 'tc'):
                    linha.append(' '.join(texto_paragrafo_w(p).strip() for p in tc.iter(W + 'p')).strip())
                linhas.append(linha)
            blocos.append(tabela_md(linhas))
    return blocos


# ---------------- PPTX ----------------
def num_slide(nome):
    m = re.search(r'slide(\d+)\.xml$', nome)
    return int(m.group(1)) if m else 0


def pptx(z):
    nomes = sorted([n for n in z.namelist() if re.match(r'^ppt/slides/slide\d+\.xml$', n)], key=num_slide)
    blocos = []
    for nome in nomes:
        raiz = ler_xml(z, nome)
        blocos.append('## Slide %d' % num_slide(nome))
        for el in raiz.iter():
            if el.tag == P + 'sp':
                for par in el.iter(A + 'p'):
                    t = ''.join(x.text or '' for x in par.iter(A + 't')).strip()
                    if t:
                        blocos.append(t)
            elif el.tag == A + 'tbl':
                linhas = []
                for tr in el.iter(A + 'tr'):
                    linhas.append([' '.join((x.text or '') for x in tc.iter(A + 't')).strip() for tc in tr.findall(A + 'tc')])
                blocos.append(tabela_md(linhas))
        notas = 'ppt/notesSlides/notesSlide%d.xml' % num_slide(nome)
        if notas in z.namelist():
            raiz_n = ler_xml(z, notas)
            t = ' '.join((x.text or '') for x in raiz_n.iter(A + 't')).strip()
            if t and not t.isdigit():
                blocos.append('> Notas: ' + t)
    return blocos


def extrair_imagens(z, prefixo, destino, base):
    os.makedirs(destino, exist_ok=True)
    salvas = []
    for nome in z.namelist():
        if not nome.startswith(prefixo):
            continue
        ext = posixpath.splitext(nome)[1].lower()
        if ext not in EXT_IMG:
            continue
        seguro = re.sub(r'[^A-Za-z0-9._-]', '_', base + '-' + posixpath.basename(nome))
        alvo = os.path.join(destino, seguro)
        if not os.path.abspath(alvo).startswith(os.path.abspath(destino)):
            continue
        with open(alvo, 'wb') as f:
            f.write(z.read(nome))
        salvas.append(seguro)
    return salvas


def main():
    if len(sys.argv) != 3:
        falhar('uso: extrair.py <arquivo> <pasta-do-material>')
    arquivo, saida = sys.argv[1], sys.argv[2]
    ext = os.path.splitext(arquivo)[1].lower()
    z = abrir_seguro(arquivo)
    base = re.sub(r'[^A-Za-z0-9-]', '_', os.path.splitext(os.path.basename(arquivo))[0])[:40]
    if ext == '.docx':
        blocos = docx(z)
        imgs = extrair_imagens(z, 'word/media/', os.path.join(saida, 'arquivos', 'img'), base)
    elif ext == '.pptx':
        blocos = pptx(z)
        imgs = extrair_imagens(z, 'ppt/media/', os.path.join(saida, 'arquivos', 'img'), base)
    else:
        falhar('Formato não suportado: ' + ext)
    titulo = os.path.basename(arquivo)
    md = ['', '# ' + titulo, ''] + [b + '\n' for b in blocos]
    if imgs:
        md.append('Imagens extraídas: ' + ', '.join(imgs))
    with open(os.path.join(saida, 'texto.md'), 'a', encoding='utf-8') as f:
        f.write('\n'.join(md) + '\n')
    sys.stdout.write('ok %d blocos %d imagens\n' % (len(blocos), len(imgs)))


if __name__ == '__main__':
    main()
