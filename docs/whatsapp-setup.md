# Configurar o WhatsApp (código de verificação e avisos "não foi você?")

> **Atualizado em 09/12/2026 (US23).** Desde 08/12 os avisos de reserva (cliente e dono) saem **só por
> push**. O WhatsApp serve apenas a:
> 1. **código de verificação** (US18); e
> 2. avisos **"não foi você?"** da ativação/remoção de perfil de lava-jato (US18).
>
> Os templates de aviso de reserva (cliente e dono), o opt-in do cliente e o lembrete de 1 h por WhatsApp
> estão **obsoletos** e foram removidos deste documento. O webhook `POST /api/webhooks/whatsapp` hoje só
> valida a assinatura (`x-hub-signature-256`) e **não faz nada** com as mensagens recebidas.

O app funciona sem nada disto: com `WHATSAPP_PROVIDER=log` (padrão), as mensagens só ficam
registradas no log e nada é enviado. Siga os passos abaixo para enviar de verdade pela API oficial da
Meta (WhatsApp Cloud API).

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

## 2. Template de verificação (WhatsApp Manager → Message templates)
| Nome do template | Categoria | Corpo |
|---|---|---|
| `reservajato_codigo_verificacao` | Autenticação, pt_BR | Texto padrão da Meta com o código, botão "copiar código", validade de 15 min. Usado fora da janela de 24 h. O nome pode ser trocado por `WHATSAPP_VERIFICATION_TEMPLATE`. |

Dentro da janela de 24 h a mensagem vai como texto livre (grátis); o template só é usado se a Meta
devolver o erro `131047`. Os avisos "não foi você?" vão só como texto livre (sem modelo): fora da janela de 24 h eles não chegam por WhatsApp (como antes da US23).

**Obsoletos (não criar, podem ser apagados no painel da Meta):** `reservajato_reserva_recebida`,
`_reserva_confirmada`, `_aviso_cancelamento`, `_reserva_expirada`, `_carro_pronto`, `_lembrete`,
`reservajato_dono_nova_reserva` e `reservajato_dono_cancelamento`.

## 3. Variáveis de ambiente (Vercel → Settings → Environment Variables)
| Variável | Valor |
|---|---|
| `WHATSAPP_PROVIDER` | `meta`. Só mude depois que o template de verificação for aprovado. |
| `WHATSAPP_MESSAGE_MODE` | `auto` (padrão: tenta `text` livre na janela de 24h e cai para `template` se a Meta retornar `131047`), `template` ou `text`. |
| `WHATSAPP_VERIFY_TOKEN` | segredo de verificação do webhook (`GET /api/webhooks/whatsapp`) configurado no painel da Meta. |
| `WHATSAPP_APP_SECRET` | App Secret do app Meta; valida `x-hub-signature-256` no `POST /api/webhooks/whatsapp`. |
| `WHATSAPP_ACCESS_TOKEN` | o token permanente do passo 1.4 |
| `WHATSAPP_PHONE_NUMBER_ID` | o ID do passo 1.3 |
| `WHATSAPP_TEMPLATE_LANG` | `pt_BR` |
| `WHATSAPP_VERIFICATION_TEMPLATE` | opcional; padrão `reservajato_codigo_verificacao` |
| `WHATSAPP_GRAPH_VERSION` | opcional; padrão `v25.0` |
| `CRON_SECRET` | já existe; protege os endpoints internos |

## 4. Agendamento
O dispatch de notificações (`GET /api/internal/notifications/dispatch`, header
`Authorization: Bearer <CRON_SECRET>`) agora serve aos avisos por push; veja `docs/ops/vercel-deploy.md`
para o agendamento (cron diário da Vercel + cron-job.org a cada 10 minutos). Nada nele depende mais do WhatsApp
para reservas.

## 5. Estado atual (resumo, 02/12/2026)
- Portfólio Meta **Reservajato** (business_id `1096782546677264`, não verificado) e app **Reservajato**
  (app_id `1184697050567070`), separados da Itskynet.
- Conta de mensagens de teste `1692072922472695`, número de teste +1 555-155-8925 (phone number ID
  `1474784449051519`), só envia para até 5 destinatários cadastrados.
- Usuário do sistema `reservajato-api`; token permanente só na Vercel (`WHATSAPP_ACCESS_TOKEN`, Secret). O acesso
  ao número exige atribuir o usuário à **conta de mensagens** (Contas do WhatsApp → Atribuir pessoas).
- `reservajato_codigo_verificacao` (Autenticação) foi **recusado** na criação ("Esta conta do WhatsApp Business
  não tem permissão para criar um modelo de mensagem"; conta de teste). Só com número real e portfólio
  verificado. Até lá, fora da janela de 24 h o código da US18 não chega por WhatsApp.
- `WHATSAPP_PROVIDER` segue `log` na Vercel.
- Número real: exige um chip próprio (Etapa 2 no painel do app). Nome de usuário do WhatsApp não substitui o
  número na API de nuvem.

## 6. Custo
O volume agora é pequeno (só códigos e avisos "não foi você?"). A Meta cobra por conversa iniciada pela
empresa; Autenticação tem tarifa própria.
