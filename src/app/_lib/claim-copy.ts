/** User-facing texts (pt-BR) of the activation (/ativar) and removal (/remover) flows. */
const support = "suporte@reservajato.com.br";

export const claimCopy = {
  support,
  supportText: "Fale com o suporte:",
  supportHref: `mailto:${support}`,
  loading: "Aguarde...",
  steps: (current: number, total: number) => `Passo ${current} de ${total}`,
  cnpj: {
    label: "CNPJ do lava-jato",
    hint: "Só para confirmar que o negócio é seu.",
    placeholder: "00.000.000/0000-00",
    invalid: "Digite os 14 números do CNPJ.",
    submit: "Continuar",
  },
  code: {
    sentTo: (destination: string) => `Enviamos um código para ${destination}`,
    label: "Código de 6 dígitos",
    invalid: "Digite os 6 números do código.",
    submit: "Confirmar código",
    resend: "Reenviar código",
    resendIn: (clock: string) => `Pedir outro código em ${clock}`,
    resendHint: (time: string) =>
      `O código que enviamos vale até ${time}. Só dá para pedir outro depois disso, ou se errar 3 vezes.`,
    resent: "Enviamos um novo código.",
    inProgressUntil: (time: string) =>
      `O código que já enviamos ainda vale, até ${time}. Use ele ou aguarde esse horário para pedir outro.`,
    inProgressSoon: "O código que já enviamos ainda vale por até 15 minutos. Use ele ou aguarde para pedir outro.",
    changeCnpj: "Voltar e trocar o CNPJ",
  },
  errors: {
    CNPJ_MISMATCH: "Esse CNPJ não é o deste lava-jato. Confira os números e tente de novo.",
    CLAIM_IN_PROGRESS: "Já existe um pedido em andamento para este lava-jato. Tente de novo mais tarde.",
    NO_OFFICIAL_CONTACT:
      "Não encontramos um contato oficial para enviar o código. Nossa equipe pode ajudar.",
    INVALID_CODE: "Código incorreto. Confira e tente de novo.",
    CLAIM_EXPIRED: "O código venceu. Peça um novo para continuar.",
    TOO_MANY: "Muitas tentativas. Aguarde um pouco e tente de novo.",
    offline: "Sem conexão. Tente de novo.",
    generic: "Algo deu errado. Tente de novo.",
  },
  activate: {
    title: (name: string) => `Ativar ${name}`,
    intro: "Ative grátis o perfil e comece a receber reservas pelo celular.",
    metaTitle: "Ativar perfil",
    back: "Voltar para o perfil",
  },
  remove: {
    title: (name: string) => `Remover ${name}`,
    intro: "Confirme que o negócio é seu para tirar o perfil do Reservajato.",
    metaTitle: "Remover negócio",
    codeSubmit: "Remover meu negócio",
    doneTitle: "Seu negócio foi removido do Reservajato",
    doneText: "O perfil não aparece mais na busca nem pelo link.",
    doneCta: "Ir para o início",
    back: "Voltar para o perfil",
  },
};
