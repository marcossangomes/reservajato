# App Android e iPhone — arquitetura (contrato do líder)

Decisão do usuário (08/12/2026): app **híbrido com Expo** (React Native, um código para Android e
iPhone), **build e envio às lojas pela nuvem do EAS** (o time não tem Mac) e **push para motorista e dono**.
O WhatsApp continua; o push é um canal a mais.

**Decisão do usuário (08/12/2026, depois):** publicar **só na Google Play** primeiro (US$ 25 uma vez).
Quem usa **iPhone** segue pelo site no Safari ou **instalado como PWA** ("Adicionar à Tela de Início")
até o projeto gerar retorno para os US$ 99/ano da Apple. A config iOS (`config/ios.ts`, `store/ios/`,
`docs/mobile/ios.md`) fica pronta e parada. O site ganha manifesto/ícones de PWA (US22).

## Peças
| Peça | Onde | Dono |
|---|---|---|
| App Expo (abas, WebView, ponte, Minhas reservas, sem conexão) | `mobile/` | mobile |
| Config Android (pacote, permissões, canal, FCM) | `mobile/config/android.ts`, `mobile/store/android/`, `docs/mobile/android.md` | android |
| Config iOS (bundle id, Info.plist, APNs) | `mobile/config/ios.ts`, `mobile/store/ios/`, `docs/mobile/ios.md` | ios |
| Push no app (permissão, token, toque) | `mobile/src/push/` | push |
| Envio de push no servidor (Expo Push API, recibos) | `src/server/push/` | push |
| Banco, rotas `/api/push/*`, ligação com a fila de avisos | `prisma/`, `src/app/api/push/`, `src/server/notifications/` | backend |
| Ponte do lado do site (registrar token, avisar reserva criada) | `src/components/app-bridge/` | frontend |
| Ícone, splash, ícone de notificação | `mobile/assets/` | design |
| `eas.json`, CI do app, OTA, runbook | `mobile/eas.json`, `.github/workflows/mobile.yml`, `docs/ops/mobile-release.md` | devops |
| Testes do app | `mobile/tests/` | qa |

Identificadores: `br.com.reservajato.app` (Android `package` e iOS `bundleIdentifier`), esquema
`reservajato://`, nome "Reservajato". `app.config.ts` lê `config/android.ts` e `config/ios.ts`.
URL base do site: `EXPO_PUBLIC_SITE_URL` (padrão `https://www.reservajato.com.br`; em dev, a URL local).

## Abas do app
1. **Buscar** — WebView em `/` (busca, `/l/<slug>`, reserva em 4 passos).
2. **Minhas reservas** — lista **nativa** guardada no aparelho (AsyncStorage): lava-jato, data/hora,
   abre `/reserva/<token>` num WebView. Funciona sem conexão para ler o que já está salvo.
3. **Painel** — WebView em `/dashboard` (login do dono por cookie, dentro do WebView).

Links para fora do domínio do site (WhatsApp, mapas, `tel:`) abrem no sistema. Sem conexão: tela
nativa "Sem conexão" + "Tentar de novo". Voltar do Android volta no WebView.

## Ponte app ↔ site
**App → site.** Antes de carregar a página, o app injeta:
```js
window.ReservajatoApp = { platform: "ios" | "android", appVersion: "1.0.0", pushToken: "ExponentPushToken[...]" | null };
```
e soma `ReservajatoApp/<versão>` ao user agent. Quando o token chega depois (permissão dada agora),
o app roda `window.dispatchEvent(new CustomEvent("reservajato:push-token", { detail: { pushToken } }))`.

**Site → app** (`window.ReactNativeWebView.postMessage(JSON.stringify(msg))`, só quando `window.ReservajatoApp` existe):
| `type` | Campos | Quando | O app faz |
|---|---|---|---|
| `booking-created` | `bookingToken`, `carWashName`, `startsAt` (ISO UTC), `timezone` | tela de confirmação da reserva | salva em Minhas reservas; pede permissão de push se ainda não decidida |
| `booking-viewed` | `bookingToken`, `carWashName`, `startsAt`, `timezone`, `status` | abrir `/reserva/<token>` | atualiza o item (status) em Minhas reservas |
| `owner-signed-in` | — | painel carregado com sessão | pede permissão de push se ainda não decidida |
| `owner-signed-out` | — | logout | nada (o site já removeu a inscrição) |

O app valida `type` e campos (o site pode ter qualquer página carregada); ignora mensagens de outra origem.

**Quem registra o token no servidor é o site** (tem o token da reserva e o cookie do dono):
o componente `AppPushBridge` do frontend, montado na confirmação, em `/reserva/<token>` e em `/dashboard`,
chama `POST /api/push/subscriptions` quando houver `pushToken` (na carga ou no evento `reservajato:push-token`).
No logout do dono, chama `DELETE /api/push/subscriptions` antes de sair.

## API (detalhe final em `docs/api.md`, escrito pelo backend)
- `POST /api/push/subscriptions` — `{ pushToken, platform: "ios"|"android", bookingToken? }`.
  Com `bookingToken` válido: inscreve o aparelho naquela reserva. Sem ele e com sessão de dono:
  inscreve no lava-jato do dono. Senão 401/404. Idempotente (204). `pushToken` deve casar com
  `^Expo(nent)?PushToken\[[A-Za-z0-9_-]+\]$`. Rate limit por IP. Máx. 20 aparelhos por dono.
- `DELETE /api/push/subscriptions` — `{ pushToken, bookingToken? }` — remove a inscrição (204).
- Inscrição de reserva expira com a reserva (apagada junto na anonimização LGPD).

## Envio
- O 1º aviso (recebida/confirmada) é enfileirado quando o aparelho se inscreve na reserva (decisão do líder, 08/12).
- **Motorista** (por reserva): `BOOKING_CONFIRMED`, `REMINDER`, `CAR_READY`, `BOOKING_CANCELLED_BY_OWNER`,
  `BOOKING_EXPIRED` (e `BOOKING_RECEIVED`, só se o dono não confirma automaticamente). Não depende do
  opt-in do WhatsApp: a permissão do sistema é o consentimento do push.
- **Dono** (por lava-jato): nova reserva e cancelamento pelo cliente (os mesmos gatilhos do aviso
  WhatsApp ao dono, US20).
- Recomendação ao backend: reaproveitar a fila `notification` com uma coluna `channel`
  (`WHATSAPP` | `PUSH`) e UNIQUE `(booking_id, kind, channel)`, para ganhar novas tentativas, a regra
  `isStillRelevant` e o lembrete agendado. O despachante chama `src/server/push/` para `PUSH`.
- `src/server/push/` usa `https://exp.host/--/api/v2/push/send` (lote ≤ 100, `EXPO_ACCESS_TOKEN`
  opcional), lê recibos e desativa o token quando volta `DeviceNotRegistered`.
- Payload: `title`, `body` em pt-BR (sem telefone, placa ou texto livre do cliente; primeiro nome
  saneado igual ao `safeFirstName`), `data: { url: "/reserva/<token>" | "/dashboard", kind }`,
  `sound: "default"`, Android `channelId: "bookings"`.
- Tocar no aviso abre `data.url` (só caminho relativo do próprio site) na aba certa.

## Builds e lojas (sem Mac)
EAS Build na nuvem: perfil `preview` (APK interno para testar no Android) e `production` (AAB para o Play,
IPA para App Store/TestFlight). EAS Submit envia às lojas. Atualização de JS sem loja: `eas update`.
Credenciais (FCM v1, chave APNs .p8, keystore) ficam no EAS, nunca no git.

## Depende do usuário (contas)
Conta Expo (grátis) · projeto Firebase (grátis, push Android) · Apple Developer (US$ 99/ano) ·
Google Play Console (US$ 25 uma vez) · `EXPO_TOKEN` no GitHub e `EXPO_ACCESS_TOKEN` na Vercel.

## Fase 2 (fora agora)
Universal Links / App Links (`apple-app-site-association`, `assetlinks.json`; dependem do Team ID e da
assinatura), widget, Apple/Google Pay.
