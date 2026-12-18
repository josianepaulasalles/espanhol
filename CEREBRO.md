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
- Histórico de revisões em `dados/revisoes/AAAA-MM.jsonl` (só acréscimo); idempotência da
  revisão guardada no próprio cartão (`stats.idsRecentes`) + `repsAntes` contra dois aparelhos
  (2026-12-04, duplo de revisão).
- Resposta digitada no flashcard dá a nota sozinha (certo = Lembrei, acento = Difícil,
  errado = Não lembrei) e mostra só "Continuar"; reconhecimento e áudio não têm campo de
  digitação (autoavaliação com 4 botões). Pedido da Josiane, 2026-12-04.
- Cota do plano esgotada é erro do tipo `cota`: a fila pausa 30 min sem gastar tentativa.
- Aula abre curta: "Em 1 minuto" (regra + 2 exemplos + 1 erro) e explicação uma seção por
  vez. Cada aula tem vídeo de explicação + vídeo de "vida real" com nativos (`tipo`).
  Fila mantém 6 aulas prontas à frente; limite padrão 6/dia. Pedidos da Josiane, 2026-12-10.

- Versão online no Vercel (pedido da Flavia, 2026-12-17): projeto `espanhol-josi` na conta
  da Flavia, dados no Neon `espanhol-banco` (gru1, grátis), senha na entrada. Com `bancoUrl`
  no `config.local.json`, o PC usa o mesmo banco; arquivos originais dos materiais e o
  `texto.md` continuam só no disco do PC. No Vercel não há Claude: o pedido fica na fila e
  o PC faz quando estiver ligado (a fila parada confere o banco a cada 5 min, para o Neon
  poder dormir). Senha e segredo só nas variáveis do Vercel (`ESPANHOL_SENHA`,
  `ESPANHOL_SEGREDO`), nunca no repositório, que é público.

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
- Editar código por script (node -e / sed / heredoc com template literal) come as barras
  invertidas de expressões regulares (`\d` virou `d` duas vezes). Para regex, use a
  ferramenta de edição direta e confira com um teste.
- O WMI desta máquina está com defeito ("Classe inválida"): `tasklist`, `taskkill` e
  `Get-CimInstance` falham. `Parar-Espanhol.ps1` cai para `Stop-Process` e confere a porta;
  a limpeza de `claude.exe` órfão (usa `tasklist`) não age aqui.

## Mapa

`app/servicos/` regras · `app/rotas/api.mjs` API · `app/public/js/paginas/` telas ·
`app/esquemas.md` contrato com o Claude · `tests/` testes · `scripts/extrair.py` DOCX/PPTX.
Repositório: github.com/josianepaulasalles/espanhol (conta pessoal, **público**, ramo `master`; `dados/`, `backups/` e `logs/` ficam fora). Push usa `gh auth git-credential` configurado só neste repo, porque o Git do Windows guarda a credencial da conta de trabalho.

## Pendências

- Tailscale/iPhone (depende do login dela).
- Revisão humana do espanhol das aulas e cartões gerados (feita por agentes e conferida
  por script; sem revisão de nativo).
- `tentativas.json` ainda é regravado inteiro a cada resposta (cresce devagar; revisar se
  ficar lento).
