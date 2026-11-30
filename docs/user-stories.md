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
