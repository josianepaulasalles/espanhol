# Plataforma pessoal de espanhol B2–C2 — desenho

Data: 2026-12-03. Especificação de origem (fonte completa de requisitos):
`docs/especificacao/prompt_completo_espanhol_B2_C2.pdf` (27 seções). Este documento
registra as decisões tomadas na conversa e o que muda em relação à especificação; o que
não estiver aqui segue a especificação.

## 1. Intenção

Uma plataforma de estudo só da Josiane (português do Brasil, espanhol a partir do B2,
meta C2), usada no PC e no iPhone. Curso independente do professor: aulas, leitura,
áudio, escrita, conversação, exercícios, post-its e avaliações. O centro, não
negociável: **revisão diária de vocabulário com FSRS** e **adaptação aos erros reais**
(banco de erros que alimenta plano, cartões e exercícios novos). O Claude Code gera
conteúdo e corrige o que é aberto; todo o resto funciona sem ele.

## 2. Objetivos, não objetivos e antiobjetivos

Objetivos: ver seções 3 a 21 da especificação. Prioridade: vocabulário diário e
adaptação aos erros.

Não objetivos: teste diagnóstico ou de nível; cursos A1–B1; módulos ou avaliação de
pronúncia; uso por várias pessoas; modo offline (o iPhone depende do PC ligado);
certificação oficial.

Antiobjetivos (falha mesmo que funcione):
- dado inventado em produção: XP, tentativas, métricas, vídeos, IDs, timestamps,
  referências ou transcrições;
- perder progresso de cartão, rascunho ou histórico numa falha;
- botão que não faz nada;
- tom infantil ou mecânica de culpa por falta;
- visual genérico de IA (ver seção 15 da especificação).

## 3. Restrições (conferidas em 2026-12-03)

- Windows 10 com Node 24.19.0, Python 3.13.15 e Claude Code 2.1.266 instalados.
- WSL: Ubuntu 20.04 em WSL 1, desligado, sem uso no projeto.
- `yt-dlp` não instalado. Instalar depende do OK da Josiane.
- Sem etapa de build. Servidor só em 127.0.0.1.
- Cada `claude -p` consome a cota do plano Claude da Josiane e envia conteúdo à
  Anthropic. A fila automática precisa de limite visível (seção 6).
- A pasta `c:\Users\Josiane\Criarelaa` é um espaço de trabalho geral, com dados de
  outras sessões. O projeto fica em `c:\Users\Josiane\Criarelaa\espanhol` (decisão minha).

## 4. Abordagens consideradas

| | Abordagem | Troca | Decisão |
|---|---|---|---|
| A | Arquivos JSON em `dados/` + `ts-fsrs` oficial com cópia fixa no projeto | O Claude Code escreve direto nos arquivos; a gravação atômica (tmp, validar, renomear, fila de escrita) fica por nossa conta | **Escolhida** |
| B | SQLite embutido no Node 24 + `ts-fsrs` | Gravação mais robusta, mas o Claude Code não escreve direto: exige etapa de importação; foge da especificação | Descartada |
| C | FSRS escrito do zero | Sem dependência, mas arrisca divergir do FSRS real; a especificação pede algoritmo confiável | Descartada |
| — | Framework com build (React/Vite) | Proibido pela especificação | Descartada |

## 5. Decisões já fechadas

1. **Windows direto, sem WSL** (decisão da Josiane). Substitui na especificação:
   - Seção 21: o atalho `.vbs` inicia `node app/servidor.mjs` no Windows sem janela,
     confere se já há instância (teste da porta / arquivo de PID) e abre o navegador.
     O Tailscale roda no Windows (`tailscale serve --bg <porta>`), sem repasse de
     porta WSL→Windows.
   - Seção 19: caminhos de permissão do `claude -p` no formato do Windows. A sintaxe de
     `Edit(...)` com caminho absoluto deve ser **testada na versão 2.1.266** antes de
     depender dela. O `Bash(~/.local/bin/yt-dlp:*)` vira o caminho real do `yt-dlp` no
     Windows.
   - Seção 11: `scripts/extrair.py` roda com o Python do Windows.
2. **Abordagem A** (escolhida pela Josiane): JSON em `dados/` com os arquivos da seção 18;
   `ts-fsrs` **6.0.1** (MIT, open-spaced-repetition; conferido no npm em 2026-12-03),
   copiado para dentro do projeto com versão e origem registradas em
   `docs/arquitetura.md`. O agendamento FSRS roda **no servidor**: uma fonte única de
   verdade para o estado dos cartões.

## 6. Decisões minhas (a Josiane pode corrigir)

- **Ordem de construção** (troca as etapas 2 e 3 da seção 24, porque o vocabulário é a
  prioridade máxima e não depende do curso):
  1. Fundação: servidor, persistência atômica, design system, navegação, configuração
     inicial, perfil, plano inicial B2.
  2. Vocabulário: FSRS, banco inicial B2, revisão diária, biblioteca, palavras difíceis,
     testes de agendamento.
  3. Curso: `curso.json` completo B2–C2, página do curso, 8 modelos, fila, primeiras aulas.
  4. Exercícios, correções, banco de erros, reforços.
  5. Revisão cumulativa, post-its, busca, impressão, evolução.
  6. Materiais do professor.
  7. XP, sons, confete, atalho Windows, Tailscale/iPhone.
  8. Testes integrados, acessibilidade, segurança, referências e documentação.
  Cada etapa tem o próprio plano e só é dada como pronta depois de testada no navegador
  (desktop 1440 e 390 px, console, persistência após reinício).
- **Conteúdo inicial escrito na construção**: o banco inicial de vocabulário B2 e as
  primeiras aulas são escritos e revisados durante a construção, como arquivos
  validados pelos schemas. Não dependem de a fila funcionar.
- **Fila automática com teto**: manter três aulas prontas, como pede a especificação,
  com um limite diário de gerações automáticas ajustável no perfil e um botão para
  pausar. Pedidos manuais não entram no limite.
- **Lembrete diário**: o iPhone sem app nativo não recebe notificação confiável.
  Entra o aviso interno (o Início mostra a revisão do dia). Notificação do navegador só
  no desktop e só se o navegador permitir.
- **Vídeos**: só entram vídeos conferidos com `yt-dlp` (se instalado) ou à mão, com
  ID, canal e data de verificação. Sem vídeo conferido, a seção "Ver em cena" mostra
  estado vazio com ação de buscar, e a aula não fica bloqueada.
- **Cérebro do projeto**: o projeto nasce com `CEREBRO.md` e `CEREBRO-HISTORICO.md`
  (padrão da equipe), e o repositório git é criado na etapa 1.

## 7. Fica para quem constrói

Schemas exatos, nomes de rotas e componentes, a porta (alta e fixa), a paleta dentro dos
tokens da seção 15, o mapeamento FSRS das quatro notas (Não lembrei = Again,
Difícil = Hard, Lembrei = Good, Fácil = Easy), os parâmetros padrão do `ts-fsrs`, o
retention alvo (padrão 0,9), a estrutura de testes (`node --test`) e a pesquisa das
referências oficiais (CEFR, PCIC, DELE, SIELE) com URL e data.
