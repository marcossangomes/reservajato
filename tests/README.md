# Testes (Vitest)

Dona: qa. Tudo que é código aqui fica em inglês; esta documentação fica em português.

| Pasta | O que testa | Precisa de banco? |
|---|---|---|
| `tests/scheduling/` | Função pura `getAvailableSlots` (US03, US05, US06.4 a–f) | Não |
| `tests/api/` | Route handlers da API pública e do dono (US01, US02.4/5, US03.5/6, US06, US07, US08) | Sim, `reservajato_test` |
| `e2e/` | Fluxo no celular (360x740) com `next build && next start` na porta 3100, build em `.next-qa` (nunca `.next`) e `BOOKING_TOKEN_SECRET` de teste | Sim, `reservajato_test` |
| `tests/helpers/` | Fuso (`localToUtc`, `toLocalTime`…) e fixtures do cenário P8 | — |

## Banco de testes `reservajato_test`

Os testes de API e o E2E usam um banco **separado** no mesmo Postgres do desenvolvimento
(usuário `reservajato`, senha `dev`). Eles apagam os dados antes de cada teste, por isso o helper
se recusa a rodar se `DATABASE_URL` não apontar exatamente para o banco `reservajato_test`.

```bash
export TEST_DATABASE_URL="postgresql://reservajato:dev@localhost:5432/reservajato_test?schema=public"

# Banco novo ou vazio: cria as tabelas sem apagar nada.
DATABASE_URL="$TEST_DATABASE_URL" npx prisma migrate deploy

# Migração nova em prisma/migrations/: o mesmo comando aplica só as pendentes.
DATABASE_URL="$TEST_DATABASE_URL" npx prisma migrate deploy

# Conferir:
DATABASE_URL="$TEST_DATABASE_URL" npx prisma migrate status
```

- Se o banco ainda não existir: `docker exec reservajato-db createdb -U reservajato reservajato_test`
  (ou deixe o Prisma criar; o usuário `reservajato` precisa de `CREATEDB`).
- `prisma migrate reset` **apaga tudo** e o Prisma bloqueia esse comando quando quem chama é um
  agente de IA. Só uma pessoa roda, e só se o banco de testes ficar inconsistente.
- **Nunca** use a URL do banco de desenvolvimento (`.env`) nesses comandos.
- A limpeza entre testes (`resetDatabase` em `tests/api/helpers/testDatabase.ts`) faz `DELETE`
  tabela por tabela, dos filhos para os pais (`notification` → `booking` → `session` → `customer` → `time_off` →
  `business_hours` → `service` → `bay` → `owner` → `car_wash`, mais `rate_limit_hit` e `app_secret`),
  numa transação. Não usa `TRUNCATE`:
  ele regrava e faz fsync de cada tabela e levava segundos por teste no volume Docker/WSL.
  Se aparecer uma tabela nova no schema, o helper falha avisando que precisa entrar na lista.
- Testes de integração e E2E **nunca** rodam ao mesmo tempo: os dois usam o `reservajato_test`.

## Como rodar

```bash
npm test                                                  # unidade; API é PULADA sem o banco de testes
DATABASE_URL="$TEST_DATABASE_URL" npm test                # unidade + API
DATABASE_URL="$TEST_DATABASE_URL" npx vitest run tests/api  # só API
npm run e2e                                               # E2E (Playwright); usa o reservajato_test sozinho
```

Sem `DATABASE_URL` apontando para `reservajato_test`, a suíte de API aparece como *skipped*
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
