# Backlog (fora do MVP), em ordem de prioridade

Já feito ou movido para o MVP e removido daqui: link privado de reserva com cancelamento pelo cliente (US11),
endpoint público de leitura da reserva, 404 real para slug inexistente (US09), confirmação
automática opcional (US10), avisos por WhatsApp (US14), busca pública de lava-jatos na `/` e
página B2B `/para-lava-jatos` (US15), expiração automática de `PENDING` (US16).

Em andamento: **diretório nacional / marketplace** (perfis não reivindicados e ativação pelo dono), história US18. Pendências dessa frente:
- **Canal real de envio do código** (WhatsApp aprovado pela Meta e serviço de e-mail); hoje em modo log. Pré-requisito de produção.
- **Geocodificação em massa** dos endereços importados: usa **Nominatim** (OpenStreetMap), no máximo 1 requisição por segundo, `User-Agent` identificado e atribuição ODbL (© OpenStreetMap) ao exibir. O **ArcGIS foi descartado** porque os termos não permitem armazenar os resultados. Script: `prisma/scripts/geocode-car-washes.mjs`. **Segue pendente de execução** (~1.800 perfis levam cerca de 30 min a 1 h com a pausa de 1 s; rodar fora do horário de pico e retomável). Decisão anterior do usuário do usuário: os ~1.800 perfis de BH ficam sem coordenadas por enquanto e, por isso, fora do mapa da US19 (aparece o aviso "Alguns lava-jatos ainda não estão no mapa"). Prioridade alta: é o que faz o mapa ficar útil em BH.
- **Revisão manual com upload de documentos** para donos sem contato oficial, com contato desatualizado ou com contato compartilhado (US18.11 e US18.17; hoje: só e-mail ao suporte). Medir quantos perfis caem em revisão manual para dimensionar o suporte.
- **Privacidade das coordenadas (R13-8):** avaliar reduzir para 4 casas decimais (cerca de 11 m) as coordenadas públicas de perfis `UNCLAIMED` de MEI, que podem ser endereço residencial.
- **"Carregar mais" na lista de busca:** hoje a lista traz 24 e o mapa mostra só esses 24; paginar a lista e refletir no mapa.
- **Template `reservajato_reserva_expirada`:** recategorizado pela Meta como Marketing; reescrever como transacional. E `reservajato_codigo_verificacao` (Autenticação) recusado na conta de teste: refazer com número real/portfólio verificado.
- **Mapa (evolução da US19):** agrupamento de pinos, "buscar nesta área" ao mover o mapa, tiles com provedor próprio/pago se o uso passar da política do OSM, e rota até o lava-jato.

1. **Anúncios e destaques patrocinados (monetização inicial)**: espaços de anúncio / destaque de lava-jatos na busca (`/`) com transparência ("Patrocinado"), sem distorcer a disponibilidade real.
2. **Área do motorista (`/minhas-reservas`) com histórico e carros salvos**: login leve por WhatsApp/código para ver reservas futuras/passadas e remarcar em 1 clique.
3. **Avaliações pós-atendimento (`READY`)**: notas e comentários reais apenas de quem concluiu a lavagem, para aumentar a confiança na busca.
4. **Planos e assinaturas para lava-jatos**: segunda fase de monetização (recursos avançados de gestão, múltiplos funcionários e destaque incluído).
5. **Revisão jurídica dos textos de `/privacidade` e `/termos`**: os textos atuais são provisórios (estilo LGPD); precisam de advogado antes de divulgar em escala.
6. **Trocar o e-mail de suporte provisório `suporte@reservajato.com.br`** por um e-mail real e monitorado.
7. **Avisos por WhatsApp (evolução)**: responder mensagens, chatbot, número próprio por lava-jato, cobrança do custo (pergunta aberta: quem paga as conversas da Meta).
8. **Remarcar reserva por link**: o cancelamento já existe (US11); falta trocar de horário sem cancelar.
9. **Antecedência mínima, janela de reserva e granularidade configuráveis por `CarWash`**: hoje fixos em 1 h, 14 dias e 20 min (D1, D4).
10. **Pagamento Pix (sinal ou total)**: reduz no-show, mas exige integração, conciliação e regras de reembolso; ao entrar, revisar o aviso "Sem pagamento antecipado".
11. **Recuperação de senha e convite de funcionários**: necessário assim que houver mais de uma pessoa no painel.
12. **Preço/duração por porte do carro (hatch, sedan, SUV)**: comum em lava-jatos, mas complica o cálculo de slots.
13. **Relatórios simples (faturamento, serviços mais vendidos, ocupação dos `Bay`)**: útil para o dono, sem urgência.
14. **Programa de fidelidade (ex.: 10ª lavagem grátis)**: aumenta retorno, depende de ter base de `Customer` recorrente.
15. **Múltiplas unidades por conta**: poucos donos têm mais de um lava-jato no começo.
16. **App nativo de loja**: a web mobile-first resolve; só reavaliar se houver demanda clara.
