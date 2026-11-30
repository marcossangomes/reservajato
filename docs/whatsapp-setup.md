# Configurar os avisos por WhatsApp (US14)

O app funciona sem nada disto: com `WHATSAPP_PROVIDER=log` (padrão), as mensagens só ficam
registradas no log e na tabela `notification`, e nada é enviado. Siga os passos abaixo para
enviar de verdade pela API oficial da Meta (WhatsApp Cloud API).

## 1. Conta e número
1. Em **business.facebook.com**, crie (ou use) um Business Portfolio e faça a **verificação do
   negócio**. É obrigatória para enviar para números reais em escala.
2. Em **developers.facebook.com**, crie um app do tipo **Business** e adicione o produto **WhatsApp**.
   A Meta oferece um **número de teste grátis**, que envia para até 5 números cadastrados.
3. Em *WhatsApp → API Setup*, adicione o número central do Reservajato. Ele **não pode estar em uso**
   no app WhatsApp comum. Anote o **Phone number ID**, que vai em `WHATSAPP_PHONE_NUMBER_ID`.
4. Em *Business Settings → System Users*, crie um usuário de sistema e dê a ele acesso ao app e à
   conta do WhatsApp Business. Gere um **token permanente** com as permissões
   `whatsapp_business_messaging` e `whatsapp_business_management`. Ele vai em `WHATSAPP_ACCESS_TOKEN`.
   Não use o token temporário de 24 h.

## 2. Templates (WhatsApp Manager → Message templates)
Em todos: categoria **Utility**, idioma **Portuguese (BR) — pt_BR**, só o corpo (sem cabeçalho,
rodapé ou botões). Variáveis, sempre nesta ordem:
- `{{1}}`: primeiro nome (ex.: Maria)
- `{{2}}`: nome do lava-jato (ex.: Lava-Jato do João)
- `{{3}}`: data e hora (ex.: 28/11 às 09:00)
- `{{4}}`: link da reserva (ex.: https://reservajato.com.br/reserva/abc)

| Nome do template | Corpo |
|---|---|
| `reservajato_reserva_recebida` | Olá, {{1}}! Recebemos seu pedido de reserva no {{2}} para {{3}}. Assim que o lava-jato confirmar, avisamos por aqui. Acompanhe, altere ou cancele em: {{4}} Para parar de receber avisos, desative no mesmo link. |
| `reservajato_reserva_confirmada` | Olá, {{1}}! Sua reserva no {{2}} está confirmada para {{3}}. Detalhes e cancelamento em: {{4}} Para parar de receber avisos, desative no mesmo link. |
| `reservajato_aviso_cancelamento` | Olá, {{1}}. Informamos que o {{2}} cancelou a sua reserva de {{3}}. Consulte os detalhes do cancelamento em: {{4}} Para parar de receber avisos, desative no mesmo link. |
| `reservajato_reserva_expirada` | Olá, {{1}}. Sua solicitação de reserva no {{2}} para {{3}} expirou por falta de confirmação dentro do prazo. Consulte o status em: {{4}} Para parar de receber avisos, desative no mesmo link. |
| `reservajato_carro_pronto` | Olá, {{1}}! Seu carro está pronto no {{2}} (reserva de {{3}}). Pode vir buscar. Detalhes em: {{4}} Para parar de receber avisos, desative no mesmo link. |
| `reservajato_lembrete` | Olá, {{1}}! Lembrete: sua reserva no {{2}} é hoje, {{3}}, daqui a cerca de 1 hora. Detalhes ou cancelamento em: {{4}} Para parar de receber avisos, desative no mesmo link. |

A Meta não aceita variável no começo nem no fim do corpo; por isso todos terminam com uma frase fixa.
Se a Meta pedir ajuste no texto, mantenha as 4 variáveis na mesma ordem. Os nomes dos templates
estão em `src/server/notifications/templates.ts`.

## 3. Variáveis de ambiente (Vercel → Settings → Environment Variables)
| Variável | Valor |
|---|---|
| `WHATSAPP_PROVIDER` | `meta`. Só mude depois que os templates forem aprovados. |
| `WHATSAPP_MESSAGE_MODE` | `auto` (padrão: tenta `text` livre gratuito na janela de 24h e cai para `template` se a Meta retornar código `131047`), `template` ou `text`. |
| `WHATSAPP_VERIFY_TOKEN` | segredo de verificação do webhook (`GET /api/webhooks/whatsapp`) configurado no painel da Meta. |
| `WHATSAPP_APP_SECRET` | App Secret do app Meta; quando definido, valida `x-hub-signature-256` no `POST /api/webhooks/whatsapp`. |
| `WHATSAPP_ACCESS_TOKEN` | o token permanente do passo 1.4 |
| `WHATSAPP_PHONE_NUMBER_ID` | o ID do passo 1.3 |
| `WHATSAPP_TEMPLATE_LANG` | `pt_BR` |
| `APP_BASE_URL` | o domínio público, ex.: `https://reservajato.com.br` (monta o link da reserva) |
| `CRON_SECRET` | já existe; protege os endpoints internos |

## 4. Agendamento (lembrete de 1 h e novas tentativas)
O endpoint `GET /api/internal/notifications/dispatch` (header `Authorization: Bearer <CRON_SECRET>`)
precisa rodar **a cada 10 minutos**. Como usamos o **plano Hobby (grátis)** da Vercel, que só aceita
cron 1x/dia, o `vercel.json` chama esse endpoint só 1x/dia como rede de segurança. O de 10 em 10
minutos fica num agendador externo gratuito:
1. Crie uma conta em **cron-job.org** (grátis).
2. Novo cronjob: URL `https://<seu-domínio>/api/internal/notifications/dispatch`, a cada 10 minutos.
3. Em *Advanced → Headers*, adicione `Authorization` = `Bearer <o mesmo valor de CRON_SECRET da Vercel>`.
4. Salve e use "Test run": a resposta deve ser 200 com `{"dispatched":{...}}`. 401 = segredo errado.

## 5. Custo
A Meta cobra por conversa iniciada pela empresa (categoria Utility). Ainda está em aberto quem paga
esse custo, o Reservajato ou o lava-jato (pergunta aberta na US14).

## 6. Estado atual (28/11/2026)
- Portfólio Meta **Reservajato** (business_id `1096782546677264`, não verificado) e app **Reservajato**
  (app_id `1184697050567070`, caso de uso WhatsApp), separados da Itskynet.
- Conta de mensagens de teste `1692072922472695` com o **número de teste** +1 555-155-8925
  (phone number ID `1474784449051519`). Ele só envia para até 5 números cadastrados como destinatários de teste.
- Usuário do sistema `reservajato-api` com acesso total à conta de mensagens. O token permanente está só na
  Vercel (`WHATSAPP_ACCESS_TOKEN`, Secret). Atenção: o acesso ao número exige atribuir o usuário do sistema à
  **conta de mensagens** (Contas do WhatsApp → Atribuir pessoas), não só ao app.
- Os 6 templates `reservajato_*` foram criados via API (categoria Utility, pt_BR) e aguardam aprovação.
- Vercel: `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_TEMPLATE_LANG=pt_BR` cadastrados; `WHATSAPP_PROVIDER` segue `log`
  até: (1) templates aprovados e (2) celular cadastrado como destinatário de teste. Versão da Graph API:
  `WHATSAPP_GRAPH_VERSION` (padrão `v25.0`).
- Número real: exige um chip próprio (Etapa 2 no painel do app). Nome de usuário do WhatsApp não substitui o
  número na API de nuvem.
