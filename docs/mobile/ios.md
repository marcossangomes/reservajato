# App iPhone — do zero à App Store (sem Mac)

Dono: **ios** (Igor). Contrato geral: `docs/mobile/architecture.md`. Tudo roda na nuvem do EAS; você só
precisa de um computador com Node e um iPhone para testar. Passos marcados **(você)** dependem da sua
conta, do seu pagamento ou dos termos da Apple.

Arquivos: `mobile/config/ios.ts` (config), `mobile/store/ios/` (textos da loja, notas ao revisor,
rótulos de privacidade, análise da regra 4.2, checklist).

## 1. Apple Developer Program (você)
1. Crie ou use um Apple ID com verificação em duas etapas, em https://developer.apple.com/programs/enroll/.
2. Pague **US$ 99/ano** (renovação anual; sem renovar, o app sai da loja).
3. **Pessoa física:** aprova rápido (às vezes em horas/dias); o nome do vendedor na loja será o seu nome.
4. **Pessoa jurídica (CNPJ):** o nome da empresa aparece na loja. Exige **número D-U-N-S** (grátis, pedido
   em https://developer.apple.com/enroll/duns-lookup/, leva alguns dias) e a Apple confirma a empresa e o
   seu poder de assinatura. Mais lento. Escolha conforme quem deve aparecer como "vendedor".
5. Aceite os contratos em App Store Connect > Business/Agreements.

## 2. App Store Connect (você)
1. https://appstoreconnect.apple.com > Apps > "+" > Novo app.
2. Plataforma iOS, nome **Reservajato**, idioma principal Português (Brasil), **bundle id**
   `br.com.reservajato.app`, SKU qualquer (ex.: `reservajato-ios`).
3. O bundle id aparece na lista se já foi registrado; o `eas build` (passo 4) o registra sozinho na primeira
   vez. Se não aparecer, faça o passo 4 e volte.
4. Anote o **Apple ID numérico do app** (App Information > Apple ID): o devops usa como `ascAppId` no
   `eas submit`.

## 3. Conta Expo e projeto EAS (você + devops)
```bash
cd mobile
npm i -g eas-cli      # ou npx eas-cli
eas login             # conta Expo (grátis)
eas init              # cria o projeto e devolve o EAS_PROJECT_ID
```
Guarde o `EAS_PROJECT_ID` (é público) e passe-o ao devops/líder para `app.config.ts`. O `eas.json` e o
CI são do devops (`docs/ops/mobile-release.md`). Credenciais nunca vão para o git.

## 4. Build de produção na nuvem
```bash
cd mobile
eas build -p ios --profile production
```
- Na primeira vez o EAS pergunta o login Apple (Apple ID, senha, código 2FA) e **gera sozinho**:
  certificado de distribuição, provisioning profile e a **chave APNs (.p8)** para push. Tudo fica
  guardado no EAS. Responda "yes" para gerar/registrar.
- Para conferir: `eas credentials -p ios` (deve listar Distribution Certificate, Provisioning Profile e
  Push Key).
- O número do build sobe sozinho (`autoIncrement` + `appVersionSource: remote`, configurado no `eas.json`);
  o `buildNumber: "1"` em `ios.ts` é só o valor inicial. A versão visível (`1.0.0`) vem de `version` em
  `app.config.ts`.
- Exigência da Apple (desde 28/04/2026): uploads precisam de Xcode 26 / SDK iOS 26. A imagem padrão do EAS
  para SDK recente já usa. Se o upload falhar por isso, peça ao devops para fixar `image` no `eas.json`.
- A permissão "ITSAppUsesNonExemptEncryption = false" já vai no app: a Apple não pergunta sobre exportação
  de criptografia a cada envio.

## 5. Enviar ao TestFlight
```bash
eas submit -p ios --profile production --latest
```
- Pede o Apple ID/senha de app (ou uma App Store Connect API Key, melhor para CI; o devops configura).
- Em alguns minutos o build "processa" no App Store Connect > TestFlight. Se chegar e-mail da Apple com
  "ITMS-…" (privacidade, ícone, etc.), repasse ao ios.
- Em TestFlight > Internal Testing, crie um grupo, adicione o seu e-mail (precisa ser usuário do App Store
  Connect) e instale o app TestFlight no iPhone. Testadores internos não exigem revisão da Apple.

## 6. Testar o push no iPhone
Use o roteiro do `mobile/store/ios/checklist.md`. Resumo:
1. No iPhone (build do TestFlight), faça uma reserva em um lava-jato de teste; aceite a notificação.
2. Em um navegador, entre no painel do dono desse lava-jato e confirme a reserva: o iPhone recebe
   "Reserva confirmada". "Carro pronto" envia o aviso de carro pronto.
3. Dono no iPhone: entre em Painel, aceite notificações, faça uma reserva nova por outro aparelho/navegador.
4. Push **não funciona no simulador nem sem a chave APNs**; só em iPhone real com build assinado.
5. Se não chegar: confira `eas credentials -p ios` (Push Key), a permissão em Ajustes > Notificações >
   Reservajato, e os recibos no servidor (`docs/mobile/push.md`).

Build de teste sem passar pelo TestFlight (perfil `preview`, distribuição interna): o iPhone precisa estar
**registrado** na sua conta Apple. Rode `eas device:create`, abra o link no iPhone, instale o perfil, e
depois `eas build -p ios --profile preview` (gera build ad-hoc para os aparelhos registrados; cada aparelho
novo exige novo build). O limite é de 100 aparelhos por ano e a conta paga é necessária. Para a maioria dos
casos o TestFlight é mais simples.

## 7. Preparar a ficha e enviar para revisão (você)
1. App Store Connect > a versão 1.0: cole os textos de `mobile/store/ios/listing.md`, suba as capturas
   (iPhone 6,9").
2. App Privacy: responda conforme `mobile/store/ios/privacy-labels.md`.
3. App Review Information: cole `mobile/store/ios/review-notes.md` e informe a **conta demo do dono** (crie-a
   antes: cadastro normal em /para-lava-jatos, com serviços, box e horários abertos).
4. Selecione o build do TestFlight, preço Grátis, países (Brasil), classificação etária 4+.
5. "Adicionar para revisão" e enviar. A revisão leva em geral de 24 a 48 h.
6. Se recusar por 4.2 (funcionalidade mínima), veja `mobile/store/ios/guideline-4.2.md`: responda no Resolution
   Center com vídeo e, se preciso, o ios e o mobile tornam mais partes nativas.

## 8. Depois de publicado
- Atualização só de JS/textos: `eas update` (sem nova revisão, se não mudar código nativo).
- Mudou plugin, permissão ou SDK: novo `eas build` + `eas submit` + nova revisão.
- Renove os US$ 99/ano e mantenha a conta demo do dono ativa.

## O que depende de você (resumo)
Apple Developer (pagamento, D-U-N-S se empresa, termos), criar o app no App Store Connect, login Apple no
primeiro `eas build`, conta Expo, conta demo do dono, capturas de tela, contato do revisor, e aceitar a
política de privacidade/URL de suporte. Nenhum segredo vai para o git.
