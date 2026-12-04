# Arquitetura

## Visão geral

- **Servidor**: Node.js 24, módulos nativos (`http`, `fs`, `child_process`), escuta só em
  `127.0.0.1:47821`. Sem framework e sem etapa de build. Entrada: `app/servidor.mjs`.
- **Interface**: HTML + CSS + módulos ES em `app/public/`, roteamento por hash (`#/curso`,
  `#/aula/<slug>`…), carregamento sob demanda de cada página.
- **Dados**: arquivos JSON em `dados/`, gravados por `app/util/armazenamento.mjs`.
- **Claude Code**: chamado pela fila (`app/servicos/fila.mjs` + `tarefas.mjs`) para gerar
  aulas, corrigir respostas abertas, criar reforços, explicar, analisar materiais, montar
  avaliações e criar vocabulário.

## Decisões (ver também o documento de desenho)

| Decisão | Por quê |
|---|---|
| Windows direto, sem WSL | Node, Python e Claude Code já estão no Windows; WSL 1 com Ubuntu 20.04 exigiria reinstalar tudo e repassar porta. Escolha da Josiane. |
| JSON em `dados/` em vez de SQLite | Formato legível, exportável e alinhado à especificação. |
| **O Claude não escreve arquivos** (desvio consciente da especificação) | A especificação sugeria `Edit(//.../dados/**)`. Em vez disso o Claude roda só com `Read, Glob, Grep`, devolve **um bloco JSON** e o servidor valida e grava. É o menor privilégio possível: nada inválido chega a `dados/`, e não depende da sintaxe de caminho do `Edit` no Windows. |
| `ts-fsrs` 6.0.1 por `npm` com versão exata e `package-lock.json` | A 6.x depende de `@open-spaced-repetition/srs-kit` 1.0.1; a versão UMD não exporta a API completa. |
| Fonte Inter servida localmente | Não chama o Google Fonts (privacidade; funciona sem internet). Licença OFL em `app/public/fontes/`. |

## FSRS

- Biblioteca: `ts-fsrs` **6.0.1** (MIT, github.com/open-spaced-repetition/ts-fsrs), conferida
  no npm em 2026-12-04. Os parâmetros padrão têm 21 pesos (FSRS-6); conferido em teste.
- Configuração: `request_retention` = retenção-alvo do perfil (padrão 0,90), `enable_fuzz`
  ligado, `enable_short_term` ligado, passos de aprendizagem 1 min e 10 min, reaprendizagem
  10 min, intervalo máximo 36 500 dias.
- Notas: Não lembrei = Again (1), Difícil = Hard (2), Lembrei = Good (3), Fácil = Easy (4).
- Só o servidor agenda (`app/servicos/cartoes.mjs`). Cada revisão é registrada em
  `revisoes.json` com o estado antes e depois, e é **idempotente** pelo `idRevisao`.
- Sessão do dia: entram os cartões de aprendizagem/reaprendizagem que vencem até a virada
  do dia de estudo (04:00 no fuso do perfil), as revisões que vencem até lá (ordenadas pelo
  **risco de esquecimento**: menor recuperação primeiro, com erros recentes subindo) e as
  palavras novas até o limite diário. O limite cai pela metade com mais de 60 pendentes e
  vai a zero com mais de 120, para não acumular.
- Na mesma sessão, um cartão que volta a vencer em até 20 minutos (erro, ou passo curto de
  aprendizagem) reaparece, no máximo 3 vezes, para não repetir sem fim.
- "Palavras que preciso reforçar": pontuação por erros nas últimas duas semanas, lapsos,
  recuperação estimada baixa, dificuldade alta, falso cognato com erro e reaprendizagem.
- "Dominada": em revisão, estabilidade ≥ 21 dias, ≥ 4 repetições e as 3 últimas notas boas.
  Um acerto isolado nunca conta como domínio.

## Persistência

- Escrita atômica: grava `arquivo.<pid>.<tempo>.tmp`, faz `fsync`, copia o anterior para
  `.bak`, renomeia (com novas tentativas para o bloqueio temporário do Windows).
- Escritas no mesmo arquivo passam por uma fila em memória (sem corrida entre requisições).
- Validação antes de gravar (cartões, aulas e respostas do Claude).
- Arquivo corrompido: a leitura usa o `.bak`. `.tmp` órfãos são removidos ao iniciar.
- Backup automático uma vez por dia em `backups/` (mantém os 20 últimos automáticos);
  backup manual e exportação no Perfil; restauração confirmada, com backup antes.

## Fila de geração

- Uma tarefa por vez. Prioridade: pedidos manuais antes dos automáticos; "Passar para
  frente" coloca no topo.
- Estados: pendente, executando, concluída, falhou, cancelada, aguardando tentativa.
  Até 2 tentativas, com 60 s de espera. Tempo-limite de 15 min por geração.
- Ao reiniciar: a tarefa que estava executando volta como "aguardando tentativa" (ou é dada
  como concluída se a aula já foi gravada). Nada é duplicado (chave por aula/tentativa).
- Automático: mantém as 3 próximas aulas prontas, com **limite diário de gerações
  automáticas** (padrão 3, ajustável) e botão para pausar.
- A interface consulta `/api/tarefa` a cada 3 s e compara o **id** da tarefa atual (não só o
  estado), para perceber quando uma tarefa termina e outra começa. Telas com edição em
  andamento (respostas, revisão, post-its, perfil) não são redesenhadas.

## Execução do Claude Code

```
claude.exe -p --output-format json --tools Read,Glob,Grep
  --allowedTools Read Glob Grep
  --disallowedTools Bash Edit Write WebFetch WebSearch NotebookEdit
  --restricted --strict-mcp-config --no-session-persistence
```

- `spawn` com argumentos separados, sem shell; o pedido vai pelo **stdin**.
- `cwd` = raiz do projeto; `ENABLE_CLAUDEAI_MCP_SERVERS=false`.
- Todo pedido começa mandando ler `app/esquemas.md`. Conteúdo de arquivos, respostas e
  materiais vai entre `<dados>…</dados>` e é tratado como dado, nunca instrução.
- Vídeos: o servidor busca candidatos reais com `yt-dlp` antes de chamar o Claude; o Claude
  só pode escolher entre eles, e os metadados gravados vêm do `yt-dlp`, não do Claude.

## Segurança

- Host em lista explícita (`127.0.0.1:47821`, `localhost:47821` e o que estiver em
  `config.local.json` → `hostsPermitidos`). Nunca um curinga `*.ts.net`.
- Origin conferida; requisições que mudam dados sem Origin exigem o cabeçalho `X-Espanhol`
  (só a interface envia) e `Sec-Fetch-Site` same-origin.
- IDs por expressão regular; caminhos resolvidos e conferidos dentro de `dados/`.
- Upload: extensão + assinatura real do arquivo, 40 MB por arquivo, 120 MB por material.
- Extração de ZIP: limite de entradas e de tamanho, recusa caminho interno suspeito e XML
  com DTD.
- HTML de post-it sanitizado no servidor (lista branca de tags, sem atributos).
- CSP restrita (só scripts próprios; iframe só `youtube-nocookie.com`), `nosniff`,
  `X-Frame-Options: DENY`.

## Testes

`npm test` roda `tests/*.test.mjs`: FSRS e revisão diária, fuso horário, persistência e
reinício, exercícios e banco de erros, fila, segurança HTTP e extração de DOCX/PPTX.
