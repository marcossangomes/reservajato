# Backlog (fora do MVP), em ordem de prioridade

Já feito e removido daqui: link privado de reserva com cancelamento pelo cliente (US11),
endpoint público de leitura da reserva, 404 real para slug inexistente (US09), confirmação
automática opcional (US10).

1. **Revisão jurídica dos textos de `/privacidade` e `/termos`**: os textos atuais são provisórios (estilo LGPD); precisam de advogado antes de divulgar em escala.
2. **Trocar o e-mail de suporte provisório `contato@reservajato.com.br`** por um e-mail real e monitorado.
3. **Avisos por WhatsApp**: em andamento, ver US14. Pendente fora dela: responder mensagens, chatbot, número próprio por lava-jato, cobrança do custo (pergunta aberta: quem paga as conversas da Meta).
4. **Remarcar reserva por link**: o cancelamento já existe (US11); falta trocar de horário sem cancelar.
5. **Expiração de `PENDING`**: evita horário preso quando o dono não age (D2 decidiu não expirar no MVP; reavaliar com dados reais).
6. **Antecedência mínima, janela de reserva e granularidade configuráveis por `CarWash`**: hoje fixos em 1 h, 14 dias e 20 min (D1, D4).
7. **Pagamento Pix (sinal ou total)**: reduz no-show, mas exige integração, conciliação e regras de reembolso; ao entrar, revisar o aviso "Sem pagamento antecipado".
8. **Recuperação de senha e convite de funcionários**: necessário assim que houver mais de uma pessoa no painel.
9. **Preço/duração por porte do carro (hatch, sedan, SUV)**: comum em lava-jatos, mas complica o cálculo de slots.
10. **Relatórios simples (faturamento, serviços mais vendidos, ocupação dos `Bay`)**: útil para o dono, sem urgência.
11. **Programa de fidelidade (ex.: 10ª lavagem grátis)**: aumenta retorno, depende de ter base de `Customer` recorrente.
12. **Cadastro de cliente com histórico de carros**: só vale após reservas recorrentes.
13. **Múltiplas unidades por conta**: poucos donos têm mais de um lava-jato no começo.
14. **Marketplace/busca de lava-jatos**: exige massa de lava-jatos cadastrados; não faz sentido antes.
15. **App nativo de loja**: a web mobile-first resolve; só reavaliar se houver demanda clara.
