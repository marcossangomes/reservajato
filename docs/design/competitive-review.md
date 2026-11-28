# Análise de concorrentes e mudanças priorizadas (visual e usabilidade)

Dona: **design** (Diana). Data: 28/11/2026. Base: screenshots das páginas **públicas** em 390 px
(celular) e 1366 px (notebook), sem login nem cadastro em nenhum site.

Público-alvo das mudanças: **o motorista no celular** (pouca familiaridade com tecnologia, uma
mão só, sinal fraco) e **o dono do lava-jato** (usa o painel entre um carro e outro).

## 1. O que foi analisado

| Concorrente | Telas vistas | Por que entrou |
|---|---|---|
| **Google Maps** ("lava jato perto de mim") | busca 390 e 1366 | É onde o motorista procura lava-jato hoje. Referência de "perto de mim". |
| **Fresha** | home, página do estabelecimento, lista de serviços, início da reserva | Melhor fluxo de reserva pública do mercado. |
| **Booksy** | home, busca por cidade | Marketplace com busca + mapa, muito usado por barbearias no Brasil. |
| **Trinks** | home | Maior marketplace brasileiro de agendamento de serviços. |
| **Simples Agenda** | home (venda para o dono) | SaaS brasileiro de agenda, vende para o dono pelo WhatsApp. |
| **AgendaPro** | home (venda para o dono) | SaaS de agenda com versão "Brasil". |

iFood ficou fora: o site bloqueia navegador automatizado (verificação da Cloudflare) e não
tentamos contornar. Não achamos um SaaS de agendamento **específico de lava-jato** com página
pública acessível: o motorista hoje usa o Google Maps e liga ou chama no WhatsApp. Esse é o espaço
do Reservajato.

## 2. Pontos fortes e fracos (o que vimos nas telas)

| Concorrente | Pontos fortes | Pontos fracos |
|---|---|---|
| **Google Maps** | Cada resultado tem nome, nota, endereço e **"Aberto · Fecha às 18:00"** em verde ou **"Fechado · Abre às 08:00"** em vermelho. Botões redondos grandes com ícone + texto ("Telefone", "Rotas"). Lista e mapa lado a lado no desktop; botão fixo **"Ver mapa"** no rodapé do celular. | Não reserva nada: o motorista ainda precisa ligar. Não mostra preço nem serviços. Abre com pop-up pedindo para instalar o app. |
| **Fresha** | Página do estabelecimento com **foto grande** no topo, nome em letra grande, linha "5,0 ★ (55) · Fechado - abre às 09:00" e **endereço com pino** logo abaixo. **Barra fixa no rodapé** com "10 serviços disponíveis" + botão preto **"Agendar agora"** sempre visível. Cada serviço é um card com nome, duração, preço e botão **"Agendar"**. | Antes dos serviços, pergunta "Fazer agendamento / Reservar agendamento de grupo", um passo a mais sem necessidade. Muitas abas (Fotos, Sobre, Serviços, Equipe, Avaliações). Home em lilás com texto genérico ("autocuidado"). |
| **Booksy** | Busca em cima com campo **"Pesquise serviços ou empresas"** + cidade + "Quando?". Título claro **"Barbearia perto de você em Brasília (17)"**. Cards com foto, nota e **distância em km** ("31,2 km"). Botão flutuante **"Mapa"**. Barra inferior de app (Explorar, Agendamentos). | Banner de cookies enorme cobrindo a tela. Cards em carrossel horizontal (difícil de achar o resto). Endereço cortado com reticências. |
| **Trinks** | Busca em dois campos simples com ícone: **"Estabelecimento ou serviço"** e **"Onde gostaria de agendar?"** + botão de lupa escuro. | Título longo e com gíria ("Bora dar um up"). Empurra baixar o app logo no topo. Faixa de promoção ("Black da Trinks") disputa com a busca. |
| **Simples Agenda** | Um botão principal só, grande e azul (**"Experimente grátis por 35 dias"**) e um secundário de contorno. Promessas curtas com ícone de check ("Sem custo de implantação"). Fala de **WhatsApp** logo no título. | Números sem fonte ("milhares de clientes", "até 50%"). Muito texto azul em destaque, sombra pesada no botão. |
| **AgendaPro** | Botão único e grande no hero; mostra a tela do produto (agenda colorida por profissional). | Página "Brasil" com título e texto **em espanhol** ("El software n°1", "Prueba gratis"). Gradiente roxo-azul. "N°1" sem prova. |
| **Reservajato hoje** | Azul forte e limpo, muito espaço em branco, preço "A partir de R$ 40,00" no card, passos numerados ("Passo 1 de 4"), dias fechados marcados como "Fechado", botão de WhatsApp no topo da página do lava-jato. | Ver detalhes na seção 3. |

## 3. Onde o Reservajato está perdendo hoje (o que vimos nas nossas telas)

- **Home (390):** antes do primeiro lava-jato aparecem título de 4 linhas, texto de 4 linhas,
  campo de busca, select de cidade, "Perto de mim", "Buscar", 5 chips de cidade e um link. O
  primeiro resultado só aparece depois de **~2 telas de rolagem**. O placeholder do campo aparece
  cortado ("Nome do lava-jato, bairro, endereço c").
- **Card do lava-jato:** a ação principal é um **link de texto pequeno** ("Ver horários →"), não um
  botão. Não diz se está **aberto agora**. Sem foto nem ícone. Os chips de serviço quebram em 3 linhas
  e deixam os cards com alturas diferentes.
- **Página `/l/joao`:** os serviços aparecem **duas vezes** ("Escolha o serviço" e "Serviços e
  preços"). O avatar "LJ" não passa confiança de lugar real. O endereço fica no fim da página e não
  há botão "Como chegar" perto do nome. A tabela de horários ocupa uma tela inteira no celular e a
  linha de "Sábado/Hoje" quebra em 2 linhas.
- **Passo 2 (dia):** grade de 15 dias com 5 linhas; o motorista rola para escolher o dia e de novo
  para ver os horários. São 4 passos quando dia e horário cabem num só.
- **`/para-lava-jatos`:** bom (um botão principal, um secundário, checks curtos). Falta mostrar a
  **tela do painel** como ela é (hoje é um celular ilustrativo) e falar de WhatsApp no título.

## 4. Mudanças priorizadas (até 12)

Esforço: **P** = horas, só front; **M** = 1 a 2 dias ou precisa de um campo da API; **G** = vários
dias ou mudança de fluxo/contrato.

| # | Problema do usuário simples | Mudança proposta (concreta) | Esforço | Quem faz melhor hoje |
|---|---|---|---|---|
| 1 | No celular, o botão de reservar some quando ele rola a página do lava-jato e não sabe onde tocar. | **Barra fixa no rodapé** em `/l/[slug]` (390 e 768): fundo `canvas`, borda superior `line`, `shadow-sticky` (novo token), altura 72 px, `pb-[env(safe-area-inset-bottom)]`. Esquerda: "A partir de R$ 40,00" (`text-sm text-muted` + preço `font-bold text-ink`). Direita: botão primário `h-12 px-6` **"Reservar horário"**. Some quando o bloco de reserva está na tela (IntersectionObserver) e no passo 4. No desktop não aparece (o card de reserva já fica fixo à direita). | P | Fresha ("Agendar agora" fixo) |
| 2 | Ele vê o mesmo serviço duas vezes e não sabe qual tocar. | Em `/l/[slug]`, **remover o card "Serviços e preços"** e deixar só o passo 1. Cada serviço vira card de toque inteiro `min-h-16` com nome (`text-base font-semibold`), "40 min" (`text-sm text-muted`), preço à direita (`font-bold text-ink`, não azul) e um **chevron** `›` em `brand-600` para mostrar que é tocável. Se tiver descrição do serviço, 1 linha `text-sm text-muted` com `line-clamp-1`. | P | Fresha (card de serviço com preço e ação) |
| 3 | Ele não sabe se o lava-jato está funcionando agora; no Google Maps isso é a primeira coisa que ele vê. | **Selo de status** no cabeçalho de `/l/[slug]` e em cada card da Home: ponto de 8 px + texto. Aberto: "Aberto · fecha às 18:00" em `success-700`. Fechado: "Fechado · abre amanhã às 08:00" em `danger-700`. No almoço: "Fechado para almoço · volta às 13:00" em `warning-800`. Calculado no fuso do lava-jato a partir do horário de funcionamento, `TimeOff` e intervalo que já existem. A tabela de horários vira um **acordeão fechado** "Ver todos os horários" abaixo do selo. | M | Google Maps ("Aberto · Fecha às…") |
| 4 | Na Home, ele precisa rolar duas telas para ver o primeiro lava-jato e se perde entre select, chips e botões. | **Hero enxuto no celular:** título de 2 linhas "Lave o carro sem fila" (`text-3xl`), sem o parágrafo de 4 linhas (vai para o desktop só); **um campo** "Bairro, rua ou nome do lava-jato" (`h-14`, ícone de lupa); embaixo, botão secundário largo **"Usar minha localização"** (ícone de pino, `h-12 w-full`). Select de cidade e chips saem do hero e viram uma linha rolável **acima da lista** ("São Paulo · Campinas · BH · Curitiba"). Os 3 checks vão para depois da lista. Meta: primeiro card visível sem rolar em 390×844. | M | Trinks e Booksy (busca curta, resultado logo abaixo) |
| 5 | No card da Home, "Ver horários →" parece texto, não botão; idoso não toca em link pequeno. | No card: botão primário `h-12 w-full` **"Ver horários livres"** no rodapé do card; "Ver no mapa" vira botão de ícone + texto `h-12` de contorno (`border-line-strong`) ao lado, no estilo "Rotas" do Google Maps. Preço sai do badge azul e vai para linha própria "A partir de **R$ 40**" (sem centavos quando ,00). Chips de serviço limitados a 2 + "+1 serviço". | P | Google Maps (botões grandes com ícone e texto) |
| 6 | 4 passos parecem muito; escolher o dia numa grade de 15 quadrados e depois rolar para o horário cansa. | **Juntar dia e horário num passo** ("Quando?"): **faixa horizontal de dias** rolável (botões `w-16 h-18`, "Hoje", "Amanhã", depois "seg 1/dez"), dia fechado com texto "Fechado" e `opacity-50`; abaixo, horários do dia agrupados em **"Manhã" / "Tarde"** em grade de 3 colunas, botões `h-12`. Progresso vira **"Passo 2 de 3"**. Sem horário no dia: "Sem horário livre neste dia. Próximo livre: ter 1/dez às 09:00" com botão para ir até ele. Contrato de API não muda. | M | Fresha e Booksy (dia + horário na mesma tela) |
| 7 | Ele não confia num lugar que só tem um "LJ" azul; quer ver que é um lava-jato de verdade. | **Foto de capa opcional** no topo de `/l/[slug]` (proporção 16:9 no celular, altura máx. 240 px no desktop, `rounded-card`) e miniatura 64×64 no card da Home. Sem foto: em vez de iniciais, **ícone de carro + gota** sobre `brand-50` (ilustração da marca, não clip-art) e o bairro. Precisa de upload no painel e campo na API. | G | Fresha e Booksy (foto em todo card) |
| 8 | Ele quer saber onde fica antes de reservar, e o endereço está no fim da página. | Logo abaixo do nome em `/l/[slug]`: linha com pino "Rua das Palmeiras, 450 · Vila Mariana" + botão de contorno `h-11` **"Como chegar"** (abre Google Maps). Se a busca usou localização, mostrar também "a 2,3 km de você". O card "Endereço" do fim da página pode sair. | P | Fresha ("Vila Romana, São Paulo · Como chegar") |
| 9 | "Perto de mim" é um botão entre outros; o motorista quer ver no mapa, como faz no Google. | Na lista de resultados (Home), título dinâmico **"9 lava-jatos perto de você"** ou "em São Paulo"; distância em **km no topo do card** (já existe o badge; subir para a linha do nome). Celular: botão flutuante **"Ver no mapa"** (pílula `h-12`, `bg-ink text-white`, ícone de mapa) que abre um mapa em tela cheia com pinos azuis `brand-600` e um card fixo embaixo do pino tocado. Desktop: lista à esquerda (480 px) + mapa à direita, como o Google Maps. Mapa gratuito (OpenStreetMap/Leaflet), decisão de custo com `@lider`. | G | Google Maps e Booksy (lista + mapa) |
| 10 | Textos com termos de sistema ("box", "Passo 1 de 4 · Serviço", "Lava-jatos disponíveis") e títulos longos. | Revisão de texto: "Escolha o serviço" → **"O que você quer fazer no carro?"**; "Passo 1 de 4 · Serviço" → "1 de 3"; "Lava-jatos disponíveis" → "Lava-jatos perto de você"; "horários realmente livres por box" → "só aparece horário que está livre de verdade"; botão final "Confirmar reserva" (nunca "Enviar"). Nunca mostrar a palavra "box" ao cliente. Datas sempre "sáb, 29 de nov" e não "29/nov". | P | Google Maps (linguagem do dia a dia) |
| 11 | O dono abre o painel entre um carro e outro e precisa achar a próxima ação rápido, com mão molhada. | Painel `/dashboard` no celular: no topo, **cartão "Agora"** com o carro em atendimento e o próximo ("Próximo: 10:40 · Lavagem simples · Gol prata"), com **botões grandes `h-14`** "Carro pronto" (primário) e "Chamar no WhatsApp" (contorno). Lista do dia em linhas com hora grande (`text-xl font-bold tabular-nums`) à esquerda e badge de status à direita. Reservas "Aguardando confirmação" no topo com fundo `warning-50` e botões **"Confirmar"** / **"Recusar"** `h-12` lado a lado. Precisa de revisão com screenshot logado (não feito nesta análise). | M | AgendaPro (agenda visual), mas nenhum é simples no celular |
| 12 | O dono não entende o que vai receber até criar conta. | Em `/para-lava-jatos`: trocar o celular ilustrativo por **screenshot real** da página pública e do painel (com dados de exemplo identificados como exemplo); título **"Seus clientes reservam pelo link no WhatsApp. Você só lava."**; manter um botão principal "Criar conta grátis" e um secundário. Nada de números ou depoimentos inventados (Simples Agenda e AgendaPro fazem isso; nós não). | P | Simples Agenda (fala de WhatsApp, um botão só) |

### As 5 de maior impacto (fazer primeiro)

1. **#1 Barra fixa "Reservar horário"** na página do lava-jato (P).
2. **#3 Selo "Aberto · fecha às 18:00"** na página e nos cards (M).
3. **#4 Hero enxuto na Home** com primeiro lava-jato visível sem rolar (M).
4. **#6 Dia e horário no mesmo passo** (4 → 3 passos) (M).
5. **#5 + #2 Botões grandes no card e serviço único tocável** (P).

## 5. Ajustes de tokens propostos (não aplicados; `src/styles/theme.css` é da design, fica para a próxima tarefa)

| Token novo | Valor | Para quê |
|---|---|---|
| `--spacing-touch` | `3rem` (48 px) | Altura mínima de todo botão/alvo de toque no celular (`min-h-touch`). Hoje há links de 20 px. |
| `--spacing-touch-lg` | `3.5rem` (56 px) | Campo de busca da Home e botões do cartão "Agora" do painel. |
| `--shadow-sticky` | `0 -1px 0 rgb(15 23 42 / 0.06), 0 -8px 24px rgb(15 23 42 / 0.08)` | Barra fixa do rodapé (#1). Leve, sem sombra pesada. |
| `--text-price` | `1.125rem`, peso 700, `tabular-nums` | Preço sempre em `ink` e mesma medida nos cards e nos serviços (hoje o preço é azul e varia). |
| `--color-open` / `--color-closed` | alias de `success-700` (`#15803d`) / `danger-700` (`#b91c1c`) | Selo de status (#3). Ambos passam AA em branco (5,0:1 e 6,5:1). |

Regras que não mudam: azul `brand-600` só para ação principal e foco; preço em `ink`; no máximo um
bloco grande de azul por tela; sem gradiente; sem prova social inventada.

## 6. Screenshots

Pasta (temporária, desta sessão):
`/tmp/claude-1000/-home-marcos-Workspace-lavajato-team-agent/8c4b1815-8e20-49f7-bde2-d62f51d1c553/scratchpad/design/competitors/`

Arquivos `<nome>-390.png` e `<nome>-1366.png`: `gmaps-search`, `fresha-home`, `fresha-business`,
`fresha-business-services`, `fresha-booking`, `booksy-home`, `booksy-search`, `trinks-home`,
`simplesagenda-home`, `agendapro-home`, `reservajato-home`, `reservajato-home-results`,
`reservajato-l-joao`, `reservajato-l-joao-step`, `reservajato-l-joao-step2` (só 390),
`reservajato-para-lava-jatos`. Script: `shoot2.mjs` na mesma pasta.
