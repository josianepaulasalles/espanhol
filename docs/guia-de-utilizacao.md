# Guia de utilização

## Todo dia (10 a 15 minutos, mesmo sem aula)

1. Abra **Iniciar-Espanhol.vbs** (ou o atalho na área de trabalho).
2. O Início mostra o próximo passo. Quando há cartões previstos, o vocabulário vem primeiro:
   **Começar revisão**.
3. Em cada cartão, tente lembrar (ou digite a resposta). Depois de **Mostrar resposta**
   (barra de espaço), escolha: **Não lembrei** (1), **Difícil** (2), **Lembrei** (3) ou
   **Fácil** (4). Se você digitou, a nota sugerida aparece destacada; você confirma ou troca.
4. Os cartões que você não lembrou voltam na mesma sessão e em intervalos curtos.

## Nos dias de estudo

- Siga o **Meu plano**: vocabulário, um reforço do que você mais erra, a aula nova e uma
  atividade da habilidade menos trabalhada na semana (leitura, escuta, escrita ou conversa).
- Na aula, use a barra **Entender · Ler · Ver em cena · Praticar · Guardar**.
- No texto da aula, **selecione uma palavra** para criar um cartão com ela.
- Em **Praticar**, responda e toque em **Verificar** (ou Ctrl+Enter). As respostas abertas
  vão para o Claude; a correção aparece sozinha.
- **Ver minha análise** mostra o que está dominado, parcial e frágil, com os botões Praticar
  mais, Mais fácil, Mais difícil, Explicar de outra forma, Revisar erros, Adicionar à
  revisão e Salvar post-it. A aula é concluída com 70% ou mais.
- Já domina o assunto? **Já sei isso, pular** marca a aula como pulada (não como feita).

## Quando algo estiver difícil

- **Revisar → Banco de erros**: cada assunto com suas ocorrências e o estado (novo,
  recorrente, em reforço, melhorando, consolidado).
- **Vocabulário → Difíceis**: as palavras que você mais erra, com o porquê, e o botão para
  praticar com exercícios novos.
- **Revisar → Revisão cumulativa**: exercícios já feitos, misturados, priorizando os erros
  (não usa o Claude).

## Materiais do professor (opcional)

Materiais → arraste os arquivos da aula (PDF, DOCX, PPTX, imagens, MP3, M4A, texto) →
informe a data, se quiser → **Analisar com o Claude**. Saem resumo, assuntos, o que ficou
confuso, post-it, cartões e exercícios novos no estilo do professor. Com a data informada,
o curso mostra "Seu professor trabalhou este assunto em…".

## No iPhone

O iPhone acessa o servidor do seu PC por uma rede privada (Tailscale). Precisa do PC
ligado, do servidor rodando e de internet. Não há modo offline.

Configuração (uma vez):

1. No PC, instale o Tailscale (tailscale.com/download) e entre com a sua conta.
2. No iPhone, instale o app Tailscale e entre com a **mesma** conta.
3. No PC, abra o PowerShell e rode:
   ```powershell
   tailscale serve --bg 47821
   tailscale serve status
   ```
   O `status` mostra um endereço `https://<nome-do-pc>.<sua-rede>.ts.net`. Não use
   `tailscale funnel`: ele abriria a plataforma para a internet.
4. Crie o arquivo `C:\Users\Josiane\Criarelaa\espanhol\config.local.json` com o nome exato:
   ```json
   { "hostsPermitidos": ["<nome-do-pc>.<sua-rede>.ts.net"] }
   ```
   e reinicie o servidor (Parar-Espanhol.ps1, depois Iniciar-Espanhol.vbs).
5. No iPhone, abra o endereço no Safari → Compartilhar → **Adicionar à Tela de Início**.
6. No painel do Tailscale (login.tailscale.com), deixe só os seus aparelhos na rede.

## Preferências (Perfil)

Meta de XP, dias e tempo, máximo de palavras novas por dia, retenção-alvo do FSRS,
lembrete, sons, voz de leitura, idioma das correções, preparação automática e o limite
diário de gerações automáticas. Ali também ficam **Exportar meus dados**, **Fazer backup
agora** e **Restaurar backup**.

## Se algo der errado

- A página diz "Sem conexão com o servidor": abra de novo o Iniciar-Espanhol.vbs.
- Uma aula ficou "Na fila" muito tempo: veja Curso → Preparação de conteúdo (falhas
  aparecem ali com o motivo). As revisões e as aulas prontas continuam funcionando.
- Registro do servidor: `logs\servidor.log`.
