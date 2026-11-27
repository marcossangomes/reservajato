# Configurar os avisos por WhatsApp (US14)

O app funciona sem nada disto: com `WHATSAPP_PROVIDER=log` (padrão), as mensagens só ficam
registradas no log e na tabela `notification`, e nada é enviado. Siga os passos abaixo para
enviar de verdade pela API oficial da Meta (WhatsApp Cloud API).

## 1. Conta e número
1. Em **business.facebook.com**, crie (ou use) um Business Portfolio e faça a **verificação do
   negócio**. É obrigatória para enviar para números reais em escala.
2. Em **developers.facebook.com**, crie um app do tipo **Business** e adicione o produto **WhatsApp**.
   A Meta oferece um **número de teste grátis**, que envia para até 5 números cadastrados.
3. Em *WhatsApp → API Setup*, adicione o número central do Lavajato.app. Ele **não pode estar em uso**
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
- `{{4}}`: link da reserva (ex.: https://lavajato.app/reserva/abc)

| Nome do template | Corpo |
|---|---|
| `lavajato_reserva_recebida` | Olá, {{1}}! Recebemos seu pedido de reserva no {{2}} para {{3}}. Assim que o lava-jato confirmar, avisamos por aqui. Acompanhe, altere ou cancele em: {{4}} Para parar de receber avisos, desative no mesmo link. |
| `lavajato_reserva_confirmada` | Olá, {{1}}! Sua reserva no {{2}} está confirmada para {{3}}. Detalhes e cancelamento em: {{4}} Para parar de receber avisos, desative no mesmo link. |
| `lavajato_reserva_cancelada` | Olá, {{1}}. Infelizmente o {{2}} precisou cancelar sua reserva de {{3}}. Veja os detalhes em: {{4}} Se quiser, faça uma nova reserva pelo mesmo link do lava-jato. |
| `lavajato_carro_pronto` | Olá, {{1}}! Seu carro está pronto no {{2}} (reserva de {{3}}). Pode vir buscar. Detalhes em: {{4}} Para parar de receber avisos, desative no mesmo link. |
| `lavajato_lembrete` | Olá, {{1}}! Lembrete: sua reserva no {{2}} é hoje, {{3}}, daqui a cerca de 1 hora. Detalhes ou cancelamento em: {{4}} Para parar de receber avisos, desative no mesmo link. |

A Meta não aceita variável no começo nem no fim do corpo; por isso todos terminam com uma frase fixa.
Se a Meta pedir ajuste no texto, mantenha as 4 variáveis na mesma ordem. Os nomes dos templates
estão em `src/server/notifications/templates.ts`.

## 3. Variáveis de ambiente (Vercel → Settings → Environment Variables)
| Variável | Valor |
|---|---|
| `WHATSAPP_PROVIDER` | `meta`. Só mude depois que os templates forem aprovados. |
| `WHATSAPP_ACCESS_TOKEN` | o token permanente do passo 1.4 |
| `WHATSAPP_PHONE_NUMBER_ID` | o ID do passo 1.3 |
| `WHATSAPP_TEMPLATE_LANG` | `pt_BR` |
| `APP_BASE_URL` | o domínio público, ex.: `https://lavajato.app` (monta o link da reserva) |
| `CRON_SECRET` | já existe; protege os endpoints internos |

## 4. Agendamento (lembrete de 1 h e novas tentativas)
O endpoint `GET /api/internal/notifications/dispatch` (header `Authorization: Bearer <CRON_SECRET>`)
precisa rodar **a cada 10 minutos**. O `vercel.json` já pede `*/10 * * * *`, o que exige o
**plano Pro** da Vercel. **No plano Hobby o deploy falha** com esse cron: nesse caso, tire a
entrada do `vercel.json` e use um agendador externo gratuito (ex.: cron-job.org) chamando o endpoint.

## 5. Custo
A Meta cobra por conversa iniciada pela empresa (categoria Utility). Ainda está em aberto quem paga
esse custo, o Lavajato.app ou o lava-jato (pergunta aberta na US14).
