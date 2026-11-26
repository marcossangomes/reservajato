# Como iniciar o time

## 1. Pré-requisitos
- Claude Code instalado (`claude --version`).
- Node 20+ e PostgreSQL (local ou Docker: `docker run -d -p 5432:5432 -e POSTGRES_PASSWORD=dev postgres:16`).
- `git init` nesta pasta (para poder desfazer o que os agentes fizerem).

## 2. Abrir a sessão
Na pasta do projeto, rode `claude` (modo interativo; o time não funciona com `claude -p`).
O `.claude/settings.json` já liga a flag `CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS`.
Se mudar o settings.json, feche e abra o Claude Code de novo.

## 3. Colar este prompt

```
Crie um time de agentes para construir o MVP do Lavajato.app descrito no CLAUDE.md.
Use as definições de .claude/agents/: produto, backend, frontend e qa.

Ordem de trabalho:
1. produto escreve docs/user-stories.md (máx. 8 histórias) e docs/backlog.md. Os outros
   esperam essa etapa.
2. Eu reviso as histórias antes de começar o código.
3. backend cria o projeto Next.js + Prisma, o schema e a função getAvailableSlots, e escreve
   docs/api.md. Ao mesmo tempo, qa escreve os testes da função getAvailableSlots a partir
   das histórias e da lista de bugs de agenda dela.
4. frontend começa a página pública quando docs/api.md existir.
5. qa testa cada entrega; nada é dado como pronto sem aprovação da qa.

Regras: cada agente só edita as pastas dele (tabela no CLAUDE.md). Todo código em inglês
(classes, funções, variáveis, comentários, banco, testes, commits), seguindo o glossário
do CLAUDE.md; só os textos da interface ficam em português. Use a lista de tarefas
compartilhada e me peça aprovação antes de instalar dependências novas além de Next.js,
Prisma, zod, Vitest e Playwright.
```

## 4. Durante a sessão
- `↑` / `↓` + Enter: ver um colega e falar com ele direto.
- `Ctrl+T`: lista de tarefas compartilhada.
- Peça ao líder um resumo a qualquer momento: "status do time".

## Cuidados
- Consome bem mais do plano: cada colega é uma instância completa do Claude. Só a qa usa Opus.
- Os colegas herdam as permissões do líder. Não rode com o modo de pular confirmações.
- `/resume` e `/rewind` não restauram os colegas. Se fechar a sessão, peça ao líder para
  recriar o time (os arquivos e a lista em `docs/` continuam lá).
- Alternativa mais barata: remova a flag do settings.json e use os mesmos 4 agentes como
  subagentes comuns ("use o agente backend para..."). Perde a conversa direta entre eles,
  mas gasta bem menos.
