# Español — plataforma pessoal de estudos (B2 → C2)

Curso independente de espanhol para a Josiane, do B2 ao C2, com revisão diária de
vocabulário por FSRS, exercícios corrigidos, banco de erros que alimenta o plano,
post-its, materiais do professor (opcional) e preparação de aulas pelo Claude Code.

- Especificação de origem: [docs/especificacao/prompt_completo_espanhol_B2_C2.pdf](docs/especificacao/prompt_completo_espanhol_B2_C2.pdf)
- Desenho e decisões: [docs/superpowers/specs/2026-12-03-plataforma-espanhol-design.md](docs/superpowers/specs/2026-12-03-plataforma-espanhol-design.md)
- Arquitetura técnica: [docs/arquitetura.md](docs/arquitetura.md)
- Como usar no dia a dia: [docs/guia-de-utilizacao.md](docs/guia-de-utilizacao.md)
- Referências pedagógicas (com URL e data): [docs/referencias-pedagogicas.md](docs/referencias-pedagogicas.md)
- Formatos de dados e regras para o Claude: [app/esquemas.md](app/esquemas.md)

## Começar

Requisitos (conferidos em 2026-12-04): Windows 10, Node.js 24, Python 3.13, Claude Code
(instalado pelo npm). `yt-dlp` é opcional (só para buscar vídeos novos).

```powershell
cd C:\Users\Josiane\Criarelaa\espanhol
npm ci            # instala só a dependência fixa: ts-fsrs 6.0.1
npm test          # testes automatizados
```

Para abrir: dê dois cliques em **Iniciar-Espanhol.vbs**. Ele sobe o servidor sem janela
(se ainda não estiver rodando) e abre `http://127.0.0.1:47821/`. Para parar:
`pwsh -File Parar-Espanhol.ps1`. O registro do servidor fica em `logs/servidor.log`.

Atalho na área de trabalho: clique com o botão direito em `Iniciar-Espanhol.vbs` →
Enviar para → Área de trabalho (criar atalho).

## Pastas

```
app/servidor.mjs        servidor HTTP (Node puro, só 127.0.0.1)
app/rotas/              API JSON
app/servicos/           regras: cartões/FSRS, curso, exercícios, erros, fila, Claude…
app/util/               persistência atômica, segurança, datas, texto
app/public/             interface (HTML, CSS, módulos ES, sem build)
app/curso.json          catálogo completo B2–C2 (221 aulas, 33 módulos)
app/aulas-iniciais/     três primeiras aulas, escritas e conferidas na construção
app/dados-iniciais/     banco inicial de vocabulário B2 (400 cartões)
scripts/extrair.py      extração de DOCX/PPTX (só biblioteca padrão)
dados/                  seus dados (não vão para o git)
backups/                backup automático diário (não vai para o git)
tests/                  testes (node --test)
```

## Privacidade

Tudo fica no seu PC. Quando o Claude prepara uma aula, corrige uma resposta aberta ou
analisa um material, o conteúdo necessário para isso é enviado ao serviço de IA da
Anthropic e usa a cota do seu plano. Revisões, exercícios objetivos, post-its, plano e
evolução funcionam sem o Claude.
