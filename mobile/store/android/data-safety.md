# Formulário "Segurança dos dados" (Play Console > Conteúdo do app)

Base: o que o app e o servidor do Reservajato realmente fazem hoje (US21, `docs/mobile/architecture.md`).
Revisar sempre que mudar o que é coletado. Respostas erradas neste formulário são motivo comum de reprovação.

## Perguntas iniciais
| Pergunta | Resposta |
|---|---|
| O app coleta ou compartilha algum dos tipos de dados exigidos? | **Sim** |
| Todos os dados são criptografados em trânsito? | **Sim** (HTTPS em todo o site e na API) |
| Oferece forma de o usuário pedir exclusão dos dados? | **Sim** (ver "Exclusão" abaixo) |
| Segue a política de Famílias do Google Play? | Não se aplica (público: adultos/motoristas) |

## Dados coletados
"Compartilhado" no Play = enviado a terceiros. Provedores que tratam o dado em nome do Reservajato (hospedagem,
envio de push) contam como **prestadores de serviço**, que o Play NÃO considera compartilhamento. Mesmo assim, conferir o texto atual do Play ao preencher.

| Categoria Play | Tipo de dado | Coletado | Compartilhado | Obrigatório | Finalidade | Observação |
|---|---|---|---|---|---|---|
| Informações pessoais | Nome | Sim | Não | Sim (para reservar) | Funcionalidade do app | Nome do cliente na reserva; o dono vê só o primeiro nome saneado nos avisos |
| Informações pessoais | Número de telefone (WhatsApp) | Sim | Não (ver nota Meta) | Sim (para reservar) | Funcionalidade do app; comunicações | O dono do lava-jato recebe o contato para atender a reserva. Avisos por WhatsApp só com opt-in |
| Informações pessoais | Endereço de e-mail | Sim, só do dono | Não | Sim (dono, para conta) | Gerenciamento de conta | Cadastro do dono do lava-jato |
| Informações pessoais | Outras informações (placa e modelo do carro) | Sim | Não | **Não** (opcional) | Funcionalidade do app | Só na reserva, para o lava-jato identificar o carro |
| Dispositivo ou outros IDs | ID do dispositivo ou outros IDs (token de notificação push) | Sim | Não (ver nota Expo) | Não (só se aceitar notificações) | Funcionalidade do app (avisos de reserva) | Token Expo/FCM; apagado no logout do dono e na anonimização da reserva |
| Localização | Localização aproximada e localização precisa | Sim | Não | **Não** (opcional; só se o motorista tocar em "Perto de mim" e permitir) | Funcionalidade do app | Só em primeiro plano, na hora da busca, para ordenar por distância. Marcar **"Efêmero"** (processado só em memória, não guardado). Confirmado pelo @backend: lat/lng só viram parâmetro da consulta, não vão a tabela nem a log |
| Atividade no app | Outro conteúdo gerado pelo usuário / reservas | Sim | Não | Sim | Funcionalidade do app | Lava-jato, serviço, data e hora da reserva |
| Informações e desempenho do app | Registros de falha / diagnóstico | Verificar | Não | - | Análise | O app NÃO traz SDK de analytics nem de falhas. Só marcar se o servidor guardar logs com IP; conferir com @backend e `/privacidade` |

## Dados que NÃO coletamos (deixar desmarcado)
- Informações financeiras (pagamento está fora do MVP), saúde, mensagens, fotos, vídeos, áudio, arquivos, contatos, calendário.
- Histórico de navegação, identificadores de publicidade, dados de anúncios.
- Dados de crianças.

Localização: o app declara `ACCESS_FINE_LOCATION` e `ACCESS_COARSE_LOCATION` (só em uso; o Android 12+ deixa escolher "aproximada").
`ACCESS_BACKGROUND_LOCATION` está bloqueada em `mobile/config/android.ts`. O @backend confirmou no #geral que a latitude/longitude da busca
não é gravada (nem em tabela nem em log). Se o texto de endereço digitado for geocodificado, ele vai ao Nominatim (OSM) sem persistir; não é localização do aparelho.

## Cookies e armazenamento local
- Cookie de sessão do dono (login no painel, dentro do WebView): necessário para o funcionamento; sem rastreio e sem terceiros.
- Armazenamento local do app (AsyncStorage): lista "Minhas reservas" fica só no aparelho.
- Sem cookie de rastreio, sem SDK de anúncio e sem analytics de terceiros (US21.18).

## Prestadores de serviço que processam dados
- **Expo (Expo Push Service)** e **Google (FCM)**: entregam o aviso ao aparelho; recebem o token e o texto do aviso (sem telefone, placa nem link da reserva).
- **Hospedagem (Vercel) e banco de dados**: guardam os dados do servidor.
- **Meta (WhatsApp Business API)**: só para quem marcou o opt-in dos avisos por WhatsApp.

## Exclusão e retenção
- Motorista: o app não tem conta. Reservas ficam no aparelho (desinstalar apaga) e, no servidor, são anonimizadas/excluídas pela política de retenção (US18/LGPD, ver `/privacidade`). Pedido de exclusão antecipada: pelo contato da política de privacidade.
- Dono: logout apaga o token de push daquele aparelho; exclusão da conta e dos dados por pedido no contato da política de privacidade. **O Play exige uma URL de exclusão de conta** (Conteúdo do app > Exclusão de dados): usar a página/seção de exclusão de dados em `https://www.reservajato.com.br/privacidade` (pedir ao @frontend uma âncora `#excluir-dados` com instruções, ou uma página dedicada).

## Política de privacidade
`https://www.reservajato.com.br/privacidade` deve citar: o app, o token de notificação, Expo/Firebase como fornecedores do envio, a placa/modelo opcional, o cookie de sessão do dono e como pedir exclusão (US21.18).
