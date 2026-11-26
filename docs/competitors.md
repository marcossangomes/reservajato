# Concorrentes: o que fazem mal e como evitamos

Pesquisa rápida e limitada (App Store). Não encontramos avaliações do Google Play e a amostra
é pequena; tratar como sinais, não como estatística.

## Agende-Lave (app iOS)

Fonte: [listagem na App Store](https://apps.apple.com/us/app/agende-lave/id932378650?uo=4).
A página mostra poucas avaliações e nota baixa. As reclamações encontradas:

- Cliente agendou em horário em que o estabelecimento estava fechado e perdeu a viagem; o
  usuário sugeriu não exibir horários fechados.
- Botão "prosseguir" escondido sob o menu de datas, dificultando concluir o agendamento.
- Exige instalar app (e login) só para reservar.

## Falhas típicas e como evitamos

| Falha típica | Como o Lavajato.app evita |
|---|---|
| Mostrar/aceitar horário com lava-jato fechado | Slots calculados no servidor a partir de `BusinessHours`, `break` e `TimeOff`; a API revalida e rejeita (US03, US05, US06) |
| Serviço longo que não cabe antes do almoço/fechamento | A duração do `Service` define o slot; polimento de 180 min só aparece se terminar antes de 12:00 ou 18:00 (US05) |
| Dois clientes no mesmo horário | Checagem no banco por `Bay`, com transação/constraint; o perdedor vê mensagem e novos horários (US06) |
| Horário passado aparecendo | Comparação no servidor, em UTC, e não pelo relógio do celular (US05) |
| Horário cancelado continua bloqueado | Cancelar libera na hora (US08) |
| Instalar app e criar conta | Página web `/l/<slug>` aberta pelo link do WhatsApp/Instagram; só nome e WhatsApp (US04, US06) |
| Interface difícil no celular | 4 passos, botões grandes, "continuar" sempre visível, estados de carregamento para 4G ruim |
| Dono sem tempo para operar | Agenda do dia em uma tela; confirmar, cancelar e "carro pronto" com um toque (US07) |
| Cliente sem retorno depois de reservar | Tela final diz "Aguardando confirmação" e leva ao WhatsApp do dono (US06) |

## A validar

Antes de lançar, vale ler avaliações de outros apps (Google Play e concorrentes de agenda
genéricos usados por lava-jatos) para confirmar se há outras falhas recorrentes. Ainda não fizemos.
