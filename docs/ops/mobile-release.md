# Release do app (Expo EAS)

Dono: `devops`. App em `mobile/` (Expo SDK 58, WebView do site + push). Build na nuvem, envio às lojas e OTA
**gastam cota e publicam**: só com ok do `@lider`.

## 1. Contas e segredos

| Onde | Nome | Para quê |
|---|---|---|
| GitHub (Environment `mobile-release` → Secrets) | `EXPO_TOKEN` | Token de acesso da conta Expo (preferir robô). Criar **no environment**, nunca como segredo do repositório, para só o job `eas` aprovado enxergá-lo |
| GitHub (Environment `mobile-release`) | — | Crie em Settings → Environments e marque "Required reviewers" (obrigatório): o job `eas` espera aprovação antes de ler o `EXPO_TOKEN`. O workflow usa `permissions: contents: read`, actions fixadas por SHA e `eas-cli` em versão exata (atualizar de propósito) |
| Vercel (Production) | `PUSH_PROVIDER=expo` | Envia push de verdade (`log` só registra) |
| Vercel (Production) | `EXPO_ACCESS_TOKEN` (Secret) | **Obrigatório para push em produção.** Sem ele o servidor não envia push (só log de aviso). Exige "Enhanced Push Security" ligado na conta Expo |
| EAS (`eas env` / Secrets) | `GOOGLE_SERVICES_JSON` (tipo file) | `google-services.json` do Firebase, exigido pelo FCM no Android |
| EAS (credenciais) | chave FCM v1 (service account) e APNs key | Entrega do push (`eas credentials`) |
| Contas pagas | Google Play Console (US$ 25 único), Apple Developer (US$ 99/ano) | Publicar nas lojas |

Nunca commitar `google-services.json`, chaves `.p8`/service account ou tokens.

## 2. Primeira configuração (uma vez, pelo usuário)

1. `cd mobile && npx eas-cli login` (conta Expo).
2. `npx eas-cli init`: cria o projeto e mostra o `projectId`. O `app.config.ts` lê **`EAS_PROJECT_ID`** (env) e,
   se existir, preenche `extra.eas.projectId` e `updates.url`. Defina `EAS_PROJECT_ID` no EAS
   (`eas env:create --name EAS_PROJECT_ID --value <id> --environment production --visibility plaintext`; repita para `preview`)
   e no shell local. O id é público, não é segredo.
3. `eas credentials`: configurar FCM (Android) e APNs (iOS, pede login Apple).
4. Subir `GOOGLE_SERVICES_JSON` como env do tipo arquivo no EAS e apontar o `android.googleServicesFile` no `config/android.ts` (dono: mobile/android).
5. Submit iOS: preencher `ascAppId` (App Store Connect → App → Informações) em `submit.production.ios` do `mobile/eas.json`
   no dia em que o app existir na App Store Connect. Fica fora do JSON até lá. Android: o primeiro AAB precisa ser enviado
   manualmente no Play Console; depois `submit` usa a faixa `internal`.
6. Gerar `EXPO_TOKEN` (expo.dev → Access tokens) e salvar em GitHub → Settings → Environments → `mobile-release` → Environment secrets (não em Repository secrets).
7. Ligar "Enhanced Push Security" (expo.dev → Project/Account settings → Notifications), criar um access token dedicado ao push e gravá-lo como `EXPO_ACCESS_TOKEN` (Sensitive/Secret) na Vercel, ambiente Production, depois redeploy. Sem isso o push fica desligado em produção.

## 3. Build e envio

Pelo GitHub: Actions → Mobile → Run workflow (`action`, `platform`, `profile`), ou tag `mobile-vX.Y.Z` (roda
`production`, build + `--auto-submit`). PR/push só rodam typecheck, `expo-doctor`, `expo export` e testes.

Local (equivalente):
- Teste interno Android: `eas build -p android --profile preview` (gera APK, baixe pelo link).
- Produção: `eas build -p all --profile production` (AAB/IPA, `autoIncrement` sobe `versionCode`/`buildNumber`, fonte remota).
- Enviar: `eas submit -p android --profile production --latest` (faixa interna do Google Play) e
  `eas submit -p ios --profile production --latest` (TestFlight). Promover a produção é manual nas consoles.
- Versão visível: `version` em `mobile/app.config.ts`. Mudar a versão muda o `runtimeVersion` (policy `appVersion`).

## 4. OTA (`eas update`)

Canais: `preview` e `production` (definidos nos perfis de build). `eas update --channel production --message "..."`.
O app só recebe OTA se o binário instalado tem o **mesmo `runtimeVersion`** (= `version`).

- **OTA basta**: mudança só em JS/TS, estilos, textos, imagens do bundle. O site em si (WebView) muda com o deploy da Vercel, sem OTA nem loja.
- **Precisa de build nova**: dependência nativa nova ou atualizada, plugin do `app.config.ts`, permissões, ícone/splash nativo, bundle id, SDK do Expo, FCM/APNs. Suba `version` (novo runtime) e faça build + submit.

## 5. Rollback de OTA

- Reverter para um update anterior: `eas update:republish --channel production --group <groupId>` (liste com `eas update:list`).
- Ou voltar ao bundle embutido do binário: `eas update:rollback` (escolha o canal/runtime).
- Rollback de binário: não existe; publique nova build com versão maior.

## 6. Push parado

1. Vercel: `PUSH_PROVIDER` está `expo`? (sem valor, produção usa `expo`; `log` não envia nada). Veja logs `[push]`.
2. Recibos: os tickets/recibos da Expo trazem o erro. `DeviceNotRegistered` = token morto (app desinstalado), o backend deve desativar o token; é normal em pequena quantidade.
3. `InvalidCredentials` / `MismatchSenderId`: credencial FCM/APNs errada ou expirada. Refazer `eas credentials` e conferir `GOOGLE_SERVICES_JSON`. Chave APNs é válida até ser revogada; o certificado de distribuição iOS vence em 1 ano.
4. `MessageRateExceeded`: respeitar lotes ≤ 100 e backoff.
5. Log de aviso de push desligado ou 401 da Expo: `EXPO_ACCESS_TOKEN` ausente/inválido na Vercel Production (Enhanced Push Security ligado).
6. Android 13+: usuário negou a permissão de notificação (não é falha de servidor).
7. Build que não recebe push depois de trocar projeto Expo: o `projectId` do app tem que ser o mesmo que gerou o token.

## 7. Cota do plano grátis do EAS

O plano gratuito tem limite mensal de builds (com fila mais lenta) e de updates/MAUs; confira os números atuais em
expo.dev/pricing e em Billing. Evite builds à toa: valide com `expo export` no CI e use OTA para correções de JS.
Ao acabar a cota, build local: `eas build --local`.
