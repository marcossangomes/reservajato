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
