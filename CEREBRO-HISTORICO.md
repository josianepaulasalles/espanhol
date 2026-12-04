# Histórico — plataforma de espanhol

## 2026-12-04 — revisão em duplo (Opus alto)
Duplo: A (revisão livre) e B (lente de modos de falha) revisaram o commit inicial.
Em comum: revisão contada em dobro, erro duplicado no banco, duplicata por acento, backup só
ao iniciar, correção presa sem cota, fila travável, "consolidado" fácil.
Só A: correção de Escrever/Discutir sempre falhava (exercício em `extras`); erros do
material atribuídos a ela; botão Ouvir entregava a resposta.
Só B: `revisoes.json` regravado inteiro (1,25 s por nota com 40 mil revisões); `claude.exe`
órfão; `.bak` sobrescrito por arquivo corrompido; título de vídeo com "|"; corrida no meta
do material.
Ficou a mistura: todos os 18 corrigidos, com teste em `tests/correcoes.test.mjs`.

## 2026-12-04 — skill espanhol
`revisao-de-skill`: entrou com o ajuste da descrição ("Use quando…").
