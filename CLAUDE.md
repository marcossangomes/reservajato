# Lavajato.app — agendamento online para lava-jatos

SaaS para o dono do lava-jato. Cada lava-jato tem uma página pública de reserva
(`/l/<slug>`, ex.: `/l/joao`) que ele divulga no WhatsApp e no Instagram. O cliente abre
o link no celular, vê os horários livres, escolhe o serviço e reserva, sem instalar nada.
O dono tem um painel (`/dashboard`) com a agenda do dia.

## Stack (MVP)
- Next.js (App Router) + TypeScript, web mobile-first. Sem app de loja.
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

## Escopo do MVP
Dentro: cadastro do lava-jato (serviços, duração, preço, boxes, horário de funcionamento),
página pública de reserva em 4 passos (serviço → dia → horário → dados), painel do dono
(agenda do dia, confirmar/cancelar, marcar "carro pronto").
Fora por enquanto: pagamento Pix, WhatsApp automático, fidelidade, marketplace.
Ficam em `docs/backlog.md`.

## Quem é dono de cada pasta
Cada agente só edita a própria pasta. Precisa mudar a de outro? Peça a ele.

| Agente   | Pastas                                                      |
|----------|-------------------------------------------------------------|
| produto  | `docs/`                                                         |
| backend  | `prisma/`, `src/server/`, `src/app/api/`, `src/lib/scheduling/` |
| frontend | `src/app/` (exceto `api/`), `src/components/`, `public/`        |
| qa       | `tests/`, `e2e/`                                                |
| ninguém  | `tools/` (ferramentas locais do líder, ex.: monitor dos agentes) |

O contrato entre backend e frontend fica em `docs/api.md` (backend escreve, frontend lê).

## Definição de pronto
Uma tarefa só está pronta quando a **qa** aprova: testes passando (`npm test`,
`npm run e2e`) e critérios de aceite da história conferidos.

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
