# Reservajato — plataforma que conecta motoristas a lava-jatos

Plataforma de dois lados para conectar **quem quer lavar o carro** a **lava-jatos** com agenda
online por box:
- **Lado do cliente (motorista):** busca lava-jatos na home (`/`, filtro por cidade, bairro ou
  serviço), abre a página do lava-jato (`/l/<slug>`, ex.: `/l/joao`), vê horários livres reais e
  reserva pelo celular sem instalar nada nem criar conta. Acompanha e cancela em `/reserva/<token>`.
- **Lado do fornecedor (dono do lava-jato):** página comercial em `/para-lava-jatos`, cadastro e
  painel (`/dashboard`) com agenda do dia por box, serviços, horários, bloqueios e avisos por WhatsApp.

Estratégia inicial de retenção e receita: uso gratuito para atrair oferta e demanda, monetizando
primeiro com **anúncios / destaques patrocinados** e, numa segunda fase, **planos/assinaturas**.

## Stack (MVP)
- Next.js (App Router) + TypeScript, web mobile-first.
- App Android e iPhone (desde 08/12/2026): Expo híbrido em `mobile/`, com push (Expo Push → FCM/APNs),
  build e envio às lojas pelo EAS na nuvem. Contrato em `docs/mobile/architecture.md`.
- PostgreSQL + Prisma.
- Testes: Vitest (unidade/integração) e Playwright (fluxo de reserva).
- Datas: guardar em UTC, exibir em `America/Sao_Paulo` (ou o fuso do lava-jato).

## Regras de negócio críticas (nunca quebrar)
1. **Nunca mostrar ou aceitar horário com o lava-jato fechado.** Respeitar horário de
   funcionamento, intervalo de almoço, feriados e bloqueios manuais.
2. **Nunca permitir duas reservas sobrepostas no mesmo box.** A checagem é feita no banco
   (transação/constraint), não só na tela.
3. **A duração do serviço define o tamanho do slot.** Lavagem simples 40 min, polimento 3 h:
   o serviço inteiro tem que caber antes do fechamento/almoço.
4. Horários no passado nunca aparecem como disponíveis.
5. Reserva cancelada libera o horário na hora.
6. Reserva `PENDING` que o dono não confirma a tempo expira sozinha e libera o horário (US16).

## Escopo do MVP
Dentro: cadastro do lava-jato (serviços, duração, preço, boxes, horário de funcionamento),
página pública de reserva em 4 passos (serviço → dia → horário → dados), painel do dono
(agenda do dia, confirmar/cancelar, marcar "carro pronto").
Fora por enquanto: pagamento Pix, anúncios (próxima fase), assinaturas, fidelidade.
Ficam em `docs/backlog.md`.

## Quem é dono de cada pasta
Cada agente só edita a própria pasta. Precisa mudar a de outro? Peça a ele.

| Agente    | Pastas                                                          |
|-----------|-----------------------------------------------------------------|
| produto   | `docs/` (exceto `docs/api.md`, `docs/design/`, `docs/security/`, `docs/ops/`, `docs/seo/`, `docs/mobile/`, `docs/database/`) |
| design    | `docs/design/`, `public/brand/`, `src/styles/`, `mobile/assets/` |
| backend   | `src/server/` (exceto `src/server/push/`), `src/app/api/`, `src/lib/scheduling/`, `docs/api.md`, `next.config.ts`, `src/proxy.ts` |
| frontend  | `src/app/` (exceto `api/`), `src/components/`, `public/` (exceto `public/brand/`) |
| qa        | `tests/`, `e2e/`, `playwright.config.ts`, `mobile/tests/`       |
| seguranca | `docs/security/` (só relatórios; quem corrige é o dono da pasta)  |
| devops    | `.github/`, `vercel.json`, `.vercelignore`, `docs/ops/`, `README.md`, `mobile/eas.json` |
| seo       | `docs/seo/` (só especificações; quem implementa é o dono da pasta) |
| mobile    | `mobile/` (app Expo; exceto as pastas de android, ios, push, design, devops e qa abaixo) |
| android   | `mobile/config/android.ts`, `mobile/store/android/`, `docs/mobile/android.md` |
| ios       | `mobile/config/ios.ts`, `mobile/store/ios/`, `docs/mobile/ios.md` |
| dba       | `prisma/` (schema, migrações, seed, scripts), `docs/database/` |
| push      | `src/server/push/`, `mobile/src/push/`, `docs/mobile/push.md`   |
| lider     | `docs/mobile/architecture.md` (contrato do app)                 |
| ninguém   | `tools/` (ferramentas locais do líder: monitor e chat dos agentes) |

O contrato entre backend e frontend fica em `docs/api.md` (backend escreve, frontend lê).

## Comunicação: canal #geral
O time conversa no canal **#geral**, que o dono do produto acompanha ao vivo no monitor
(`http://localhost:4545`). Escreva em português, curto e direto, como num Slack de trabalho.
- Postar: `npm run -s chat -- post <seu-nome> "mensagem"` (nomes: `lider`, `produto`, `design`,
  `backend`, `frontend`, `qa`, `seguranca`, `devops`, `seo`, `mobile`, `android`, `ios`, `push`, `dba`). Marque quem precisa agir com `@nome` (ou `@todos`).
- Ler: `npm run -s chat -- read 40` (tudo) ou `npm run -s chat -- read --for <seu-nome>` (o que é pra você).
- Quando postar: ao começar ("começando X"), ao pedir algo a outro agente (em vez de editar a
  pasta dele), ao responder um pedido, ao mudar um contrato (`docs/api.md`, tokens de design)
  e ao terminar (resumo de 2–4 linhas).
- Leia o canal no início e entre as etapas maiores do seu trabalho; responda quem te marcou.
- Nunca poste segredos (senhas, tokens, conteúdo de `.env`).

## Ciclo de uma entrega (cadeia)
Veja ao vivo em `http://localhost:4545/fluxo`. Siga esta ordem; não pule etapas:
1. **Usuário** pede/decide → 2. **lider** faz triagem, fixa o contrato e cria tarefas
   (`npm run -s tasks -- list`) → 3. **produto** escreve a história com critérios de aceite →
4. **design** (só se há tela nova) → 5. **qa escreve o teste falhando (RED)**, só quando a mudança
   toca as regras de negócio críticas (ver abaixo) → 6. **dba** (se muda o banco) e **backend** e **frontend** em paralelo contra `docs/api.md`
   (no app: **mobile**, **push**, **android** e **ios** contra `docs/mobile/architecture.md`) →
7. **lider** roda `/code-review` (nível `medium`) no diff da entrega, em contexto limpo, e manda os achados
   ao dono da pasta → 8. **design** e **seo** revisam as telas públicas → 9. **seguranca** audita →
10. **qa** testa só a mudança e aprova ou devolve → 11. **devops** valida CI/deploy/ops (quando aplicável) →
12. **lider** entrega ao usuário (commit/deploy só com o usuário).

**Teste antes do código (etapa 5).** Vale quando a mudança mexe em `src/lib/scheduling/` ou na criação,
cancelamento ou expiração de reserva (`src/server/booking/`), ou seja, nas regras 1–6 acima. A qa escreve
em `tests/`, a partir dos critérios de aceite, testes que **falham** pelo motivo certo, e posta no #geral
`RED: <arquivo> — <n> testes falhando por <motivo>`. Só então o backend começa, e termina quando esses testes
passam (GREEN). O backend não altera o teste (o `guard.py` já impede); se achar o teste errado, pede à qa.
Fora dessas regras, o fluxo segue sem a etapa 5.

Voltas: QA reprova → dono da pasta corrige → QA de novo. Achado do `/code-review` → dono corrige →
lider revisa o diff de novo. Achado de segurança → dono corrige → seguranca reverifica. Ajuste de design →
frontend → design revisa. Decisão de produto, preço, hospedagem, commit/deploy ou apagar dados → para e
marca `@lider`.

## Definição de pronto
Uma tarefa só está pronta quando a **qa** aprova: testes passando (`npm test`,
`npm run e2e`) e critérios de aceite da história conferidos. Se a mudança toca as regras críticas,
a qa só aprova se o teste RED da etapa 5 existia antes da implementação e agora passa.

## Comandos
- `npm run dev` — servidor local
- `npm test` — Vitest
- `npm run e2e` — Playwright
- `npx prisma migrate dev` — migrações

## Idioma (obrigatório)
**Tudo que é código fica em inglês**, sem exceção:
- nomes de classes, tipos, interfaces, funções, variáveis, constantes e enums
  (`Booking`, `getAvailableSlots`, `BookingStatus.CONFIRMED`, nunca `Reserva` ou `horariosLivres`);
- comentários, JSDoc e TODOs;
- nomes de arquivos e pastas de código, rotas internas e endpoints da API (`/api/bookings`);
- tabelas, colunas e migrações do banco (`car_wash`, `duration_minutes`);
- mensagens de log e de erro internas, e chaves de JSON da API;
- descrições de testes (`describe`/`it`/`test`);
- mensagens de commit e nomes de branch.

Em português ficam só os **textos que o usuário final vê** (telas, botões, mensagens de erro
mostradas ao cliente, e-mails/WhatsApp) e a documentação em `docs/`.

Glossário para manter os nomes consistentes:

| Português              | Código (inglês)  |
|------------------------|------------------|
| lava-jato              | `CarWash`        |
| serviço                | `Service`        |
| box                    | `Bay`            |
| horário de funcionamento | `BusinessHours` |
| intervalo / almoço     | `break`          |
| bloqueio / feriado     | `TimeOff`        |
| reserva                | `Booking`        |
| cliente                | `Customer`       |
| horário livre          | `AvailableSlot`  |
| carro pronto           | `READY` (status) |
| aviso push / aparelho  | `PushSubscription` / `pushToken` |
