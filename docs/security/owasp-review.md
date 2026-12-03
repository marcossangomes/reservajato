# Revisão de segurança OWASP: Reservajato

- Autor: Sérgio (segurança)
- Data: 2026-11-27
- Escopo: código atual inteiro (`src/`, `prisma/`, `next.config.ts`, dependências). Atenção especial
  às entregas recentes do backend: rate limit no banco, checagem de `Origin`, headers, token de gestão
  da reserva, endpoints públicos de leitura e cancelamento, perfil do lava-jato.
- Método: leitura do código com o OWASP Top 10 (2021) como roteiro, mais CSRF, XSS e LGPD. Todas as
  afirmações marcadas como "provado" foram reproduzidas com `curl` contra um build de produção
  (`NEXT_DIST_DIR=.next-seguranca npm run build`, `PORT=3400 npm run start`, `NODE_ENV=production`)
  usando o banco de dev local. Tokens e cookies estão mascarados neste documento.
- Frontend em redesenho: o lado cliente foi revisado no código de hoje. Ver a seção
  "O que revisar de novo depois do redesenho".
- **Rodada 2 (reverificação, 2026-11-27):** depois das correções do backend e do redesenho da frontend,
  cada SEC foi testado de novo num build de produção novo (`.next-seguranca`, porta 3400,
  `BOOKING_TOKEN_SECRET` e `CRON_SECRET` de teste só no ambiente do processo). Resultado na seção
  "Reverificação (rodada 2)" no fim do documento; a coluna Status da tabela já está atualizada.

## Resumo da rodada 2

Das 5 falhas Médias, **3 estão corrigidas e provadas** (SEC-01 corrida do rate limit, SEC-04 troca de
nome, SEC-05 retenção/exclusão de conta/expiração do link) e **2 ficam parciais**: SEC-02 está certo no
código, mas só protege se o app ficar atrás de um proxy que acrescente o IP (exposto direto, o IP
continua forjável; falta a decisão de hospedagem), e SEC-03 limita 3 reservas ativas por WhatsApp
(atômico, provado), mas trocar o número burla e não há teto por lava-jato. Dos Baixos, 06, 07, 08, 10,
11 corrigidos; 12, 14, 15 parciais; 09 e 13 abertos. SEC-16 (cliente) corrigido. O lado cliente pós-redesenho
está limpo (sem XSS, hrefs fixos, `/reserva` com `noindex`/`no-referrer`, token fora de storage).

Novos: **SEC-20 Baixo** (enumeração de e-mail por tempo em contas com hash antigo), **SEC-21 Baixo** (o
limite por WhatsApp pode ser usado para bloquear um cliente), **SEC-22 Info** (repetição idempotente
devolve o token sem conferir o pedido), **SEC-23 Info** (`cancel_reason` não é anonimizado) e
**SEC-24 Info** (erro de prerender em `/reserva` a cada link novo no log de produção).

Contagem atual de pendências (Aberto/Parcial): **Médio 2 · Baixo 8 · Info 6**.

## Resumo executivo (rodada 1)

Não há falha crítica nem alta. O isolamento entre lava-jatos está correto: um dono não consegue
ler, alterar nem cancelar reservas, serviços, boxes ou bloqueios de outro, e a página privada
`/reserva/{token}` mostra só o nome do cliente (nada de WhatsApp, placa ou modelo). Sessão, cookies,
CSRF por `Origin`, mensagens de erro e headers funcionam como o contrato promete.

Os riscos que sobram estão no **design anti-abuso** e na **LGPD**:

1. O rate limit do login conta com "checar e depois gravar". Uma rajada paralela testa de 18 a 24
   senhas na mesma janela, quando o limite é 5 (SEC-01).
2. Todo limite "por IP" confia em `X-Forwarded-For` enviado pelo próprio cliente. Sem um proxy que
   sobrescreva esse header, os limites de cadastro, de descoberta de e-mail, de reservas e de
   cancelamento caem (SEC-02). Isso depende de onde vamos hospedar.
3. Qualquer pessoa pode lotar a agenda de um lava-jato com reservas falsas (SEC-03) e **trocar o nome
   de um cliente** em todas as reservas dele, sabendo só o WhatsApp (SEC-04).
4. Nenhum dado pessoal é apagado: não existe prazo de retenção, exclusão de conta nem ferramenta
   para atender pedidos de titulares, embora a política de privacidade prometa isso (SEC-05).

**Antes de vender:** corrigir SEC-01, SEC-04 e SEC-05, decidir a hospedagem e fechar SEC-02 de
acordo com ela, e pôr ao menos um limite por WhatsApp e por lava-jato (SEC-03). Os itens Baixos
podem entrar em sprints seguintes.

Contagem: **Crítico 0 · Alto 0 · Médio 5 · Baixo 10 · Informativo 4**.

## Tabela de achados

| ID | Severidade | OWASP | Título | Dono | Status |
|----|-----------|-------|--------|------|--------|
| SEC-01 | Médio | A07 Falhas de autenticação | Rate limit do login burlável por requisições paralelas (corrida checa-depois-grava) | backend | **Corrigido** (rodada 2, provado) |
| SEC-02 | Médio | A04 Design inseguro / A05 Configuração | IP do cliente vem de `X-Forwarded-For` forjável: limites por IP burláveis | backend (+ líder: hospedagem) | **Parcial**: código correto; ainda forjável se o app ficar exposto sem proxy (falta decidir a hospedagem) |
| SEC-03 | Médio | A04 Design inseguro | Agenda pode ser lotada com reservas falsas (sem limite por WhatsApp nem por lava-jato) | backend + produto | **Parcial**: 3 ativas por WhatsApp (atômico); trocar o número burla; sem teto por lava-jato |
| SEC-04 | Médio | A08 Integridade / A01 | Quem sabe o WhatsApp de um cliente troca o nome dele em todas as reservas | backend | **Corrigido** (provado) |
| SEC-05 | Médio | LGPD / A04 | Sem retenção nem eliminação de dados pessoais; pedidos de titular sem ferramenta | produto + backend | **Corrigido** (job, exclusão de conta, link 30 d); resíduo Baixo: pedido de titular avulso ainda exige SQL |
| SEC-06 | Baixo | A07 | Bloqueio por e-mail permite travar o login do dono (DoS dirigido) | backend | **Corrigido** (resíduo aceito: 50 falhas/e-mail de IPs distintos ainda travam) |
| SEC-07 | Baixo | A02 Criptografia | Token de gestão maleável (base64url não canônico); sem falsificação | backend | **Corrigido** (provado) |
| SEC-08 | Baixo | A02 | Chave HMAC de fallback guardada no próprio banco; segredo de env sem tamanho mínimo | backend | **Corrigido** (provado) |
| SEC-09 | Baixo | A05 | CSP sem `default-src`/`script-src` (sem defesa em profundidade contra XSS) | backend | Aberto (sem mudança) |
| SEC-10 | Baixo | A05 / LGPD | Respostas da API com dados pessoais sem `Cache-Control: no-store` | backend | **Corrigido** (provado) |
| SEC-11 | Baixo | A05 | Datas extremas geram 500 (`RangeError` não tratado), sem vazar stack | backend | **Corrigido** (provado) |
| SEC-12 | Baixo | A04 | Sem limite de tamanho de corpo; o login aceita senha de 20 MB e roda scrypt nela | backend | **Parcial**: scrypt não roda mais em senha gigante; corpo de 100 MB ainda é lido e parseado |
| SEC-13 | Baixo | A06 Componentes vulneráveis | `npm audit`: 4 altas em `effect`/`deepmerge-ts` (via CLI `prisma`), fora do runtime | backend | Aberto (sem mudança) |
| SEC-14 | Baixo | A07 | Endurecimento de autenticação: scrypt abaixo do OWASP, sem verificar e-mail, sem troca/recuperação de senha nem "sair de todos" | backend + produto | **Parcial**: scrypt N=2^17 com rehash; resto pendente |
| SEC-15 | Baixo | A09 Logs | Sem log de eventos de segurança; erro bruto do Prisma pode levar dado pessoal ao log | backend | **Parcial**: eventos ok sem dado pessoal; `Unhandled API error` ainda loga o erro inteiro |
| SEC-16 | Info | A03 / A05 | Lado cliente: `.ics` não escapa `\r`; código de mock (senha "12345678") vai no bundle de produção; 404 "soft" (HTTP 200) | frontend (+ backend: `proxy.ts`, `next.config.ts`) | **Corrigido** (provado) |
| SEC-17 | Info | CSRF | Requisição sem `Origin` passa e corpo `text/plain` é aceito como JSON | backend | Aceitável hoje (sem mudança) |
| SEC-18 | Info | A05 | Seed cria `dono@exemplo.com` com senha fraca conhecida | backend | Aberto (sem guarda de produção; hash no formato antigo, ver SEC-20) |
| SEC-19 | Info | A07 | Cookie `session` sem prefixo `__Host-` | backend | Opcional (sem mudança) |
| SEC-20 | Baixo | A07 | Enumeração de e-mail por tempo de resposta em contas com hash scrypt antigo | backend | **Novo** (provado) |
| SEC-21 | Baixo | A04 | Limite de 3 reservas por WhatsApp vira bloqueio dirigido contra um cliente | backend + produto | **Novo** (provado) |
| SEC-22 | Info | A04 / A01 | Repetição idempotente devolve o `manageToken` a quem apresentar a mesma chave, sem conferir o pedido | backend | **Novo** (código) |
| SEC-23 | Info | LGPD | Purga não limpa `cancel_reason` (texto livre do dono) | backend | **Novo** (código) |
| SEC-24 | Info | A09 | `/reserva/[token]` gera erro de prerender (`new Date()`) no log de produção a cada link novo | frontend | **Novo** (provado) |

## Detalhes

### SEC-01 · Médio · Rate limit do login burlável por concorrência

**Onde:** `src/server/rateLimit.ts:34-56` (`assertUnderLimit` lê e só depois `recordHit` grava),
usado em `src/server/auth/service.ts:108-117`.

**Evidência (provado):** dono de teste `sec-audit-b`, 40 logins errados em paralelo (`xargs -P 40`):

```
24 × 401  (senha conferida)
16 × 429
```

Com 100 em paralelo: `18 × 401`, `82 × 429`. O limite documentado é de 5 falhas por e-mail em
15 min. Como todas as checagens leem o contador antes de qualquer gravação, uma rajada testa de 4
a 5 vezes mais senhas por janela. O número sobe com mais capacidade do servidor ou mais instâncias.

**Impacto:** o ataque de senha (credential stuffing, senhas comuns) contra um dono anda cerca de 5x
mais rápido que o previsto. Somado a SEC-02 e à senha mínima de 8 caracteres sem lista de senhas
comuns (SEC-14), a proteção fica bem mais fraca do que parece.

**Correção sugerida:** tornar a contagem atômica. Opções, da mais simples para a mais robusta:
- gravar a tentativa **antes** de conferir a senha ("pré-cobrança"), contar e, se passou do limite,
  responder 429; no sucesso, apagar o registro (como já faz com `clearHits`);
- ou usar `db.$transaction` com `pg_advisory_xact_lock(hashtext(bucket))` em volta de contar e gravar;
- ou trocar a tabela de hits por um contador `INSERT ... ON CONFLICT DO UPDATE SET count = count + 1 RETURNING count`.

Vale para todos os usos de `assertUnderLimit` (signup, reserva pública, cancelamento público).

**Regressão (qa):** teste de integração que dispara 30 logins errados em paralelo para o mesmo
e-mail e espera no máximo 5 respostas `401`.

### SEC-02 · Médio · IP do cliente forjável por `X-Forwarded-For`

**Onde:** `src/server/rateLimit.ts:9-13` (`getClientIp` usa o **primeiro** valor de
`x-forwarded-for`, que é o que o cliente mandou).

**Evidência (provado):**
- 22 cadastros com e-mail já existente do mesmo IP forjado: `409 × 20` e depois `429 × 2` (o limite
  funciona);
- os mesmos cadastros com `X-Forwarded-For: 10.2.3.<n>` diferente a cada um: `409 EMAIL_TAKEN` em
  todos, sem nenhum 429;
- sem o header, o `next start` preenche o IP do socket (`::1`). Ou seja, quem manda o header escolhe
  o próprio IP.

**Impacto:** em hospedagem própria (`next start` atrás de um Nginx comum, que só acrescenta ao
header) ou em qualquer proxy que não sobrescreva o header, caem os limites de: login por IP,
cadastros por IP (contas em massa), descoberta de e-mails cadastrados (`EMAIL_TAKEN`), reservas
públicas por IP (SEC-03) e cancelamentos públicos. Na Vercel o header é sobrescrito pela
plataforma e o risco cai bastante; por isso o achado depende da decisão de hospedagem. O
`docs/api.md` já registra a premissa, mas o código não a garante.

**Correção sugerida:** decidir a hospedagem e então:
- configurar quantos proxies confiáveis existem (ex.: `TRUSTED_PROXY_HOPS=1`) e pegar o valor
  **da direita** correspondente, não o primeiro;
- ou, na Vercel, usar o header próprio da plataforma; fora dela, usar o IP do socket;
- sem configuração explícita em produção, falhar no boot em vez de confiar no header.

**Regressão (qa):** com a configuração de produção, duas requisições com `X-Forwarded-For`
diferentes e o mesmo IP real contam no mesmo bucket.

### SEC-03 · Médio · Lotação da agenda com reservas falsas

**Onde:** `src/server/booking/createBooking.ts:85-86,110` (limite único: 20 reservas novas por IP
por hora por lava-jato) e `:153` (status `PENDING`/`CONFIRMED`, que segura o horário).

**Evidência:** não há outro limite além do de IP, e o IP é forjável (SEC-02, provado). Não executei
o flood em escala para não encher o banco de dev; o mecanismo foi conferido no código e nos
testes acima. Mesmo com IP real, um único celular (ou alguns, já que o 4G troca de IP) chega a 20
reservas/h por lava-jato. Um lava-jato pequeno (2 boxes, 10 h/dia, serviço de 40 min) tem perto de
30 horários por dia e 420 em 14 dias.

**Impacto:** um concorrente ou alguém mal-intencionado tira o lava-jato do ar no fim de semana,
preenchendo todos os horários com nomes e WhatsApps falsos ou de terceiros. Com
`autoConfirmBookings` ligado, as reservas já nascem confirmadas. O dono tem de cancelar uma a uma.
A pessoa cujo WhatsApp foi usado recebe contato indevido.

**Correção sugerida (backend + produto decidem os números):**
- limite por WhatsApp normalizado e lava-jato (ex.: no máximo 2 reservas futuras ativas por
  número);
- teto de reservas novas por lava-jato por hora, com aviso ao dono quando atingir;
- (backlog) confirmação do número por código no WhatsApp, ou `PENDING` que expira se o dono não
  confirmar a tempo;
- ação em massa no painel para cancelar reservas de um mesmo número.

**Regressão (qa):** a 3ª reserva futura do mesmo WhatsApp no mesmo lava-jato devolve 429 (ou o
código definido).

### SEC-04 · Médio · Nome do cliente sobrescrito por terceiros

**Onde:** `src/server/booking/createBooking.ts:138-142`:

```ts
const customer = await tx.customer.upsert({
  where: { carWashId_whatsapp: { carWashId: carWash.id, whatsapp: input.customer.whatsapp } },
  create: { carWashId: carWash.id, name: input.customer.name, whatsapp: input.customer.whatsapp },
  update: { name: input.customer.name },
});
```

O nome fica no `Customer` (compartilhado por todas as reservas daquele WhatsApp no lava-jato), e
cada nova reserva pública o sobrescreve.

**Evidência (provado):** a reserva da "Cliente Vitima 2" (WhatsApp `119777700**`) já existia. Fiz
uma nova reserva pública com o mesmo WhatsApp e o nome `NOME TROCADO PELO ATACANTE`. Resultado:
- `GET /api/owner/bookings?date=2026-12-01` (dono) passou a mostrar a reserva antiga com
  `customer.name = "NOME TROCADO PELO ATACANTE"`;
- `GET /api/public/bookings/{token da vítima}` também.

**Impacto:** quem sabe o WhatsApp de um cliente (dado fácil de conseguir) muda o nome dele em
todo o histórico e nas reservas futuras daquele lava-jato, inclusive na página privada da própria
vítima. Serve para ofender, confundir o dono ("quem é esse?") ou fazer engenharia social (ex.: um
nome como "ligue 11 9xxxx para confirmar"). Também fere o princípio de exatidão da LGPD.

**Correção sugerida:** guardar o nome informado **na reserva** (`booking.customer_name`, uma cópia,
como já se faz com preço e duração) e exibir esse campo. Não atualizar `Customer.name` a partir do
formulário público, ou fazê-lo só na criação.

**Regressão (qa):** criar a reserva A com o nome X, criar a reserva B com o mesmo WhatsApp e o nome
Y, e conferir que A continua com X no painel e em `/reserva/{tokenA}`.

### SEC-05 · Médio · LGPD: sem retenção nem eliminação

**Onde:** não existe nenhum job, endpoint ou script de eliminação. `booking.customer_id`,
`service_id` e `bay_id` são `ON DELETE RESTRICT`, então apagar um cliente exige tratar as reservas
antes. Pontos concretos:
- reservas (inclusive canceladas) e clientes (nome, WhatsApp, placa, modelo) ficam para sempre;
- não há exclusão de conta do dono nem exportação de dados;
- sessões expiradas nunca são apagadas (`session`);
- `rate_limit_hit` guarda **IP em texto claro** e e-mail em SHA-256 sem sal. A limpeza acontece em
  2% das gravações (`PURGE_PROBABILITY`), então com pouco tráfego as linhas ficam por tempo
  indefinido;
- o link `/reserva/{token}` não expira: anos depois ainda mostra o nome do cliente, o dia, a hora e
  o lava-jato.

A política (`src/app/legal-copy.ts`, seção 7) diz "enquanto o lava-jato mantiver a conta ativa […]
ou até você pedir a eliminação" e promete atender pedidos de eliminação, mas hoje isso exigiria SQL
manual.

**Quem vê o quê (verificado):**

| Dado | Dono do próprio lava-jato | Outro dono | Público (`/l/{slug}`, APIs públicas) | Quem tem o link `/reserva/{token}` |
|------|---------------------------|------------|-------------------------------------|-----------------------------------|
| Nome do cliente | sim | não (404) | não | sim |
| WhatsApp do cliente | sim | não | não | não |
| Placa / modelo | sim | não | não | não |
| WhatsApp, endereço, Instagram do lava-jato | sim | — | sim (é o objetivo da página) | sim |
| E-mail do dono | só ele (`/api/auth/me`) | não | não | não |

**Correção sugerida:**
- produto define os prazos (sugestão: reservas e clientes anonimizados 12 meses depois da última
  reserva; `rate_limit_hit` apagado em 24 h; sessões expiradas apagadas todo dia; link de reserva
  inválido 30 dias depois do horário) e atualiza a política com esses números;
- backend implementa um job de limpeza (cron ou rota protegida chamada pelo agendador da
  hospedagem), anonimização de cliente (nome e WhatsApp trocados, placa apagada) e exclusão de
  conta do dono;
- (painel, depois) botão do dono para apagar os dados de um cliente a pedido.

**Regressão (qa):** teste do job: reserva com `starts_at` 13 meses atrás vira anônima; hit de rate
limit de 25 h atrás some.

### SEC-06 · Baixo · Bloqueio de conta como DoS

**Evidência (provado):** 5 senhas erradas para `sec-audit-a@example.test` do IP `10.6.6.6` levaram
ao `429` (`Retry-After: 900`). Em seguida, a **senha correta** vinda de outro IP também recebeu
`429`. A variação de caixa e espaços no e-mail cai no mesmo bucket (normalização correta).

**Impacto:** quem sabe o e-mail do dono pode mantê-lo sem conseguir fazer login, repetindo 5
tentativas a cada 15 min. Fica Baixo porque sessões já abertas (30 dias) continuam funcionando e as
reservas continuam entrando.

**Correção sugerida:** bloquear por par e-mail+IP (com IP confiável, ver SEC-02) e manter o limite
só por e-mail mais alto e com atraso progressivo, em vez de bloqueio duro. Mais tarde, um
CAPTCHA/desafio.

### SEC-07 · Baixo · Token de gestão maleável

**Onde:** `src/server/booking/manageToken.ts:39-46`. `Buffer.from(x, "base64url")` ignora bits que
sobram no último caractere, caracteres fora do alfabeto e `=` no fim.

**Evidência (provado):** para um token válido `…ezfc`, também respondem `200`: `…ezfd`, `…ezfe`,
`…ezff`, o token com `%3D` ou `%3D%3D` no fim e o token com `*` e `~` inseridos no meio do MAC.
Respondem `404`: `…ezfA`, `…ezfg`, ID trocado com o MAC de outra reserva, MAC truncado, vazio, só o
ID, token de 5000 caracteres.

**Impacto:** não permite falsificar nem adivinhar token (o MAC de 256 bits continua necessário). O
problema é que vários textos diferentes equivalem ao mesmo token, o que atrapalha qualquer cache,
log ou limite futuro que use o texto do token como chave.

**Correção sugerida:** comparar a forma canônica: `expected.toString("base64url")` contra o texto
recebido (com `timingSafeEqual` em buffers de mesmo tamanho), ou rejeitar quando
`given.toString("base64url") !== parteDoMac`.

### SEC-08 · Baixo · Chave HMAC no banco

**Onde:** `src/server/booking/manageToken.ts:14-28`.

**Impacto:** sem `BOOKING_TOKEN_SECRET`, a chave fica na tabela `app_secret`. Quem obtiver um dump
ou backup do banco (ou uma futura injeção de SQL) gera links válidos para **todas** as reservas:
lê os nomes e cancela as reservas. O segredo de env também não tem tamanho mínimo
(`Buffer.from(fromEnv)` aceita "a").

**Correção sugerida:** em produção, exigir `BOOKING_TOKEN_SECRET` com pelo menos 32 bytes
aleatórios e falhar no boot sem ele. O fallback no banco fica só para dev/teste. Documentar a
rotação (trocar a chave invalida todos os links).

### SEC-09 · Baixo · CSP mínima

**Evidência (provado):** em `/`, `/l/joao`, `/dashboard`, `/api/*` e nos chunks estáticos, a CSP é só
`frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'`.

**Impacto:** hoje não achei XSS (ver "OK"). Mas, se a frontend introduzir uma (ex.: no redesenho),
nada no navegador impede a execução de script injetado.

**Correção sugerida:** adicionar `default-src 'self'; script-src 'self' 'nonce-…'` (ou
`'strict-dynamic'`), `img-src 'self' data:`, `connect-src 'self'`. Com `cacheComponents`/PPR os
nonces exigem cuidado. Começar com `Content-Security-Policy-Report-Only` para medir sem quebrar.

### SEC-10 · Baixo · API com dado pessoal sem `no-store`

**Evidência (provado):** `GET /api/owner/bookings?date=…` (nome, WhatsApp e placa dos clientes) e
`GET /api/public/bookings/{token}` não mandam `Cache-Control`. As páginas mandam
`private, no-cache, no-store`.

**Impacto:** um proxy ou CDN mal configurado, ou o cache de disco do navegador num celular
compartilhado, pode guardar a agenda com dados pessoais.

**Correção sugerida:** `Cache-Control: no-store` em todas as respostas de `/api/owner/*`,
`/api/auth/*` e `/api/public/bookings/*` (no helper `json()` ou no `next.config.ts`).

### SEC-11 · Baixo · 500 com datas extremas

**Evidência (provado):**
- `GET /api/owner/bookings?date=9999-12-31` → `500 INTERNAL_ERROR`; no log do servidor:
  `RangeError: Invalid date "10000-01-01"` (vem do `addDays`);
- `POST /api/public/car-washes/{slug}/bookings` com `startsAt: "9999-12-31T23:59:59Z"` → `500`.

O corpo é o genérico ("Algo deu errado"), **sem stack trace**, que fica só no log do servidor.

**Correção sugerida:** limitar o ano (ex.: 2000–2100) no `dateSchema` e no `startsAt`, ou converter
`RangeError` em `400 VALIDATION_ERROR` no `handle`.

### SEC-12 · Baixo · Corpo sem limite de tamanho

**Evidência (provado):** `POST /api/auth/login` com uma senha de 20 MB → `401` em 0,24 s (o scrypt
rodou nos 20 MB). `loginSchema` não tem `max` (o signup tem 200). `readJson` lê o corpo inteiro sem
teto.

**Impacto:** gasto de CPU e memória por requisição; várias em paralelo pesam no servidor. Pequeno
na Vercel (que tem limite de corpo), maior em hospedagem própria.

**Correção sugerida:** `password.max(200)` no login; em `readJson`, recusar
`content-length` > 64 KB (e cortar a leitura).

### SEC-13 · Baixo · Dependências (`npm audit`)

**Evidência:** `npm audit --omit=dev` e `npm audit` (com rede, ambos rodaram) mostram o mesmo
resultado: 4 altas.
- `effect <=3.22.0`: ReDoS em `Schema.TemplateLiteral` (GHSA-7589-6fvf-x4pw);
- `deepmerge-ts <8.0.0`: stack exhaustion (GHSA-ggr8-5vv4-36mx);
- ambas entram via `prisma@6.19.3 → @prisma/config`. A correção sugerida pelo npm é `prisma@7`
  (breaking).

`npm ls` confirma que só o pacote `prisma` (CLI) as usa. Nada disso aparece no bundle do servidor
(`.next-seguranca/server`), e nenhuma das duas recebe entrada de usuário. Next 16.4.6, React 19.3,
zod 4 e `@prisma/client`: sem alertas.

**Correção sugerida:** acompanhar um patch 6.x do Prisma ou planejar a migração para 7. Na imagem de
produção, rodar `prisma migrate deploy` num passo separado e não expor o CLI ao runtime.

### SEC-14 · Baixo · Endurecimento de autenticação

- `src/server/auth/password.ts`: `scrypt` com os parâmetros padrão do Node (N=2^14, r=8, p=1). A
  recomendação do OWASP é N≥2^17. Guardar os parâmetros no hash (`scrypt$N$r$p$salt$hash`) permite
  subir sem quebrar as senhas atuais.
- Senha mínima de 8 caracteres sem checagem de senhas comuns ou vazadas.
- Cadastro sem verificação de e-mail: dá para registrar o e-mail de outra pessoa.
- Não existe troca de senha, "esqueci minha senha" nem "sair de todos os dispositivos". Uma senha
  ou sessão vazada não tem como ser revogada pelo dono. O logout só apaga a sessão atual (provado:
  outra sessão do mesmo dono continuou `200`).
- Sessão de 30 dias com expiração absoluta e sem tempo de inatividade. Aceitável para o uso no
  celular do dono, mas registro aqui para decisão.

### SEC-15 · Baixo · Logs

`console.error("Unhandled API error", error)` (`src/server/http.ts:68`) loga o erro inteiro. Erros do
Prisma podem trazer os valores da consulta (WhatsApp, nome). Não há log estruturado de falhas de
login, 429, cancelamentos pelo cliente ou mudanças de perfil, então não daria para investigar um
abuso (SEC-03, SEC-04).

**Correção sugerida:** logger com campos (`event`, `carWashId`, `ip`, sem dado pessoal em claro) para
`login_failed`, `rate_limited`, `public_booking_created`, `public_booking_cancelled`. Logar só
`error.name`/`code` do Prisma, não `meta`.

### SEC-16 · Info · Lado cliente (frontend)

- `src/app/l/[slug]/_lib/calendar.ts:15-17`: `escapeText` trata `,;\` e `\n`, mas não `\r`. Um
  nome de lava-jato com `\r` pode injetar linhas no `.ics` que o cliente baixa. Quem controla o
  nome é o dono, por isso fica Info. Correção: `.replace(/\r\n|\r|\n/g, "\\n")`.
- O código de mock (`src/app/dashboard/_lib/mock.ts`, com "qualquer e-mail e senha 12345678") vai
  nos chunks de produção, porque `process.env.NEXT_PUBLIC_USE_MOCK_API` não foi inlinado no build
  (aparece como `t.default.env.NEXT_PUBLIC_USE_MOCK_API` no bundle). No cliente ele não liga, mas no
  servidor a flag é lida em tempo de execução: se alguém definir `NEXT_PUBLIC_USE_MOCK_API=1` em
  produção, o `/dashboard` abre com sessão falsa (com dados falsos, sem acesso ao banco). Correção:
  excluir o mock do build de produção ou trocar a checagem por algo que o bundler resolva.
- `/reserva/{token-inválido}` e `/l/{slug-inexistente}` respondem HTTP 200 com o conteúdo "não
  encontrada" (404 "soft"). Não vaza nada; é o problema já levantado pela frontend no #geral.

### SEC-17 · Info · CSRF sem `Origin` e `text/plain`

**Evidência (provado):** com o cookie de sessão, `Origin` estrangeiro, `null`, subdomínio ou outra
porta → `403 FORBIDDEN_ORIGIN` em todas as rotas que mudam estado (inclusive login, logout e
cancelamento público). Sem `Origin` e com `Content-Type: text/plain`, `POST /api/owner/bays` → `201`.
`Host` forjado igual ao `Origin` também passa, mas um navegador não consegue fazer isso (e num DNS
rebinding o cookie não iria junto).

**Por que é aceitável hoje:** navegadores atuais sempre mandam `Origin` em POST de outro site, e o
cookie é `SameSite=Lax`. **Endurecimento barato:** exigir `Content-Type: application/json` nas rotas
JSON e, quando vier `Sec-Fetch-Site: cross-site`, recusar mesmo sem `Origin`.

### SEC-18 · Info · Seed com senha conhecida

`prisma/seed.mjs` cria `dono@exemplo.com` / senha fraca de exemplo para o lava-jato `joao`. Garantir
que o seed nunca roda contra o banco de produção (no deploy, só `migrate deploy`).

### SEC-19 · Info · Prefixo do cookie

O cookie se chama `session`. Com `__Host-session` (exige `Secure`, `Path=/` e nenhum `Domain`) o
navegador impede que um subdomínio sobrescreva o cookie (session fixation via subdomínio).

## O que foi verificado e está OK

**Controle de acesso / IDOR (A01), provado com dois donos criados por signup:**
- dono A não vê as reservas de B no dia (`bookings: []` enquanto B tinha 2);
- dono A em `confirm`/`ready`/`cancel` de reserva de B → `404`; em `PATCH` de serviço e box de B →
  `404`; em `DELETE` de bloqueio de B → `404`. B conferido depois: nada mudou;
- `serviceId` de A usado no slug de B (`slots`, `days`, `POST bookings`) → `404`;
- `PUT /api/owner/car-wash` com `slug`, `id` e `timezone` extras: ignorados (sem mass assignment);
- todas as consultas de `src/server/owner/*` filtram por `carWashId` da sessão; IDs são cuid (não
  sequenciais).

**Token da reserva (A02):** HMAC-SHA256 de 256 bits, comparação com `timingSafeEqual`. ID trocado
com o MAC de outra reserva, MAC truncado, vazio, só o ID e token gigante → `404` (GET e cancel).

**Dados expostos:** `/reserva/{token}` (HTML e RSC) e `GET /api/public/bookings/{token}` mostram só
`customer.name`. Procurei o WhatsApp, a placa e o modelo do cliente no HTML: nenhuma ocorrência.
A API pública do lava-jato mostra só dados do negócio e IDs de serviço; nenhum e-mail, `carWashId`
ou ID de dono. O `/l/{slug}` e o `/dashboard` não levam e-mail, hash nem dados de outro lava-jato.

**Sessão e cookie (A07):** token aleatório de 256 bits, guardado no banco só como SHA-256. Cookie
`HttpOnly; SameSite=Lax; Secure` (produção), `Path=/`, `Max-Age=2592000`. Depois do logout, o mesmo
cookie → `401` em `/api/auth/me`, e o `/dashboard` redireciona para `/entrar` sem conteúdo. Cookie
inventado → `401`. Logout via GET → `405`. Login cria sessão nova (sem fixação).

**Rate limit sequencial:** 5 falhas → `429` com `Retry-After: 900` e mensagem em português. O
bloqueio vale antes de conferir a senha. E-mail inexistente e existente seguem o mesmo caminho, com
hash dummy contra ataque de tempo.

**CSRF:** ver SEC-17. Todas as variantes de `Origin` estrangeiro recebem `403`.

**Erros (A05):** JSON padrão nos 400/401/404/409/429. JSON inválido, array, `null`, tipos errados,
JSON com 5000 níveis, slug com SQL → 400/404 limpos. Stack trace só no log do servidor (nem nos
500 de SEC-11). Sem `X-Powered-By`. Source maps de produção → `404`.

**Headers:** em páginas, APIs e chunks estáticos: `X-Content-Type-Options: nosniff`,
`Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY`, `Permissions-Policy`,
CSP `frame-ancestors 'none'…`, `Strict-Transport-Security: max-age=63072000; includeSubDomains`.
`/reserva/{token}` tem `<meta name="robots" content="noindex">` e `<meta name="referrer"
content="no-referrer">`, então o token não vaza no `Referer` para wa.me ou Google Maps. Preflight
CORS de outra origem não devolve `Access-Control-Allow-*`.

**Injeção (A03):** nenhum `$queryRaw`, `$executeRaw` ou `*Unsafe`. Tudo passa pelo Prisma
parametrizado, com zod nas entradas.

**XSS no React (código atual):** nenhum `dangerouslySetInnerHTML`, `innerHTML`, `eval` ou
`new Function`. Os links externos (`wa.me`, Instagram, Google Maps) usam prefixo `https://` fixo e
`encodeURIComponent`. O WhatsApp é validado como dígitos e o Instagram por regex
`^[a-z0-9._]{1,30}$` no servidor, o que impede `javascript:`. Todo `target="_blank"` tem
`rel="noopener noreferrer"` e o `window.open` usa `noopener`. O token não vai para
`localStorage`/`sessionStorage`.

**Segredos:** nenhum segredo ou `DATABASE_URL` nos bundles do cliente. `.env` no `.gitignore`.

**SSRF (A10):** o servidor não faz nenhuma requisição de saída.

**Integridade de agenda:** cancelamento público com `UPDATE` condicional (status + 2 h).
Transições do dono condicionais ao status. Sobreposição garantida pelo `EXCLUDE` no banco (coberto
pela qa).

**Fora do produto:** `tools/agent-monitor` escuta só em `127.0.0.1`.

## O que revisar de novo depois do redesenho (frontend)

O redesenho está em andamento; quando ele entrar, reviso de novo:
1. nenhum `dangerouslySetInnerHTML` novo (ex.: JSON-LD para SEO, que precisa escapar `<`);
2. todo `href` externo continua com prefixo fixo e valor codificado; nada vindo do dono (`about`,
   nome, endereço) vira URL;
3. `/reserva/[token]` mantém `noindex` e `referrer: no-referrer`; o token não vai para analytics,
   `localStorage` ou para a URL de outro site;
4. nenhum dado do cliente (WhatsApp, placa) aparece em telas públicas;
5. a correção de `\r` no `.ics` e o mock fora do bundle (SEC-16).

## Como o teste foi feito e limpeza

- Build: `NEXT_DIST_DIR=.next-seguranca npm run build` (o `next.config.ts` aceita `NEXT_DIST_DIR`,
  então não houve conflito com o `.next` da frontend). Servidor: `PORT=3400 npm run start`, parado
  pelo PID no final.
- Dados criados: lava-jatos/donos `sec-audit-a`, `sec-audit-b`, `sec-audit-c` (e-mails
  `@example.test`), 2 boxes, 1 serviço, horários e 1 bloqueio em cada (A e B), 3 boxes extras em A,
  3 reservas em B e 1 bloqueio extra em A.
- Limpeza: script com `@prisma/client` apagou as 3 reservas e os 3 lava-jatos (o resto saiu em
  cascata: donos, sessões, serviços, boxes, horários, bloqueios, clientes), além de 130 linhas de
  `rate_limit_hit` dos buckets do teste. Conferido: `joao`, `zezinho` e `teste-um` continuam
  intactos, e não sobrou nenhum `sec-audit*`.
- Sobrou: a pasta de build `.next-seguranca/` (ignorada pelo git pelo padrão `.next-*/`). Não tive
  permissão para apagá-la; pode ser removida com `rm -rf .next-seguranca`.

---

## Reverificação (rodada 2)

Build: `NEXT_DIST_DIR=.next-seguranca npm run build` (ok, sem erros) e
`NEXT_DIST_DIR=.next-seguranca PORT=3400 npm run start`, com `BOOKING_TOKEN_SECRET` (64 hex) e
`CRON_SECRET` aleatórios definidos só no ambiente do processo (não estão em arquivo do repo nem aqui).
Padrão do app: `TRUSTED_PROXY_HOPS` não definido (= 1), `CLIENT_IP_HEADER` não definido. Dados de teste:
`sec-audit-a`, `sec-audit-b`, `sec-audit-c`, `sec-audit-d` (`@example.test`). Tokens e cookies mascarados.

### SEC-01 · Corrigido
`src/server/rateLimit.ts:60-82` (`consumeHit`): `pg_advisory_xact_lock(hashtext(bucket))`, conta e grava na
mesma transação, antes de conferir a senha (`src/server/auth/service.ts:217-221`).
- 30 logins errados em paralelo (`xargs -P 30`) para `sec-audit-a`: `5 × 401`, `25 × 429`.
- 100 em paralelo para `sec-audit-b`: `5 × 401`, `95 × 429` (antes: 18 a 24 × 401).
- Signup, reserva pública, cancelamento público e exclusão de conta usam o mesmo `consumeHit`.

### SEC-02 · Parcial (código correto, depende da hospedagem)
`getClientIp` (`src/server/rateLimit.ts:15-31`) agora pega o XFF pela direita (`TRUSTED_PROXY_HOPS`, padrão 1)
ou o header de `CLIENT_IP_HEADER`. IP e e-mail vão para o banco como HMAC (conferido: 84 linhas de
`rate_limit_hit`, nenhuma com IP ou e-mail em claro).
- Simulando um proxy que acrescenta o IP real (`X-Forwarded-For: 10.2.3.<n>, 203.0.113.7`, parte esquerda
  trocada a cada vez): 22 cadastros com e-mail já usado → `20 × 409`, `2 × 429`. **O forjamento pela
  esquerda não funciona mais.**
- App exposto direto (`next start` sem proxy na frente), XFF inteiro trocado a cada vez
  (`198.51.100.<n>`): `22 × 409`, nenhum 429. O `next start` não acrescenta o IP do socket quando o
  header já vem, então o cliente ainda escolhe o próprio IP.
- O `docs/api.md` documenta a premissa ("o app só pode ser alcançável pelo proxy"), mas nada no código a
  garante e o padrão `1` vale mesmo sem proxy. Com `CLIENT_IP_HEADER` definido, quem chega direto à
  origem (sem passar pela Cloudflare) também forja esse header.

**Falta:** o líder decidir a hospedagem. Na Vercel o padrão já está certo. Em hospedagem própria:
bloquear o acesso direto à porta do app (firewall/rede privada) e, de preferência, falhar no boot em
produção quando nem `TRUSTED_PROXY_HOPS` nem `CLIENT_IP_HEADER` forem definidos explicitamente.
Severidade continua Média até essa decisão.

### SEC-03 · Parcial
`src/server/booking/createBooking.ts:89,159-178`: no máximo 3 reservas futuras `PENDING`/`CONFIRMED` por
WhatsApp por lava-jato, contadas sob `pg_advisory_xact_lock` por número.
- 4 reservas seguidas com o mesmo WhatsApp: `201, 201, 201, 409 TOO_MANY_ACTIVE_BOOKINGS`.
- 10 em paralelo, mesmo WhatsApp, horários diferentes: `3 × 201`, `7 × 409`. Sem corrida.
- 6 reservas com 6 WhatsApps inventados diferentes (e IPs forjados, app exposto direto): `6 × 201`.

**Falta:** o limite por número não segura quem inventa números, e não há teto de reservas novas por
lava-jato/hora nem alerta para o dono. Com IP real (SEC-02 resolvido) o atacante ainda faz 20 reservas
por hora por IP, o bastante para lotar um lava-jato pequeno (~30 horários/dia) com um celular em 2 h.
Sugestões que continuam valendo: teto por lava-jato/hora com aviso no painel, `PENDING` que expira se o
dono não confirmar, cancelamento em massa por número e (backlog) confirmação do número por código.
@produto decidir os números.

### SEC-04 · Corrigido
`customer.upsert` com `update: {}` e cópia `customer_name`/`customer_whatsapp` na `Booking`
(`createBooking.ts:179-191`); painel e `/reserva` leem a cópia (`src/server/owner/serialize.ts:18`,
`src/server/public/booking.ts:35`).
- Reserva A "Cliente Verdadeiro" (WhatsApp `119555500**`), depois reserva B com o mesmo número e o nome
  "NOME DO ATACANTE". `GET /api/public/bookings/{tokenA}` → `customer.name = "Cliente Verdadeiro"`; painel
  do dia mostra A como "Cliente Verdadeiro" e B como "NOME DO ATACANTE".

### SEC-05 · Corrigido (resíduo Baixo)
- **Link expira 30 dias após o fim** (`src/server/public/booking.ts:14,55`), também no `src/proxy.ts`.
  Reservas criadas no banco com início há 29, 40 e 395 dias: a de 29 d → `GET 200`, `/reserva 200`,
  `cancel 422 CANCEL_WINDOW_CLOSED`; as de 40 d e 395 d → `404` no `GET`, na página e no `cancel`.
- **Job de retenção** (`src/server/maintenance/purge.ts`) por `GET|POST /api/internal/maintenance`:
  sem `Authorization` → `401`; `Bearer wrong` → `401`; segredo certo com um caractere a mais → `401`;
  segredo certo com `Origin` estrangeiro em `POST` → `403`; segredo certo → `200 {"purged":{"anonymizedBookings":1,"deletedCustomers":1,...}}`
  com `Cache-Control: no-store`. A reserva de 395 d ficou com `customerName "Cliente anonimizado"`,
  WhatsApp vazio, placa e modelo `null`, `customerId null`; as de 29 e 40 d ficaram intactas. Sem
  `CRON_SECRET` no processo → `404`. Comparação com `timingSafeEqual`.
- **Exclusão de conta** `DELETE /api/owner/account` (dono `sec-audit-c` com 2 sessões abertas): sem corpo
  → `400`; `Origin` estrangeiro → `403`; sem sessão → `401`; senha errada 5× → `401 INVALID_PASSWORD`, a 6ª →
  `429`. Senha certa → `204` com `Set-Cookie: session=; …; Max-Age=0`. Depois: as **duas** sessões →
  `401` em `/api/auth/me`; `/l/sec-audit-c` e a API pública → `404`; login → `401`; no banco, 0 donos e
  0 lava-jatos com esse e-mail/slug.
- Sessões expiradas e `rate_limit_hit` com mais de 24 h entram no mesmo job; há também purga oportunista
  (1×/hora por instância, `src/server/http.ts:281-294`).

**Resíduo (Baixo, produto + backend):** um pedido de titular avulso (cliente pede para apagar os dados
dele antes dos 12 meses) ainda exige SQL manual; falta a ação no painel. `CRON_SECRET` não tem tamanho
mínimo (Info). Ver também SEC-23.

### SEC-06 · Corrigido (resíduo aceito)
Limites do login agora são 5 falhas por (e-mail + IP), 50 por e-mail e 30 por IP em 15 min.
- 5 falhas de `::1` → a senha certa de `::1` recebe `429 (Retry-After: 848)`, mas a senha certa de outro IP
  → `200`. O bloqueio de um único IP não trava mais o dono.
- Resíduo provado: 50 falhas de 50 IPs diferentes para `sec-audit-b` (`45 × 401`, `5 × 429` pelo limite de
  IP) e a senha certa de um IP novo → `429`. Quem tem 50 IPs (ou forja, ver SEC-02) ainda trava o login
  por 15 min. Aceitável no MVP; atraso progressivo/CAPTCHA fica para depois.

### SEC-07 · Corrigido
`verifyManageToken` compara o texto inteiro com a forma canônica (`src/server/booking/manageToken.ts:15-23`).
Para um token válido (`GET 200`, `/reserva 200`), todas as variantes deram `404` no `GET` e na página:
último caractere +1 e com o bit baixo trocado, `%3D` e `%3D%3D` no fim, `*` e `~` no meio do MAC, MAC
truncado, só o ID, ID com MAC vazio, token de 5000 caracteres.

### SEC-08 · Corrigido
`src/server/secret.ts:121-142`: em produção exige `BOOKING_TOKEN_SECRET` com 32+ caracteres e nunca usa
o banco. Servidor subido com `BOOKING_TOKEN_SECRET=short-secret`: login → `500 INTERNAL_ERROR` (corpo
genérico) e log `BOOKING_TOKEN_SECRET is required in production…`; a página pública, que não usa a
chave, segue `200`. Falha fechada, mas só na primeira requisição que precisa da chave (Info: checar no
boot).

### SEC-09 · Aberto
CSP continua `frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'` em páginas e
APIs. Sem mudança.

### SEC-10 · Corrigido
`handle()` põe `Cache-Control: no-store` em toda resposta de API (`src/server/http.ts:276`). Conferido em
`/api/owner/bookings`, `/api/public/bookings/{token}` (200 e 404), `/api/auth/me`, `/api/auth/login`
(429), `/api/public/car-washes/{slug}` e `/api/internal/maintenance`. `/reserva/{token}` segue com
`private, no-cache, no-store`.

### SEC-11 · Corrigido
`src/server/dates.ts` limita 2000–2100. `GET /api/owner/bookings?date=9999-12-31` → `400` (`fields.date`);
`date=2100-12-31` → `200`; `slots` com 2100-12-31 → `200 {"slots":[]}`; reserva com
`startsAt 9999-12-31T23:59:59Z` → `400` (`fields.startsAt`); bloqueio com `endsAt` no ano 275760 → `400`.
Nenhum 500.

### SEC-12 · Parcial
- Corrigido: `loginSchema.password.max(200)`. Login com senha de 20 MB → `400` em 0,11 s; o scrypt não
  roda mais.
- Falta: `readJson` (`src/server/http.ts:195-206`) e `request.json()` na reserva pública
  (`src/app/api/public/car-washes/[slug]/bookings/route.ts:34`) leem o corpo inteiro. Um `POST` de
  100 MB na rota pública de reserva foi lido e parseado inteiro (`400` em 0,5 s). Várias em paralelo
  pesam na memória em hospedagem própria. Correção: recusar `content-length` > 64 KB e cortar a leitura
  do stream nesse teto, num helper usado por todas as rotas.

### SEC-13 · Aberto
`npm audit` igual: 4 altas (`effect`, `deepmerge-ts`) via CLI `prisma`, fora do runtime.

### SEC-14 · Parcial
Feito: scrypt `N=2^17, r=8, p=1` com os parâmetros no hash e rehash transparente no login
(`src/server/auth/password.ts`), no máximo 4 derivações simultâneas. Hash conferido no banco para os
donos novos. Pendente (produto + backend): troca e recuperação de senha, "sair de todos os
dispositivos", verificação de e-mail e lista de senhas comuns. Ver SEC-20 (efeito colateral do rehash).

### SEC-15 · Parcial
Feito: `logSecurity` (`src/server/securityLog.ts`) com `login_failed`, `rate_limited`, `forbidden_origin`,
`account_deleted`, `maintenance_unauthorized`. No log desta rodada (371 linhas, 205 eventos) não há
nenhum e-mail, IP ou token em claro. Falta: `console.error("Unhandled API error", error)`
(`src/server/http.ts:223`) ainda loga o objeto inteiro (um erro do Prisma traz os valores da consulta),
e não há evento para `public_booking_created`/`public_booking_cancelled` (útil para investigar SEC-03).

### SEC-16 · Corrigido
- `.ics`: `escapeText` agora troca `\r\n|\r|\n` (`src/app/l/[slug]/_lib/calendar.ts:20`).
- Mock fora do bundle: `next.config.ts` inlina `NEXT_PUBLIC_USE_MOCK_API` (`"0"` por padrão). Em
  `.next-seguranca/static` não há `mockGetBooking`, `mockCancel`, `mock-` nem `USE_MOCK_API` (a única
  ocorrência de `12345678` é a string `"0123456789"` de um polyfill do React). No servidor, o código do
  mock só aparece em arquivos `.map`, que não são servidos.
- 404 real: `src/proxy.ts`. `/l/sec-audit-nao-existe-xyz`, `/l/Upper`, `/l/sec-audit-a/extra`,
  `/reserva/abc.def` e links expirados → HTTP `404`.

### SEC-17, SEC-18, SEC-19 · sem mudança
- SEC-17: com cookie e sem `Origin`, `Content-Type: text/plain` → `201` em `POST /api/owner/bays`, inclusive
  com `Sec-Fetch-Site: cross-site`. Continua aceitável pelo `SameSite=Lax` + `Origin` dos navegadores.
- SEC-18: `prisma/seed.mjs` não tem guarda contra produção e grava o hash no formato antigo (ver SEC-20).
- SEC-19: cookie continua `session`.

## Novos achados (rodada 2)

### SEC-20 · Baixo · Enumeração de e-mail por tempo em contas com hash antigo
**Onde:** `src/server/auth/service.ts:226-227` + `src/server/auth/password.ts:279-281`. Para e-mail
inexistente o login roda o hash dummy com `N=2^17`; para um dono com hash no formato antigo
(`scrypt$salt$hash`, `N=2^14`) roda só `N=2^14`, 4× mais rápido. O rehash só acontece quando o dono
acerta a senha, e o `prisma/seed.mjs` ainda grava no formato antigo.

**Evidência (provado):** login com senha errada, 4 vezes cada, IPs diferentes:
```
sec-audit-d (hash antigo)   média 0,118 s
sec-audit-a (hash novo)     média 0,401 s
e-mail inexistente          média 0,377 s
```
No banco de dev, 2 donos que não são de teste ainda têm hash antigo.

**Impacto:** quem testa uma lista de e-mails descobre quais são donos cadastrados que não fizeram login
desde a troca de parâmetros (contas mais antigas e menos vigiadas), e foca o ataque de senha nelas. Os
limites de login reduzem a velocidade, mas cada e-mail custa só uma tentativa.

**Correção sugerida (backend):** quando o hash guardado usa parâmetros mais fracos e a senha está errada,
rodar também uma derivação dummy com os parâmetros atuais (tempo igual ao do e-mail inexistente);
atualizar o seed para o formato novo. **Regressão (qa):** tempo do login errado para conta com hash
antigo ≥ 80% do tempo para e-mail inexistente.

### SEC-21 · Baixo · Limite por WhatsApp como bloqueio dirigido
**Onde:** `src/server/booking/createBooking.ts:164-178`.

**Evidência (provado):** 3 reservas com o WhatsApp `119777700**` e nome qualquer → a 4ª, mesmo com outro
nome, recebe `409 TOO_MANY_ACTIVE_BOOKINGS` "Você já tem 3 reservas ativas neste lava-jato…".

**Impacto:** quem sabe o WhatsApp de um cliente (ex.: um concorrente, um ex) faz 3 reservas falsas com o
número dele e o cliente verdadeiro não consegue mais reservar online naquele lava-jato; a mensagem ainda
diz a ele que "já tem 3 reservas". A resposta também confirma a terceiros que aquele número já tem 3
reservas ativas ali. Baixo porque o cliente consegue falar com o lava-jato e o dono vê as reservas.

**Correção sugerida (produto + backend):** mostrar no painel as reservas agrupadas por número com
"cancelar todas"; mensagem neutra ("não foi possível reservar por aqui, fale com o lava-jato"); a médio
prazo, confirmação do número (código no WhatsApp) para reservas acima da primeira.

### SEC-22 · Info · Repetição idempotente devolve o token sem conferir o pedido
**Onde:** `src/server/booking/createBooking.ts:99-109` e `:44-47`. Se o `idempotencyKey` já existe no mesmo
lava-jato, a resposta `200` traz a reserva existente **com o `manageToken`**, sem conferir se o corpo
(WhatsApp, horário, serviço) é o mesmo. A chave só exige 8 a 100 caracteres.

**Por que Info:** o frontend gera `crypto.randomUUID()` (`src/components/booking/BookingFlow.tsx:153`), que
não dá para adivinhar, e a chave não aparece em URL nem em log. Vira problema se um cliente futuro
(app, integração) usar chaves previsíveis. **Endurecimento (backend):** exigir formato UUID
(`z.uuid()`) e, na repetição, devolver o token só se `customerWhatsapp` e `startsAt` baterem.

### SEC-23 · Info · `cancel_reason` não é anonimizado
**Onde:** `src/server/maintenance/purge.ts:50-60`. A purga limpa nome, WhatsApp, placa e modelo, mas não
`cancelReason`, texto livre que o dono escreve ao cancelar ("cliente João não atende no 11 9…").
**Correção (backend):** incluir `cancelReason: null` na anonimização.

### SEC-24 · Info · Erro de prerender em `/reserva/[token]` no log de produção
**Evidência (provado):** a cada token novo aberto, o log do `next start` mostra
`Error: Route "/reserva/[token]": Next.js encountered the unstable value new Date() while prerendering`
seguido de `NEXT_STATIC_GEN_BAILOUT` e `Error revalidating the page in the background`. Vem de
`bookingExists`/`loadBooking` (`src/app/reserva/[token]/page.tsx:23-27,49-52`) chamando
`getPublicBooking`, que usa `new Date()`. A página continua respondendo certo (conferido: depois do
cancelamento a página mostrou "Cancelada" na hora).

**Impacto:** não é falha de segurança, mas enche o log de erros com stack e esconde os eventos de
segurança (SEC-15) no meio do ruído. **Correção (frontend):** `await connection()` antes de ler a reserva
em `BookingContent` (ou passar `now` de fora do trecho em cache).

## Lado cliente depois do redesenho (rodada 2)

Revisado o código atual de `src/app/` (exceto `api/`) e `src/components/`, mais o HTML/RSC servido:
1. **XSS:** nenhum `dangerouslySetInnerHTML`, `innerHTML`, `eval`, `new Function`, `document.cookie` ou
   `javascript:` no código do app (as 2 ocorrências de `dangerouslySetInnerHTML` no bundle são internas do
   Next). Teste com perfil malicioso em `sec-audit-a`: nome `… </script><script>alert(1)</script>`,
   `about` com `<script>` e `<img onerror>`, endereço com `"><svg onload=…>` → no HTML de `/l/sec-audit-a`
   tudo sai escapado (`&lt;script&gt;`), zero ocorrências cruas. `instagram: "javascript:alert(1)"` →
   `400`.
2. **hrefs externos:** 14 `target="_blank"`, 14 `rel="noopener noreferrer"`; `window.open` com
   `noopener,noreferrer`. `wa.me`, Instagram e Google Maps com prefixo `https://` fixo e
   `encodeURIComponent` (`src/app/l/[slug]/_lib/contact.ts`). O endereço malicioso virou
   `query=Rua%20%22%3E%3Csvg…`. Nada do dono vira URL livre.
3. **`/reserva/[token]`:** `<meta name="robots" content="noindex, nofollow">` e
   `<meta name="referrer" content="no-referrer">` no HTML servido; WhatsApp e placa do cliente não
   aparecem no HTML nem no payload RSC (0 ocorrências).
4. **Token:** fica só na URL `/reserva/…` e na memória do React; nenhum `localStorage`/`sessionStorage`; não
   há analytics nem script de terceiros (nenhum `next/script`, `gtag`, Sentry etc.).
5. **Segredos no bundle:** nenhum `DATABASE_URL`, `BOOKING_TOKEN_SECRET`, `CRON_SECRET` ou URL `postgres://`
   em `.next-seguranca/static`.
6. **Cache da página pública:** depois de `PUT /api/owner/car-wash`, `/l/sec-audit-a` mostrou o nome novo na
   requisição seguinte (`revalidateTag` funcionando).

## Como o teste foi feito e limpeza (rodada 2)

- Servidor parado pelo PID ao final (conferido: porta 3400 sem resposta). Um segundo `next start` curto,
  com segredo de 12 caracteres e sem `CRON_SECRET`, foi usado só para SEC-08 e o `404` da manutenção, e
  também parado.
- Dados criados: lava-jatos/donos `sec-audit-a..d`, boxes, serviços, horários, 1 bloqueio, 17 reservas
  (3 inseridas direto no banco com datas antigas para testar expiração e purga). O hash de
  `sec-audit-b` e `sec-audit-d` foi trocado para o formato antigo para SEC-20.
- Limpeza: script com `@prisma/client` apagou as 17 reservas e os lava-jatos `sec-audit-*` (resto em
  cascata) e 264 linhas de `rate_limit_hit` cujos buckets batem com o HMAC dos IPs/e-mails usados no teste.
  Conferido: nenhum `sec-audit*` restante; `joao`, `zezinho` e `teste-um` intactos. Segredos de teste,
  cookies e tokens apagados do scratchpad.
- Sobra a pasta de build `.next-seguranca/` (ignorada pelo git).

## Rodada 3 · revisão do líder por leitura de código (2026-11-27, sem prova prática)

Hospedagem decidida: **Vercel**. O Node do ambiente estava travando (SIGSEGV), então esta passada foi só
por leitura de código. Falta a prova prática da segurança antes de mudar o status oficial na tabela.

- **SEC-02:** `getClientIp` (`src/server/rateLimit.ts`) usa `x-vercel-forwarded-for` e depois
  `x-real-ip` quando `VERCEL` está definida e não há `TRUSTED_PROXY_HOPS`. `CLIENT_IP_HEADER` explícito
  tem prioridade. A Vercel define esses headers e sobrescreve o `X-Forwarded-For` que vem do cliente,
  então na Vercel o IP não é forjável. Status proposto: **Corrigido (Vercel)**. Resíduo Info: fora da
  Vercel e sem proxy, o app continua dependendo de configuração correta (documentado em `docs/api.md`,
  seção "Deploy (Vercel)").
- **Implementados pelo backend, ainda sem reverificação prática:**
  - SEC-03: teto de 30 reservas públicas por lava-jato por hora.
  - SEC-12: corpo acima de 16 KB → 413.
  - SEC-15: o log de erro registra só nome, mensagem e stack.
  - SEC-20: derivação dummy com os parâmetros atuais quando o hash é antigo; o seed grava no formato novo.
  - SEC-21: mensagem neutra no 409.
  - SEC-22: idempotency key UUID, e a repetição confere os dados antes de devolver o token.
  - SEC-23: a purga também zera `cancelReason`.

  A QA cobriu SEC-03, 12, 21, 22 e 23 em `tests/api/security.suite.ts` (verde em 27/11).

## Rodada 4 · auditoria da US14 (avisos por WhatsApp, revisão de código em 27/11)

Escopo analisado: `src/app/api/internal/notifications/dispatch/route.ts`,
`src/app/api/public/bookings/[token]/notifications/route.ts`, `src/server/notifications/*`,
`src/server/public/booking.ts`, `src/server/maintenance/purge.ts`,
`src/components/booking/CustomerForm.tsx` e `src/app/reserva/[token]/ManageBooking.tsx`.

- **Autenticação interna (`/api/internal/notifications/dispatch`):** usa `requireCronSecret`
  (`src/server/internalAuth.ts`): responde `404` quando `CRON_SECRET` não está definida e valida
  `Authorization: Bearer <CRON_SECRET>` com `timingSafeEqual`. Sem vazamento do segredo.
- **Consentimento público (`PUT /api/public/bookings/[token]/notifications`):** protegido por
  `handle()` (`assertSameOrigin`, `Cache-Control: no-store`, limite de 16 KB em `readJson`), rate
  limit de `20/IP/h` (`public-notifications:ip:*`) e `findByToken` (HMAC válido, não expirado e não
  anonimizado). Desligar o opt-in chama `skipPendingNotifications`.
- **SSRF / injeção na Meta Cloud API (`src/server/notifications/provider.ts`, `templates.ts`):**
  URL fixa `https://graph.facebook.com/v21.0/.../messages` com `encodeURIComponent(phoneNumberId)`,
  timeout de 8 s (`AbortSignal.timeout`), erro truncado a 120 chars sem ecoar `WHATSAPP_ACCESS_TOKEN`
  nem telefone, e parâmetros limpos por `cleanParam`. O `logProvider` registra apenas `kind` e os
  4 últimos dígitos.
- **Idempotência e concorrência (`src/server/notifications/outbox.ts`):** `UNIQUE(booking_id, kind)`
  no banco e claim atômico (`updateMany` com `status: "PENDING"` e `attempts` esperado) evitam
  envio duplicado em corridas.
- **LGPD (`src/server/maintenance/purge.ts`):** `purgeExpiredData` apaga linhas de `notification`
  junto com a anonimização de reservas com mais de 12 meses e zera `whatsappOptIn`, `whatsappOptInAt`
  e `whatsappOptOutAt`.
- **Observações informativas (sem impacto de segurança):**
  - `cancelPublicBooking` (`src/server/public/booking.ts`) não chama `skipPendingNotifications`
    imediatamente no cancelamento pelo cliente, mas `isStillRelevant` (`outbox.ts`) descarta com
    `SKIPPED` (`stale`) antes de enviar.
  - Em produção é obrigatório definir `APP_BASE_URL` (checklist em `docs/ops/vercel-deploy.md`), pois
    o fallback em `appBaseUrl()` é `http://localhost:3000`.

Resultado US14 (leitura de código): **0 Crítico · 0 Alto · 0 Médio · 0 Baixo**.

## Rodada 5 · auditoria da US15 (busca pública, `/` e `/para-lava-jatos`, revisão de código em 28/11)

Escopo analisado: `src/app/api/public/car-washes/route.ts`, `listPublicCarWashes` em
`src/server/public/carWash.ts`, `src/app/page.tsx` e `src/app/para-lava-jatos/page.tsx` (além de
`src/server/http.ts`, `src/app/home-copy.ts`, `src/components/site/PhonePreview.tsx` e
`next.config.ts`).

- **Exposição de dados sensíveis (LGPD / A01):** `listPublicCarWashes` usa `select` explícito
  retornando apenas `slug`, `name`, `neighborhood`, `city`, `state`, `about` e até 3 serviços ativos
  (`id`, `name`, `durationMinutes`, `priceCents`, além de `minPriceCents` e `serviceCount`). Não
  expõe e-mail do dono (`Owner`), `ownerWhatsapp`, `addressLine`, `instagram` nem dados de clientes
  ou reservas. Só lista lava-jatos prontos para reservar (com serviço ativo, box ativo e horário
  cadastrado). `/para-lava-jatos` e `PhonePreview` são puramente estáticos (`partnerCopy`), sem
  consultas ao banco.
- **Limites contra abuso/DoS na busca (`q`):** `listPublicCarWashes` limita o termo `q` a
  `MAX_SEARCH_LENGTH = 80` caracteres (`trim().slice(0, 80)`) e restringe a resposta a
  `MAX_DIRECTORY_RESULTS = 24` registros (`take: 24`).
- **XSS / Injeção (A03):** a busca usa exclusivamente Prisma ORM com `contains` parametrizado (sem
  SQL bruto). Em `src/app/page.tsx`, `searchParams.q` e os campos do lava-jato são renderizados apenas
  como texto JSX e `defaultValue` de `<input>`, escapados pelo React, sem `dangerouslySetInnerHTML`.
  Links de perfil usam `/l/${carWash.slug}` (validado por `SLUG_PATTERN`). `/para-lava-jatos` tem
  apenas texto estático e rotas internas fixas.
- **Headers (`handle()` / `Cache-Control` / A05):** `GET /api/public/car-washes` passa por `handle()`
  (`src/server/http.ts`), garantindo `await connection()`, tratamento padronizado de erros sem vazar
  stack e `Cache-Control: no-store`. `/` usa `await connection()` em `MarketplaceHeroAndDirectory` e
  tanto `/` quanto `/para-lava-jatos` recebem os headers globais de `next.config.ts`
  (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, CSP e HSTS
  em produção).
- **Observações informativas (sem impacto no MVP):**
  - `GET /api/public/car-washes` e `GET /?q=...` não possuem rate limit por IP, e a busca usa
    `contains` (`ILIKE '%...%'`) em 5 campos com `OR` (incluindo relação `services`). No MVP atual é
    aceitável pelo volume, mas com o crescimento da base recomenda-se adicionar rate limit por IP na
    API de busca e/ou índice `pg_trgm` (ou cache curto) para evitar carga excessiva de CPU no
    PostgreSQL.

Resultado US15 (leitura de código): **0 Crítico · 0 Alto · 0 Médio · 0 Baixo**.

## Rodada 6 · auditoria da US16 e busca por cidade (revisão de código em 28/11)

Escopo analisado:
- **US16 (expiração de `PENDING`):** `src/server/booking/expirePending.ts`,
  `src/server/booking/createBooking.ts`, `src/server/owner/bookings.ts`,
  `src/server/owner/serialize.ts`, `src/server/public/booking.ts`,
  `src/server/public/availability.ts`, `src/app/api/internal/maintenance/route.ts`,
  `src/server/notifications/outbox.ts`, `src/app/reserva/[token]/ManageBooking.tsx`,
  `src/components/owner/BookingCard.tsx` e `src/components/booking/BookingSummary.tsx`.
- **Busca por cidade/região:** `src/server/public/carWash.ts` (`listPublicCarWashes`,
  `listPublicCities`), `src/app/api/public/car-washes/route.ts` e `src/app/page.tsx`.

Achados e verificações:
- **Corrida na expiração preguiçosa (A04 / integridade):** `expirePendingBookings`
  (`src/server/booking/expirePending.ts`) usa `tx.booking.updateManyAndReturn` em transação com
  `status: "PENDING"` e `pendingExpiresAt: { lte: now }`. No PostgreSQL, chamadas concorrentes
  adquirem lock de linha e a segunda reavalia `status = "PENDING"`, atualizando 0 linhas; não há
  duplo cancelamento nem envio duplicado de `BOOKING_EXPIRED` (que também é protegido por
  `UNIQUE(booking_id, kind)` e `skipDuplicates: true` em `enqueueNotification`).
  `revalidatePublicPage` e `scheduleDispatch` só executam quando `expired.length > 0`.
- **Confirmação após prazo (`409`):** `transitionBooking` (`src/server/owner/bookings.ts`) chama
  `expirePendingBookings(new Date(), carWash.id)` antes do `updateMany` condicional em
  `status: { in: [...rule.from] }` (`["PENDING"]` para `confirm`). Se já venceu (ou expirou em
  corrida), `result.count === 0` e retorna `409 INVALID_TRANSITION`. O mesmo ocorre em
  `cancelPublicBooking` (`src/server/public/booking.ts`), e `slotsForDate`/`listDays`
  (`src/server/public/availability.ts`) também expiram `PENDING` vencidas antes de calcular slots.
- **`pendingExpiresAt` e LGPD / PII:** `pendingExpiresAt` é apenas timestamp ISO (`string | null`)
  em `createBooking.ts`, `owner/serialize.ts` e `public/booking.ts`, sem vazamento de PII.
  `/reserva/[token]` continua exibindo apenas `customer.name` (sem WhatsApp, placa ou modelo).
- **Busca por cidade/região (`listPublicCarWashes`, `listPublicCities`, `A01` / `A03` / LGPD):**
  ambas usam exclusivamente Prisma ORM (`db.carWash.findMany`) com `where` estático
  (`acceptingBookingsWhere`, `city: { not: null }`), sem SQL bruto; o filtro por `query` e `city`
  (`normalizeSearch` NFD) roda em memória. Os `select` são explícitos e não expõem e-mail do dono,
  `ownerWhatsapp`, `addressLine`, `instagram`, clientes nem reservas.
- **XSS nas telas (`ManageBooking.tsx`, `BookingCard.tsx`, `BookingSummary.tsx`, `src/app/page.tsx`):**
  todos os valores dinâmicos e parâmetros `q`/`city` são renderizados como texto JSX ou atributos
  escapados pelo React, sem `dangerouslySetInnerHTML`. `buildHomeHref` usa `URLSearchParams`
  gerando apenas URLs relativas `/?...`; links de perfil usam `/l/${carWash.slug}` e o link
  `wa.me/55${booking.customer.whatsapp}` em `BookingCard.tsx` usa telefone validado por `^\d{10,11}$`.
- **Observações informativas (sem impacto no MVP):**
  - `listPublicCarWashes` e `listPublicCities` carregam em memória todos os lava-jatos elegíveis (e
    serviços ativos em `listPublicCarWashes`) a cada requisição, sem paginação no banco nem rate
    limit por IP em `GET /api/public/car-washes` e `/`. Aceitável no MVP; recomenda-se filtro/paginação
    no banco e rate limit/cache conforme a base crescer.
  - Em `src/app/page.tsx`, `query` e `city` de `searchParams` não são truncados antes de renderizar
    no `heading`/`emptySearch` (apenas dentro de `listPublicCarWashes` com `MAX_SEARCH_LENGTH = 80`).

Resultado US16 e busca por cidade (leitura de código): **0 Crítico · 0 Alto · 0 Médio · 0 Baixo**.

## Rodada 7 · auditoria da US17 (busca dinâmica, geocoding e "Perto de mim", revisão de código em 28/11)

Escopo analisado: `src/server/public/geocode.ts`, `src/server/owner/carWash.ts`,
`src/server/public/carWash.ts`, `src/app/api/public/car-washes/route.ts`,
`src/components/site/CarWashDirectorySearch.tsx`, `src/app/l/[slug]/_lib/contact.ts` (`buildMapUrl`)
e `next.config.ts` (`Permissions-Policy`).

- **SSRF / redirect / timeout no Nominatim (`src/server/public/geocode.ts`):**
  - URL base fixa (`https://nominatim.openstreetmap.org/search`), com entrada do endereço inserida
    exclusivamente via `url.searchParams.set("q", query)` — sem possibilidade de troca de host,
    esquema ou caminho.
  - `redirect: "error"` bloqueia redirecionamentos HTTP para destinos arbitrários/internos.
  - `AbortSignal.timeout(2000)` limita a chamada a 2 s; erros de rede, status não-OK ou JSON
    inválido retornam `null` (best-effort) sem lançar exceção nem vazar resposta externa.
  - Coordenadas retornadas pelo Nominatim são validadas (`Number.isFinite`, `lat` em `[-90, 90]`,
    `lng` em `[-180, 180]`) antes de serem persistidas.
  - `if (process.env.NODE_ENV === "test") return null;` garante ausência de chamadas externas em
    ambiente de teste.
- **Validação de `lat`/`lng` (`src/app/api/public/car-washes/route.ts` e `src/server/public/carWash.ts`):**
  - `parseCoordinate` rejeita `NaN`, `Infinity`, valores não numéricos e fora de `[-90, 90]` (`lat`)
    ou `[-180, 180]` (`lng`), retornando `400 VALIDATION_ERROR`. Exige `lat` e `lng` juntos
    (`(lat === null) !== (lng === null)` → `400`).
  - `listPublicCarWashes` revalida com `isValidCoordinates` antes do cálculo Haversine, que usa
    `Math.min(1, Math.sqrt(a))` para evitar `NaN` por erro de ponto flutuante e arredonda
    `distanceKm` a 1 casa decimal.
- **Exposição de dados e integridade (`src/server/public/carWash.ts` e `src/server/owner/carWash.ts`):**
  - `listPublicCarWashes` inclui `addressLine` na busca e no retorno (`PublicCarWashSummary`), o que
    é intencional na US17 (endereço comercial público do lava-jato, já visível em `/l/[slug]`).
  - `latitude` e `longitude` são usados apenas no cálculo de distância no servidor e não são
    expostos no payload público; e-mail do dono, `ownerWhatsapp`, `Customer` e `Booking` continuam
    ausentes da listagem pública.
  - `updateOwnerCarWash` valida o corpo com `putSchema` (Zod), sem mass assignment de `latitude`,
    `longitude`, `slug` ou `id`.
- **XSS e privacidade na UI (`src/components/site/CarWashDirectorySearch.tsx` e `contact.ts`):**
  - `buildMapUrl` usa prefixo fixo `https://www.google.com/maps/search/?api=1&query=` com
    `encodeURIComponent(address)`, e o link usa `target="_blank" rel="noopener noreferrer"`.
  - Sugestões do dropdown, cards, mensagens de erro e termos de busca são renderizados apenas como
    texto JSX (escapados pelo React), sem `dangerouslySetInnerHTML`. `buildHomeHref` gera apenas
    URLs relativas `/?...` via `URLSearchParams`.
  - A geolocalização do navegador (`navigator.geolocation`) só é solicitada mediante clique em
    "Perto de mim", fica apenas em estado React (não é salva em storage nem na URL do navegador) e
    as respostas da API seguem com `Cache-Control: no-store` via `handle()`.
- **Header `Permissions-Policy` (`next.config.ts:7`):**
  - Alterado de `geolocation=()` para `camera=(), microphone=(), geolocation=(self)`. A sintaxe está
    correta pela especificação, libera geolocalização apenas para a própria origem (`self`) para o
    botão "Perto de mim" e mantém câmera e microfone bloqueados.

Resultado US17 (leitura de código): **0 Crítico · 0 Alto · 0 Médio · 0 Baixo**.

## Rodada 8 · auditoria SEO P0/P1 (revisão de código em 28/11)

Escopo analisado: `src/components/seo/JsonLd.tsx`, `src/app/sitemap.ts`, `src/app/robots.ts`,
`src/app/site.ts`, `src/app/layout.tsx`, `src/app/page.tsx`, `src/app/l/[slug]/page.tsx`,
`src/app/para-lava-jatos/page.tsx`, `src/app/dashboard/layout.tsx`, `src/app/entrar/page.tsx`,
`src/app/cadastro/page.tsx`, `src/app/reserva/[token]/page.tsx` e `listIndexableCarWashSlugs`
(`src/server/public/carWash.ts`).

- **XSS / escape em JSON-LD (`src/components/seo/JsonLd.tsx`):**
  - `JsonLd` serializa o objeto com `JSON.stringify(data).replace(/</g, "\\u003c")`, bloqueando
    quebra de tag `</script>` e injeção de HTML/script mesmo quando campos controlados pelo dono
    (`carWash.name`, `about`, `addressLine`, `services[].name` em `buildAutoWashJsonLd`) contêm
    `<` ou `</script>`.
  - `buildFaqJsonLd` em `/` e `/para-lava-jatos` e `websiteJsonLd` em `/` usam apenas textos
    estáticos e constantes do site (`SITE_NAME`, `SITE_URL`).
- **Ausência de PII de clientes e tokens no sitemap e no JSON-LD:**
  - `src/app/sitemap.ts` lista apenas rotas públicas estáticas (`/`, `/para-lava-jatos`,
    `/privacidade`, `/termos`) e `/l/${slug}` via `listIndexableCarWashSlugs()`, que seleciona
    somente `{ slug, updatedAt }` dos lava-jatos ativos e prontos para reserva. Nenhuma rota
    `/reserva/[token]`, `/dashboard`, `/entrar`, `/cadastro` ou `/api/` aparece no sitemap.
  - `buildAutoWashJsonLd` (`src/app/l/[slug]/page.tsx`) expõe apenas dados comerciais públicos do
    lava-jato (`name`, `url`, `description`, `telephone` comercial `ownerWhatsapp`, `sameAs`
    Instagram, endereço comercial, horários de funcionamento, `priceRange` e `makesOffer` dos
    serviços). Nenhum dado de cliente (`Customer`, `Booking`), `manageToken`, `Owner.email` ou
    `carWash.id` é incluído.
- **`noindex` em rotas privadas/auth e `robots.ts`:**
  - `src/app/dashboard/layout.tsx`, `src/app/entrar/page.tsx`, `src/app/cadastro/page.tsx` e
    `src/app/reserva/[token]/page.tsx` definem `robots: { index: false, follow: false }` (e
    `/reserva/[token]` mantém `referrer: "no-referrer"`).
  - `src/app/page.tsx` aplica `robots: { index: false, follow: true }` quando há filtro `?q=` ou
    `?city=`, mantendo `alternates: { canonical: "/" }`.
  - `src/app/robots.ts` bloqueia `/dashboard`, `/dashboard/`, `/reserva/`, `/api/`, `/entrar` e
    `/cadastro`, mantendo `sitemap: "${SITE_URL}/sitemap.xml"`.
- **Segurança de `APP_BASE_URL` (`src/app/site.ts`):**
  - `SITE_URL` usa `process.env.APP_BASE_URL` (variável de ambiente do servidor, com `.replace(/\/+$/, "")`)
    e fallback seguro `https://www.reservajato.com.br` — nunca confia em headers `Host` ou
    `X-Forwarded-Host` da requisição, evitando *Host Header Injection* e envenenamento de URLs
    canônicas, `sitemap.xml`, `robots.txt` e JSON-LD.

Resultado auditoria SEO P0/P1 (leitura de código): **0 Crítico · 0 Alto · 0 Médio · 0 Baixo**.

## Rodada 9 · auditoria AppSec (#20 `/como-funciona` e #23 WhatsApp `template`/`text`/`auto`, revisão de código em 28/11)

Escopo analisado:
- **#20 (`/como-funciona`):** `src/app/como-funciona/page.tsx`, `src/app/como-funciona/copy.ts`,
  `src/components/site/OperationWalkthrough.tsx`.
- **#23 (WhatsApp Cloud API e textos):** `src/lib/text.ts`, `src/server/notifications/templates.ts`,
  `src/server/notifications/provider.ts`.

Achados e verificações:
- **Ausência de vazamento de tokens e telefones em `provider.ts` (`template`, `text` e `auto`):**
  - `logProvider` registra apenas `kind` e os 4 últimos dígitos (`to=***${message.to.slice(-4)}`).
  - `sendMetaPayload` descarta o erro bruto do `fetch` em caso de falha/timeout (lançando apenas
    `"meta request timed out"` ou `"meta request failed"`), sem ecoar `WHATSAPP_ACCESS_TOKEN`, URL
    ou telefone. Em respostas não-OK da Meta, `MetaHttpError` guarda apenas `status`, `code` e os
    primeiros 120 caracteres de `body.error.message` normalizados.
  - Os três modos (`template`, `text` e `auto` com fallback em `code === 131047`) passam pelo mesmo
    `sendMetaPayload` com `AbortSignal.timeout(8000)` e URL fixa `https://graph.facebook.com/...`.
- **Sanitização em `formatNotificationText` e `templateParameters` (`templates.ts`, `text.ts`):**
  - `cleanParam` remove `\r`, `\n` e `\t`, colapsa espaços múltiplos e limita a 60 caracteres para
    `customerFirstName`, `carWashName` e `when`, preservando `link` intacto.
  - `formatNotificationText` reutiliza `templateParameters`, herdando a sanitização de `cleanParam`
    também no modo `text`/`auto`. `buildTextPayload` define `preview_url: false`, evitando que o
    crawler de prévia do WhatsApp acesse o link privado `/reserva/{token}`.
  - `normalizeSearchText` (`src/lib/text.ts`) faz apenas normalização NFD e remoção de diacríticos,
    sem ReDoS ou efeitos colaterais.
- **XSS e exposição de dados em `/como-funciona` (#20):**
  - `page.tsx` e `OperationWalkthrough.tsx` são puramente estáticos/interativos com estado local e
    textos fixos de `copy.ts`, sem consultas ao banco, sem `searchParams`, sem
    `dangerouslySetInnerHTML`, sem `storage` e sem links externos livres (apenas `<Link href="/">`
    e `<Link href="/para-lava-jatos">`). Todos os dados exibidos no simulador são fictícios.

Resultado #20 e #23 (leitura de código): **0 Crítico · 0 Alto · 0 Médio · 0 Baixo**.

## Rodada 10 · busca do diretório em SQL bruto (`$queryRaw`, paginação, migrations 20261128120000–120200, revisão em 28/11)

Escopo: `src/server/public/carWash.ts` (`listPublicCarWashesPage`, `listPublicCities`, `listIndexableCarWashSlugs`), `src/server/public/carWashSearch.ts`, `src/app/api/public/car-washes/route.ts` (`limit`/`offset`) e migrations `20261128120000_directory_search`, `..._rank_keys`, `..._bookable_flag`. Testes por `curl` contra o dev na porta 3000 (só leitura). O banco `reservajato_test` não estava acessível nesta sessão (sem `DATABASE_URL` de teste exposto ao agente), então os testes de carga com `prisma/scripts/seed-perf.mjs` ficam "a confirmar".

**Aprovado (sem achado):**
- **SQL injection (A03):** todo input entra por `Prisma.sql` como parâmetro (`${like}`, `${token}`, `${cityKey}`, `${lat}::float8`, `${rowLimit}::int`); `Prisma.join` só une fragmentos `Prisma.sql`; nenhum `$queryRawUnsafe`/`Prisma.raw`. `carWashSearch.ts` também é parametrizado. Prova: `q=' OR 1=1--` e `q=a');DROP TABLE car_wash;--` → `200` com `carWashes: []` e a tabela segue respondendo.
- **Curingas do LIKE:** `escapeLike` (`carWash.ts:97`) escapa `\`, `%` e `_` (escape padrão `\` do Postgres). Prova: `q=%`, `q=_` e `q=\` → `200` com `carWashes: []` (sem escape listariam tudo).
- **Limites de entrada:** `q` truncado em 80 caracteres e 6 tokens (`carWash.ts:141-145`); `q` de 5000 caracteres e 500 tokens → `200` em ~30 ms. `limit` 1..48 e `offset` 0..100000 validados na rota (`route.ts:19-29`): `limit=49`, `limit=1.5`, `offset=-1`, `offset=100001` → `400 VALIDATION_ERROR` sem stack trace. Clamp repetido no serviço (`carWash.ts:146-150`).
- **Vazamento de dados:** o `SELECT` lista colunas explícitas e o mapeamento devolve só `slug,name,addressLine,neighborhood,city,state,about,distanceKm,minPriceCents,serviceCount,services`. Nada de `status`, `source`, `source_id`, `imported_at`, `owner_whatsapp`, e-mail ou `id` interno (conferido no JSON real). Listagem e cidades filtram `status IN ('ACTIVE')` e `bookable`.
- **Triggers:** `car_wash_compute_search` e `service_refresh_car_wash_search` são `plpgsql` **SECURITY INVOKER** (sem `SECURITY DEFINER`), então não há escalada de privilégio por `search_path`. `set_config('pg_trgm.word_similarity_threshold', ..., true)` é local à transação.
- **Extensões:** `pg_trgm`, `unaccent`, `cube` e `earthdistance` são extensões contrib "trusted" (PG13+) e suportadas no Neon; a migration não pede superusuário nem cria função privilegiada.

| # | Sev. | Achado | Evidência | Impacto | Correção sugerida | Dono | Status |
|---|------|--------|-----------|---------|-------------------|------|--------|
| R10-1 | Médio | Página/API por slug e criação de reserva **ignoram `status`** | `findCarWashBySlug` (`carWash.ts:7`) e `getPublicCarWash` (`carWash.ts:306`) buscam só por `slug`; `createBooking.ts:113` usa `findCarWashBySlug`. Também `listIndexableCarWashSlugs` (`carWash.ts:296-301`) não filtra `status` (sitemap) | Ao carregar a base nacional, um cadastro `UNCLAIMED`/`CLAIM_PENDING`/`REMOVED` continua acessível em `/l/<slug>` e em `GET /api/public/car-washes/<slug>`, com `ownerWhatsapp`/`instagram` de origem importada. Se ficar `bookable`, aceita reserva em nome de quem não é dono. `REMOVED` continua no sitemap (problema LGPD/remoção a pedido) | Filtrar `status: "ACTIVE"` (ou um conjunto explícito por rota) em `findCarWashBySlug`, `getPublicCarWash`, `listIndexableCarWashSlugs` e no fluxo de reserva/slots; `REMOVED` → 404. Teste de regressão com um registro de cada status | `@backend` (teste: `@qa`) | **Corrigido** (revalidado em runtime na Rodada 12, 30/11: ver "Revalidação R10-1" abaixo da tabela da Rodada 12) |
| R10-2 | Baixo | Diretório público **sem rate limit** e com 3–4 queries por requisição | 30 requisições paralelas `q=lavajto polimnto cristl ...&offset=100000` → 30× `200`, sem `429`. Cada chamada roda probe + página (+ fallback do "perto de mim") + `listPublicCities` (`GROUP BY` na tabela inteira, sem cache) | Com ~50 mil registros, o caminho fuzzy (`<%` + `word_similarity` em todas as linhas candidatas e `ORDER BY relevance` + `OFFSET` até 100000) pode ficar caro; um script simples gera carga no Neon (custo/latência). Medição em 50k **a confirmar** | Rate limit por IP no GET do diretório (reusar `clientKey`/`rateLimit`); cache curto de `listPublicCities` (revalidate 60–300 s); avaliar `offset` máximo menor (ex.: 1000) ou keyset; rodar `seed-perf.mjs 50000` + `EXPLAIN ANALYZE` no `reservajato_test` | `@backend` (medição: `@qa`) | Aberto |
| R10-3 | Informativo | `limit`/`offset` aceitam notação não decimal | `limit=0x10` e `limit=1e1` → `200` (via `Number()`) | Nenhum (valor continua inteiro e dentro da faixa) | Opcional: validar com `/^\d+$/` | `@backend` | Aberto |

## Rodada 11 · auditoria AppSec do webhook WhatsApp (revisão de código em 28/11)

Escopo analisado: `src/app/api/webhooks/whatsapp/route.ts` e alterações em
`src/server/notifications/provider.ts` (`getMessageMode` com padrão `"auto"`,
`normalizeBrazilWhatsAppRecipient` e `sendWhatsAppText`).

**Verificado e OK:**
- **Comparação em tempo constante (`timingSafeEqual`):** `safeEqualText` (`route.ts:12-17`) usa
  `timingSafeEqual` (com checagem prévia de tamanho) tanto na validação de `hub.verify_token` (`GET`,
  linha 104) quanto na assinatura HMAC-SHA256 `x-hub-signature-256` (`POST`, linha 121). O `GET`
  falha fechado (`404` sem `WHATSAPP_VERIFY_TOKEN`) e responde `challenge` com
  `Content-Type: text/plain; charset=utf-8`.
- **Não exposição de tokens ou telefones completos:** `logProvider` e `sendWhatsAppText` (modo log)
  em `provider.ts` registram apenas `***${to.slice(-4)}`. `sendMetaPayload` descarta erros brutos de
  `fetch`, limita `MetaHttpError` a `status`, `code` e 120 caracteres de `body.error.message`, e
  envia `preview_url: false` (impedindo prévia do link `/reserva/{token}`). A resposta do `POST`
  retorna apenas `{ received: true, handled }` e a busca filtra `anonymizedAt: null`.
- **`normalizeBrazilWhatsAppRecipient` (`provider.ts:51-53`):** regex ancorada e limitada
  (`/^(55\d{2})([6-9]\d{7})$/`), sem risco de ReDoS.

| # | Sev. | Achado | Onde | Impacto | Correção sugerida | Dono | Status |
|---|------|--------|------|---------|-------------------|------|--------|
| R11-1 | Médio | `POST` do webhook **falha aberto** quando `WHATSAPP_APP_SECRET` não está definida | `src/app/api/webhooks/whatsapp/route.ts:134-148` | Sem `WHATSAPP_APP_SECRET` no ambiente, o `POST` ignora a checagem HMAC e aceita requisições não autenticadas para desligar `whatsappOptIn` (`parar`), cancelar notificações pendentes ou disparar mensagens WhatsApp com link da reserva para clientes | Falhar fechado quando `!appSecret` (retornar `404`) e exigir HMAC no `POST` | `@backend` | **Corrigido** (revalidado) |
| R11-2 | Baixo | Payloads JSON válidos malformados e falhas de envio geram `500` não tratado | `src/app/api/webhooks/whatsapp/route.ts:74-110,139-142` | `JSON.parse` aceita `null` ou tipos não-array em `entry`/`changes`/`messages`, causando `TypeError` (`500`); `request.text()` não tem limite de tamanho; erro em `sendWhatsAppText` interrompe o lote com `500` | Validar estrutura com `Array.isArray` em `extractMessages`, limitar corpo a `256_000` chars (`413`) e tratar erros com `sendReplySafely` | `@backend` | **Corrigido** (revalidado) |

**Revalidação Rodada 11 (leitura de código em 28/11):**
- `R11-1`: `POST` (`route.ts:134-148`) retorna `404 Not found` imediatamente quando `WHATSAPP_APP_SECRET` não está definida e exige assinatura HMAC-SHA256 válida via `safeEqualText` (`timingSafeEqual`).
- `R11-2`: `POST` (`route.ts:139-142`) rejeita corpos acima de `MAX_WEBHOOK_BODY_CHARS = 256_000` com `413`; `extractMessages` (`route.ts:76-101`) valida objetos e `Array.isArray` em `entry`, `changes` e `messages`; `sendReplySafely` (`route.ts:103-110`) isola falhas de envio em `try/catch` logando apenas `error.name`, sem PII ou tokens.

Resultado webhook WhatsApp pós-correção (leitura de código): **0 Crítico · 0 Alto · 0 Médio · 0 Baixo**.
| R10-4 | Informativo | Funções de trigger sem `SET search_path` e tabelas sem schema | migrations `...120200_directory_bookable_flag` (`"service"`, `"bay"`, `"business_hours"` sem `public.`) | Sem risco de segurança (INVOKER); só robustez se alguém rodar com outro `search_path` (restore/pg_dump, índice `ll_to_earth` depende de `cube`) | Opcional: `SET search_path = public` nas funções | `@backend` | Aberto |
| R10-5 | Informativo | `source_id`/`source` (possível CNPJ) só ficam no banco | Unique `car_wash_source_source_id_key`; nenhuma rota pública seleciona essas colunas | OK hoje; manter fora de `docs/api.md` público e dos logs do import | Manter; incluir no teste de "chaves do JSON público" | `@qa` | Ok |

## Rodada 12 · auditoria da US18 (perfis não reivindicados, ativação e remoção pelo dono, 30/11, com prova prática)

Escopo: `src/server/claims/service.ts`, `src/server/verification/sender.ts`, `src/server/public/carWash.ts`, rotas `POST /api/public/claims`, `POST /api/public/claims/[claimId]/verify`, `POST /api/public/car-washes/[slug]/interest` e `.../removal-request`, o caminho `claimToken` de `src/server/auth/service.ts` (`signup`), a migration `20261128130000_unclaimed_profiles_and_claims`, `prisma/scripts/import-receita.mjs` e o frontend `src/components/claim/ClaimFlow.tsx`, `src/components/carwash/UnclaimedProfile.tsx`, `src/app/ativar/[slug]`, `src/app/remover/[slug]`, `src/app/_lib/claims.ts`.
Testes por `curl` contra o dev em `http://localhost:3100` (banco local, 1.800 `UNCLAIMED` de BH). Para testar o caminho de sucesso sem o código (o modo log não registra o código), recuperei o código no banco local a partir do `code_hash` e da chave de dev (`app_secret`), só em script local no scratchpad; nada disso existe em produção (ver R12-10). CNPJs, telefones, e-mails e tokens reais estão mascarados abaixo. No fim, as escritas de teste foram revertidas (2 perfis reivindicados e 1 removido voltaram a `UNCLAIMED`, donos `@example.test` apagados, `car_wash_claim` e buckets `claim-*`/`signup:*`/`interest:*` de teste limpos, `interestCount` zerado).

**Revalidação R10-1 (runtime, 30/11): Corrigido.**
- `findCarWashBySlug` filtra `status: "ACTIVE"` (`carWash.ts:7`); `getPublicCarWash` aceita só `ACTIVE`/`UNCLAIMED`/`CLAIM_PENDING` e devolve o payload reduzido para não-`ACTIVE` (`carWash.ts:335-359`); `listIndexableCarWashSlugs` exige `ACTIVE` + `acceptingBookingsWhere` (`carWash.ts:326-331`).
- Perfil `UNCLAIMED`: `GET /api/public/car-washes/<slug>` → `200` com `ownerWhatsapp:null`, `instagram:null`, `about:null`, `businessHours:[]`, `services:[]`; `days?serviceId=x` → `404`; `slots` → `404`; `POST .../bookings` com corpo válido → `404 NOT_FOUND`; `/l/<slug>` com `<meta name="robots" content="noindex, nofollow">`; `sitemap.xml` com 14 `<loc>` e nenhum slug `UNCLAIMED`.
- Perfil `REMOVED` (removido pelo fluxo da US18): API → `404`, `/l/<slug>` → `404`, `interest` → `404`, novo `claims` → `404`, `/ativar/<slug>` → `404`, fora da busca.

**Verificado e OK (com prova):**
- **Código de 6 dígitos:** gerado com `randomInt` (CSPRNG) e guardado só como HMAC (`hashClaimCode`, `service.ts:39-40`, chave por propósito e amarrada ao `claimId`); `code_hash` com 64 hex, sem coluna de código. TTL: `expiresAt - createdAt` = 15 min. Tentativas: 2 erradas → `400 INVALID_CODE`; a 3ª → `410 CLAIM_EXPIRED`; código certo depois → `410`. Comparação em tempo constante (`safeEqualHex` com `timingSafeEqual`, `service.ts:43-47`).
- **Corrida na verificação:** `pg_advisory_xact_lock` por `claimId` (`service.ts:167`). 20 códigos errados em paralelo → `2× 400` + `18× 410` e `attempts = 3` no banco; 10 códigos certos em paralelo → `1× 200` + `9× 410`.
- **Um pedido ativo e 3 envios/dia por perfil:** 2º pedido com código ativo → `409 CLAIM_IN_PROGRESS` (também para `removal-request`); 4º envio no dia → `429` "Limite diário de códigos atingido" (ativação e remoção). Lock por perfil em `startClaim` (`service.ts:102`).
- **`claimToken`:** `randomBytes(32)`, só o HMAC no banco (`claim_token_hash` único). Reuso → `400 INVALID_CLAIM_TOKEN`; `verifiedAt` recuado 61 min → `400`; 6 `signup` em paralelo com o mesmo token → `1× 201` + `5× 400`. Com e-mail já cadastrado → `409 EMAIL_TAKEN` e o token **não** é consumido (a transação desfaz). `slug`/`carWashName` enviados no corpo são ignorados.
- **Tomada de conta:** `signup` com `claimToken` sempre cria um `Owner` novo (`auth/service.ts`, `owner: { create }`) e `consumeClaimToken` exige `owner: null` (`service.ts:213-215`). Um usuário logado não consegue vincular o perfil a outra conta já existente, e não existe caminho "entrar se o e-mail já tem conta" (ver R12-9), então não há sequestro de conta por esse fluxo.
- **Rate limit:** início por IP 10/h (11º → `429`); por CNPJ 5/dia (6º, de outro IP → `429`, `Retry-After: 86346`); `verify` por IP 30/15 min (31º → `429`). Os buckets são cobrados antes da busca do perfil. Nota: no dev sem proxy, o `X-Forwarded-For` enviado pelo cliente é aceito (`TRUSTED_PROXY_HOPS=1`), então dá para girar IP; na Vercel vale `x-vercel-forwarded-for` (`rateLimit.ts:25-30`). Ver também IPv6 em R12-7.
- **Contato oficial mascarado:** `201 {"claimId":"cl_…","channel":"PHONE","maskedDestination":"(31) 9****-**26"}` e `"n***@hotmail.com"`. Nenhuma ocorrência de `official*`, `cnpj`, `source_id` ou do CNPJ do perfil no JSON do diretório, no `GET` por slug nem no HTML de `/l/<slug>`, `/ativar/<slug>` e `/`. O contato vem sempre do banco, nunca do corpo (`service.ts:84-95`).
- **Código fora da resposta e do log:** a resposta só tem `claimId`, `channel` e `maskedDestination`; `logSender`/`emailSender` registram só `channel`, `purpose` e os 2 últimos caracteres do destino (`sender.ts:18-27,42-47`); `logSecurity` não recebe código nem token.
- **Interest:** sem `Set-Cookie`; repetição → `204` sem contar; perfil `ACTIVE` → `404`. Não grava IP em claro (ver R12-7 sobre o HMAC).
- **LGPD, razão social:** o import lê só `Estabelecimentos*.zip` (coluna 4 = nome fantasia) e nunca o arquivo de Empresas; sem fantasia, o nome é "Lava-jato <bairro>" (`import-receita.mjs:192-194`); não há coluna de razão social. Perfil `REMOVED` nunca volta na reimportação (`import-receita.mjs:333-334`). O `--dry-run` mascara telefone e e-mail.
- **Import:** `curl` via `spawnSync` com array de argumentos (sem shell); recusa banco não local sem `--allow-remote`; o token WebDAV é o compartilhamento público da Receita.
- **Migration:** `CHECK` de formato do CNPJ, índice único do hash do token, FK com cascade; sem função ou privilégio novo.
- **XSS/CSRF:** nome e endereço importados são renderizados como texto pelo React; "Ver no mapa" usa URL fixa `https://www.google.com/maps/...` com `encodeURIComponent`; `JsonLd` escapa `<`. As rotas de claim não usam cookie; o `signup` define `session` com `HttpOnly; SameSite=Lax`.

| # | Sev. | Achado | Evidência | Impacto | Correção sugerida | Dono | Status |
|---|------|--------|-----------|---------|-------------------|------|--------|
| R12-1 | Médio | **Bloqueio silencioso da ativação e da remoção** de qualquer perfil por quem só sabe o CNPJ (dado público da Receita) | `service.ts:74-78` cobra o bucket `claim-start:cnpj` **antes** de conferir slug e CNPJ. Prova: 5× `POST /api/public/claims` com `slug:"qualquer-coisa"` + CNPJ da vítima, de 5 IPs → `404`; em seguida o dono, com slug e CNPJ certos e outro IP → `429 "Tente de novo em 1440 minutos"`; `removal-request` → o mesmo `429`; `car_wash_claim` do perfil = 0 (o dono não recebe nenhum aviso). Também: pedidos com o CNPJ certo esgotam a cota de 3 envios/dia (`service.ts:107-114`) e mantêm o "um pedido ativo" (`409` por 15 min) | Qualquer um bloqueia a ativação e o **pedido de remoção (direito LGPD)** de um lava-jato por 24 h, renovando todo dia, sem rastro para o dono. Com 10 pedidos/h por IP, 2 CNPJs por hora por IP (cerca de 48/dia); poucos IPs travam BH inteira. Pela cota por perfil, ainda manda até 3 códigos/dia ao contato oficial (que pode ser o mesmo para até 13 perfis, ver R12-2) | Cobrar o bucket por CNPJ só quando slug+CNPJ conferem (antes do envio); para falhas, usar bucket por IP e por slug. Na mensagem do `429` por perfil/CNPJ, mostrar "Fale com o suporte" (como no `NO_OFFICIAL_CONTACT`). Avaliar permitir ao dono "cancelar o pedido em andamento" com o código recebido | `@backend` (teste: `@qa`) | Aberto |
| R12-2 | Médio | **Contato oficial da Receita costuma ser do contador**: um terceiro recebe o código e ativa o perfil como dono | No banco dev: 54 e-mails oficiais repetidos em 136 perfis (um mesmo e-mail em 13 lava-jatos), 44 telefones repetidos em 97 perfis (máx. 4), 172 e-mails com "cont" no endereço. O telefone tem prioridade (`service.ts:87-92`). Com o código, `signup` deixa o perfil `ACTIVE` com o WhatsApp de quem ativou (`auth/service.ts`, ramo `claimToken`). A prevalência de contato de contador é **a confirmar** (são indícios, não prova) | Um escritório de contabilidade (ou o novo dono de um número reciclado) ativa perfis de clientes; depois de configurar serviço, box e horário, recebe reservas e dados de motoristas em nome do lava-jato, e o dono real fica com `NOT_FOUND` no `claims` (perfil já `ACTIVE`) | Contato compartilhado por mais de 1 CNPJ → revisão manual (não ativar sozinho); aviso de sucesso ao contato oficial com prazo de contestação (ex.: 7 dias) e reversão pelo suporte; trilha de auditoria `claimId → ownerId`. Decisão de produto sobre o nível de prova | `@backend` (decisão: `@produto`/`@lider`) | Parcial (R13, 02/12): ativação com contato compartilhado bloqueada (`hasSharedContact`); ver R13-3. Aviso de contestação e trilha de auditoria seguem abertos |
| R12-3 | Baixo | Falta o aviso "não foi você?" em **código errado e em sucesso** (critério 9) | `service.ts:172-198` só chama `logSecurity` em `claim_wrong_code`/`claim_verified`/`claim_removal_done`; o único aviso é o texto da própria mensagem do código (`sender.ts:33-36`) | O dono não fica sabendo de tentativas nem de ativação/remoção concluída; agrava R12-2 | Enviar o aviso ao contato oficial em erro (agregado, para não virar spam) e sempre no sucesso/remoção | `@backend` | Aberto |
| R12-4 | Baixo | Respostas diferentes permitem confirmar o par slug↔CNPJ | slug inexistente ou `ACTIVE` → `404 NOT_FOUND`; CNPJ errado → `409 CNPJ_MISMATCH`; CNPJ certo sem contato → `422 NO_OFFICIAL_CONTACT` (`service.ts:79-95`). O critério 15 pede que as respostas não permitam enumerar | Baixo: o CNPJ é público e os limites (10/h por IP, 5/dia por CNPJ) tornam a varredura lenta; o `201` por si só confirma o par. Mas o `404`/`409` diz quais perfis ainda podem ser reivindicados e o `422` diz quais não têm contato (alvo para golpe "fale com o suporte") | Mesma resposta (`409 CNPJ_MISMATCH` genérico) para slug inexistente/não reivindicável e CNPJ errado; atualizar `docs/api.md` | `@backend` | Aberto |
| R12-5 | Baixo | **540 perfis importados dão 404 em `/l/<slug>`** (slug com mais de 40 caracteres) | `src/proxy.ts:22` corta `value.length > 40`, mas o import gera slugs de até 60 (`import-receita.mjs:72`). Prova: `/l/lava-jato-minaslandia-p-maio-minaslandia-p-maio-2` → `404`, mas a API do mesmo slug → `200`; 540 perfis não `REMOVED` com slug > 40 | O link visível "Remover meu negócio" (critério 14, LGPD) e o "Ative grátis" somem para esses perfis; os cartões do diretório levam a 404 | Alinhar o limite (proxy aceitar até 80, como `claimStartSchema`) ou gerar slug ≤ 40 no import e migrar os existentes | `@backend` | Aberto |
| R12-6 | Baixo | `/privacidade` **não cita a origem dos dados** importados (critério 14, art. 9 da LGPD) | `grep -i receita` em `src/app/privacidade`, `legal-copy.ts` e `site-copy.ts` → nada; `curl /privacidade` sem "Receita" | Falta de transparência sobre a base legal (legítimo interesse), a origem (dados abertos do CNPJ) e como pedir remoção | Incluir a seção na política (texto de `@produto`) | `@frontend` (texto: `@produto`) | Aberto |
| R12-7 | Baixo | Contador de interesse inflável por IPv6 e guarda HMAC do IP ligado ao perfil por 24 h | `interest/route.ts:14`: bucket `interest:<HMAC(ip)>:<HMAC(slug)>` em `rate_limit_hit`. Prova: 5 POSTs de `2001:db8::1..5` → `interestCount` +5 (número exibido no perfil). O HMAC de IPv4 é reversível com a chave (2^32 tentativas) | Dado pseudonimizado ainda é dado pessoal (o critério 4 diz "sem IP gravado"). Um cliente IPv6 gira endereços dentro do próprio `/64` e infla o contador, que é argumento de venda; o mesmo vale para todos os limites por IP | Normalizar IPv6 para o prefixo `/64` em `getClientIp`/`clientKey` (vale para todo rate limit); no interest, usar HMAC com sal diário rotativo ou só `localStorage` (sem cookie) + limite por IP não ligado ao perfil | `@backend` | Aberto |
| R12-8 | Informativo | Modo log **não registra o código** e o e-mail é stub | `sender.ts:22-27,42-47` | Mais seguro que o critério 13 (que manda pôr o código no log), mas em dev/QA ninguém conclui o fluxo sem mexer no banco. Em produção, o `emailSender` responde sucesso sem enviar nada (9 perfis só com e-mail), e o texto livre do WhatsApp fora da janela de 24 h deve ser recusado pela Meta (**a confirmar**), o que daria `502 SEND_FAILED` sempre | Decidir com `@produto`: código no log só com `NODE_ENV !== "production"`; template aprovado para o código; e-mail real antes de produção | `@backend` (decisão: `@produto`) | Parcial (R13, 02/12): código fora da janela de 24 h usa o modelo `reservajato_codigo_verificacao` (ainda não criado na Meta); e-mail segue stub |
| R12-9 | Informativo | "Entrar se o e-mail já tem conta" (critério 10) não existe; a ativação deixa o perfil `ACTIVE` na hora | Claim com e-mail existente → `409 EMAIL_TAKEN`; perfil reivindicado vira `ACTIVE` com `bookable=false` e sai do diretório até ficar reservável | Sem risco de segurança hoje (é o que evita sequestro de conta). Se for implementado, exigir a senha da conta existente (login) **antes** de vincular, nunca só o e-mail | Alinhar história e contrato com `@produto` | `@produto`/`@backend` | Ok (registrar) |
| R12-10 | Informativo | Em dev, a chave HMAC fica no mesmo banco (`app_secret`) | Com o banco, o código de 6 dígitos sai testando 1e6 HMACs (segundos num notebook); usei isso para testar | Só dev/test: em produção `BOOKING_TOKEN_SECRET` é obrigatório (`secret.ts:134-139`). Os comentários do schema dizem "SHA-256" mas é HMAC | Manter; corrigir os comentários de `codeHash`/`claimTokenHash` | `@backend` | Ok |
| R12-11 | Informativo | `car_wash_claim` guarda `cnpj` e `ip_hash` sem expurgo | `src/server/maintenance/purge.ts` não cobre a tabela | Retenção indefinida de pseudônimo de IP | Expurgar `ip_hash` (ou a linha) após 90 dias | `@backend` | Corrigido no código (R13, 02/12): `purge.ts` zera `ip_hash` após 90 dias; teste do caso positivo pedido à `@qa` |
| R12-12 | Informativo | "Reenviar código" libera em 30 s, mas o back responde `409 CLAIM_IN_PROGRESS` por 15 min | `ClaimFlow.tsx:20,221-228` × `service.ts:103-106` | UX: o reenvio sempre falha enquanto o código vale; o usuário pode achar que é ataque | Alinhar: contagem de 15 min ou um "reenviar" que invalida o anterior (contando na cota) | `@frontend`/`@backend` | Aberto |

Resultado US18 (com prova prática): **0 Crítico · 0 Alto · 2 Médio · 5 Baixo · 5 Informativo**. R10-1 revalidado e **corrigido**.

## Rodada 13 · auditoria do diff não commitado (US18 critérios 17–19, US19 mapa, US20 aviso ao dono, purge, geocode; 02/12, com prova prática)

Escopo: `git diff` + arquivos novos: `src/server/claims/service.ts` (`hasSharedContact`), migration `20261130120000_official_contact_indexes`, `src/server/public/carWash.ts` (coordenadas, tokenização, `geocodeAddressQuery`), `src/app/api/public/car-washes/route.ts`, `src/components/site/CarWashDirectoryMap.tsx`, `MapPinCard.tsx`, `CarWashMiniMap.tsx`, `DirectoryMapLoader.tsx`, `CarWashDirectorySearch.tsx`, `src/server/notifications/ownerAlert.ts`, `provider.ts` (`sendWhatsAppTemplate`, `sanitizeTemplateParam`), `src/server/verification/sender.ts`, `src/server/booking/createBooking.ts`, `src/server/public/booking.ts`, `src/server/maintenance/purge.ts`, `prisma/scripts/geocode-car-washes.mjs`, `next.config.ts`, `legal-copy.ts`, `package.json`.
Prova: build de produção em `.next-seguranca`, `PORT=3400`, com `WHATSAPP_PROVIDER=log`, `VERIFICATION_PROVIDER=log` e um `BOOKING_TOKEN_SECRET` descartável; banco de dev local (Docker). Playwright local com os tiles do OSM **interceptados** (resposta PNG local, nenhuma requisição saiu para fora). A geocodificação ArcGIS (R13-1) **não** foi acionada de propósito (regra: não chamar serviço externo); a prova é por leitura de código. Limpeza no fim: reserva e cliente de teste apagados, perfil `sec-r13-xss` apagado, buckets `claim-*` e demais `rate_limit_hit` criados pelos testes apagados, servidor 3400 parado. CNPJs, slugs de alvo e telefones não aparecem aqui.

**Verificado e OK (com prova):**
- **Critério 18, contato compartilhado indistinguível de "sem contato":** 4 pares alternados `POST /api/public/claims` com slug+CNPJ certos (perfil A com telefone igual ao de outro perfil; perfil B sem telefone/e-mail válidos): os 8 → `422 {"error":{"code":"NO_OFFICIAL_CONTACT","message":"Não temos um contato oficial para este CNPJ. Fale com o suporte."}}`, mesmos headers (só muda `date`). Efeitos colaterais iguais: `car_wash_claim` dos dois perfis = 0 (nenhum pedido criado, nenhum código enviado) e os mesmos buckets consumidos (`claim-start:ip` ×8, `claim-start:cnpj` ×4 em cada perfil). Tempo: ver R13-4.
- **Log sem dado pessoal:** a única linha nova é `{"level":"warn","type":"security","event":"claim_blocked","reason":"shared_contact"}` (sem telefone, e-mail, CNPJ ou slug; ver R13-5 sobre a falta de identificador para o suporte).
- **SQL bruto:** `hasSharedContact` (`service.ts:72-85`) usa só `Prisma.sql` com parâmetros (`${carWashId}`, `${normalizedPhone}::text`, `${normalizedEmail}::text`); nenhum `$queryRawUnsafe`/`Prisma.raw`. A busca nova de endereço (`carWash.ts:340-357`) também é parametrizada (`${addressCoords.lat}::float8`, `${(limit + 1)}::int`). Migration só cria 2 índices parciais de expressão, sem função nem privilégio. Problema de escape em R13-3.
- **Critério 19 (remoção segue pelo código):** o bloqueio só vale para `kind === "CLAIM"` (`service.ts:129`); o teste novo cobre `removal-request` → `201` com contato compartilhado.
- **US19, API:** `GET /api/public/car-washes?limit=48` → 48 itens com `latitude`/`longitude`, no máximo 5 casas, 1 item `null`, nenhum `0`. Perfil de teste gravado com `-19.9312345678, -43.9387654321` → API devolve `-19.93123, -43.93877`. Chaves do item: `slug,name,addressLine,neighborhood,city,state,about,distanceKm,latitude,longitude,status,minPriceCents,serviceCount,services`; regex `official|ownerWhatsapp|cnpj|source_id|instagram|email` no JSON inteiro → nada.
- **Coordenadas do usuário não são logadas pelo app:** `GET ...?lat=-19.9312&lng=-43.9387` → `200` e 0 ocorrências das coordenadas no log do servidor; a URL do navegador (`buildHomeHref`) não leva `lat`/`lng`. Sobre logs da plataforma, ver R13-7.
- **XSS no mapa (Playwright, prova):** perfil `UNCLAIMED` com nome `Zzxssprobe <img src=x onerror="window.__xss=1;alert(1)"><script>window.__xss=2</script>"'` e bairro `<svg onload=window.__xss=3>`. Em `/?q=zzxssprobe&view=map`: pino renderizado, `title`/`aria-label` com o texto literal, clique no pino abre o cartão com `<h3>` em texto puro; 0 diálogos, `window.__xss` indefinido, 0 elementos `img[src=x]`/`svg[onload]` no DOM. Código: `divIcon.html` só leva constantes (`/brand/map/pin-<variant>.svg`, tamanhos) e o número do cluster; nome entra por `title`/`alt` do Leaflet e `setAttribute("aria-label")` (atributos, não HTML); não há `bindPopup`/`bindTooltip`/`innerHTML`/`dangerouslySetInnerHTML`; links são `/l/${slug}` (sem `javascript:`).
- **Tiles só do OSM:** no Playwright o único host externo pedido foi `tile.openstreetmap.org` (`CarWashDirectoryMap.tsx:140`, `CarWashMiniMap.tsx` idem). Atribuição com `rel="noopener noreferrer"`.
- **CSP/Permissions-Policy:** headers no 3400: `Content-Security-Policy: frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'` (sem `img-src`/`connect-src`, então os tiles carregam) e `Permissions-Policy: camera=(), microphone=(), geolocation=(self)` (o "Perto de mim" funciona só na própria origem). Compatíveis; nota para endurecimento futuro em R13-9.
- **US20, aviso ao dono:** reserva criada no 3400 → `201`; o `after()` disparou o aviso e o log foi só `[notifications] log provider: kind=WEBHOOK_REPLY to=***0000` (4 últimos dígitos). Cancelamento → `200` + 1 aviso; 2º cancelamento → `409` e nenhum aviso novo. Falha nunca chega ao cliente: `scheduleOwnerBookingAlert` envolve tudo em `try/catch` e loga só `error.name` (`ownerAlert.ts:80-91`); fora de escopo de requisição o `after()` é ignorado. A closure do `after()` captura só `bookingId` e `event` (nenhum estado de módulo), então não há vazamento entre requisições. Texto não tem telefone, placa, sobrenome nem token/link `/reserva` (só `/dashboard`). Parâmetros de modelo passam por `sanitizeTemplateParam` (tira `\r\n\t`, colapsa espaços, 60 caracteres; botão 15).
- **Código de verificação:** continua fora do log; o modelo de autenticação só é usado no erro `131047` (`sender.ts:66-77`).
- **Purge (R12-11):** `purge.ts` faz `updateMany` em `car_wash_claim` com `createdAt < now - 90 dias` e `ipHash != null` → `ipHash = null` (`ip_hash` é `String?` no schema). Teste existente só confere `clearedClaimIpHashes: 0`; pedido à `@qa` o caso positivo (91 dias → `null`, 89 dias → mantém).
- **Componentes (A06):** `npm audit --omit=dev`: `leaflet@1.9.4` e `leaflet.markercluster@1.5.3` sem alerta (versões fixas, sem `^`). Seguem as 4 altas de `effect`/`deepmerge-ts` via CLI `prisma` (SEC-13, sem mudança).
- **Segredos:** nenhum token, senha ou URL de banco no diff nem nos arquivos novos. O script de geocode usa User-Agent genérico, sem e-mail.

| # | Sev. | Achado | Evidência | Impacto | Correção sugerida | Dono | Status |
|---|------|--------|-----------|---------|-------------------|------|--------|
| R13-1 | Médio | **Busca envia o texto digitado ao ArcGIS (Esri) pelo servidor**, sem previsão na história, sem constar na política de privacidade e sem limite pela home SSR | `carWash.ts:143-174` (`geocodeAddressQuery`: `fetch` para `geocode.arcgis.com/.../findAddressCandidates`, timeout 2,5 s) chamado em `carWash.ts:340` quando a busca com 2+ palavras e cara de endereço não acha nada. A home chama o mesmo caminho em `page.tsx:193` (`listPublicCarWashes({ query, city })`) **sem rate limit** (só a API tem 120/min). A US19 diz "Leaflet + OpenStreetMap, sem chave de API, sem geocodificação"; a política recém-escrita (`legal-copy.ts`, seção 5) cita só o OSM. Não acionado em teste (regra de não chamar serviço externo) | (1) LGPD: o que o motorista digita (muitas vezes o próprio endereço, "rua X 123") vai para um terceiro nos EUA sem transparência. (2) Abuso: qualquer um faz o servidor chamar a Esri à vontade com `/?q=rua+<aleatório>+123` (sempre 0 resultado → sempre chama), segurando a função por até 2,5 s cada (custo Vercel) e arriscando bloqueio do IP pela Esri. (3) Termos de uso do serviço anônimo da Esri: **a confirmar** | Decisão `@lider`/`@produto` antes do commit. Se ficar: só na rota da API (com rate limit), atrás de flag desligada por padrão, cache por consulta normalizada, orçamento global por minuto, e texto na política (fornecedor e finalidade). Se não: remover `geocodeAddressQuery` e o bloco `carWash.ts:337-361` | `@backend` (decisão: `@lider`/`@produto`; política: `@produto`/`@frontend`) | **Corrigido** (reverificado 02/12): ArcGIS removido; resíduo Baixo em R13-12 |
| R13-2 | Médio | **Link de golpe no aviso ao dono** via nome do cliente | `createBooking.ts:22-26` aceita qualquer texto de 1–100 caracteres no nome; `ownerAlert.ts:55` pega a 1ª palavra e `ownerAlert.ts:61-62` monta o texto livre (também vai como `{{2}}` no modelo). Prova: `POST /api/public/car-washes/joao/bookings` com `customer.name = "https://golpe-reservajato.example/pix Silva"` → `201`, e o aviso foi disparado (`to=***0000`); a mensagem seria "Cliente: https://golpe-reservajato.example/pix, serviço: …" | Qualquer pessoa manda, **pelo número oficial do Reservajato**, um link clicável para o dono de qualquer lava-jato (o WhatsApp transforma URL em link mesmo com `preview_url: false`). Phishing com credibilidade da marca ("pague a taxa", "confirme pelo link"). Também dá para pôr um telefone no lugar do nome, furando o critério 4 da US20 | No aviso, usar só um primeiro nome limpo: manter letras (`\p{L}`), `'` e `-`, até 20 caracteres; se sobrar vazio ou parecer URL/número, usar "Cliente". Opcional: rejeitar no schema nomes com `://`, `www.` ou 6+ dígitos. Teste com nome-URL e nome-telefone | `@backend` (teste: `@qa`) | **Corrigido** (reverificado 02/12) |
| R13-3 | Baixo | `'\D'` dentro do template `Prisma.sql` vira `'D'`: o telefone **não é normalizado** e o índice novo **nunca é usado** | `service.ts:80`. Prova: `Prisma.sql` com `'\D'` gera `regexp_replace(x, 'D', '', 'g')` (o JS descarta a barra em template string). `EXPLAIN ANALYZE` no dev (1.810 linhas): com `'D'` → `Seq Scan`, 1,6 ms; com `'\D'` (igual à migration) → `Bitmap Index Scan on car_wash_official_phone_norm_idx`, 0,15 ms | Hoje não há desvio: todos os `official_phone` do dev são só dígitos (`import-receita.mjs:207` normaliza; 0 linhas com não dígito). Mas o critério 17 ("comparação normalizada") falha para qualquer telefone gravado formatado (correção manual, outra carga) e a checagem vira varredura da tabela inteira na base nacional (~50 mil), o que também aumenta R13-4. O teste novo só usa telefones sem máscara, por isso passou | Escrever `'\\D'` no template (ou `'[^0-9]'` nos dois lugares, migration e código, se preferir evitar barra) e conferir com `EXPLAIN` que o índice é usado; teste com um perfil `(31) 99999-0001` contra outro `31999990001` | `@backend` (teste: `@qa`) | **Corrigido** (reverificado 02/12) |
| R13-4 | Informativo | Diferença de tempo entre "compartilhado" e "sem contato" | 4 pares no 3400: compartilhado 241 (aquecimento) / 41 / 31 / 41 ms; sem contato 41 / 36 / 27 / 28 ms. Status, corpo, headers e efeitos colaterais idênticos (ver acima) | O caminho compartilhado roda 1 consulta a mais (~5–10 ms aqui, dentro do ruído de rede). Para medir com confiança seriam precisas muitas amostras do mesmo par slug+CNPJ, e o limite é 5 por CNPJ por dia: impraticável. Cresce com a tabela enquanto R13-3 não for corrigido | Corrigir R13-3 (fica ~0,2 ms). Opcional: rodar a mesma consulta também no caminho "sem contato" para igualar o trabalho | `@backend` | **Corrigido** (efeito de R13-3; reverificado 02/12) |
| R13-5 | Informativo | Log `claim_blocked` sem identificador do perfil | `service.ts:130` loga só `reason`. O critério 17 diz que o log serve "para o suporte priorizar a revisão" | O suporte não sabe qual perfil foi barrado quando o dono escrever | Incluir `carWashId` (id interno do negócio, não é dado pessoal) no `logSecurity`; nunca telefone, e-mail ou CNPJ | `@backend` | **Corrigido** (reverificado 02/12) |
| R13-6 | Baixo | `geocode-car-washes.mjs` **grava em qualquer banco** apontado por `DATABASE_URL` | `prisma/scripts/geocode-car-washes.mjs:116-139`: `new PrismaClient()` e `carWash.update` sem checar o destino. `prisma/seed.mjs` e `import-receita.mjs` recusam banco não local sem `--allow-remote` | Com a URL de produção no shell (ex.: após `vercel env pull`), uma execução de rotina grava coordenadas na produção sem querer, e manda os endereços em lote ao Nominatim público (a política da OSM proíbe uso em massa) | Mesma trava do `seed.mjs` (`--allow-remote`, recusar `NODE_ENV=production`), imprimir o host mascarado antes de começar; sem segredos no script (ok) | `@backend` | Parcial (reverificado 02/12): trava existe, mas falha aberta quando a URL vem do `.env`; ver R13-13 |
| R13-7 | Baixo | "Perto de mim" manda a posição com **precisão total na query string** | `CarWashDirectorySearch.tsx:156-158` faz `params.set("lat", String(nextCoords.lat))` com todas as casas do GPS em um `GET`. O app não loga (provado acima), mas logs de requisição da plataforma (Vercel) e de proxies guardam caminho + query: **a confirmar** no painel da Vercel | A política diz "sem gravar sua posição no servidor"; a posição exata do motorista (muitas vezes a casa dele) pode ficar em log de terceiros | Arredondar no cliente antes de enviar (3 casas, ~110 m, sobra para um raio de 5 km); o back pode arredondar também na entrada. Se precisar de mais, usar `POST` | `@frontend` (opcional no back: `@backend`) | **Corrigido** (reverificado 02/12) |
| R13-8 | Informativo | Pinos de perfis `UNCLAIMED` com 5 casas (~1 m) | `carWash.ts` `roundCoordinate` vale para todos os status (US19.11) | Endereço de MEI importado pode ser residência; hoje o pino só repete o endereço em texto já exibido, então não piora. Ao geocodificar em massa, vale reduzir | Avaliar 4 casas (~11 m) para `UNCLAIMED` | `@produto` (implementação: `@backend`) | Registrar |
| R13-9 | Informativo | Tiles direto de `tile.openstreetmap.org` e CSP futura | A política de uso dos tiles da OSM não admite uso intenso/comercial em escala; Leaflet usa `style` inline | Risco de bloqueio por volume; se a CSP ganhar `img-src`/`style-src`, o mapa quebra | Em escala, provedor de tiles próprio ou pago; ao endurecer a CSP, liberar `img-src https://tile.openstreetmap.org` e `style-src 'unsafe-inline'` (ou nonce) | `@devops`/`@lider` | Registrar |
| R13-10 | Informativo | `CarWashMiniMap.tsx` não é importado em lugar nenhum | `grep` em `src/` | Código morto (seguro: `img` de host fixo, só números na URL) | Usar ou remover | `@frontend` | Pendente com o usuário (exclusão bloqueada para agentes); não bloqueia |
| R13-11 | Informativo | `APP_BASE_URL` com padrão `http://localhost:3000` repetido | `ownerAlert.ts:17-19`, `outbox.ts:73`, `webhooks/whatsapp/route.ts:157` (já `site.ts:4` usa o domínio de produção) | Sem a variável na Vercel, o dono recebe link `localhost` no aviso | Centralizar em `SITE_URL` ou falhar alto em produção sem `APP_BASE_URL` | `@backend` | **Corrigido** (reverificado 02/12) |

Bloqueiam o commit: **R13-1** (decisão + correção) e **R13-2**. R13-3 deve entrar junto por ser uma linha.

Resultado R13 (com prova prática): **0 Crítico · 0 Alto · 2 Médio · 3 Baixo · 6 Informativo**. Atualizados: R12-2 → Parcial, R12-8 → Parcial, R12-11 → Corrigido no código (falta teste positivo).

### Reverificação R13 (02/12, build de produção `.next-seguranca` na 3400, banco de dev local)

Nenhuma chamada ao Nominatim nem a outro serviço externo foi feita nesta passada: a geocodificação foi conferida por leitura de código, e no Playwright todo host externo foi interceptado.

- **R13-1 · Corrigido (resíduo em R13-12).** `grep -ri arcgis src docs/api.md` → nada. `geocodeAddressQuery` (`carWash.ts:145-182`) agora usa `nominatim.openstreetmap.org` com User-Agent genérico, timeout 1,5 s, cache em memória de 24 h e 500 entradas, `consumeHit("geocode:ip:…", 20, 60 s)` antes do `fetch`, e validação da caixa do Brasil. Estouro de limite, timeout ou erro → `null` (a busca segue). Só roda com `geocodeClientKey`, e esse valor só é passado pela rota da API (`route.ts:62`). A home SSR chama `listPublicCarWashes({ query, city })` sem a chave (`page.tsx:193`), então cai no `if (!clientKey) return null` antes de qualquer `fetch`. A URL continua montada com `URLSearchParams` em host fixo (sem SSRF), e as coordenadas devolvidas entram no SQL como parâmetro.
- **R13-2 · Corrigido.** `safeFirstName` (`ownerAlert.ts:23-27`) é usada no texto livre e no `{{2}}` do modelo (`ownerAlert.ts:63`). Teste da função: `"https://golpe-reservajato.example/pix Silva"` → `"httpsgolpe-reservaja"` (sem `.`/`:`/`/`, o WhatsApp não vira link); `"31999998888"` → `"Cliente"`; `"www.golpe.com.br"` → `"wwwgolpecombr"`; `"golpe．com"` (ponto de largura total) → `"golpecom"`; `"pix@golpe.com"` → `"pixgolpecom"`; `"João Silva"` → `"João"`; `"Ana-Maria"` fica igual.
- **R13-3 · Corrigido.** `service.ts:80` usa `'\\D'`, e `Prisma.sql` agora gera `regexp_replace(cw.official_phone, '\D', '', 'g')`, igual à migration. O `EXPLAIN` dessa expressão usa `Bitmap Index Scan on car_wash_official_phone_norm_idx` (0,15 ms), o que também fecha R13-4.
- **R13-5 · Corrigido.** Runtime: contato compartilhado → `422 NO_OFFICIAL_CONTACT` (mesmo corpo do "sem contato"), e o log fica `{"event":"claim_blocked","reason":"shared_contact","carWashId":"<id>"}`, sem telefone, e-mail nem CNPJ. `car_wash_claim` = 0 nos dois perfis. Os buckets de teste foram apagados.
- **R13-6 · Parcial → R13-13.** A trava `assertSafeDatabase` com `--allow-remote` existe (`geocode-car-washes.mjs:114-125`), mas só olha `process.env.DATABASE_URL`.
- **R13-7 · Corrigido.** Playwright com geolocalização simulada `-19.931234567891, -43.938765432109` → a requisição saiu como `/api/public/car-washes?lat=-19.931&lng=-43.939` (`roundCoordinates`, 3 casas, `CarWashDirectorySearch.tsx:32-34,223,337`), sem nenhum host externo.
- **R13-11 · Corrigido.** `ownerAlert.ts:18-19`, `outbox.ts` e `webhooks/whatsapp/route.ts:158` usam `APP_BASE_URL || SITE_URL` (padrão do domínio de produção, não `localhost`).
- **R13-10 · Pendente com o usuário** (agentes não podem apagar o arquivo). É código morto e seguro; não bloqueia.

| # | Sev. | Achado | Evidência | Impacto | Correção sugerida | Dono | Status |
|---|------|--------|-----------|---------|-------------------|------|--------|
| R13-12 | Baixo | Geocodificação da busca no Nominatim **sem limite global**, disparada pela **busca enquanto digita**, e **fora da política de privacidade** | `carWash.ts:159` limita só por IP (20/min); não há teto global. A busca da home chama a API a cada pausa de 220 ms (`CarWashDirectorySearch.tsx:43`), então "rua da bahia 1", "…12", "…123" viram 3 consultas. `legal-copy.ts:79` cita só os tiles do OSM | A política de uso do Nominatim pede no máximo 1 req/s por aplicação e proíbe autocompletar. Com vários usuários, a OSMF pode bloquear o IP da Vercel, e a busca por endereço para (o resto funciona: falha vira `null`). LGPD: o texto digitado (às vezes o endereço do motorista) vai à OSMF sem aviso na política | Teto global compartilhado (ex.: bucket `geocode:global` 1/s ou 50/min no `rate_limit_hit`). Geocodificar só na busca enviada (Enter/botão, com parâmetro explícito na API) e não a cada tecla. Uma frase na política: "endereços digitados na busca podem ser consultados no OpenStreetMap (Nominatim) para achar lava-jatos próximos; não guardamos" | `@backend` (gatilho: `@frontend`; texto: `@produto`) | Aberto (não bloqueia) |
| R13-13 | Baixo | Trava `--allow-remote` do geocode **falha aberta** quando a URL do banco vem do `.env` | `geocode-car-washes.mjs:115` lê `process.env.DATABASE_URL`, que fica vazio quando a variável só existe no `.env`. O `@prisma/client` carrega o `.env` sozinho ao conectar. Prova: neste shell `DATABASE_URL` não está exportada e scripts `node` com `PrismaClient` conectam ao banco mesmo assim; com `dbUrl = ""` a condição `(dbUrl && !isLocalDb)` é falsa e a trava passa. O mesmo vale para `node prisma/seed.mjs` rodado direto (via `prisma db seed` o CLI exporta o `.env`, ok) | Se o `.env` apontar para produção (ex.: `vercel env pull .env`), o script grava na produção sem `--allow-remote` | Falhar fechado: carregar o `.env` antes da checagem (`process.loadEnvFile?.(".env")` no Node 22) ou recusar quando `DATABASE_URL` estiver vazia. Melhor ainda: depois de conectar, conferir `inet_server_addr()`/host e recusar se não for local | `@backend` | Aberto (não bloqueia; é script manual) |

Resultado da reverificação R13: R13-1, 2, 3, 4, 5, 7 e 11 **corrigidos**; R13-6 parcial (vira R13-13); R13-10 pendente com o usuário. **Nada bloqueia o commit.** Ficam abertos 2 Baixo novos (R13-12, R13-13) e os informativos R13-8, R13-9 e R13-10.
