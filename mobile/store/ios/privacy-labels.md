# App Privacy (rótulos de privacidade) — App Store Connect > App Privacy

Base: o que o app e o site dentro do app coletam hoje (US21.18: sem SDK de anúncio nem analytics de
terceiros; sem cookie de rastreio). Revisar se algo mudar. As respostas devem bater com `/privacidade`.

## Rastreamento (Tracking)
**Não** rastreamos. Resposta: "Não, nenhum dado é usado para rastrear". Sem ATT
(`NSUserTrackingUsageDescription` não existe) e `NSPrivacyTracking: false` no manifesto.

## Dados coletados (todos: finalidade "Funcionalidade do app", **sem** rastreamento)

| Tipo (Apple) | O que é | Vinculado à identidade? | Obs. |
|---|---|---|---|
| Informações de contato > Nome | Nome do cliente na reserva (e do dono no cadastro) | Sim | Reserva e painel |
| Informações de contato > Telefone | Telefone/WhatsApp do cliente e do dono | Sim | Avisos e contato com o lava-jato |
| Informações de contato > E-mail | E-mail do dono (login); do cliente se pedido | Sim | Confirmar se o cliente informa e-mail |
| Dados do usuário > Outros dados do usuário | Placa/veículo e observações da reserva | Sim | Conferir os campos reais do formulário |
| Identificadores > ID do dispositivo | Token de notificação (Expo push token) ligado à reserva ou ao lava-jato | Sim | Só se o usuário permite notificações |
| Localização > Localização aproximada | Coordenadas arredondadas enviadas na busca "Perto de mim" | Não | Conservador: declarar; se o backend não guarda nem registra em log, a Apple pode entender como não coletada, mas declarar é mais seguro |

Não coletamos: dados financeiros (pagamento é no local), saúde, contatos, fotos, vídeos, áudio, histórico
de navegação, histórico de busca vinculado a pessoa, diagnóstico/crash de terceiros, localização precisa.

## Observações para preencher
- "Vinculado à identidade": reserva tem nome e telefone, então sim para esses tipos.
- "Usado para rastrear": nenhum.
- Fornecedores que recebem dados: Expo (entrega do push; recebe o token e o texto do aviso) e, no site,
  o provedor de WhatsApp. Citar na política de privacidade (US21.18, frontend/produto).
- LGPD: dados de reserva anonimizados/excluídos pela política de retenção; token de push apagado junto.

## Privacy Manifest (no app)
`mobile/config/ios.ts` declara `NSPrivacyTracking: false` e os motivos das APIs de "required reason"
(UserDefaults CA92.1, FileTimestamp C617.1, SystemBootTime 35F9.1, DiskSpace E174.1). Se a Apple enviar
e-mail de "ITMS-91053 Missing API declaration" após o upload, ver o motivo citado e acrescentar aqui.
