# Push notifications (US21) — guia

Dona: **push** (Paula). Código: `src/server/push/` (servidor) e `mobile/src/push/` (app, parte 2).
Banco, rotas `/api/push/*` e fila `src/server/notifications/` são do **backend**. Contrato geral em
`docs/mobile/architecture.md`; rotas detalhadas em `docs/api.md`.

O push é um canal a mais: o WhatsApp continua igual. Para o motorista, a permissão do sistema é o
consentimento do push (não depende do opt-in do WhatsApp).

## Fluxo completo

1. **Permissão (app).** Nunca na abertura do app. O app pede depois da 1ª reserva (mensagem
   `booking-created` do site) ou quando o dono entra no painel (`owner-signed-in`).
2. **Token (app).** Com permissão, o app pega o Expo push token (`ExponentPushToken[...]`) e cria o
   canal Android `bookings` ("Reservas"). Injeta `window.ReservajatoApp.pushToken` ou dispara o evento
   `reservajato:push-token` no WebView.
3. **Site registra.** O `AppPushBridge` (frontend) chama `POST /api/push/subscriptions`
   `{ pushToken, platform, bookingToken? }`: com `bookingToken` inscreve o aparelho na reserva; sem ele
   e com sessão de dono, no lava-jato. No logout do dono: `DELETE /api/push/subscriptions`.
   O servidor valida o token com `EXPO_PUSH_TOKEN_PATTERN` (`^Expo(nent)?PushToken\[[A-Za-z0-9_-]+\]$`,
   exportado por `src/server/push`).
4. **Fila.** O mesmo evento que gera o aviso de WhatsApp gera uma linha na fila `notification` com
   `channel = PUSH` (UNIQUE `booking_id, kind, channel`: avisa uma vez só). Reaproveita novas tentativas,
   `isStillRelevant` e o lembrete agendado.
5. **Envio.** O despachante monta a mensagem com `buildPushMessage()` e chama `sendPush(tokens, message)`.
   `sendPush` manda para `https://exp.host/--/api/v2/push/send` em lotes de até 100, nunca lança erro e
   devolve um resultado por token (`ok`, `deviceNotRegistered`, `ticketId?`, `error?`).
6. **Recibo.** Uns 15 min depois (recibos ficam ~24 h no Expo), o backend chama
   `checkPushReceipts(ticketIds)` (`/--/api/v2/push/getReceipts`, lotes de 1000). Volta
   `deviceNotRegistered` (ids), `failed` (outros erros) e `pending` (sem recibo ainda; perguntar depois).
7. **Desativação.** Token com `DeviceNotRegistered` (no ticket do envio ou no recibo) é desativado/apagado
   pelo backend. Inscrição de reserva some com a reserva (anonimização LGPD).

## Interface do servidor (`src/server/push/index.ts`)

```ts
type PushPlatform = "IOS" | "ANDROID";
type PushMessageInput = {
  kind: string;                      // um dos kinds abaixo
  audience: "customer" | "owner";    // tem que bater com o kind
  url: string;                       // caminho relativo: "/reserva/<token>" ou "/dashboard"
  carWashName: string;
  customerFirstName?: string;        // vazio/inválido vira "Cliente"
  startsAtLocal?: string;            // "dd/MM às HH:mm" no fuso do lava-jato; fora do formato é ignorado
};
type PushSendResult = { token: string; ok: boolean; deviceNotRegistered: boolean; ticketId?: string; error?: string };
type PushReceiptsResult = { deviceNotRegistered: string[]; failed: { ticketId: string; error: string }[]; pending: string[]; error?: string };

buildPushMessage(input): { title; body; data: { url; kind } }  // lança erro: kind desconhecido, audience errada, url insegura
sendPush(tokens, message): Promise<PushSendResult[]>           // nunca lança
checkPushReceipts(ticketIds): Promise<PushReceiptsResult>      // nunca lança
// utilitários: isValidExpoPushToken, EXPO_PUSH_TOKEN_PATTERN, maskPushToken, isPushKind, isSafeRelativeUrl
```

Regras de `sendPush`:
- Token fora do padrão não é enviado e volta `ok: false`, `error: "invalid push token"`.
- Token repetido na lista é enviado uma vez; o resultado se repete para cada ocorrência.
- Erro HTTP, rede ou timeout (10 s) marca o lote inteiro como `ok: false` com `error` curto.
- Logs em inglês, prefixo `[push]`, token mascarado (`ExponentPushToken[***abcd]`).

## Payload enviado ao Expo

```json
{
  "to": "ExponentPushToken[...]",
  "title": "Reserva confirmada",
  "body": "Maria, sua reserva no Lava Rápido do João está confirmada para 09/12 às 10:30.",
  "data": { "url": "/reserva/<token>", "kind": "BOOKING_CONFIRMED" },
  "sound": "default",
  "channelId": "bookings",
  "priority": "high"
}
```

`data.url` só aceita caminho relativo do próprio site (começa com `/`, sem `//`, sem `\`, sem espaço ou
caractere de controle). O app abre essa rota no WebView da aba certa ao tocar.

**Nunca no push:** telefone, placa, texto livre do cliente, token da reserva fora da `url`. O nome do
cliente passa pela mesma regra do `safeFirstName` (1–20 letras/hífen/apóstrofo, senão "Cliente"); o nome
do lava-jato é limpo e cortado em 40 caracteres.

## Kinds e textos

`{nome}` = primeiro nome do cliente · `{lava-jato}` = nome do lava-jato · `{quando}` = "09/12 às 10:30".
Sem `{quando}`, o trecho com a data sai da frase.

| Kind | Para | `url` | Título | Corpo |
|---|---|---|---|---|
| `BOOKING_RECEIVED` | motorista | `/reserva/<token>` | Pedido de reserva enviado | {nome}, recebemos seu pedido no {lava-jato} para {quando}. Avisamos quando o lava-jato confirmar. |
| `BOOKING_CONFIRMED` | motorista | `/reserva/<token>` | Reserva confirmada | {nome}, sua reserva no {lava-jato} está confirmada para {quando}. |
| `REMINDER` | motorista | `/reserva/<token>` | Sua lavagem é daqui a pouco | {nome}, lembrete: sua reserva no {lava-jato} é {quando}, daqui a cerca de 1 hora. |
| `CAR_READY` | motorista | `/reserva/<token>` | Seu carro está pronto | {nome}, seu carro está pronto no {lava-jato}. Pode vir buscar. |
| `BOOKING_CANCELLED_BY_OWNER` | motorista | `/reserva/<token>` | Reserva cancelada | {nome}, o {lava-jato} cancelou sua reserva de {quando}. Toque para ver os detalhes. |
| `BOOKING_EXPIRED` | motorista | `/reserva/<token>` | Reserva não confirmada | {nome}, o {lava-jato} não confirmou sua reserva de {quando} a tempo e o horário foi liberado. |
| `OWNER_NEW_BOOKING` | dono | `/dashboard` | Nova reserva | {nome} reservou no {lava-jato} para {quando}. Toque para ver no painel. |
| `OWNER_BOOKING_CANCELLED` | dono | `/dashboard` | Reserva cancelada pelo cliente | {nome} cancelou a reserva de {quando} no {lava-jato}. O horário foi liberado. |

`BOOKING_RECEIVED` só vai quando o lava-jato não confirma automaticamente.

## Variáveis de ambiente

| Env | Onde | Para quê |
|---|---|---|
| `PUSH_PROVIDER` | Vercel / `.env` | `expo` envia de verdade; `log` só registra no log e devolve `ok: true` (ticket `log-<uuid>`). Sem valor: `expo` em `NODE_ENV=production`, `log` no resto (dev e testes). |
| `EXPO_ACCESS_TOKEN` | Vercel (segredo) | Obrigatório em produção com provider `expo`: sem ele nada é enviado (`sendPush` devolve `ok: false`, `error: "push not configured"` e loga um aviso por processo). Fora de produção é opcional. Se existir, vai como `Authorization: Bearer ...`. Em produção ligue também "Enhanced Push Security" no projeto Expo, para o Expo recusar envios sem o token. Nunca no git nem no #geral. |

## Como testar

**Sem rede (dev/testes):** `PUSH_PROVIDER=log`. O log mostra `[push] log provider: kind=... tokens=ExponentPushToken[***abcd]`.

**Num aparelho de verdade:** instale o build `preview` (APK) ou o Expo Go/dev build, aceite a permissão e
copie o token (o app mostra em modo dev; ou pegue do log do registro).
1. Ferramenta web do Expo: https://expo.dev/notifications — cole o token, título, corpo, e em
   "Data (JSON)" `{"url":"/reserva/<token>","kind":"BOOKING_CONFIRMED"}`; Android channel `bookings`.
2. curl (mesmo payload que o servidor manda):
   ```bash
   curl -sS https://exp.host/--/api/v2/push/send \
     -H "Content-Type: application/json" -H "Accept: application/json" \
     -d '[{"to":"ExponentPushToken[SEU_TOKEN]","title":"Reserva confirmada","body":"Teste do Reservajato","data":{"url":"/dashboard","kind":"OWNER_NEW_BOOKING"},"sound":"default","channelId":"bookings","priority":"high"}]'
   # => {"data":[{"status":"ok","id":"<ticketId>"}]}
   curl -sS https://exp.host/--/api/v2/push/getReceipts \
     -H "Content-Type: application/json" -d '{"ids":["<ticketId>"]}'
   ```
   Com "Enhanced Push Security" ligado, some `-H "Authorization: Bearer $EXPO_ACCESS_TOKEN"`.
3. Toque no aviso: o app deve abrir a rota de `data.url` na aba certa. Com o app aberto, aparece o aviso
   dentro do app.

Erros comuns no ticket/recibo: `DeviceNotRegistered` (app desinstalado ou permissão retirada: desativar
token), `InvalidCredentials` (FCM/APNs faltando no EAS), `MessageTooBig` (> 4 KB), `MessageRateExceeded`.

## Credenciais FCM e APNs (no EAS, nunca no git)

O Expo Push Service entrega via FCM (Android) e APNs (iPhone) usando credenciais guardadas no projeto EAS.
- **Android (FCM v1):** no Firebase (projeto grátis), Configurações do projeto → Contas de serviço →
  gerar chave privada (JSON). Subir com `eas credentials` → Android → Google Service Account Key for
  Push Notifications (FCM V1). O `google-services.json` do app é config (dono: android).
- **iPhone (APNs):** chave `.p8` da conta Apple Developer (Certificates, IDs & Profiles → Keys → Apple
  Push Notifications service). O `eas credentials` (ou o próprio `eas build` para iOS) cria/sobe a chave;
  precisa do Team ID. Sem Mac: tudo pela nuvem do EAS.
- `EXPO_ACCESS_TOKEN` (para o servidor enviar) é diferente do `EXPO_TOKEN` (CI do devops para build).

## Parte do app (`mobile/src/push/`)

O app só fala com o push pela interface `PushModule` (`mobile/src/pushBridge.ts`). Implementação em
`mobile/src/push/index.ts` (`pushModule`), com `config.ts`, `foreground.ts`, `token.ts` e `tap.ts`.

- **Quando pede permissão:** nunca na abertura. O app mostra a explicação em português (com "Agora não") e
  só então chama `requestPushPermission`, que abre o prompt do sistema: depois da 1ª reserva
  (`booking-created`) ou quando o dono entra no painel (`owner-signed-in`). No iPhone pede alerta, selo e som.
- **Token:** `getPushToken()` não abre prompt; só devolve token se a permissão já foi concedida. Usa
  `getExpoPushTokenAsync({ projectId })` com o id de `extra.eas.projectId` (`EAS_PROJECT_ID` no
  `app.config.ts`). Devolve `null`, sem erro, quando: não há `projectId`, é simulador/emulador
  (`Device.isDevice` falso) ou o Expo Go não suporta. Em dev o motivo vai para o log com prefixo `[push]`.
- **Canal Android:** `bookings` ("Reservas", importância alta, som padrão), criado na inicialização e de
  novo antes de pedir o token (Android exige o canal antes). O servidor manda `channelId: "bookings"`.
- **App aberto:** `setNotificationHandler` mostra banner, entra na lista e toca som.
- **Toque:** `registerNotificationTapHandler(open)` trata app fechado (última resposta), em segundo plano
  e aberto. Só repassa `data.url` se for texto; quem valida o caminho é o `open` do app. Cada toque é
  tratado uma vez. Devolve a função de limpeza.
- **Limitações do Expo Go:** push remoto (token e entrega) não funciona no Expo Go do Android (SDK 53+) e
  exige credenciais; para testar de verdade use um development build ou o build `preview` (EAS), em
  aparelho físico, com FCM/APNs configurados (seção abaixo). No Expo Go e em simulador o app roda normal,
  só sem token.
- **Troca no app shell:** a linha `// SWAP` de `mobile/src/pushBridge.ts` vira
  `export { pushModule } from "./push";` (dono: mobile).
