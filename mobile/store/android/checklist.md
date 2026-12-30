# Checklist de publicação no Google Play

Marque na ordem. Itens "(usuário)" dependem de conta, pagamento ou aceite de termos: o time não faz por você.

## Contas e termos
- [ ] (usuário) Conta Google Play Console criada (taxa única de US$ 25) e identidade verificada.
- [ ] (usuário) Tipo da conta: **pessoal** ou **organização**. Veja "Regra do teste fechado" abaixo; ela muda o prazo.
- [ ] (usuário) Aceite do Contrato de Distribuição para Desenvolvedores.
- [ ] (usuário) Conta Expo (grátis), `eas login` e projeto vinculado (`eas init`).
- [ ] (usuário) Projeto Firebase (grátis) com app Android `br.com.reservajato.app` (ver `docs/mobile/android.md`).

## Build
- [ ] `GOOGLE_SERVICES_JSON` cadastrado no EAS (tipo arquivo, segredo). Sem ele o push Android não funciona.
- [ ] Chave de conta de serviço FCM v1 enviada ao EAS (`eas credentials`).
- [ ] AAB de produção gerado (`eas build --platform android --profile production`). Keystore gerada pelo EAS (guardar o backup: `eas credentials`).
- [ ] Target API: o app usa o padrão do Expo SDK 58 / React Native 0.88 (targetSdk 36 = Android 16). Exigência do Play: apps novos e atualizações devem mirar API 36 desde 31/08/2026 (confirmado na página oficial de requisitos em 08/12/2026; reconferir antes de enviar, pois sobe a cada ano).
- [ ] Permissões do AAB conferidas na tela "Pacote do app" do Play (esperado: INTERNET, POST_NOTIFICATIONS, VIBRATE, RECEIVE_BOOT_COMPLETED e as de rede/wake lock de bibliotecas; ACCESS_FINE_LOCATION e ACCESS_COARSE_LOCATION; nada de localização em segundo plano, câmera, microfone, armazenamento).

## Ficha da loja (Presença na loja > Ficha principal)
- [ ] Título, descrição curta e completa de `listing.md`.
- [ ] Ícone 512x512, gráfico de recursos 1024x500 (pedir ao @design).
- [ ] Pelo menos 2 capturas de tela do celular (recomendado 6), sem dados reais de clientes.
- [ ] Categoria e e-mail de contato (decidir com @lider).
- [ ] Política de privacidade: https://www.reservajato.com.br/privacidade (já no ar; confirmar que cita o app, o token de push, Expo/Firebase e a placa opcional; US21.18).

## Conteúdo do app (obrigatório antes de publicar)
- [ ] Segurança dos dados preenchida conforme `data-safety.md`.
- [ ] Classificação de conteúdo conforme `content-rating.md`.
- [ ] Anúncios: "não contém anúncios".
- [ ] Acesso ao app: instruções com conta de teste de dono para o revisor.
- [ ] Público-alvo e conteúdo; declaração de ID de publicidade (não usa).
- [ ] URL de exclusão de conta/dados (ver `data-safety.md`; pedir âncora ao @frontend).
- [ ] Países de distribuição: Brasil (começar só por ele).

## Faixas de teste
1. [ ] **Teste interno** (até 100 testadores, sem revisão longa): `eas submit --platform android --profile production` envia a primeira versão à faixa interna. Adicione os e-mails (Gmail) dos testadores e instale pelo link. Testar: reserva, Minhas reservas, push com app fechado (dono e motorista), links externos, botão voltar.
2. [ ] **Teste fechado**: obrigatório antes da produção só para conta pessoal nova (abaixo).
3. [ ] **Produção**: solicitar acesso (conta pessoal) e publicar com liberação gradual (ex.: 20%, depois 100%).

## Regra do teste fechado (confirmada na ajuda oficial do Play, 08/12/2026)
Contas **pessoais** criadas depois de 13/11/2023 precisam rodar um **teste fechado com pelo menos 12 testadores
que permaneçam inscritos (opt-in) por 14 dias seguidos** e só então podem pedir acesso à produção. O teste interno
**não conta**. Contas de **organização** (com D-U-N-S) não têm essa regra. Fontes não oficiais relatam que, em 2026, o Google também avalia o
engajamento dos testadores (abrir o app): peça que usem. Confirme no Play Console, pois a regra muda.
- [ ] (usuário) Reunir 12+ testadores (familiares, donos de lava-jato parceiros) com conta Google e pedir que entrem pelo link da faixa fechada.
- [ ] (usuário) Manter 14 dias contínuos e depois clicar em "Solicitar acesso à produção" (o Google responde em alguns dias).
- Dica: se tiver CNPJ, uma conta de organização evita esse prazo (exige D-U-N-S, que também leva dias).

## Pendências para o @lider decidir
- [ ] "Perto de mim" no app: localização só em primeiro plano (`ACCESS_FINE/COARSE_LOCATION`, `geolocationEnabled` no WebView). O Play exige o formulário de declaração de permissões apenas para localização em segundo plano (bloqueada aqui); a de primeiro plano só pede a declaração em "Segurança dos dados" (localização aproximada e precisa, efêmera, opcional) e menção na política de privacidade. Testar em aparelho real: permitir, negar e escolher "aproximada".
- [ ] E-mail de contato da loja e conta de revisão do Painel.
- [ ] App Links (`assetlinks.json`) ficam para a fase 2.

## Depois de publicar
- [ ] Conferir o "Pre-launch report" do Play (testes automáticos em aparelhos) e corrigir travas.
- [ ] Atualizações de JS sem loja com `eas update`; mudança nativa/permissão exige novo build e nova versão.
