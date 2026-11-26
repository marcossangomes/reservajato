# Testes (Vitest)

Dona: qa. Tudo que é código aqui fica em inglês; esta documentação fica em português.

| Pasta | O que testa | Precisa de banco? |
|---|---|---|
| `tests/scheduling/` | Função pura `getAvailableSlots` (US03, US05, US06.4 a–f) | Não |
| `tests/api/` | Route handlers da API pública e do dono (US01, US02.4/5, US03.5/6, US06, US07, US08) | Sim, `lavajato_test` |
| `tests/helpers/` | Fuso (`localToUtc`, `toLocalTime`…) e fixtures do cenário P8 | — |

## Banco de testes `lavajato_test`

Os testes de API usam um banco **separado** no mesmo Postgres do desenvolvimento
(usuário `lavajato`, senha `dev`). Eles apagam todas as tabelas antes de cada teste
(`TRUNCATE`), por isso o helper se recusa a rodar se `DATABASE_URL` não apontar
exatamente para o banco `lavajato_test`.

```bash
export TEST_DATABASE_URL="postgresql://lavajato:dev@localhost:5432/lavajato_test"

# 1. Criar (se não existir) e aplicar as migrações. APAGA os dados do lavajato_test.
DATABASE_URL="$TEST_DATABASE_URL" npx prisma migrate reset --force --skip-seed
```

- O `migrate reset` cria o banco se ele não existir (o usuário `lavajato` precisa de `CREATEDB`).
- Rode de novo sempre que entrar uma migração nova em `prisma/migrations/`.
- O Prisma bloqueia o `migrate reset` quando quem chama é um agente de IA. Nesse caso, uma
  pessoa precisa rodar o comando ou dar consentimento explícito. Num banco recém-criado e vazio,
  o equivalente sem apagar nada é `DATABASE_URL="$TEST_DATABASE_URL" npx prisma migrate deploy`.
- **Nunca** use a URL do banco de desenvolvimento (`.env`) nesses comandos.

## Como rodar

```bash
npm test                                                  # unidade; API é PULADA sem o banco de testes
DATABASE_URL="$TEST_DATABASE_URL" npm test                # unidade + API
DATABASE_URL="$TEST_DATABASE_URL" npx vitest run tests/api  # só API
```

Sem `DATABASE_URL` apontando para `lavajato_test`, a suíte de API aparece como *skipped*
e um aviso é impresso. **Execução pulada não vale como aprovação da qa.**

## Como os testes de API funcionam

- Os handlers (`export async function GET/POST/PATCH/DELETE`) de `src/app/api/**/route.ts`
  são importados e chamados direto, com `Request` montada à mão. Não sobe servidor.
- A sessão do dono vai no header `Cookie` da `Request` (é o que `requireOwner(request)` lê).
  Só as páginas usam `cookies()` de `next/headers`; as rotas de API não.
- O "agora" é congelado com `vi.useFakeTimers({ toFake: ["Date"] })`. Só o `Date` é falso, os
  timers continuam reais, e o Prisma segue funcionando. O padrão é terça, 01/12/2026, 09:00 em
  São Paulo.
- O cenário P8 (seg–sáb 08:00–18:00, almoço 12:00–13:00, Box 1 e Box 2, lavagem simples de 40 min
  e polimento de 180 min) é criado via Prisma em `tests/api/helpers/p8CarWash.ts`.
- Todas as suítes (`*.suite.ts`) são importadas por um único arquivo, `tests/api/integration.test.ts`,
  para nunca rodarem em paralelo sobre o mesmo banco. Suíte nova entra nesse arquivo.
- A garantia de não sobreposição é conferida direto no Postgres
  (`countOverlappingActiveBookings`, com `tstzrange [)`), além do status HTTP.
