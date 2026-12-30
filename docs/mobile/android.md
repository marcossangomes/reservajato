# App Android — passo a passo (Firebase, build e Google Play)

Público: quem vai fazer as contas e rodar os comandos (o usuário). Tudo aqui é grátis, exceto a conta do
Google Play (US$ 25, uma vez). Arquitetura: `docs/mobile/architecture.md`. Push: `docs/mobile/push.md`.
Textos da loja e formulários: `mobile/store/android/`.

Identificadores: pacote `br.com.reservajato.app`, nome "Reservajato", canal de notificação `bookings` ("Reservas").
Configuração no código: `mobile/config/android.ts` (lida por `mobile/app.config.ts`).

> Segredos (nunca no git): `google-services.json`, chave de conta de serviço do FCM, chave de conta de serviço
> do Play, keystore. O `.gitignore` do `mobile/` já ignora `google-services.json`.

## 0. Pré-requisitos
- Node 20+ e conta Expo (https://expo.dev, grátis). No terminal: `npm i -g eas-cli` e `eas login`.
- Dentro de `mobile/`, vincular o projeto: `eas init` (cria o projeto e mostra o `projectId`). Use esse valor
  em `EAS_PROJECT_ID` (o @devops liga isso no `eas.json`/CI).
- O `eas.json` (perfis `preview` e `production`, `autoIncrement`) é do @devops. O `versionCode` do código fica em 1 de propósito:
  o EAS controla o número real (`cli.appVersionSource: "remote"` + `autoIncrement`).

## 1. Firebase (push no Android)
Por que: no Android o push passa pelo FCM (Firebase Cloud Messaging); o Expo Push Service entrega ao FCM.

1. Abra https://console.firebase.google.com e crie um projeto (ex.: "Reservajato"). Google Analytics pode ficar **desligado** (o app não usa analytics).
2. Em "Visão geral do projeto", clique no ícone Android (adicionar app).
   - Nome do pacote Android: `br.com.reservajato.app` (exatamente assim).
   - Apelido: "Reservajato". SHA-1 não é necessário para push.
3. Baixe o **`google-services.json`**. Pule o resto do assistente (não precisa adicionar SDK; o Expo faz isso).
4. Confirme que a API **Firebase Cloud Messaging API (V1)** está ativada (Configurações do projeto > Cloud Messaging). A API antiga "Legacy" está desativada pelo Google; usamos só a V1.

## 2. `google-services.json` como segredo do EAS (tipo arquivo)
O arquivo não vai para o git. No build, o EAS entrega o arquivo e a variável `GOOGLE_SERVICES_JSON` aponta para o caminho dele
(`mobile/config/android.ts` lê isso; sem o arquivo o app compila, só não recebe push).

Dentro de `mobile/`:
```bash
eas env:create --name GOOGLE_SERVICES_JSON --type file --value ./google-services.json \
  --visibility secret --environment preview --environment production
```
(O CLI pergunta o que faltar. Use `eas env:list` para conferir. Depois, apague o arquivo local ou mantenha-o só na sua máquina.)

Para testar localmente sem EAS, basta deixar `mobile/google-services.json` na pasta (já ignorado pelo git).

## 3. Chave de conta de serviço do FCM v1 (credencial do EAS)
Serve para o Expo Push Service enviar pelo FCM em nome do projeto.

1. Firebase > Configurações do projeto (engrenagem) > **Contas de serviço** > **Gerar nova chave privada** > Gerar chave. Baixa um `.json`.
   - Se o botão estiver bloqueado, é política da organização do Google Cloud: peça a um administrador para liberar a criação de chaves.
2. No terminal, em `mobile/`:
   ```bash
   eas credentials
   ```
   Escolha `Android` > `production` > `Google Service Account` > `Manage your Google Service Account Key for Push Notifications (FCM V1)`
   > `Set up a Google Service Account Key for Push Notifications (FCM V1)` > `Upload a new service account key` e informe o arquivo.
   (Alternativa sem terminal: expo.dev > projeto > Credentials > Android > application identifier > FCM V1 service account key.)
3. Guarde o `.json` fora do repositório (cofre de senhas). Se a conta de serviço já existir, ela precisa do papel
   **Firebase Cloud Messaging API Admin** (Google Cloud > IAM).
4. Repita para o perfil `preview` se o `eas credentials` pedir (as credenciais valem por pacote; confira que o `preview` e o `production` usam o mesmo pacote).

## 4. Build de prévia (APK para instalar direto)
Para testar no seu celular Android, sem Play Store:
```bash
cd mobile
eas build --platform android --profile preview
```
Ao terminar, o EAS mostra um link e um QR code do **APK**. Abra no celular, permita "instalar apps desconhecidos" e instale.
Na primeira vez o EAS cria a **keystore** (aceite que ele gere e guarde).

Teste de push (com app fechado): faça uma reserva no app, aceite as notificações, feche o app e confirme a reserva no painel
(`/dashboard`) ou use o teste do `docs/mobile/push.md`. Verifique que o aviso chega no canal "Reservas".

## 5. Build de produção (AAB para o Google Play)
```bash
eas build --platform android --profile production
```
Gera um **AAB** (formato exigido pelo Play). O `versionCode` sobe sozinho a cada build (autoIncrement remoto).
Guarde o backup da keystore: `eas credentials` > Android > Download existing keystore.

**Target API:** o padrão do Expo SDK 58 / React Native 0.88 é `targetSdk 36` (Android 16), que atende ao Play
(apps novos e atualizações precisam mirar API 36 desde 31/08/2026; a regra sobe a cada ano, confira em
https://developer.android.com/google/play/requirements/target-sdk).

## 6. Google Play Console (você faz; o time não tem acesso)
1. Crie a conta em https://play.google.com/console (US$ 25 única, verificação de identidade). **Pessoal ou organização?** Veja a regra do teste fechado no `mobile/store/android/checklist.md`.
2. Crie o app: nome, idioma pt-BR, "App", "Gratuito", aceite as declarações.
3. Preencha **Conteúdo do app** e a **ficha** usando `mobile/store/android/listing.md`, `data-safety.md` e `content-rating.md`.
4. Crie a conta de serviço de **envio ao Play** (diferente da do FCM): siga https://expo.fyi/creating-google-service-account
   (Google Cloud: criar conta de serviço, chave JSON; Play Console > Usuários e permissões > convidar o e-mail da conta com permissão de gerenciar versões).
   Envie ao EAS: `eas credentials` > Android > `production` > `Google Service Account` > `Manage your Google Service Account Key for Play Store Submissions`.

## 7. Enviar à faixa de teste interno
```bash
eas submit --platform android --profile production
```
Sem configuração extra, a primeira submissão cria a versão na **faixa de teste interno**. Se preferir revisar antes de liberar, o @devops pode
colocar `releaseStatus: "draft"` no perfil de submit do `eas.json`. Para build e envio de uma vez: `eas build --platform android --profile production --auto-submit`.

No Play Console: Testes > Teste interno > aba Testadores > crie a lista com os e-mails Gmail > copie o link de adesão e instale pelo celular.
Valide com a lista do checklist (reserva, Minhas reservas, push com app fechado, voltar, links externos).

## 8. Do teste interno à produção
- Conta **pessoal nova**: faça um **teste fechado** com 12+ testadores por 14 dias seguidos e depois peça acesso à produção (regra e dicas em `checklist.md`).
- Conta de **organização**: pode ir direto à produção.
- Produção: Produção > Criar nova versão > escolher a versão do AAB > enviar para análise do Google (de horas a poucos dias) > liberação gradual.

## 9. Novas versões
- Só JavaScript/tela: `eas update` (sem loja; o `runtimeVersion` segue a versão do app).
- Mudou permissão, plugin ou dependência nativa: aumente `version` em `app.config.ts` (pedir ao @mobile/@lider), faça novo `build` e `submit`.

## Problemas comuns
| Sintoma | Causa provável |
|---|---|
| Push não chega no Android, build ok | `GOOGLE_SERVICES_JSON` ausente no build, ou chave FCM v1 não enviada ao EAS. Rebuild depois de corrigir |
| `eas build` reclama de `google-services.json` | Variável não é do tipo arquivo, ou ambiente (`preview`/`production`) errado em `eas env:create` |
| Aviso chega mas sem som/pop-up | Canal `bookings` criado com importância baixa antes; desinstale e reinstale, ou ajuste em Configurações do Android |
| Play recusa o AAB: "target API" | Dependências fora do padrão do SDK 58; rode `npx expo-doctor` e `npx expo install --check` |
| Play recusa a publicação: dados | `data-safety.md` fora do que o app faz, ou política de privacidade sem citar o app/push |
