# Checklist de publicação iOS

Marcar conforme avança. "Usuário" = só o dono da conta Apple pode fazer.

## Conta e cadastro (usuário)
- [ ] Apple Developer Program pago (US$ 99/ano), 2FA ativo
- [ ] Papel Account Holder/Admin; contrato "Paid Apps"/termos aceitos (mesmo app grátis, aceitar os termos)
- [ ] (Se empresa) D-U-N-S e aprovação da Apple concluídos
- [ ] Conta Expo criada; `eas login`; projeto EAS criado (`eas init`)
- [ ] App criado no App Store Connect com bundle id `br.com.reservajato.app`, nome "Reservajato", idioma pt-BR, SKU

## Build e credenciais
- [ ] `mobile/eas.json` (devops) com perfis `preview` e `production` e `appVersionSource: "remote"` + `autoIncrement`
- [ ] `eas build -p ios --profile production` com login Apple: certificado, perfil e chave APNs gerados pelo EAS
- [ ] `eas credentials -p ios` mostra Push Key (APNs) configurada
- [ ] Build usa Xcode 26 / SDK iOS 26 (exigência da Apple desde 28/04/2026; imagem padrão do EAS no SDK 58)
- [ ] `eas submit -p ios` enviou ao TestFlight; build processado sem e-mail de erro (ITMS)

## Teste em iPhone real (TestFlight)
- [ ] Reserva completa pelo app; aparece em Minhas reservas; abre offline
- [ ] Permissão de notificação pedida só depois da reserva, com explicação
- [ ] Push chega (confirmada, lembrete, carro pronto, cancelada); toque abre `/reserva/<token>`
- [ ] Dono: login no Painel, push de reserva nova e cancelamento; logout para o push
- [ ] "Perto de mim" mostra o prompt de localização em português
- [ ] Modo avião: tela "Sem conexão" e lista offline
- [ ] Texto grande e iPhone pequeno sem quebrar

## Ficha e revisão
- [ ] `listing.md`: textos, palavras-chave, capturas 6,9", URLs, categoria, classificação etária 4+
- [ ] `privacy-labels.md` preenchido em App Privacy e política `/privacidade` atualizada (app, token, Expo)
- [ ] `review-notes.md` colado, conta demo do dono criada e testada
- [ ] Exportação de criptografia: "usa só criptografia isenta" (já vem `ITSAppUsesNonExemptEncryption=false`)
- [ ] Direitos de conteúdo/IDFA: "não usa IDFA"
- [ ] Verificado "Excluir conta" do dono (guideline 5.1.1(v)), ver `guideline-4.2.md`
- [ ] Preço: Grátis; disponibilidade: Brasil
- [ ] Enviado para revisão; liberação manual ou automática escolhida

## Regra 4.2 (o que é nativo)
- [ ] Abas nativas, Minhas reservas offline, push APNs, tela sem conexão, links externos no sistema
- [ ] Vídeo curto de demonstração guardado, caso a Apple peça
