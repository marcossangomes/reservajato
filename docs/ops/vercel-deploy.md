# Checklist de Deploy na Vercel e Runbooks SRE

Dono: `devops` (consulte `docs/api.md` para o contrato das variáveis de ambiente).

## 1. Pré-requisitos de infraestrutura

- [ ] **PostgreSQL gerenciado** (ex.: Neon ou Supabase) com **backups automáticos diários** habilitados.
- [ ] **Connection pooling** configurado para a `DATABASE_URL` usada em runtime na Vercel (serverless), mantendo uma URL direta (`DIRECT_URL` ou pipeline) se o provedor exigir para `prisma migrate deploy`.
- [ ] **Banco de Preview separado** do banco de produção: nunca apontar `Preview` para o banco `Production` (testes e PRs não podem tocar dados reais).

## 2. Variáveis de ambiente na Vercel (Project → Settings → Environment Variables)

| Variável | Production | Preview | Observações |
|---|---|---|---|
| `DATABASE_URL` | obrigatória | obrigatória (DB de staging) | Pooler para serverless |
| `BOOKING_TOKEN_SECRET` | obrigatória (≥ 32 chars) | obrigatória (valor distinto) | Assina `/reserva/{token}` e HMAC de rate limit; trocar invalida links ativos |
| `CRON_SECRET` | obrigatória (aleatório longo) | obrigatória | Protege `/api/internal/maintenance` e `/api/internal/notifications/dispatch` |
| `APP_BASE_URL` | `https://<dominio>` | opcional / URL de preview | URL pública (`SITE_URL`, SEO); não monta mais link de aviso |
| `VERIFICATION_PROVIDER` | `log` (padrão) ou `whatsapp` para enviar o código de verificação (US18) | `log` | Em Preview manter `log` |
| `WHATSAPP_PROVIDER` | `log` até aprovação Meta, depois `meta` | `log` | WhatsApp só serve a verificação e aos avisos "não foi você?" (US18); avisos de reserva são push (US23). Em Preview manter `log` |
| `WHATSAPP_ACCESS_TOKEN` | obrigatória quando `meta` | não usar credencial de prod | Token permanente do System User na Meta |
| `WHATSAPP_PHONE_NUMBER_ID` | obrigatória quando `meta` | — | ID do número central do Reservajato |
| `WHATSAPP_TEMPLATE_LANG` | `pt_BR` | `pt_BR` | Deve bater com os templates aprovados (`docs/whatsapp-setup.md`) |
| `PUSH_PROVIDER` | `expo` (envia push de verdade) | `log` | Sem valor: `expo` em produção, `log` nos demais. Ver `docs/mobile/push.md` |
| `EXPO_ACCESS_TOKEN` | **obrigatória** para push (Secret) | não usar | Ligar "Enhanced Push Security" na conta Expo e criar o access token. Sem ele o push fica desligado em produção (log de aviso). Nunca no git |
| `CLIENT_IP_HEADER` / `TRUSTED_PROXY_HOPS` | deixar vazias | deixar vazias | Na Vercel o app usa `x-vercel-forwarded-for` / `x-real-ip` |

## 3. Build, migrações e crons

- **Build Command na Vercel**: `npx prisma generate && npx prisma migrate deploy && npm run build` (ou rodar `prisma migrate deploy` no pipeline antes de promover o deploy; nunca usar `migrate dev`).
- **Atenção ao `vercel.json` no plano Hobby**:
  - `vercel.json` agenda:
    - `/api/internal/maintenance` (`0 6 * * *`, 1x/dia — funciona no Hobby e no Pro)
    - `/api/internal/notifications/dispatch` (`0 11 * * *`, 1x/dia — só rede de segurança).
  - **Decisão (27/11): plano Hobby (grátis).** O despacho a cada 10 min (lembrete de 1 h e novas
    tentativas) roda num **agendador externo gratuito** (cron-job.org), chamando
    `GET https://<domínio>/api/internal/notifications/dispatch` a cada 10 min com o header
    `Authorization: Bearer <CRON_SECRET>`. Sem ele, os avisos imediatos (push) continuam saindo (via `after()`),
    mas o lembrete de 1 h não sai e as novas tentativas só acontecem 1x/dia.
  - Se o projeto estiver no **plano Hobby**, o deploy falha com `*/10 * * * *`: remova essa entrada do `vercel.json` e configure um agendador externo (ex.: cron-job.org) chamando `GET /api/internal/notifications/dispatch` a cada 10 min com `Authorization: Bearer <CRON_SECRET>`.

## 4. Observabilidade e alertas mínimos (SRE)

- **Uptime**: monitorar `GET /entrar` e `GET /l/<slug-teste>` a cada 5 min; alertar após 2 falhas seguidas.
- **Erros de aplicação**: configurar coleta de erros (ex.: Sentry) com filtro para não capturar PII (`customerWhatsapp`, `plate`, tokens de `/reserva/`).
- **Saúde dos crons internos**:
  - `/api/internal/maintenance`: deve retornar `200` diariamente após as 06:00 UTC.
  - `/api/internal/notifications/dispatch`: monitorar status `200` a cada 10 min e acompanhar contagem de `notification` em `FAILED` ou `PENDING` com `send_after < now() - 15 min`.

## 5. Runbooks rápidos

### A. Banco de dados fora ou conexões esgotadas (`P1001` / `P2024`)
1. Conferir painel de status do provedor Postgres e uso do pooler.
2. Verificar se `DATABASE_URL` está usando o endpoint com pooling (`pgbouncer` / pooler).
3. Se um deploy recente subiu conexão direta ou abriu clientes demais, fazer rollback imediato na Vercel.

### B. Meta WhatsApp API falhando (só código de verificação e avisos "não foi você?")
Impacto: apenas verificação/ativação/remoção de perfil (US18); reservas e avisos de reserva (push) seguem normais.
1. Olhar os logs da função na Vercel (`[verification]`, `meta http ...`; o envio não passa pela tabela `notification`, o log traz só o tipo do erro, os 4 últimos dígitos e `kind=VERIFICATION`, nunca token nem código):
   - `meta http 401`: token expirado ou revogado → gerar novo token de System User, atualizar `WHATSAPP_ACCESS_TOKEN` e redeployar.
   - `meta http 400` / erro de template: template rejeitado ou nome/idioma divergente de `src/server/notifications/templates.ts`.
   - `meta request timed out`: instabilidade momentânea da Meta; itens até 3 tentativas retentam em 5 min e 30 min.
2. Para conter falhas, `VERIFICATION_PROVIDER=log` e/ou `WHATSAPP_PROVIDER=log` (reservas nunca falham por erro de envio).

### B2. Aviso de reserva por push não chega (`notification` com `FAILED`/`PENDING` atrasado)
1. Conferir `PUSH_PROVIDER=expo` e `EXPO_ACCESS_TOKEN` válido na Vercel (sem o token o push fica desligado em produção, com log de aviso); ver `docs/mobile/push.md` e `docs/ops/mobile-release.md`.
2. Token expirado/revogado na Expo: gerar novo access token, atualizar e redeployar. `last_error` nunca traz token de aparelho.

### C. `CRON_SECRET` ou `BOOKING_TOKEN_SECRET` vazado
1. **CRON_SECRET**: rotacionar na Vercel imediatamente e atualizar no agendador externo (se houver).
2. **BOOKING_TOKEN_SECRET**: rotacionar na Vercel; links `/reserva/{token}` antigos param de funcionar (clientes ainda podem ser atendidos pelo contato do lava-jato).

## 6. Build na Vercel (Prisma)
- `postinstall: prisma generate` recria o cliente do Prisma a cada instalação (a Vercel reaproveita cache).
- A Vercel usa o script `vercel-build`: aplica as migrações (`prisma migrate deploy`) e depois faz o build.
  As migrações usam `DIRECT_URL`, ou `DATABASE_URL_UNPOOLED` (criada pela integração Neon da Vercel), ou `DATABASE_URL`, nessa ordem.
- No Neon: `DATABASE_URL` = URL **com pooler** (host com `-pooler`, `?sslmode=require&pgbouncer=true`);
  `DIRECT_URL` = URL direta (`?sslmode=require`).
- Migração `20261208120000_push_notifications` (tabela de tokens de push) é aplicada pelo `vercel-build`; aditiva, sem ação manual.
- `.vercelignore` exclui `mobile/`, `docs/` e `tools/` do upload; o build web não importa nada deles. O app é publicado via EAS (`docs/ops/mobile-release.md`).
- Nunca rode `prisma/seed.mjs` em produção.
