# Reservajato: histórias de usuário do MVP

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
- P5. **Status:** a `Booking` nasce `PENDING`, ou `CONFIRMED` se o `CarWash` ligou "Confirmar
  reservas automaticamente" (D5, padrão desligado). O dono muda `PENDING` para `CONFIRMED`,
  depois `READY`, ou para `CANCELLED` (de `PENDING` ou `CONFIRMED`). `READY` e `CANCELLED` são finais.
  `PENDING` expira automaticamente se o dono não confirmar até `pendingExpiresAt` (D2, US16),
  virando `CANCELLED` com `cancelledBy = SYSTEM` e liberando o `Bay` na hora.
  `PENDING`, `CONFIRMED` e `READY` ocupam o `Bay`; só `CANCELLED` libera.
- P6. **Autenticação do dono:** e-mail e senha (mínimo 8 caracteres), uma conta por `CarWash`.
  Sem recuperação de senha, sem login social e sem papéis no MVP.
- P7. **Cancelamento (D3):** o dono cancela a qualquer momento. O cliente cancela pelo link
  privado `/reserva/{token}` (US11) até 2 h antes do início; depois disso, só falando com o dono
  pelo WhatsApp (o link do WhatsApp do dono aparece na tela de confirmação e na página da reserva).
- P11. **Antecedência mínima (D1):** fixa em 60 min. Um horário só é `AvailableSlot` se
  início >= agora + 60 min (UTC, no servidor). Não configurável no MVP.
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
5. Dado o slug inexistente `/l/xyz`, então vejo página 404 amigável com status HTTP 404 (ver US09).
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
4. **Passado e antecedência (D1).** Dado que hoje é segunda 07/12 e agora são 10:10
   (America/Sao_Paulo), quando consulto hoje para Lavagem simples, então o primeiro horário é
   11:20 (início >= 11:10, primeiro múltiplo de 20 min); nada às 08:00-11:00. 11:00 não aparece
   (antes de agora + 60 min). Dado agora 10:20, então 11:20 aparece (início = agora + 60 min
   exato é permitido). Comparação em UTC no servidor (não no relógio do celular).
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
   "(11) 98888-7777" e confirmo, então é criada uma `Booking` no Box 1 (ou no primeiro `Bay`
   livre) com fim às 09:40 e `Customer` associado, e vejo tela de resumo: serviço, dia, horário,
   preço, o link do WhatsApp do dono e o link privado `/reserva/{token}` (US11).
   a) Com "Confirmar reservas automaticamente" desligado (padrão), a `Booking` nasce `PENDING` e a
   tela diz "Reserva recebida — o lava-jato vai confirmar".
   b) Com a opção ligada, nasce `CONFIRMED` e a tela diz "Reserva confirmada!".
   c) Nos dois casos o mesmo `AvailableSlot` fica ocupado.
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
   d) horário que já passou (hoje 10:10, pedido para 09:00) ou com menos de 60 min de
   antecedência (hoje 10:10, pedido para 11:00): resposta 422;
   e) início fora da granularidade (09:10);
   f) mais de 14 dias à frente;
   g) sobreposição com `Booking` ativa no mesmo `Bay`;
   h) `Service` inativo ou de outro `CarWash`.
5. Dado que o cliente toca duas vezes em "Reservar" ou perde a conexão e reenvia, então não
   cria `Booking` duplicada (mesma chave de idempotência por envio).
6. Dado que o `Customer` já reservou antes com o mesmo WhatsApp neste `CarWash`, então o
   cadastro é reaproveitado em vez de duplicado. O nome digitado fica guardado só na própria
   reserva: reservas antigas continuam com o nome original (proteção SEC-04).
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
   (dono ou cliente, ver US11); o motivo é opcional. Cancelada pelo cliente aparece como
   "Cancelada pelo cliente".
6. Dado que o cancelamento falha por erro de rede, então o status na tela continua o real
   (sem mostrar "Cancelada" sem ter cancelado).

---

## US09. Página do lava-jato como mini-site (`/l/{slug}`)

Como cliente, quero ver quem é o lava-jato antes de reservar, para confiar e reservar com segurança.

Critérios de aceite:
1. Dado um `CarWash` completo, quando abro `/l/{slug}`, então vejo: nome, bairro/cidade, botão
   "Falar no WhatsApp", link do Instagram, "Sobre", serviços com preço e duração, horário da
   semana (com almoço e dias fechados) e endereço com "Ver no mapa".
2. O botão de WhatsApp fica visível sem rolar até o agendamento (antes de reservar) e abre
   `wa.me` com o número do dono e mensagem pré-preenchida citando o nome do lava-jato.
3. Dado desktop (largura >= 1024 px), então são duas colunas: informações de um lado e o
   agendamento ao lado. Dado celular, então o agendamento vem primeiro e as informações depois.
4. Dado que um dado não foi preenchido (sem Instagram, Sobre, endereço ou bairro), então a seção
   ou item correspondente não aparece, sem título vazio nem "undefined".
5. Dado horário da semana, então cada dia mostra abertura-fechamento e almoço (ex.: "Seg 08:00-18:00,
   almoço 12:00-13:00"); dias sem `BusinessHours` mostram "Fechado".
6. "Ver no mapa" abre o mapa com o endereço completo, em nova aba; só aparece com endereço completo.
7. Dado slug inexistente, então a resposta tem status HTTP 404 de verdade (não 200 com texto de erro)
   e uma página amigável com link para a home.
8. Dado `CarWash` sem `Service`, `Bay` ou `BusinessHours`, então vale US01.6 e as informações
   públicas continuam visíveis.
9. A página carrega leve em 4G ruim: sem imagens obrigatórias, texto aparece antes do agendamento
   terminar de carregar. Título da aba e descrição trazem o nome do lava-jato.

## US10. Dono edita os dados do lava-jato

Como dono, quero editar nome, contato e endereço, para minha página parecer profissional.

Critérios de aceite:
1. Dado `/dashboard`, então há uma tela "Dados do lava-jato" com nome, WhatsApp, endereço (rua,
   bairro, cidade, UF), Instagram e Sobre, e a opção "Confirmar reservas automaticamente" (D5,
   padrão desligada).
2. `GET /api/owner/car-wash` devolve os dados do próprio `CarWash`; `PUT /api/owner/car-wash` os
   salva (formato em `docs/api.md`). Sem login: 401. O dono nunca lê nem altera outro `CarWash`.
3. Nome e WhatsApp (10 ou 11 dígitos) são obrigatórios; em branco ou inválido: erro no campo e nada muda.
4. Endereço é tudo-ou-nada: rua + cidade + UF juntos (bairro opcional). Só parte preenchida: erro
   e nada é salvo. Tudo vazio: aceito, e a seção de endereço some da página pública.
5. Instagram aceita `@joao`, `joao` ou `https://instagram.com/joao`; é guardado normalizado e
   exibido como `@joao` com link para o perfil. URL de outro domínio é rejeitada.
6. "Sobre" aceita até 280 caracteres; 281 é rejeitado, com contador visível na tela.
7. O slug não é editável aqui (o link divulgado não quebra).
8. Ligar "Confirmar reservas automaticamente" afeta só reservas novas; as `PENDING` existentes não mudam.
9. Texto salvo é exibido como texto puro na página pública (`<script>` digitado não executa).

## US11. Link privado de gestão da reserva (D3)

Como cliente, quero acompanhar e cancelar minha reserva por um link, para não depender do WhatsApp.

Critérios de aceite:
1. Dada uma reserva criada, então a tela de confirmação mostra o link `/reserva/{token}`; o token
   é longo e imprevisível (não sequencial, não derivado de id ou telefone).
2. Dado o link, quando abro, então vejo status em português ("Aguardando confirmação",
   "Confirmada", "Carro pronto", "Cancelada pelo cliente", "Cancelada pelo lava-jato"), serviço,
   dia, horário, preço, nome do lava-jato e botão de WhatsApp do dono. Sem login.
3. A página não mostra WhatsApp, placa nem dados de outros clientes além do necessário; o
   cabeçalho pede para não indexar (`noindex`) e para não guardar cache.
4. Token inexistente ou malformado: HTTP 404 com mensagem amigável, sem revelar se o token existiu.
5. Dado `PENDING` ou `CONFIRMED` com início a mais de 2 h de agora, então há botão "Cancelar
   reserva" com confirmação ("Cancelar sua reserva de 09:00?").
6. Dado cancelamento válido, então a `Booking` vira `CANCELLED`, o horário volta a aparecer como
   livre na hora (regra 5 do CLAUDE.md) e o cliente vê "Reserva cancelada".
7. Dado início em 2 h ou menos (exatamente 2 h ainda permite), `READY` ou já `CANCELLED`, então
   não há botão; a página diz "Para cancelar agora, fale com o lava-jato" com WhatsApp do dono, e a
   API rejeita (422) o cancelamento direto.
8. No painel do dono, a reserva aparece "Cancelada pelo cliente" (distinta de cancelada pelo dono),
   com data/hora do cancelamento.
9. Cancelar duas vezes (duplo toque, reenvio) não gera erro ao cliente nem altera o registro.
10. Falha de rede ao cancelar: a tela continua mostrando o status real.

## US12. Segurança da conta e do sistema

Como dono, quero que minha conta e minha agenda estejam protegidas, para ninguém abusar do sistema.

Critérios de aceite:
1. **Login.** 5 falhas para o mesmo e-mail a partir do mesmo IP em 15 min bloqueiam esse par
   e-mail+IP; 50 falhas para o mesmo e-mail (somando todos os IPs) em 15 min bloqueiam o e-mail; 30
   falhas por IP em 15 min bloqueiam o IP. (Contar por e-mail+IP evita que um atacante trave o
   login do dono de propósito.) Bloqueado: `429`, mensagem em português e cabeçalho
   `Retry-After` (segundos). Após a janela, volta a funcionar. Login correto não é bloqueado antes do limite.
2. **Cadastro.** Mais de 5 cadastros por IP em 1 h: `429` com mensagem e `Retry-After`.
3. **Reservas novas.** Mais de 20 por IP em 1 h no mesmo `CarWash`: `429` com mensagem e
   `Retry-After`; outro `CarWash` ou outro IP não é afetado. Reenvio idempotente (US06.5) não conta duas vezes.
4. **Cancelamento público.** Mais de 20 por IP em 1 h: `429` com mensagem e `Retry-After`.
5. A mensagem de `429` é amigável ("Muitas tentativas. Tente de novo em X minutos") e a tela
   mostra o mesmo texto.
6. **Mensagem de login.** E-mail inexistente e senha errada retornam o mesmo status e a mesma
   mensagem "E-mail ou senha incorretos", com tempo de resposta semelhante. Cadastro com e-mail
   já usado não deve permitir descobrir contas além do erro do campo definido em US01.3.
7. **Headers de segurança** em respostas de página e API: `X-Content-Type-Options: nosniff`,
   proteção contra iframe (`X-Frame-Options` ou `frame-ancestors`), `Referrer-Policy`,
   `Content-Security-Policy` e HSTS em produção.
8. **Origem cruzada.** Requisição que muda estado (POST, PUT, PATCH, DELETE) em `/api/*` com
   `Origin` de outro site recebe `403` e nada muda. Mesma origem funciona; GETs não são afetados.
9. Cookie de sessão `httpOnly`, `SameSite` e `Secure` em produção. Erros internos não mostram
   stack nem detalhes de banco ao usuário.

## US13. Site institucional e confiança

Como visitante (dono em potencial ou cliente), quero uma home clara e textos legais, para confiar
no Reservajato como empresa séria.

Critérios de aceite:
1. A home `/` tem cabeçalho (logo, links, "Entrar", "Criar conta"), "Como funciona" (passos para
   dono e cliente), "Perguntas frequentes" e rodapé com links de `/privacidade` e `/termos` e
   o e-mail de suporte.
2. A home e os links do cabeçalho funcionam no celular (menu legível, botões grandes) e sem login.
3. `/privacidade` e `/termos` existem, respondem 200, em português, no estilo LGPD: quais dados
   são coletados (nome, WhatsApp, placa, modelo), finalidade (só o agendamento), com quem
   são compartilhados (o lava-jato escolhido), por quanto tempo, e como pedir correção ou exclusão
   pelo e-mail de suporte.
4. O e-mail de suporte provisório é `suporte@reservajato.com.br`, em um único lugar do código/texto (fácil de trocar).
5. O passo 4 da reserva mostra os avisos exatos: "Sem pagamento antecipado — você paga no local." e
   "Seus dados são usados só para este agendamento.", com link para `/privacidade`.
6. Os avisos são verdadeiros: não há campo de pagamento, e os dados não são usados em nada além da reserva.
7. Nada de prova social inventada: sem depoimentos, número de clientes, avaliações ou selos
   fictícios em nenhuma página. Só afirmações que o produto cumpre.
8. Páginas institucionais têm título e descrição próprios; `/dashboard` e `/reserva/*` não são indexáveis.

## US14. Avisos por WhatsApp para o cliente

> **Substituída pela US23 em 08/12.** Para `CarWash` ativo, nenhum aviso de reserva sai mais por WhatsApp; os avisos são só por push no app. O texto abaixo fica como histórico.

Como cliente, quero receber avisos da minha reserva no WhatsApp, para não esquecer o horário nem
ficar voltando ao link. Como dono, quero que isso seja automático, para não avisar um por um.

Premissas: API oficial WhatsApp Cloud (Meta), número central do Reservajato; o nome do
`CarWash` vai no texto. Mensagens são templates aprovados pela Meta. `WHATSAPP_PROVIDER=log`
(modo de teste) não envia nada, só registra; é o padrão até a Meta aprovar os templates.

Critérios de aceite:
1. Passo 4 tem checkbox DESMARCADO por padrão: "Quero receber avisos desta reserva pelo
   WhatsApp". Marcado ou não, a reserva é criada igual; a escolha fica gravada na `Booking`
   (consentimento com data/hora).
2. Dado cliente sem consentimento, quando qualquer evento abaixo ocorre, então nenhuma mensagem é
   enviada nem registrada como envio.
3. Dado consentimento e `CarWash` com avisos ligados, então cada evento gera uma mensagem ao
   WhatsApp do cliente: (a) reserva recebida (`PENDING`); (b) reserva confirmada; (c) cancelada pelo
   lava-jato; (d) carro pronto (`READY`); (e) lembrete 1 h antes do início.
4. O lembrete (e) só vale para `CONFIRMED` e só se a reserva foi feita mais de 2 h antes do
   horário. Reserva cancelada ou ainda `PENDING` na hora do lembrete não recebe.
5. Cancelamento feito pelo próprio cliente (link `/reserva/{token}`) não gera aviso.
6. Todas as mensagens têm o nome do lava-jato e o link `/reserva/{token}`; não levam placa
   nem outros dados pessoais.
7. Na página `/reserva/{token}` há "Parar avisos pelo WhatsApp" (se consentiu). Ao tocar, o
   consentimento é revogado na hora, a página confirma, e nenhuma mensagem seguinte é enviada.
   Funciona sem login e com 4G ruim (mensagem de erro clara se falhar).
8. Em Configurações o dono tem a opção "Enviar avisos por WhatsApp aos clientes", padrão
   ligada. Desligada, nada é enviado para as reservas desse `CarWash`, mesmo com consentimento.
9. O envio nunca bloqueia nem desfaz a reserva ou a ação do dono: se o envio falhar ou o
   provedor estiver fora, criar/confirmar/cancelar/marcar pronto funciona normalmente e a
   resposta não demora por causa do envio.
10. Falha de envio fica registrada (erro, tentativa) e é repetida, até 3 tentativas no total.
    Depois disso o status é falha definitiva; não há 4ª tentativa.
11. Idempotência: a mesma mensagem (mesmo tipo de evento) nunca é enviada duas vezes para a mesma
    reserva, mesmo com repetição da ação, nova tentativa do job ou requisições concorrentes
    (garantido no banco por restrição única, não só no código).
12. Com `WHATSAPP_PROVIDER=log`, as mensagens ficam registradas (tipo, reserva, status e os 4
    últimos dígitos do número) e nada sai para a Meta; os testes usam esse modo. O texto da mensagem
    não é guardado, porque tem o nome do cliente e o link com o token da reserva (decisão do líder,
    27/11).
13. Os registros de envio seguem a retenção de 12 meses: na anonimização, telefone e texto são
    apagados/anonimizados junto com a `Booking`.
14. `/privacidade` informa o uso do WhatsApp para avisos, a base (consentimento) e como parar.
15. Fora desta história: responder mensagens, chatbot, número próprio por lava-jato, cobrança
    do custo das conversas.

Pergunta aberta: quem paga as conversas da Meta (Reservajato, dono ou repasse no plano)?

## US15. Descoberta e busca de lava-jatos na plataforma (`/`) e página para parceiros (`/para-lava-jatos`)

Como motorista, quero buscar lava-jatos por cidade, bairro, nome ou serviço na página inicial,
para encontrar um lugar aberto e reservar meu horário. Como dono de lava-jato, quero uma página
clara explicando a plataforma, para cadastrar meu negócio.

Critérios de aceite:
1. A home `/` é voltada ao motorista: campo de busca (`GET /?q=...`) por cidade, bairro, nome ou
   serviço, lista de lava-jatos disponíveis e atalho visível para donos (`/para-lava-jatos`).
2. Só aparecem na busca `CarWash` prontos para receber reservas (`acceptingBookings: true`: ao menos
   1 `Service` ativo, 1 `Bay` ativo e 1 `BusinessHours` configurado). Lava-jatos incompletos não
   aparecem.
3. Cada cartão mostra: nome, cidade/bairro (quando preenchidos), menor preço entre os serviços
   ativos ("A partir de R$ X"), até 3 serviços ativos e botão/link para `/l/{slug}`. Não expõe
   e-mail do dono nem dados pessoais de clientes.
4. `GET /api/public/car-washes?q=...` retorna `{ carWashes: [...] }` no mesmo formato.
5. Quando a busca não encontra nenhum `CarWash`, exibe mensagem amigável com botão para limpar a
   busca e convite para donos cadastrarem o lava-jato (`/para-lava-jatos` / `/cadastro`).
6. `/para-lava-jatos` apresenta a proposta para fornecedores (como funciona, benefícios, FAQ e CTA
   para `/cadastro`).

## US16. Expiração automática de reservas `PENDING` (D2)

Como motorista, quero que minha reserva não fique sem resposta indefinidamente, para saber a tempo se fui atendido ou procurar outro horário. Como dono, quero que reservas `PENDING` não confirmadas dentro do prazo expirem sozinhas, para o `Bay` não ficar preso sem necessidade.

Critérios de aceite:
1. **Cálculo de `pendingExpiresAt`:** ao criar uma `Booking` `PENDING`, `pendingExpiresAt` é definido como o que vier primeiro entre `createdAt + 24h` e `startsAt - 2h`, respeitando o mínimo de `createdAt + 30min` (isto é, `max(createdAt + 30min, min(createdAt + 24h, startsAt - 2h))`).
2. **Sem expiração (`pendingExpiresAt = null`):** reservas já criadas como `CONFIRMED` (via `autoConfirmBookings`) e registros antigos sem prazo têm `pendingExpiresAt = null` e nunca expiram.
3. **Expiração e liberação imediata do `Bay`:** quando o prazo `pendingExpiresAt` passa sem o dono confirmar, a reserva vira `CANCELLED` com `cancelledBy = SYSTEM` e libera o `Bay` na hora (tanto na consulta de `AvailableSlot` quanto na criação de novas reservas, sem depender só da próxima execução do job).
4. **Confirmar após o prazo:** dado uma `Booking` `PENDING` cujo `pendingExpiresAt` já passou, quando o dono tenta confirmar, então a API rejeita com `409 INVALID_TRANSITION` (e a reserva permanece/passa a `CANCELLED` com `cancelledBy = SYSTEM`).
5. **Contrato e visibilidade nas telas:** `pendingExpiresAt` (ISO UTC ou `null`) é retornado na criação da reserva (`POST`), no acompanhamento público (`GET /api/public/bookings/{token}`) e na agenda do dono; `cancelledBy` aceita `SYSTEM`. Reservas `PENDING` mostram o prazo limite de confirmação e reservas expiradas exibem status claro em português (ex.: "Expirada — não confirmada a tempo"), distinto de cancelamento pelo cliente ou pelo lava-jato.
6. **Aviso por WhatsApp (`BOOKING_EXPIRED`):** se o cliente deu opt-in de WhatsApp (`whatsappOptIn = true`) e o `CarWash` tem avisos ligados, ao expirar por `SYSTEM` é enviado o aviso `BOOKING_EXPIRED` usando o template `lavajato_reserva_expirada` (com nome do lava-jato e link `/reserva/{token}`, sem dados extras, respeitando opt-out, idempotência e `WHATSAPP_PROVIDER=log` conforme US14).
7. **Idempotência:** se a expiração for disparada simultaneamente por job e por leitura/ação concorrente, a reserva termina `CANCELLED` (`cancelledBy = SYSTEM`) uma única vez e o aviso `BOOKING_EXPIRED` nunca é duplicado.

## US17. Busca dinâmica por endereço e distância ("Perto de mim")

Como motorista, quero digitar meu endereço, bairro, cidade ou serviço e ver os lava-jatos e sugestões atualizando na hora, além de ordenar pela minha localização ("Perto de mim") sem custo de API paga.

Critérios de aceite:
1. **Busca dinâmica ao digitar (sem recarregar):** na home `/`, ao digitar no campo de busca (com debounce curto para evitar requisições excessivas em 4G), a lista de `CarWash` atualiza na hora via `GET /api/public/car-washes` sem recarregar a página, exibindo estado de carregamento discreto e mantendo o botão de limpar busca. A URL pode ser sincronizada sem reload e continua funcionando via acesso direto (`GET /?q=...&city=...`).
2. **Correspondência ampliada (sem acento e insensível a maiúsculas):** a busca (`q`) passa a corresponder também por rua/endereço (`addressLine`), além de bairro, cidade, nome do `CarWash` e nome dos `Service` ativos. Só entram `CarWash` com `acceptingBookings: true`.
3. **Sugestões instantâneas de endereço/região:** ao digitar ou focar no campo de busca, o motorista vê sugestões instantâneas de endereços, bairros e cidades disponíveis na plataforma (sem depender de API externa paga de autocomplete). Ao selecionar uma sugestão, o campo é preenchido e a lista atualiza imediatamente.
4. **Botão "Perto de mim" e distância (`a X,X km`):** ao tocar em "Perto de mim", o navegador solicita a geolocalização do usuário (`navigator.geolocation`). Com coordenadas válidas (`lat`, `lng`), a busca envia `GET /api/public/car-washes?lat=...&lng=...` (combinável com `q` e `city`), o servidor calcula `distanceKm` via fórmula de Haversine para cada `CarWash` que possuir `latitude` e `longitude` e ordena do mais próximo para o mais distante (os que não têm coordenadas permanecem listados após os que têm, sem `distanceKm`). Cada cartão com distância exibe o selo formatado em português (`a X,X km`, ex.: `a 1,4 km`).
5. **Permissão negada ou geolocalização indisponível:** se o usuário negar a permissão de localização, o navegador não suportar geolocalização ou ocorrer erro/timeout ao obter a posição, a lista continua funcionando normalmente pela busca/filtro padrão e uma mensagem clara em português explica o motivo (ex.: "Não foi possível acessar sua localização. Verifique a permissão no navegador ou busque por endereço, bairro ou cidade."). Coordenadas inválidas na API retornam erro de validação ou são ignoradas conforme `docs/api.md`, nunca quebrando a listagem.
6. **Cartões com endereço e link "Ver no mapa":** nos cartões da busca que possuem endereço completo (`addressLine`, cidade/UF), é exibido o endereço resumido e um link "Ver no mapa" que abre o Google Maps em nova aba (`rel="noopener noreferrer"`) com a busca pelo endereço (ou coordenadas, quando disponíveis).
7. **Geocodificação gratuita best-effort ao salvar endereço:** `CarWash` passa a ter `latitude` e `longitude` opcionais. Ao salvar um endereço completo em `PUT /api/owner/car-wash` (US10), o servidor tenta geocodificar de forma gratuita (Nominatim / OpenStreetMap) e best-effort: se falhar, demorar (timeout curto) ou não encontrar o endereço, o salvamento do `CarWash` **não** falha nem trava a resposta ao dono (apenas não preenche ou limpa as coordenadas desatualizadas). Se o endereço for removido (vazio), `latitude` e `longitude` são limpas. Em ambiente de teste (`NODE_ENV=test`), a chamada externa ao Nominatim não é executada.

## US18. Perfis não reivindicados e ativação pelo dono

Como motorista, quero encontrar também lava-jatos que ainda não usam a plataforma (com endereço e mapa) e demonstrar interesse em reservar; como dono, quero ativar grátis o perfil do meu lava-jato, comprovando que sou eu, ou pedir sua remoção.

Estados do perfil (`CarWash.status`): `ACTIVE` (aceita reservas), `UNCLAIMED` (só consulta), `CLAIM_PENDING` (em verificação; nada público muda), `REMOVED` (404).

Critérios de aceite:
1. **Carga inicial (dados abertos de CNPJ da Receita):** só entram estabelecimentos com situação cadastral ativa e CNAE principal 4520-0/05; CNAE secundário só se o nome fantasia tiver palavra-chave de lava-jato (ex.: "lava jato", "lavagem", "car wash"). Piloto em Belo Horizonte; depois Brasil. Cada perfil nasce `UNCLAIMED`, guarda CNPJ, origem (`source`) e data da importação (`importedAt`). Reimportar não duplica (chave: CNPJ).
2. **Atualização mensal:** CNPJ que passou a baixado/inativo na base mais recente sai do diretório (`REMOVED`, 404). Perfil `ACTIVE` ou `CLAIM_PENDING` nunca é removido automaticamente; vai para revisão manual.
3. **Conteúdo do perfil `UNCLAIMED`:** exibe nome fantasia (nunca razão social; se não houver fantasia, publica com o nome "Lava-jato <bairro>", sem usar razão social nem dado pessoal), endereço, link/mapa "Ver no mapa", selo "Este lava-jato ainda não aceita reservas online", botão "Quero reservar aqui", "É o dono? Ative grátis este perfil" e "Remover meu negócio". Não exibe WhatsApp, telefone ou e-mail do dono, nem agenda/horários/serviços. Nenhum fluxo de reserva abre (a API de slots e `POST` de reserva respondem erro para `UNCLAIMED`).
4. **"Quero reservar aqui":** incrementa um contador de interesse do perfil, sem coletar nenhum dado pessoal (sem cookie de identificação nem IP gravado); limite de 1 clique contado por dispositivo/dia e resposta de agradecimento em português. Falha de rede mostra mensagem e permite tentar de novo.
5. **Busca:** `ACTIVE` sempre vêm antes de `UNCLAIMED`, mesmo com distância maior; `UNCLAIMED` tem selo visível no cartão. `CLAIM_PENDING` aparece como estava antes do pedido; `REMOVED` nunca aparece. Regras de `acceptingBookings` da US15 continuam valendo só para `ACTIVE`.
6. **Fora do Google:** páginas `UNCLAIMED` e `CLAIM_PENDING` retornam `noindex` e não entram no `sitemap`; só `ACTIVE` entra.
7. **Início da ativação:** o dono informa o CNPJ; se não bater com o CNPJ do perfil, erro genérico em português e nenhum dado do contato é revelado. Se bater, a tela mostra o contato oficial mascarado (ex.: `(31) 9****-**25`, `j***@dominio.com`) e o dono escolhe o canal. O contato é o telefone/e-mail oficial da Receita; nunca é aceito contato digitado pelo usuário.
8. **Código de verificação:** 6 dígitos, enviado ao contato oficial; vale 15 min; 3 tentativas de digitação (a 3ª errada invalida o código); no máximo 3 envios por dia por perfil; apenas um pedido ativo por perfil (novo pedido enquanto há outro ativo retorna erro claro). Código guardado só como hash. Ao iniciar o pedido, o perfil vira `CLAIM_PENDING` sem mudar nada na página pública; ao falhar/expirar volta ao estado anterior.
9. **Aviso ao contato oficial:** a cada tentativa (envio, código errado, sucesso) o contato oficial recebe aviso "não foi você?" com forma de contestar (suporte@reservajato.com.br).
10. **Sucesso:** com código correto, cria a conta do dono (ou entra, se o e-mail já tem conta) e o perfil passa a ser dele, ainda não `ACTIVE`. O dono configura serviços, boxes e horários (US01 a US03). O perfil vira `ACTIVE` automaticamente quando houver o mínimo para reservar (ao menos 1 `Service` ativo, 1 `Bay` ativo e `BusinessHours`), e só então aceita reservas, respeitando todas as regras críticas (fechado, almoço, sobreposição, duração, passado). Até lá segue `UNCLAIMED` na vitrine pública, mas com o dono logado.
11. **Sem contato oficial ou desatualizado:** se a Receita não tiver telefone/e-mail, ou o dono disser que o contato está desatualizado, a tela mostra "Fale com o suporte" (suporte@reservajato.com.br) para revisão manual; nada é ativado automaticamente.
12. **Remoção:** "Remover meu negócio" exige CNPJ + o mesmo código enviado ao contato oficial (mesmas regras do critério 8). Confirmado, o perfil vira `REMOVED` (404, fora da busca e do sitemap) e não é reimportado nas cargas seguintes (lista de exclusão por CNPJ).
13. **Envio em modo log:** enquanto o canal real não existir, o código é apenas registrado em log do servidor (nunca em resposta da API nem em produção com dados reais). Pré-requisito de produção: WhatsApp aprovado na Meta e serviço de e-mail configurados; registrado em `docs/backlog.md`.
14. **LGPD:** telefone e e-mail oficiais nunca aparecem em resposta pública (só mascarados após CNPJ conferido); base legal: legítimo interesse (dados públicos de pessoa jurídica); há link visível de remoção no perfil; origem e data da importação ficam registradas; `/privacidade` cita a origem dos dados.
15. **Rate limit e abuso:** pedidos de ativação/remoção têm limite por IP e por CNPJ; respostas não permitem enumerar quais CNPJs existem na base.
16. **Mobile/4G:** o fluxo de ativação funciona em tela pequena, com campo numérico de código (`inputmode="numeric"`), botão de reenviar com contagem regressiva e estados de erro/carregamento claros.
17. **Contato oficial compartilhado vai para revisão manual (achado R12-2):** o contato da Receita muitas vezes é do contador (na carga de BH, um mesmo e-mail aparece em 13 lava-jatos; 54 e-mails se repetem em 136 perfis e 44 telefones em 97). Por isso, no início da **ativação** (critério 7), depois de conferido o CNPJ, se o telefone ou o e-mail oficial do perfil for igual ao de **qualquer outro perfil** (comparação normalizada: só dígitos no telefone, e-mail em minúsculas e sem espaços; vale contra perfis em qualquer estado exceto `REMOVED`), a ativação **não envia código**, não mostra o contato mascarado, não cria pedido e o perfil **não** vira `CLAIM_PENDING`. A tela mostra o mesmo texto do critério 11: "Fale com o suporte" (suporte@reservajato.com.br), para revisão manual; nada é ativado automaticamente. Justificativa: um código enviado a um contato compartilhado chegaria ao contador (ou a outro negócio), que poderia ativar o perfil de um dono que nunca viu o código; o custo de mandar para o suporte é só um passo a mais para uma minoria de perfis.
18. **Sem vazar o compartilhamento:** a resposta e a tela de "contato compartilhado" são idênticas às do critério 11 (contato ausente/desatualizado); a API nunca informa que o contato se repete, com quais perfis nem quantos, para não permitir enumerar perfis nem contatos. O servidor registra em log interno o motivo (`shared_contact`) para o suporte priorizar a revisão. A checagem usa o contato oficial atual da base, também após reimportações.
19. **Remoção continua pelo código:** o critério 17 vale só para a ativação. "Remover meu negócio" (critério 12) segue exigindo CNPJ + código enviado ao contato oficial, mesmo que o contato seja compartilhado. Justificativa: remover é direito do titular, o risco é menor (o pior caso é um perfil sair da vitrine, o que o suporte reverte) e bloquear a remoção por causa do contador deixaria o dono sem como sair. Os avisos do critério 9 e os limites do critério 8 continuam valendo; como o código pode chegar a um contato compartilhado, o aviso de remoção concluída informa como contestar e reverter com o suporte.

---

## US19. Mapa na tela de busca com distância

Como motorista, quero ver os lava-jatos num mapa, com a distância até a minha localização, para escolher o mais perto sem sair da busca.

Decisões já aprovadas: mapa com Leaflet + OpenStreetMap (gratuito, sem chave de API); sem geocodificação em massa por enquanto, então os cerca de 1.800 perfis de BH seguem sem coordenadas.

Critérios de aceite:
1. **Alternador "Lista | Mapa":** na busca (`/`) há um alternador "Lista | Mapa". A **lista é a visão padrão** e sempre completa e navegável por teclado e leitor de tela; o mapa é um complemento. No celular, a aba Mapa ocupa a tela (altura útil da viewport), com o alternador sempre acessível e área de toque mínima de 44 px. A escolha pode ser refletida na URL (ex.: `?view=map`) sem recarregar, e o acesso direto funciona.
2. **Carregamento lazy (mobile/4G):** a biblioteca do mapa e as tiles só são baixadas quando o usuário abre a aba Mapa pela primeira vez; abrir `/` na visão Lista não baixa Leaflet nem tiles. Enquanto carrega, aparece um estado de carregamento discreto.
3. **Falha não quebra a página:** se as tiles ou a biblioteca falharem (rede ruim, bloqueio), aparece mensagem em português (ex.: "Não foi possível carregar o mapa. Use a lista.") com botão "Tentar de novo" e o alternador para voltar à lista; a lista, a busca e o restante da página continuam funcionando.
4. **Um pino por lava-jato com coordenadas:** cada `CarWash` com `latitude` e `longitude` aparece como um pino. Lava-jatos `ACTIVE` têm pino na cor da marca; `UNCLAIMED` têm pino cinza. `REMOVED` nunca aparece, e `CLAIM_PENDING` aparece como estava antes do pedido (US18.5). O mapa abre enquadrando todos os pinos visíveis; com um único pino, centraliza nele com zoom razoável.
5. **Contador da busca (decisão do líder, 02/12):** o contador da lista diz "N lava-jatos encontrados" (singular "1 lava-jato encontrado"); nunca "prontos para reservar", pois a lista inclui perfis `UNCLAIMED` que não aceitam reservas. A lista traz uma página de 24; o mapa mostra só esses 24 até existir "Carregar mais" (backlog).
5b. **Os pinos seguem a busca e os filtros:** o conjunto de pinos é exatamente o da lista atual (`q`, `city`, serviço e demais filtros, inclusive a busca dinâmica da US17.1). Ao mudar a busca com o mapa aberto, os pinos atualizam sem recarregar a página nem perder a aba Mapa; sem resultados, o mapa mostra o aviso "Nenhum lava-jato encontrado" em vez de um mapa vazio sem explicação.
6. **Cartão do pino (`ACTIVE`):** ao tocar no pino abre um cartão com nome, distância no formato "2,3 km de você" (só quando há `distanceKm`), preço "a partir de R$ X" (menor preço entre os `Service` ativos; omitido se não houver) e o botão "Ver horários livres" que leva a `/l/<slug>`. O cartão fecha ao tocar fora, no botão de fechar ou com Esc, e é utilizável no toque (sem depender de hover).
7. **Cartão do pino (`UNCLAIMED`):** mostra nome, distância (quando houver), o selo "Ainda não aceita reservas online" e o botão "Ver perfil" (nunca "Ver horários livres"; nenhum fluxo de reserva abre, como na US18.3). Não exibe contato do dono.
8. **Ponto azul "você está aqui":** quando "Perto de mim" estiver ativo (US17.4) com permissão concedida, o mapa mostra um ponto azul na posição do usuário, com rótulo acessível "Você está aqui". Sem permissão ou sem "Perto de mim", o ponto não aparece e o mapa funciona normalmente; negação/erro segue a mensagem da US17.5. A posição do usuário nunca é gravada no servidor além da consulta de distância (sem log de coordenadas do usuário).
9. **Distância:** a distância do cartão é a mesma `distanceKm` da lista (Haversine, US17.4), formatada em português com vírgula e uma casa decimal ("2,3 km de você"; abaixo de 1 km, "850 m de você" é aceito). Sem localização, o cartão não mostra distância.
10. **Lava-jatos sem coordenadas:** não aparecem no mapa, mas continuam na lista. Quando há ao menos um resultado atual sem coordenadas, o mapa exibe o aviso "Alguns lava-jatos ainda não estão no mapa" com ação para voltar à lista (a contagem pode aparecer, ex.: "1.800 só na lista"). Quando todos têm coordenadas, o aviso não aparece. Se nenhum resultado tem coordenadas, o mapa mostra só o aviso e o atalho para a lista, sem pinos.
11. **Contrato da API pública:** `GET /api/public/car-washes` passa a devolver `latitude` e `longitude` (número ou `null`) em cada item, **arredondados a 5 casas decimais** (precisão de cerca de 1 m, adequada a endereço comercial; nunca a coordenada bruta). Perfis sem coordenadas devolvem `null` nos dois campos (nunca 0). A resposta não expõe telefone, e-mail ou dado pessoal do dono (US18.14). O backend documenta o campo em `docs/api.md`.
12. **Atribuição obrigatória:** o mapa exibe sempre "© OpenStreetMap" (link para openstreetmap.org/copyright) visível e legível em tela pequena, inclusive no estado de falha das tiles quando o mapa estiver montado. Uso das tiles segue a política do OSM (sem pré-carregar áreas, sem varredura em massa) e o `Referer` padrão do navegador.
13. **Acessibilidade e privacidade do mapa:** o alternador tem `aria-pressed`/`role` adequados e foco visível; pinos e cartão têm nome acessível (o nome do lava-jato); toda informação do mapa existe também na lista. A página `/` continua com `noindex` nas variações `?view=map`, sem duplicar conteúdo para o Google. `/privacidade` passa a citar o uso das tiles do OpenStreetMap (o navegador conecta ao servidor de tiles) e da geolocalização, sem novo cookie.
14. **Mobile/4G e desempenho:** o mapa funciona com gestos de toque (arrastar, pinçar) sem travar a rolagem da página fora do mapa (ex.: não prender o scroll quando o mapa não ocupa a tela). Com muitos pinos (centenas), o mapa permanece fluido (agrupamento de pinos aceito, desde que o cartão e o enquadramento continuem corretos).

---

## US20. Aviso ao dono por WhatsApp

> **Substituída pela US23 em 08/12.** O dono deixa de receber aviso de reserva por WhatsApp; recebe só por push no app (US21.10). O texto abaixo fica como histórico. O critério 14 (código de verificação da US18) não é afetado.

Como dono de lava-jato, quero ser avisado no meu WhatsApp quando entra uma reserva nova ou o cliente cancela, para agir sem ficar abrindo o painel o dia todo.

Premissas: usa `CarWash.ownerWhatsapp` e o número central do Reservajato (US14). Não depende de consentimento do cliente, porque o destinatário é o dono, e a mensagem não leva dado sensível do cliente. É best effort: nunca bloqueia nem desfaz a reserva. Código existente: `src/server/notifications/ownerAlert.ts`.

Critérios de aceite:
1. **Eventos que avisam:** (a) cliente cria `Booking` com status `PENDING` ou `CONFIRMED` (inclui `autoConfirmBookings`), evento `NEW_BOOKING`; (b) cliente cancela pelo link `/reserva/{token}`, evento `CUSTOMER_CANCELLED`.
2. **Eventos que não avisam:** cancelamento feito pelo próprio dono, expiração por `SYSTEM` (US16), confirmar, marcar `READY`, e reserva rejeitada (horário fechado, almoço, sobreposição, duração, passado: nenhuma `Booking` criada, nenhum aviso).
3. **Conteúdo:** a mensagem traz o nome do `CarWash`, o primeiro nome do cliente, o nome do `Service`, a data/hora no formato "dd/mm às HH:MM" no fuso do `CarWash` (ex.: reserva às 12:00 UTC em `America/Sao_Paulo` aparece "às 09:00") e o link do painel (`/dashboard`).
4. **Nunca vai na mensagem:** telefone, placa, e-mail, sobrenome do cliente nem o token/link `/reserva/{token}`. Teste: o texto enviado não contém nenhum desses valores.
5. **Primeiro nome (sanitizado, achado R13-2 da segurança):** usa só o primeiro termo ("Maria Silva" vira "Maria"), aceitando apenas letras, hífen e apóstrofo, com até 20 caracteres. Se o nome estiver vazio, tiver outros caracteres (números, links, quebras de linha, símbolos) ou passar de 20, usa "Cliente".
6. **Interruptor do dono:** com `whatsappNotificationsEnabled = false` (Configurações, US10/US14.8), nenhum aviso ao dono é enviado. Ligado, envia. (Mesmo interruptor dos avisos ao cliente; separar é backlog.)
7. **Número inválido:** `ownerWhatsapp` vazio ou que, só com dígitos, não tenha 10 ou 11 dígitos (DDD + número) não gera envio nem erro; a reserva segue normal. O envio usa o prefixo `55`.
8. **Falha não afeta a reserva:** se o provedor falhar, estiver fora ou der timeout, criar e cancelar a `Booking` responde igual (mesmo status HTTP e corpo) e sem esperar o envio (execução após a resposta). Falha fica só em log interno de erro, sem derrubar a requisição.
9. **Sem número completo no log:** nenhum log (sucesso ou erro) contém `ownerWhatsapp` completo, nem o texto da mensagem; no máximo os 4 últimos dígitos. Erros logam só o tipo do erro.
10. **Texto livre primeiro, modelo como reserva:** o aviso tenta texto livre (grátis dentro da janela de 24 h da Meta). Se a Meta responder erro `131047` (fora da janela), reenvia uma única vez com o modelo aprovado do evento (abaixo). Qualquer outro erro não aciona o modelo e cai no critério 8. Com `WHATSAPP_PROVIDER=log`, nada sai para a Meta (US14.12).
11. **Modelos aprovados (fixados pelo líder):** ambos `Utility`, `pt_BR`, com botão de URL "Abrir painel" para `https://www.reservajato.com.br/dashboard` (URL fixa, sem variável). Variáveis: `{{1}}` lava-jato, `{{2}}` primeiro nome, `{{3}}` serviço, `{{4}}` data/hora ("dd/mm às HH:MM").
    - `reservajato_dono_nova_reserva`: "Nova reserva no {{1}}: {{2}} agendou {{3}} para {{4}}. Confirme ou acompanhe pelo painel."
    - `reservajato_dono_cancelamento`: "Reserva cancelada no {{1}}: {{2}} cancelou {{3}} ({{4}}). O horário já está livre na agenda." (texto ajustado porque a Meta proíbe variável no início do corpo; criado na Meta, "Em análise" em 02/12)
    - Dado o fallback, então as 4 variáveis seguem exatamente essa ordem (serviço incluído; o link do painel não é variável, é o botão). Os nomes podem ser trocados por `WHATSAPP_OWNER_NEW_BOOKING_TEMPLATE` e `WHATSAPP_OWNER_CANCELLED_TEMPLATE`.
12. **Cancelamento libera o horário:** no evento `CUSTOMER_CANCELLED` o horário já está livre quando o aviso sai (regra 5 do CLAUDE.md), por isso o texto pode afirmar "o horário já está livre".
13. **Sem duplicidade por repetição:** repetir o cancelamento de uma reserva já `CANCELLED` não gera novo aviso.
14. **Código de verificação (US18) fora da janela de 24 h:** o código da US18.8 deveria usar o modelo `reservajato_codigo_verificacao` (categoria Autenticação, `pt_BR`, botão "copiar código", texto padrão da Meta, validade 15 min). **Estado em 02/12:** a Meta recusou a criação ("esta conta do WhatsApp Business não tem permissão para criar um modelo de mensagem", conta de teste); só será possível com número real e portfólio verificado. Até lá, fora da janela de 24 h o código da US18 **não chega por WhatsApp** (segue o modo log/e-mail da US18.13). Dentro da janela de 24 h continua o texto livre.

Fora desta história: resposta do dono pelo WhatsApp (confirmar/cancelar pela conversa), aviso de reserva expirada ao dono, resumo diário, interruptor separado por tipo de aviso, vários números por `CarWash`.

Nota para o backend (divergência a corrigir): hoje `ownerAlert.ts` envia ao modelo `[nome do lava-jato, primeiro nome, data/hora, link]`, sem o serviço, e o link como variável. Pelo critério 11, deve enviar `[nome do lava-jato, primeiro nome, serviço, data/hora]` (no modelo de cancelamento, o corpo usa a ordem {{2}}, {{3}}, {{4}}, {{1}}, mas o array continua nas posições 1 a 4).

---

## US21. App Android e iPhone com aviso por push

Como motorista, quero um app no celular que guarde minhas reservas e me avise quando algo mudar, e, como dono de lava-jato, quero ser avisado de reserva nova e cancelamento sem abrir o painel, para não perder horário nem esquecer o carro.

Premissas: contrato técnico em `docs/mobile/architecture.md` (app híbrido Expo, WebView do site, build na nuvem EAS). O app não substitui o site nem o WhatsApp: é um canal a mais. Todas as regras de reserva (fechado, almoço, sobreposição, duração, passado, antecedência) continuam sendo do servidor/site; o app não cria regra própria. Nomes de código seguem o glossário (`Booking`, `CarWash`, `READY`).

Critérios de aceite:
1. **Abas:** o app abre com 3 abas, "Buscar", "Minhas reservas" e "Painel". Buscar carrega `/` (busca, `/l/<slug>`, reserva em 4 passos) e Painel carrega `/dashboard` com o login do dono mantido por cookie. O app abre direto na aba Buscar, sem tela de login nem cadastro obrigatório.
2. **Reserva igual à do site:** fazer uma reserva dentro do app segue os mesmos 4 passos e as mesmas regras do site: horário fechado, almoço, sobreposto, serviço que não cabe antes do fechamento/almoço e horário passado não aparecem nem são aceitos (o servidor rejeita e o app mostra a mensagem do site). Cancelamento libera o horário na hora.
3. **Ponte, reserva criada:** ao chegar na confirmação, o site envia `booking-created` (`bookingToken`, `carWashName`, `startsAt` em UTC, `timezone`). O app salva a reserva no aparelho e ela aparece em "Minhas reservas" com lava-jato e data/hora no fuso do `CarWash`. Mensagem sem `type` válido, com campo faltando ou de outra origem é ignorada, sem erro na tela.
4. **Minhas reservas (nativa, offline):** lista guardada no aparelho, ordenada da próxima para a mais antiga, com lava-jato e data/hora. Sem conexão, a lista abre e mostra o que já estava salvo. Tocar abre `/reserva/<token>` no WebView; sem conexão, mostra a tela "Sem conexão" (critério 12) e a lista segue acessível. Sem nenhuma reserva, mostra estado vazio com botão "Buscar lava-jato".
5. **Status atualizado:** ao abrir `/reserva/<token>`, o site envia `booking-viewed` e o item ganha o status atual (`PENDING`, `CONFIRMED`, `READY`, `CANCELLED`). Reserva cancelada continua na lista marcada como cancelada, sem aparecer como horário ocupado. Reserva repetida (mesmo `bookingToken`) não duplica o item. O token nunca é exibido em texto na lista.
6. **Permissão de push no momento certo:** o app nunca pede permissão na abertura. Pede (a) depois da primeira reserva criada (`booking-created`) ou (b) ao entrar no Painel com sessão de dono (`owner-signed-in`), e só se a permissão ainda não foi decidida. Antes do pedido do sistema, mostra uma explicação curta em português do que será avisado, com "Agora não". O pedido não bloqueia a confirmação nem o painel.
7. **Recusa e retorno:** se o usuário recusa (ou toca "Agora não"), o app não pergunta de novo na mesma sessão e segue funcionando; o pedido só volta num evento futuro elegível se o sistema ainda permitir. Em "Minhas reservas", um aviso discreto oferece abrir os ajustes do sistema para ativar notificações.
8. **Registro do token:** com permissão concedida, o `AppPushBridge` do site chama `POST /api/push/subscriptions` com `pushToken` e `platform`: com `bookingToken` na reserva do motorista, e sem ele, com sessão de dono, no `CarWash` do dono. Repetir o registro não duplica. Sem sessão de dono e sem `bookingToken` válido, nada é registrado e o app não mostra erro.
9. **Push do motorista:** o aparelho inscrito na reserva recebe aviso em: reserva confirmada (`BOOKING_CONFIRMED`), lembrete (`REMINDER`), carro pronto (`CAR_READY`, ao marcar `READY`), cancelada pelo dono (`BOOKING_CANCELLED_BY_OWNER`), expirada sem confirmação (`BOOKING_EXPIRED`, US16) e, só se o dono não confirma automaticamente, reserva recebida (`BOOKING_RECEIVED`). Cada evento gera no máximo um aviso por reserva. Não depende do opt-in do WhatsApp: a permissão do sistema é o consentimento do push.
10. **Push do dono:** o aparelho do dono inscrito recebe aviso de reserva nova (`PENDING` ou `CONFIRMED`) e de cancelamento pelo cliente, os mesmos gatilhos da US20 (sem aviso para cancelamento pelo próprio dono, expiração ou reserva rejeitada). Não depende do interruptor `whatsappNotificationsEnabled` (ele é só do WhatsApp; decisão do líder 08/12): o dono para de receber push negando a permissão no sistema ou saindo do painel (US21 logout). O mesmo vale para o push do motorista (independe do opt-in do WhatsApp).
11. **Toque abre a tela certa:** tocar no aviso do motorista abre a aba Minhas reservas com `/reserva/<token>` daquela reserva; tocar no do dono abre a aba Painel em `/dashboard`. Funciona com o app fechado, em segundo plano e aberto. Só aceita caminho relativo do próprio site em `data.url`; URL externa ou inválida é ignorada e o app abre normalmente.
12. **Sem conexão:** se a página do WebView não carrega, o app mostra tela nativa "Sem conexão" com botão "Tentar de novo", sem tela branca nem erro técnico. Ao voltar a conexão e tocar, a página recarrega onde estava. O push não perde a reserva: ela segue válida no servidor.
13. **Links externos:** links fora do domínio do site (WhatsApp, mapas, `tel:`, `mailto:`) abrem no app do sistema, não dentro do WebView. Links do próprio site ficam dentro do app.
14. **Voltar do Android:** o botão voltar do Android volta no histórico do WebView da aba atual; na primeira página da aba, vai para a aba Buscar; na Buscar sem histórico, sai do app. Nunca fecha o app no meio de um fluxo de reserva sem voltar o passo.
15. **Logout do dono:** ao sair, a sessão é apagada e a inscrição de push daquele aparelho cai junto (ligada à sessão no banco); o site envia `owner-signed-out` ao app. Depois do logout, esse aparelho não recebe mais avisos do dono (teste: nova reserva após sair não gera push nele). Dono em dois aparelhos: sair em um não remove o outro. Máximo de 20 aparelhos por dono; ao passar, o mais antigo sai sem erro.
16. **Privacidade do aviso:** `title` e `body` em português trazem só o nome do `CarWash`, o serviço e a data/hora no fuso do `CarWash`, e para o dono o primeiro nome saneado (US20.5). **Nunca** vão no aviso: telefone, placa, e-mail, sobrenome, texto livre do cliente nem o token ou link `/reserva/<token>` no texto (o caminho só vai em `data.url`, que o usuário não vê). Teste: o texto enviado não contém nenhum desses valores. O aviso aparece sem detalhes sensíveis na tela bloqueada.
17. **Falha não afeta a reserva:** push é best effort. Falha do envio, token inválido ou fora do ar nunca bloqueia nem desfaz criar, confirmar ou cancelar `Booking`; a resposta é a mesma, e o envio acontece depois dela. Com `DeviceNotRegistered`, o token é desativado e não recebe mais. Logs não trazem o `pushToken` completo.
18. **LGPD:** a inscrição de push da reserva é apagada junto quando a `Booking` é anonimizada ou excluída (política de retenção); depois disso, nenhum aviso sai para aquele token. O motorista que só usou o app sem reserva não tem dado nenhum no servidor. O dono apaga o aparelho pelo logout (critério 15). `/privacidade` passa a citar o app, o token de notificação e o fornecedor do envio (Expo), sem novo cookie de rastreio e sem SDK de anúncio ou analytics de terceiros no app.
19. **Mobile/4G:** a navegação entre abas é imediata (WebViews mantidos, sem recarregar a cada troca); o app mostra indicador de carregamento em página lenta e não trava com 4G ruim. Vale em Android e iPhone, em telas pequenas e com texto grande do sistema.
20. **Depende do usuário (bloqueio de publicação, não de desenvolvimento):** conta Expo (grátis), projeto Firebase (push Android, grátis), Apple Developer (US$ 99/ano), Google Play Console (US$ 25 uma vez), `EXPO_TOKEN` no GitHub e `EXPO_ACCESS_TOKEN` na Vercel. Sem elas, o time entrega e testa o APK `preview` e o site/API funcionam, mas não publica nas lojas nem testa push em iPhone real. Credenciais nunca vão para o git.

Fora desta história (fase 2 e backlog): Universal Links / App Links (`apple-app-site-association`, `assetlinks.json`; dependem do Team ID e da assinatura), widget, Apple Pay/Google Pay, login do motorista e sincronização das reservas entre aparelhos, push de promoção/anúncio, interruptor de push separado do WhatsApp, escolha de quais avisos receber, resposta pelo aviso (confirmar/cancelar sem abrir o app), versão tablet.

Dependências: US06 (reserva), US11 (cancelar), US14/US20 (avisos), US16 (expiração). Backend: `/api/push/*` e coluna `channel` na fila. Frontend: `AppPushBridge` e mensagens da ponte. Qa: aceite por critério, com o push testado em Android real (iPhone depende da conta Apple).

---

## US22. iPhone pelo site instalado como PWA (sem app na App Store)

Como motorista ou dono com iPhone, quero adicionar o Reservajato à Tela de Início e abri-lo como um app, para reservar ou gerir a agenda sem depender da App Store.

Premissas: decisão do dono (08/12): o app de loja sai só na Google Play; quem usa iPhone segue pelo site no Safari ou instalado como PWA até o projeto pagar a Apple (US$ 99/ano). Ver `docs/mobile/architecture.md`. O PWA é o mesmo site: todas as regras de reserva (fechado, almoço, sobreposição, duração, passado) continuam do servidor, sem regra nova no cliente.

Critérios de aceite:
1. **Manifesto:** o site serve um manifesto web válido com `name` "Reservajato", `short_name` curto (até 12 caracteres, sem cortar na tela inicial), `theme_color` e `background_color` da marca (tokens de `docs/design/`), `display: standalone`, `start_url` "/" e `scope` "/". Teste: o manifesto é servido com `Content-Type` correto, está referenciado no `<head>` e passa em validador (Lighthouse/DevTools sem erro).
2. **Ícones:** o manifesto lista ícones 192x192 e 512x512 (`purpose: any`) e pelo menos um `maskable`; todos os arquivos existem e respondem 200. Teste: nenhum ícone do manifesto retorna 404.
3. **Ícone no iPhone:** o `<head>` traz `apple-touch-icon` 180x180 (PNG sem transparência), `apple-mobile-web-app-capable`, título do app "Reservajato" e `apple-mobile-web-app-status-bar-style` coerente com a marca; `theme-color` definido. Teste: o ícone aparece com o desenho da marca na Tela de Início do iPhone, sem fundo preto.
4. **Tela cheia:** aberto pelo ícone, o site abre em `standalone`, sem barra do Safari, começando em "/". O conteúdo respeita a área segura (notch e barra inferior) e nada fica escondido atrás da barra de status.
5. **Dica de instalação:** uma dica discreta (faixa pequena, nunca tela inteira nem bloqueando a reserva) explica em português "Toque em Compartilhar e depois em Adicionar à Tela de Início". Aparece **só** em iPhone/iPad no Safari que ainda não está instalado (não em `standalone`). **Nunca** aparece: no app Android (WebView do app), no desktop, em Android no navegador comum, nem em quem já abriu pelo ícone. Também não aparece no meio do passo 4 da reserva, só em páginas de busca e do lava-jato.
6. **Dispensar:** a dica tem botão de fechar; ao fechar, não volta por 30 dias (guardado no aparelho, sem cookie de rastreio nem dado no servidor). Após os 30 dias pode voltar uma vez. Falha ao gravar a preferência não quebra a página.
7. **`/reserva/<token>` no PWA:** abre dentro do PWA, mostra status e permite cancelar, com o mesmo resultado do site (cancelar libera o horário na hora). Link recebido por WhatsApp abre no Safari (comportamento do iOS) e a página funciona igual lá.
8. **`/dashboard` no PWA:** o dono entra e permanece logado pela sessão por cookie; fechar e reabrir o PWA mantém a sessão enquanto ela for válida, e o logout encerra a sessão normalmente. Agenda, confirmar/cancelar e "carro pronto" funcionam como no site.
9. **Reserva completa no PWA:** os 4 passos funcionam em tela cheia; horário fechado, almoço, sobreposto, serviço que não cabe e passado não aparecem nem são aceitos (o servidor rejeita e mostra a mensagem do site).
10. **Sem offline completo:** não há service worker de cache nesta fase. Sem conexão, vale só o que o navegador já faz (erro padrão); nunca mostrar horários antigos como disponíveis. Dados da reserva e do painel sempre vêm do servidor.
11. **Mobile/4G:** a dica e o manifesto não aumentam de forma perceptível o carregamento da home (manifesto pequeno, ícones fora do caminho crítico) e funcionam em telas pequenas e com texto grande.

Fora desta história: Web Push no iPhone (próximo passo sugerido no backlog), service worker com cache offline, app na App Store, instalação guiada no Android (já coberta pelo app, US21).

Dependências: US21 (detecção do app Android para não mostrar a dica), US11 (`/reserva/<token>`), US07 (`/dashboard`). Design: ícones e cores do manifesto, estilo da dica. Frontend: manifesto, meta tags e componente da dica. Qa: aceite por critério (iPhone real ou emulação de Safari iOS para os critérios 3 a 6).

---

## US23. Avisos de reserva só por push no app (fim dos avisos por WhatsApp)

Como dono do produto, quero que os avisos de reserva saiam só por push no app, para simplificar o produto e não depender do custo e da aprovação de modelos da Meta. Como motorista e como dono de lava-jato ativo, quero um único canal de aviso, sem escolher nem configurar nada.

Decisão do usuário (08/12): "não tem mais notificações no WhatsApp, apenas push no app; se o estabelecimento não ativou o cadastro ainda, mantenha como é hoje". Substitui a US14 (avisos ao cliente) e a US20 (aviso ao dono). Sem migração de banco.

Critérios de aceite:
1. **Nada por WhatsApp para `CarWash` ativo:** em qualquer evento de reserva (criada, confirmada, cancelada pelo lava-jato, carro pronto `READY`, lembrete, expirada, cancelada pelo cliente), nenhuma mensagem WhatsApp é enviada nem registrada como enviada, ao cliente ou ao dono, mesmo com `ownerWhatsapp` preenchido. Teste: o provedor de WhatsApp não é chamado em nenhum desses eventos.
2. **Push continua:** os avisos seguem só pelos tipos da US21: motorista (`BOOKING_RECEIVED`, `BOOKING_CONFIRMED`, `REMINDER`, `CAR_READY`, `BOOKING_CANCELLED_BY_OWNER`, `BOOKING_EXPIRED`) e dono (nova reserva e cancelamento pelo cliente). Gatilhos, privacidade (US21.16) e "falha não afeta a reserva" (US21.17) ficam como estão.
3. **Fila pendente:** avisos com canal `WHATSAPP` já na fila e ainda não enviados passam a `SKIPPED` e não saem. Avisos já enviados ou com falha definitiva não mudam. Rodar de novo não altera nada.
4. **Perfil não ativado fica como hoje:** para `UNCLAIMED` e `CLAIM_PENDING`, o código de verificação e os avisos "não foi você?" da ativação e da remoção (US18.8, 18.9 e 18.12) continuam indo ao contato oficial por WhatsApp/e-mail, com as mesmas regras. Teste: o fluxo de ativação ainda chama o provedor.
5. **Perfil não ativado não recebe aviso de reserva:** ele não aceita reserva (US18.3), então nenhum aviso de reserva existe para ele.
6. **Passo 4 sem opt-in:** o checkbox "Quero receber avisos desta reserva pelo WhatsApp" some. Dentro do app, nada no lugar. Fora do app (navegador, PWA), uma linha discreta: "Acompanhe sua reserva pelo link da próxima tela." Sem link para a Play Store (o app ainda não está publicado). O WhatsApp do cliente continua como campo de contato para o dono, com o mesmo rótulo de contato (não de aviso).
7. **API de reserva tolerante:** `POST` de reserva aceita `whatsappOptIn` e o ignora (clientes antigos em cache): resposta igual, nada gravado como consentimento, nenhum envio. Teste: com `whatsappOptIn: true` a reserva é criada igual e nenhum aviso WhatsApp é gerado.
8. **Rota removida:** `PUT /api/public/bookings/{token}/notifications` deixa de existir (responde 404). Em `/reserva/{token}` some "Parar avisos pelo WhatsApp"; status e cancelamento (US11) seguem iguais.
9. **Configurações do dono:** some o interruptor "Enviar avisos por WhatsApp aos clientes". `whatsappNotificationsEnabled` sai das respostas da API (`docs/api.md`); se vier no `PUT` do dono, é aceito e ignorado, sem erro.
10. **Painel:** o cartão da reserva não mostra mais o selo de "avisos por WhatsApp". O resto do cartão e as ações (confirmar, cancelar, `READY`) não mudam.
11. **Não é aviso, continua:** o botão de contato `wa.me` do lava-jato na página pública e o WhatsApp do cliente no formulário (contato para o dono) seguem como estão.
12. **Textos públicos:** `/para-lava-jatos`, `/como-funciona`, a home e `/privacidade` deixam de prometer avisos por WhatsApp e passam a falar em avisos pelo app. `/privacidade` mantém o uso do WhatsApp apenas para o código de ativação/remoção (US18) e para o contato que o cliente informou. Teste: nenhuma dessas páginas contém "avisos pelo WhatsApp" (ou equivalente) como promessa.
13. **Regras críticas intactas:** criar, cancelar e expirar reserva continuam respeitando fechado, almoço, sobreposição, duração e passado, e cancelar libera o horário na hora (nenhuma regra muda).
14. **Retenção:** registros antigos de aviso WhatsApp seguem a retenção de 12 meses da US14.13 (anonimização junto com a `Booking`).

Riscos aceitos (registrados também em `docs/backlog.md`):
- **iPhone e navegador sem aviso nenhum:** quem usa o iPhone (PWA, sem app, US22) e quem reserva pelo navegador não recebe aviso. O dono no iPhone só vê reservas novas ao abrir o painel, e uma reserva `PENDING` pode expirar sem ele ver (US16). Mitigação: "Web Push no PWA do iPhone/navegador" sobe para prioridade alta no backlog.
- **Dono precisa do app Android e de sessão ativa:** sem o app instalado e logado em `/dashboard`, não chega aviso de nova reserva.

Fora desta história: Web Push no PWA/navegador, e-mail como canal de aviso, página de aviso ao motorista com link para a loja (depende da publicação do app).

Dependências: US21 (push), US14 e US20 (substituídas), US18 (ativação mantida), US22 (iPhone). Qa: escreve o teste RED dos critérios 1, 3, 4, 7 e 8 antes do backend (toca nas regras de avisos da reserva). Backend: `docs/api.md`, fila, rota e resposta do dono. Frontend: passo 4, `/reserva/{token}`, Configurações, painel e textos públicos.

---

## Decisões do dono do produto (tomadas em 27/11/2026)

- D1. **Decidida:** antecedência mínima fixa de 1 h (P11; US05.4, US06.4d).
- D2. **Decidida (atualizada em 28/11/2026):** reservas `PENDING` expiram automaticamente após
  `pendingExpiresAt` (o que vier primeiro entre `createdAt + 24h` e `startsAt - 2h`, com mínimo de
  `createdAt + 30min`). Passado o prazo sem confirmação, viram `CANCELLED` com
  `cancelledBy = SYSTEM` e liberam o `Bay` na hora; `pendingExpiresAt = null` nunca expira (P5, US16).
- D3. **Decidida:** o cliente cancela pelo link privado `/reserva/{token}` até 2 h antes do início;
  depois, só pelo WhatsApp com o dono. Libera o horário na hora; painel mostra "Cancelada pelo
  cliente" (P7, US11).
- D4. **Decidida:** 14 dias e intervalos de 20 min fixos (P2, P3).
- D5. **Decidida:** opção "Confirmar reservas automaticamente" em Configurações, padrão desligada
  (US06.1, US10).
