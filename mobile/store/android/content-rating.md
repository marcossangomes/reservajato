# Classificação de conteúdo (Play Console > Conteúdo do app > Classificação de conteúdo)

Questionário IARC. Categoria sugerida: **Utilitário, produtividade, comunicação ou outro** (não é jogo nem rede social).
E-mail de contato: o mesmo da ficha.

| Pergunta | Resposta |
|---|---|
| Violência (realista, sangue, contra personagens) | Não |
| Conteúdo sexual ou nudez | Não |
| Linguagem ofensiva | Não |
| Drogas, álcool ou tabaco (referência ou venda) | Não |
| Jogos de azar ou apostas simuladas | Não |
| Conteúdo gerado pelo usuário visível a outros usuários (comentários, fotos, chat) | **Não.** O cliente informa nome, WhatsApp e placa para o lava-jato; não há mural, avaliação pública, chat ou publicação aberta |
| Interação entre usuários (troca de mensagens no app) | Não (a conversa é pelo WhatsApp, fora do app) |
| Compartilha a localização do usuário com outros | Não |
| Compras digitais ou pagamento dentro do app | Não (pagamento fica fora do MVP) |
| Acesso irrestrito à internet / navegador aberto | O WebView carrega só o site do Reservajato; links externos abrem no sistema. Responder conforme a pergunta literal do formulário (sem navegador aberto) |
| O app é voltado a crianças | Não |

Resultado esperado: **Livre** (Brasil, ClassInd) / **Everyone** (IARC). Se o formulário apontar classificação maior,
revisar as respostas antes de enviar.

Outros formulários do "Conteúdo do app" que o Play exige antes de publicar:
- **Política de privacidade:** https://www.reservajato.com.br/privacidade
- **Anúncios:** o app NÃO contém anúncios (anúncios patrocinados no site são fase futura; se entrarem no app, mudar a resposta).
- **Acesso ao app:** o app abre sem login. O Painel exige conta de dono: fornecer ao revisor do Play uma conta de teste de dono (e-mail e senha) em "Instruções de acesso". Criar a conta de revisão com o @lider/@backend; nunca colocar a senha no git.
- **Público-alvo:** 18 anos ou mais (ou "13+" se preferir); não atrai crianças.
- **Aplicativo de notícias / saúde / governo / finanças:** não.
- **ID de publicidade:** não usa (declarar "não" e, no Android 13+, o manifesto não deve ter `com.google.android.gms.permission.AD_ID`).
- **Declaração de permissões sensíveis:** nenhuma (localização só em primeiro plano; sem localização em segundo plano, SMS, ligações, câmera, microfone).
