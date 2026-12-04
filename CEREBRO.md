# Cérebro — plataforma de espanhol da Josiane

Projeto pessoal (não é cliente da Cinética). Especificação: `docs/especificacao/*.pdf`.
Desenho: `docs/superpowers/specs/2026-12-03-plataforma-espanhol-design.md`.

## Agora (2026-12-04)

- Construção completa entregue: servidor, interface (11 páginas), FSRS, curso B2–C2
  (221 aulas), 3 aulas iniciais, 400 cartões B2, fila com Claude, materiais, post-its,
  plano, evolução, testes (`npm test`).
- Geração real conferida em 2026-12-04: aula b2-m01-a04 gerada pelo Claude em ~5 min,
  validada e gravada (custo de tabela US$ 0,39). `npm test`: 49 de 49.
- Próximo passo: a Josiane instalar o Tailscale (PC + iPhone) e criar `config.local.json`
  com o host `*.ts.net` exato (ver `docs/guia-de-utilizacao.md`).

## Decisões

- Windows direto, sem WSL (decisão da Josiane, 2026-12-03).
- JSON em `dados/` + `ts-fsrs` 6.0.1 via npm com versão exata (abordagem A, decidida com ela).
- O Claude não escreve arquivos: só lê e devolve JSON; o servidor valida e grava
  (desvio consciente da seção 19 da especificação; mais seguro).
- Ordem das etapas: fundação → vocabulário → curso (vocabulário é prioridade máxima).
- Fila automática com teto diário (padrão 3) e pausa, porque cada geração usa a cota do plano.

## Armadilhas

- `ts-fsrs` 6 depende de `@open-spaced-repetition/srs-kit`; o bundle UMD não expõe a API
  completa — use o pacote via npm.
- No Windows, `spawn('claude')` falha (é `.cmd`): chame o `claude.exe` em
  `%APPDATA%\npm\node_modules\@anthropic-ai\claude-code\bin\` e mande o pedido pelo stdin.
- `python -I` ignora o site-packages do usuário, onde estão o `yt-dlp` e o Pillow: com
  `-I` a busca de vídeos falhava em silêncio. O servidor usa `python -E -X utf8 -m yt_dlp`
  com `cwd` numa pasta vazia própria (`-X utf8` porque o console do Windows estraga os
  acentos dos títulos). `scripts/extrair.py` usa `-I` (só biblioteca padrão).
- Em handlers async do navegador, `e.currentTarget` vira `null` depois de `await`:
  guarde o botão antes (`const b = e.currentTarget`).
- Grade CSS com conteúdo rolável estoura a largura no celular: `.pagina` usa
  `grid-template-columns: minmax(0, 1fr)`.
- Cancelamento da fila: conferir `signal.aborted` antes de chamar o executor (corrida).
- Limite de sessão do plano Claude aparece como erro da tarefa ("session limit"); a fila
  registra e tenta de novo — não é defeito.

## Mapa

`app/servicos/` regras · `app/rotas/api.mjs` API · `app/public/js/paginas/` telas ·
`app/esquemas.md` contrato com o Claude · `tests/` testes · `scripts/extrair.py` DOCX/PPTX.

## Pendências

- Tailscale/iPhone (depende do login dela).
- Revisão humana do espanhol das aulas e cartões gerados (feita por agentes e conferida
  por script; sem revisão de nativo).
- Skill `~/.claude/skills/espanhol` criada sem passar pela `revisao-de-skill`.
