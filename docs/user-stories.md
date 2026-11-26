# Lavajato.app: histórias de usuário do MVP

Versão 1. Termos de código seguem o glossário do CLAUDE.md (`CarWash`, `Service`, `Bay`,
`BusinessHours`, `TimeOff`, `Booking`, `Customer`, `AvailableSlot`; status `PENDING`,
`CONFIRMED`, `READY`, `CANCELLED`).

## Premissas (valem para todas as histórias)

- P1. **Fuso:** `America/Sao_Paulo`. Datas guardadas em UTC, exibidas no fuso do `CarWash`.
  Exemplo: 08:00 locais = 11:00 UTC.
- P2. **Granularidade de início:** um `AvailableSlot` só pode começar em múltiplos de 20 min
  dentro do dia (08:00, 08:20, 08:40...). A duração do `Service` pode ser qualquer múltiplo de
  5 min; o fim da reserva = início + duração (não é arredondado).
- P3. **Janela de reserva:** o cliente reserva de hoje até hoje + 14 dias (15 dias de calendário,
  contando hoje). Fora disso, o dia não é selecionável e a API rejeita.
- P4. **Dados do cliente:** nome (obrigatório), WhatsApp com DDD (obrigatório, 10 ou 11 dígitos),
  placa (opcional), modelo do carro (opcional). Sem login nem cadastro do cliente.
- P5. **Status:** toda `Booking` nasce `PENDING`. O dono muda para `CONFIRMED`, depois `READY`,
  ou para `CANCELLED` (de `PENDING` ou `CONFIRMED`). `READY` e `CANCELLED` são finais.
  `PENDING` e `CONFIRMED` e `READY` ocupam o `Bay`; só `CANCELLED` libera.
- P6. **Autenticação do dono:** e-mail e senha (mínimo 8 caracteres), uma conta por `CarWash`.
  Sem recuperação de senha, sem login social e sem papéis no MVP.
- P7. **Cancelamento:** no MVP só o dono cancela. O cliente fala com o dono pelo WhatsApp
  (o link para o WhatsApp do dono aparece na tela de confirmação).
- P8. **Exemplo de referência** (usado nos critérios): `CarWash` com `BusinessHours` de segunda a
  sábado, abre 08:00, `break` 12:00-13:00, fecha 18:00; domingo fechado. `Service`:
  Lavagem simples 40 min (R$ 40), Polimento 180 min (R$ 250). `Bay`: Box 1 e Box 2.
- P9. **Disponibilidade:** um horário é `AvailableSlot` se pelo menos um `Bay` ativo estiver
  livre durante todo o intervalo [início, início + duração). Encostar é permitido (reserva que
  termina às 09:00 não conflita com outra que começa às 09:00).
- P10. **Mensagens ao cliente** em português, curtas, pensadas para 4G ruim: telas leves,
  estado de carregamento visível, nenhum passo depende de baixar mais que o necessário.

---

## US01. Dono cria conta e cadastra o lava-jato

Como dono, quero criar minha conta e cadastrar meu lava-jato, para ter meu link de reserva.

Critérios de aceite:
1. Dado que não tenho conta, quando informo nome do lava-jato, e-mail, senha de 8+ caracteres,
   WhatsApp e um slug (`joao`), então o `CarWash` é criado e a página `/l/joao` passa a existir.
2. Dado que o slug `joao` já existe, quando tento usá-lo, então vejo "Esse endereço já está em
   uso" e nada é criado. Slug aceita só letras minúsculas, números e hífen.
3. Dado que a senha tem 7 caracteres ou o e-mail já está cadastrado, quando envio, então vejo o
   erro do campo e nenhuma conta é criada.
4. Dado que tenho conta, quando entro com e-mail e senha corretos, então acesso `/dashboard`;
   com senha errada vejo "E-mail ou senha incorretos" (sem dizer qual está errado).
5. Dado que não estou logado, quando abro `/dashboard`, então sou levado ao login. O dono só
   enxerga e altera dados do próprio `CarWash`.
6. Dado que acabei de criar a conta e ainda não há `Service`, `Bay` e `BusinessHours`, quando
   abro `/l/joao`, então o cliente vê "Este lava-jato ainda não está recebendo reservas" e
   nenhum horário.

## US02. Dono cadastra serviços e boxes

Como dono, quero cadastrar serviços (com duração e preço) e boxes, para o cliente escolher e
para o sistema saber quantos carros cabem ao mesmo tempo.

Critérios de aceite:
1. Dado que estou no painel, quando crio um `Service` "Lavagem simples" com 40 min e R$ 40,00,
   então ele aparece na lista e na página pública.
2. Dado um `Service`, quando informo duração 0, negativa ou acima de 480 min, ou preço negativo,
   então o cadastro é rejeitado com mensagem clara. Preço 0 é aceito ("a combinar" não existe
   no MVP).
3. Dado um `Service` com `Booking` futura ativa, quando o desativo, então ele some da página
   pública, mas as reservas existentes continuam intactas e visíveis na agenda. Não há exclusão
   física de serviço com reservas.
4. Dado que crio "Box 1" e "Box 2", então a disponibilidade passa a considerar os dois (ver US05).
   Um `CarWash` precisa de pelo menos 1 `Bay` ativo.
5. Dado um `Bay` com `Booking` futura ativa, quando tento desativá-lo, então vejo a lista dessas
   reservas e a desativação é bloqueada até eu cancelá-las.
6. Dado que alterei a duração de um `Service`, então reservas já feitas mantêm a duração com que
   foram criadas; só as novas usam o valor novo.

## US03. Dono define horário de funcionamento, intervalo e bloqueios

Como dono, quero definir quando abro, meu intervalo de almoço e dias bloqueados (feriados),
para o cliente nunca reservar com meu lava-jato fechado.

Critérios de aceite:
1. Dado que configuro segunda a sábado `BusinessHours` 08:00-18:00 com `break` 12:00-13:00 e
   domingo fechado, então o sistema salva por dia da semana. Dias sem horário contam como
   fechados.
2. Dado abertura 18:00 e fechamento 08:00 (ou `break` fora do expediente, ou início igual ao
   fim), quando salvo, então é rejeitado com mensagem clara.
3. Dado que cadastro um `TimeOff` de dia inteiro em 25/12, então nenhum horário desse dia fica
   disponível e o dia aparece desabilitado na página pública.
4. Dado que cadastro um `TimeOff` parcial em 10/12 das 14:00 às 16:00 (ex.: manutenção), então
   nesse dia nenhuma reserva pode começar ou terminar dentro de 14:00-16:00, nem atravessá-lo.
   Lavagem de 40 min às 13:20 (termina 14:00) é permitida; às 13:40 não.
5. Dado que o `TimeOff` coincide com `Booking` ativa já existente, quando salvo, então o
   sistema mostra a lista das reservas afetadas e pede confirmação. Ele não cancela nada
   sozinho; o dono decide caso a caso na agenda. A partir de salvar, o período já fica
   indisponível para novas reservas.
6. Dado que removo um `TimeOff`, então os horários voltam a aparecer (se não houver outra
   restrição).
7. Dado que mudo o `BusinessHours`, então reservas existentes não são alteradas, só a oferta
   futura muda.

## US04. Cliente escolhe serviço e dia (passos 1 e 2)

Como cliente, quero abrir o link no celular, escolher o serviço e o dia, para ver quando posso
ir.

Critérios de aceite:
1. Dado que abro `/l/joao`, então vejo o nome do lava-jato e os `Service` ativos com nome,
   duração ("40 min", "3 h") e preço (R$ 40,00). Sem instalar nada, sem login.
2. Dado que escolhi um serviço, quando chego ao passo "dia", então vejo hoje e os 14 dias
   seguintes (P3). Dias fechados (domingo, `TimeOff` de dia inteiro) aparecem desabilitados com
   o motivo ("Fechado"), e não podem ser selecionados.
3. Dado que hoje é segunda 07/12 às 19:00 (já passou o expediente), então hoje aparece
   desabilitado ("Sem horários") porque não há `AvailableSlot` nesse dia. Qualquer dia sem
   `AvailableSlot` para o serviço escolhido também aparece desabilitado.
4. Dado que o dia 22/12 está a mais de 14 dias de hoje (07/12), então não aparece.
5. Dado o slug inexistente `/l/xyz`, então vejo página 404 amigável.
6. Dado conexão lenta, então a página mostra indicador de carregamento e botões grandes
   (mobile-first); o botão "continuar" nunca fica escondido atrás de outro componente.

## US05. Cliente vê apenas horários realmente livres (passo 3)

Como cliente, quero ver só os horários em que meu serviço cabe, para não perder a viagem.

Usa a referência P8 e a granularidade P2. Critérios de aceite:
1. **Fechado e almoço.** Dado Lavagem simples (40 min), segunda-feira, sem outras reservas,
   quando abro o dia, então os horários vão de 08:00 a 11:20 (manhã) e de 13:00 a 17:20 (tarde).
   11:40 não aparece (terminaria 12:20, dentro do almoço), 12:00, 12:20 e 12:40 não aparecem
   (almoço), 17:40 não aparece (terminaria 18:20, depois do fechamento). 07:40 e 18:00 não
   aparecem.
2. **Duração define o slot.** Dado Polimento (180 min), mesmo dia, então os horários são
   08:00, 08:20, 08:40, 09:00 (último da manhã: termina 12:00) e 13:00, 13:20, 13:40, 14:00,
   14:20, 14:40, 15:00 (último: termina 18:00). 09:20 não aparece (terminaria 12:20) e 15:20
   não aparece (terminaria 18:20).
3. **Dia fechado.** Dado domingo, ou um dia com `TimeOff` de dia inteiro, então nenhum slot é
   retornado, e a API também não aceita reserva nele (ver US06).
4. **Passado.** Dado que hoje é segunda 07/12 e agora são 10:10 (America/Sao_Paulo), quando
   consulto hoje para Lavagem simples, então o primeiro horário é 10:20; nada às 08:00-10:00 e
   nem às 10:10 ou antes. Um horário só é livre se o início for estritamente depois do instante
   atual, comparado em UTC no servidor (não no relógio do celular).
5. **Sobreposição, um box.** Dado um `CarWash` com só o Box 1 e uma `Booking` ativa de Lavagem
   simples 09:00-09:40, quando consulto Lavagem simples, então 08:20 aparece (termina 09:00) e
   09:40 aparece (começa quando a outra termina); 08:40, 09:00 e 09:20 não aparecem.
6. **Sobreposição, dois boxes.** Dado o mesmo cenário com Box 1 e Box 2 e só a reserva de
   09:00-09:40 no Box 1, então 09:00 continua disponível (usa o Box 2). Dado que o Box 2 também
   tem uma reserva 09:00-09:40, então 09:00 some.
7. **Serviço longo e reserva no meio.** Dado só o Box 1 e uma Lavagem simples 10:00-10:40,
   quando consulto Polimento, então 08:00 não aparece (terminaria 11:00, cruza a reserva) e
   13:00 aparece.
8. **Cancelada libera.** Dado uma `Booking` `CANCELLED` 09:00-09:40 no único box, então 09:00
   aparece como livre. `PENDING`, `CONFIRMED` e `READY` ocupam o horário.
9. **Sem horário no dia.** Dado que não há nenhum slot, então mensagem "Sem horários neste dia.
   Escolha outro dia." e o cliente volta ao passo 2 sem perder o serviço escolhido.
10. **Fuso.** Dado 09:00 local, então o slot é guardado e comparado como 12:00 UTC, e o
    cliente vê 09:00 independentemente do fuso do aparelho.

## US06. Cliente conclui a reserva (passo 4)

Como cliente, quero informar meus dados e confirmar, para garantir meu horário.

Critérios de aceite:
1. Dado que escolhi Lavagem simples, 09/12 às 09:00, quando informo nome "Maria" e WhatsApp
   "(11) 98888-7777" e confirmo, então é criada uma `Booking` `PENDING` no Box 1 (ou no
   primeiro `Bay` livre) com fim às 09:40, `Customer` associado, e vejo tela de resumo: serviço,
   dia, horário, preço, "Aguardando confirmação do lava-jato" e o link para o WhatsApp do dono.
2. Dado que deixo nome ou WhatsApp em branco, ou WhatsApp com menos de 10 dígitos, então vejo
   o erro no campo e nada é criado. Placa e modelo são opcionais; se informada, a placa é
   validada (formato antigo ABC-1234 ou Mercosul ABC1D23).
3. **Concorrência.** Dado que dois clientes enviam ao mesmo tempo a mesma reserva do último
   horário livre do único box, então exatamente uma é criada; a outra recebe erro de conflito e
   a tela mostra "Esse horário acabou de ser reservado. Escolha outro" com os horários
   atualizados. A garantia vem do banco (transação/constraint), não só da tela.
4. **Revalidação no servidor.** Dado que envio diretamente à API (sem passar pela tela) uma
   reserva em cada um dos casos abaixo, então todas são rejeitadas, nada é criado e a resposta
   explica o motivo:
   a) domingo ou `TimeOff` de dia inteiro;
   b) 12:20 (almoço) ou Lavagem simples às 11:40 (invade o almoço);
   c) 17:40 com Lavagem simples (passa das 18:00) ou 15:20 com Polimento;
   d) horário que já passou (hoje 10:10, pedido para 09:00);
   e) início fora da granularidade (09:10);
   f) mais de 14 dias à frente;
   g) sobreposição com `Booking` ativa no mesmo `Bay`;
   h) `Service` inativo ou de outro `CarWash`.
5. Dado que o cliente toca duas vezes em "Reservar" ou perde a conexão e reenvia, então não
   cria `Booking` duplicada (mesma chave de idempotência por envio).
6. Dado que o `Customer` já reservou antes com o mesmo WhatsApp neste `CarWash`, então o
   cadastro é reaproveitado (nome atualizado) em vez de duplicado.
7. Dado erro de rede, então o cliente vê "Sem conexão. Tente de novo", os dados digitados
   continuam preenchidos, e não vê tela de sucesso sem a reserva existir de fato.

## US07. Dono acompanha a agenda do dia e atende as reservas

Como dono, quero ver a agenda do dia e confirmar, cancelar ou marcar "carro pronto", para
organizar o trabalho sem papel.

Critérios de aceite:
1. Dado que abro `/dashboard`, então vejo a agenda de hoje em ordem de horário, com, por
   reserva: hora de início e fim, serviço, cliente, WhatsApp (toque abre o WhatsApp), placa e
   modelo (se houver), `Bay` e status. Posso navegar para outros dias.
2. Dado que há reservas `PENDING`, então elas aparecem em destaque, e a contagem de pendentes
   do dia fica visível no topo.
3. Dado uma `Booking` `PENDING`, quando toco "Confirmar", então vira `CONFIRMED` e a lista
   atualiza sem recarregar a página.
4. Dado uma `Booking` `CONFIRMED`, quando toco "Carro pronto", então vira `READY` e registra
   o horário da mudança. Não é possível marcar `READY` uma reserva `PENDING` ou `CANCELLED`
   (botão ausente e API rejeita).
5. Dado uma transição inválida (ex.: `CANCELLED` para `CONFIRMED`, `READY` para `PENDING`),
   então a API rejeita e o status permanece.
6. Dado que o dono só enxerga reservas do próprio `CarWash`; tentar abrir uma reserva de outro
   retorna "não encontrado".
7. Dado dia sem reservas, então vejo "Nenhuma reserva para este dia".
8. O dono também pode ver os dias seguintes (até a janela de 14 dias) e dias passados.

## US08. Cancelar reserva libera o horário na hora

Como dono, quero cancelar uma reserva, para liberar o horário quando o cliente desiste ou não
aparece.

Critérios de aceite:
1. Dado uma `Booking` `PENDING` ou `CONFIRMED`, quando toco "Cancelar" e confirmo no aviso
   ("Cancelar a reserva de Maria, 09:00?"), então vira `CANCELLED` e o botão não é acionado por
   engano com um único toque.
2. Dado que o único `Bay` tinha Lavagem simples 09:00-09:40 e cancelei, quando outro cliente
   consulta o dia (sem precisar esperar cache ou tempo), então 09:00 já aparece disponível, e
   uma nova reserva nesse horário é aceita.
3. Dado uma `Booking` `READY` ou já `CANCELLED`, então não há "Cancelar" e a API rejeita.
4. Dado que a reserva cancelada continua visível no histórico da agenda, riscada e com status
   "Cancelada", mas não ocupa `Bay`.
5. Dado que cancelo e reabro a lista, então a ação é registrada com data/hora e quem fez
   (dono); o motivo é opcional.
6. Dado que o cancelamento falha por erro de rede, então o status na tela continua o real
   (sem mostrar "Cancelada" sem ter cancelado).

---

## Decisões em aberto (precisam do dono do produto)

- D1. Antecedência mínima para reservar (ex.: 60 min antes)? Hoje vale só "início depois de
  agora".
- D2. Reserva `PENDING` expira se o dono não confirmar? Hoje ela ocupa o horário indefinidamente.
- D3. Cliente poder cancelar sozinho (link na confirmação)? Hoje só o dono cancela (P7).
- D4. Limite de 14 dias e granularidade de 20 min fixos para todos, ou configuráveis por
  `CarWash`? Hoje fixos.
- D5. Reserva `PENDING` já deveria nascer `CONFIRMED` (confirmação automática) se o dono
  preferir? Hoje não.
