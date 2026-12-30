# Guideline 4.2 (Minimum Functionality) — análise e mitigação

A regra 4.2 diz que o app deve ter recursos, conteúdo e UI que o elevem além de um site reempacotado
("a repackaged website"). O Reservajato é um app híbrido: a maior parte das telas é o site em WebView.
Por isso é o **maior risco de recusa**. Esta análise é honesta, não uma garantia.

## Risco: médio
- Contra: Buscar e Painel são WebViews do site; reservar é feito no site.
- A favor: há funções nativas reais e úteis que o site sozinho não oferece no iPhone (abaixo); o app tem
  propósito claro; não é só um atalho de links; sem login obrigatório e sem pagamento (evita 3.1.1 e 4.8).

## O que é nativo (argumentos para o revisor)
1. Barra de abas nativa (3 abas) com WebViews mantidos entre trocas.
2. **Minhas reservas** nativa e offline (AsyncStorage), com estado vazio e status atualizado.
3. **Push via APNs**: confirmação, lembrete, carro pronto, cancelamento; alertas ao dono. O site no Safari
   não consegue isso de forma confiável fora de PWA instalada.
4. Ponte nativa app-site (reserva criada vira item nativo; toque no aviso abre a tela certa).
5. Tela nativa "Sem conexão" com tentar de novo; links externos (WhatsApp, mapas, telefone) abrem no sistema.
6. Permissões do sistema pedidas no momento certo, com explicação prévia.

## Outras regras que podem aparecer (e estado)
- 2.1 (app completo): precisa de conta demo do dono ativa e lava-jato de teste com horários (ver `review-notes.md`).
- 5.1.1 (privacidade): política em `/privacidade` citando o app; textos de permissão claros; permissão só quando necessária.
- 5.1.1(v): não exigimos conta para o motorista. O dono se cadastra; **exclusão de conta**: a Apple exige que
  apps com criação de conta permitam iniciar a exclusão dentro do app. O cadastro do dono acontece no site
  dentro do WebView. **Verificar com produto/frontend se existe "Excluir conta" no painel**; se não, é risco
  real de recusa (guideline 5.1.1(v)). Marcar @lider.
- 4.8 (login com terceiros): não há login social, não se aplica.
- 3.1.1 (pagamento): não há compra digital; pagamento é no lava-jato (serviço físico), permitido.
- 1.2 (conteúdo de usuário): perfis de lava-jatos vêm de dados públicos e do dono; ter canal de denúncia/remoção
  (US18 tem remoção) ajuda.

## Se a Apple recusar por 4.2: o que fazer (em ordem)
1. Responder no App Store Connect (Resolution Center) listando os itens nativos acima e pedindo reconsideração,
   com vídeo curto (gravação de tela no iPhone) mostrando abas, Minhas reservas offline e o push chegando.
2. Reforçar o que é nativo, sem reescrever tudo:
   - Tornar a aba **Buscar** nativa (lista e filtros nativos consumindo uma API pública JSON; abrir a página do
     lava-jato e a reserva em WebView). É o maior ganho percebido.
   - Alerta/ação nativa na Minhas reservas: adicionar ao calendário do iPhone (EventKit), abrir rota no Apple Maps,
     ligar para o lava-jato.
   - Notificação local de lembrete agendada no aparelho (independente do servidor).
   - Widget "próxima reserva" (WidgetKit; exige target nativo, via plugin; fase 2).
   - Compartilhar via share sheet; haptics; Face ID para abrir o Painel do dono.
3. Reenviar com notas atualizadas. Cada ciclo de revisão costuma levar 24 a 48 h.

## Dados para o revisor entender o valor
O motorista não cria conta; a reserva fica no aparelho e o app avisa quando algo muda. Isso é um benefício
específico do app, não um espelho do site.
