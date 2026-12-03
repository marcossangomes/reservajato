import { SUPPORT_EMAIL } from "./site";

/** Legal texts (pt-BR). Plain language, aligned with the LGPD (Lei 13.709/2018). */
export interface LegalSection {
  heading: string;
  paragraphs?: string[];
  items?: string[];
}

export interface LegalDocument {
  title: string;
  description: string;
  updatedAt: string;
  intro: string;
  sections: LegalSection[];
}

export const LEGAL_UPDATED_AT = "30/11/2026";

export const privacyPolicy: LegalDocument = {
  title: "Política de privacidade",
  description: "Como o Reservajato e os lava-jatos tratam seus dados pessoais.",
  updatedAt: LEGAL_UPDATED_AT,
  intro:
    "Esta política explica, em linguagem simples, quais dados pessoais são coletados no Reservajato, para que servem, por quanto tempo ficam guardados e como você pode exercer seus direitos pela Lei Geral de Proteção de Dados (LGPD).",
  sections: [
    {
      heading: "1. Quem é quem",
      paragraphs: [
        "O Reservajato é uma plataforma de agendamento online. Cada lava-jato usa a plataforma para receber reservas dos seus clientes.",
        "Dados dos clientes finais (quem reserva): o lava-jato é o controlador, ou seja, decide para que os dados são usados. O Reservajato atua como operador, tratando esses dados apenas para fornecer o sistema de agendamento ao lava-jato.",
        "Dados do dono do lava-jato (quem cria a conta): o Reservajato trata esses dados para criar e manter a conta e permitir o acesso ao painel.",
      ],
    },
    {
      heading: "2. Quais dados coletamos",
      paragraphs: ["Do cliente final, ao fazer uma reserva:"],
      items: [
        "nome;",
        "número de WhatsApp com DDD;",
        "placa e modelo do carro (opcionais);",
        "serviço, dia e horário escolhidos.",
      ],
    },
    {
      heading: "",
      paragraphs: ["Do dono do lava-jato, ao criar a conta:"],
      items: [
        "e-mail e senha (a senha é guardada de forma criptografada, nunca em texto aberto);",
        "nome do lava-jato e endereço do link de reserva;",
        "WhatsApp do lava-jato e, se você quiser, endereço, Instagram e texto de apresentação, que aparecem na página pública do lava-jato;",
        "serviços, preços, boxes e horários de funcionamento cadastrados.",
      ],
    },
    {
      heading: "3. Para que usamos os dados",
      items: [
        "Cliente final: registrar a reserva, permitir que o lava-jato confirme, cancele ou avise que o carro está pronto e entre em contato pelo WhatsApp sobre o agendamento. Seus dados são usados só para este agendamento.",
        "Dono: autenticar o acesso ao painel, mostrar a agenda e manter a página pública do lava-jato.",
        "Segurança: limitar tentativas de login e evitar abusos do serviço.",
      ],
      paragraphs: [
        "Não vendemos dados pessoais e não usamos os dados dos clientes para publicidade.",
        "Avisos por WhatsApp: se você marcar a opção ao reservar, usamos o seu número para enviar avisos da reserva (recebida, confirmada, cancelada, carro pronto e lembrete 1 hora antes). Isso só acontece com o seu consentimento. Você pode parar a qualquer momento pelo link da sua reserva, e os registros desses avisos seguem a mesma retenção de 12 meses das reservas.",
      ],
    },
    {
      heading: "4. Base legal",
      paragraphs: [
        "Tratamos os dados do cliente final para executar o agendamento que ele mesmo pediu (execução de contrato ou de procedimentos preliminares). Tratamos os dados do dono para executar o contrato de uso da plataforma e cumprir obrigações legais, quando houver.",
        "Para perfis ainda não ativados no diretório: exibimos apenas dados públicos comerciais de pessoa jurídica provenientes dos dados abertos do CNPJ da Receita Federal (nome fantasia e endereço comercial), com base no legítimo interesse de facilitar que motoristas encontrem lava-jatos da região. Os contatos oficiais da Receita nunca ficam visíveis ao público e são usados apenas para confirmar a identidade do dono na ativação ou remoção. O responsável pode pedir a remoção a qualquer momento pelo link \"Remover meu negócio\" na página do perfil ou escrevendo para " + SUPPORT_EMAIL + ".",
      ],
    },
    {
      heading: "5. Com quem compartilhamos, mapa e localização",
      paragraphs: [
        "Os dados de uma reserva ficam visíveis para o lava-jato escolhido pelo cliente, e somente para ele. Podemos usar prestadores de infraestrutura (como hospedagem e banco de dados) para manter o sistema funcionando, que tratam os dados em nosso nome. Também podemos compartilhar dados quando a lei ou uma ordem de autoridade exigir.",
        "O WhatsApp é aberto no seu próprio aparelho, quando você toca nos botões de contato. A conversa passa a seguir as regras do WhatsApp.",
        "Mapa e \"Perto de mim\": quando você autoriza a localização do navegador, usamos suas coordenadas apenas na consulta para ordenar e mostrar a distância até os lava-jatos, sem gravar sua posição no servidor. Quando você abre a aba Mapa na busca, seu navegador baixa as imagens do mapa diretamente do OpenStreetMap (tile.openstreetmap.org), sem adicionar novos cookies. Quando você envia a busca com um endereço digitado, esse texto pode ser enviado ao serviço de geocodificação do OpenStreetMap (Nominatim) para calcular distâncias, sem dados pessoais seus.",
      ],
    },
    {
      heading: "6. Cookies",
      paragraphs: [
        "Usamos apenas um cookie essencial de sessão, para manter o dono logado no painel. Não usamos cookies de publicidade nem ferramentas de rastreamento de terceiros neste momento.",
      ],
    },
    {
      heading: "7. Por quanto tempo guardamos",
      items: [
        "Dados do cliente final (nome, WhatsApp, placa e modelo): anonimizados 12 meses após o atendimento. Depois disso, a reserva continua no histórico do lava-jato sem identificar você.",
        "Link de gestão da reserva: vale por 30 dias após a reserva. Depois disso o link deixa de funcionar.",
        "Registros técnicos de segurança (como o endereço de rede usado para limitar abusos, guardado em formato embaralhado, o chamado hash): apagados em até 24 horas.",
        "Dados da conta do dono: enquanto a conta existir. O dono pode excluir a conta e todos os dados dela a qualquer momento, em Configurações. Guardamos apenas o que a lei exigir.",
      ],
    },
    {
      heading: "8. Seus direitos",
      paragraphs: [
        "Pela LGPD, você pode pedir a qualquer momento:",
      ],
      items: [
        "confirmação de que tratamos seus dados e acesso a eles;",
        "correção de dados incompletos ou errados;",
        "eliminação dos dados, anonimização ou bloqueio de dados desnecessários (o dono do lava-jato exclui a própria conta em Configurações);",
        "portabilidade dos dados, quando aplicável;",
        "informação sobre com quem os dados são compartilhados;",
        "revogação do consentimento, quando o tratamento depender dele.",
      ],
    },
    {
      heading: "9. Como pedir",
      paragraphs: [
        `Escreva para ${SUPPORT_EMAIL} informando seu nome, o WhatsApp usado na reserva e o lava-jato. Como os dados de reservas pertencem ao lava-jato (controlador), podemos encaminhar o pedido a ele ou atender diretamente, conforme o caso. Você também pode falar com o lava-jato pelo WhatsApp da página dele. Se achar que seus direitos não foram respeitados, pode reclamar à Autoridade Nacional de Proteção de Dados (ANPD).`,
      ],
    },
    {
      heading: "10. Segurança",
      paragraphs: [
        "Adotamos medidas técnicas para proteger os dados, como senhas criptografadas e acesso ao painel somente com login. Nenhum sistema é totalmente livre de riscos, e por isso pedimos que você use uma senha forte e não a compartilhe.",
      ],
    },
    {
      heading: "11. Mudanças nesta política",
      paragraphs: [
        "Podemos atualizar esta política. A data da última atualização fica sempre no topo da página.",
      ],
    },
  ],
};

export const termsOfUse: LegalDocument = {
  title: "Termos de uso",
  description: "Regras de uso do Reservajato para lava-jatos e clientes.",
  updatedAt: LEGAL_UPDATED_AT,
  intro:
    "Ao usar o Reservajato, você concorda com estes termos. Eles valem para donos de lava-jato que criam conta e para clientes que fazem reservas pela página de um lava-jato.",
  sections: [
    {
      heading: "1. O que é o Reservajato",
      paragraphs: [
        "O Reservajato é uma ferramenta de agendamento online. Ela dá a cada lava-jato uma página de reserva e uma agenda do dia. O Reservajato não é o lava-jato e não presta o serviço de lavagem.",
      ],
    },
    {
      heading: "2. Uso do serviço",
      items: [
        "Para criar conta, você deve ser o responsável pelo lava-jato, informar dados verdadeiros e manter seu e-mail e senha em segurança.",
        "Você é responsável por tudo o que acontece na sua conta.",
        "Não é permitido usar o serviço para fins ilegais, enviar dados de terceiros sem direito, tentar burlar limites de segurança ou atrapalhar o funcionamento da plataforma.",
        "Podemos limitar ou suspender contas que descumpram estes termos.",
      ],
    },
    {
      heading: "3. Responsabilidades do lava-jato",
      items: [
        "O lava-jato é responsável pelo atendimento, pela qualidade do serviço e pelo cumprimento dos horários reservados.",
        "O lava-jato define os preços, as durações e os horários de funcionamento, e deve mantê-los atualizados. O preço combinado na reserva é o que o lava-jato cadastrou.",
        "O lava-jato é o controlador dos dados dos seus clientes e deve usá-los apenas para o atendimento e para o contato sobre a reserva, respeitando a LGPD.",
        "Cancelamentos, remarcações e reclamações são resolvidos entre o cliente e o lava-jato.",
      ],
    },
    {
      heading: "4. Responsabilidades do cliente",
      items: [
        "Informar nome e WhatsApp corretos para que o lava-jato possa falar com você.",
        "Comparecer no horário reservado ou avisar o lava-jato caso não possa ir.",
      ],
    },
    {
      heading: "5. Pagamentos",
      paragraphs: [
        "Nesta versão, o Reservajato não processa pagamentos. A reserva não cobra nada do cliente. O pagamento é combinado e feito diretamente no lava-jato, no local.",
      ],
    },
    {
      heading: "6. Disponibilidade do serviço",
      paragraphs: [
        "Trabalhamos para manter o sistema disponível, mas ele pode ficar fora do ar por manutenção ou por problemas técnicos. O sistema é oferecido como está, sem garantia de funcionamento ininterrupto.",
      ],
    },
    {
      heading: "7. Limite de responsabilidade",
      paragraphs: [
        "O Reservajato não se responsabiliza pelo serviço prestado pelo lava-jato, por danos ao veículo, por atrasos ou por acordos feitos entre cliente e lava-jato. Nossa responsabilidade se limita ao funcionamento da ferramenta de agendamento, nos limites da lei.",
      ],
    },
    {
      heading: "8. Dados pessoais",
      paragraphs: [
        "O tratamento de dados pessoais segue a nossa Política de privacidade.",
      ],
    },
    {
      heading: "9. Mudanças e contato",
      paragraphs: [
        `Podemos alterar estes termos; a data da última atualização fica no topo da página. Dúvidas: ${SUPPORT_EMAIL}.`,
      ],
    },
  ],
};
