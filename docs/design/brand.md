# Reservajato: guia de marca

Dona: **design** (Diana). Tokens em `src/styles/theme.css`, arquivos da logo em `public/brand/`.
Em dúvida, pergunte no #geral antes de inventar uma cor ou um estilo novo.

## 1. Ideia da marca

**Confiança, limpeza e agilidade.** Plataforma de dois lados que conecta **motoristas** a
**lava-jatos**: o motorista descobre lava-jatos perto dele e reserva pelo celular sem instalar nada;
o dono do lava-jato organiza a agenda por box e ganha visibilidade na plataforma. Por isso a
interface é limpa, com bastante espaço em branco, um azul forte e nenhum enfeite.

## 2. Logo

**Conceito: a gota que confirma.** Uma gota d'água (lavagem, limpeza) com um check vazado
(reserva confirmada, serviço feito). A gota é inclinada 15° para a frente, o que dá movimento
e passa a ideia de agilidade. É uma forma geométrica única, de uma cor só, com o check
recortado (transparente), então funciona em qualquer fundo e em impressão de uma cor.

**Nome e grafia oficial: Reservajato** (uma palavra, só o R maiúsculo). Domínio principal:
`reservajato.com.br`. Em texto corrido escreva sempre "Reservajato": nunca "ReservaJato",
"Reserva Jato", "RESERVAJATO" nem "Reservajato.app".

Wordmark: "Reservajato" em Manrope ExtraBold (800) convertida em curvas. "Reserva" em `ink`
(`#0f172a`) e "jato" no azul da marca (`brand-600`); na versão branca, "Reserva" em branco e
"jato" em `brand-200`. A troca de cor mostra as duas palavras sem quebrar o nome com maiúscula no
meio; em uma cor só o nome continua legível, porque "reserva" é palavra comum. Como as letras viraram
curvas, a logo fica igual em qualquer máquina, com ou sem a fonte instalada.

| Arquivo | Uso |
|---|---|
| `public/brand/logo.svg` | Logo horizontal, fundo claro (branco, `surface`). Padrão do cabeçalho. |
| `public/brand/logo-white.svg` | Logo horizontal para fundo escuro ou azul (rodapé `brand-950`, hero azul). |
| `public/brand/logo-mark.svg` | Só o símbolo, em `brand-600`. Avatar, menu mobile, carregamento. |
| `public/brand/favicon.svg` | Ícone do app: símbolo branco num quadrado arredondado azul. Favicon e ícone de atalho. |
| `public/brand/og-image.svg` | Fonte da imagem de compartilhamento (1200×630). |
| `public/brand/map/pin-*.svg` | Pinos do mapa da busca (`ACTIVE`, `UNCLAIMED` e selecionados). Uso em [`map-view.md`](./map-view.md); a pele do Leaflet está em `src/styles/map.css`. |
| `public/brand/og-image.png` | A mesma imagem em PNG. **Use esta no `openGraph`/`twitter`**, porque WhatsApp, Facebook e X não aceitam SVG. |

Proporção da logo horizontal: 683×107 (≈ 6,4:1).

Regras:
- **Altura mínima** da logo horizontal: 24 px (no cabeçalho use 28 a 32 px). Abaixo disso, use só o símbolo.
- **Área de respiro:** em volta da logo, deixe livre pelo menos a altura do "R" (≈ 70% da altura da logo).
- O símbolo sozinho funciona a partir de 16 px; o `favicon.svg` foi ajustado (gota maior, check mais grosso) para ficar legível em 16 px.
- Fundo claro → `logo.svg`. Fundo `brand-600` ou mais escuro → `logo-white.svg`.
- Não use a logo sobre foto sem uma camada sólida por baixo.

Não fazer:
- não recolorir (nada de gradiente, sombra, contorno ou outra cor no símbolo);
- não endireitar nem girar a gota, não esticar nem achatar;
- não trocar a fonte do wordmark nem reescrevê-lo como texto;
- não mudar a divisão de cor ("Reserva" escuro, "jato" azul) nem pôr o J em maiúscula;
- não colocar o símbolo azul sobre fundo azul (use a versão branca).

Como usar no Next:
```tsx
import Image from "next/image";
<Image src="/brand/logo.svg" alt="Reservajato" width={191} height={30} priority />
```
Favicon: copie o conteúdo de `public/brand/favicon.svg` para `src/app/icon.svg` (convenção do App
Router) e aponte `openGraph.images` para `/brand/og-image.png` (1200×630) no `metadata` do
`layout.tsx`. `themeColor`: `#1a5fe5`.

## 3. Cores

O azul principal é o **`brand-600` = `#1a5fe5`**. Ele aparece na logo, no botão primário, nos
links e no foco. O resto da tela é branco, `surface` e texto `ink`. Regra prática: no máximo
um bloco grande de azul por tela (o hero ou a faixa de chamada final), e o resto do azul em
botões e detalhes.

### Azul da marca (`brand-*`)

| Token | Hex | Uso |
|---|---|---|
| `brand-50` | `#f1f7ff` | Fundo de destaque leve (horário selecionado, faixa de aviso informativo) |
| `brand-100` | `#e1eeff` | Fundo do badge "Confirmada", hover de item de lista |
| `brand-200` | `#c6ddff` | Bordas de destaque, "jato" da logo branca |
| `brand-300` | `#9fc4ff` | Links no rodapé escuro |
| `brand-400` | `#699fff` | Ícones sobre fundo escuro |
| `brand-500` | `#3a7bf9` | Ilustrações; **não** usar para texto branco (3,9:1) |
| **`brand-600`** | **`#1a5fe5`** | **Cor da marca.** Botão primário, links, foco, logo |
| `brand-700` | `#134ec1` | Hover/ativo do botão primário, texto do botão secundário |
| `brand-800` | `#123f99` | Texto sobre `brand-50/100` |
| `brand-900` | `#133476` | Títulos sobre fundo azul claro |
| `brand-950` | `#0b214c` | Rodapé, faixa escura de chamada |

### Neutros

A escala de cinzas é a `slate-*` do Tailwind. Nas telas, use os papéis abaixo:

| Token | Hex | Uso |
|---|---|---|
| `ink` | `#0f172a` | Títulos e texto principal |
| `muted` | `#475569` | Texto secundário (descrições, legendas) |
| `subtle` | `#64748b` | Placeholder e legendas pequenas, **só sobre branco** |
| `line` | `#e2e8f0` | Borda de card e divisórias (decorativa) |
| `line-strong` | `#7c8aa0` | Borda de input, checkbox e select (precisa de 3:1) |
| `surface` | `#f5f8fc` | Fundo da página atrás dos cards, seções alternadas |
| `canvas` | `#ffffff` | Cards, cabeçalho, inputs |

### Acento (`accent-*`, água)

`accent-50…800` (`#ecfeff` → `#155e75`; principal `accent-500` `#06b6d4`, texto `accent-700`
`#0e7490`). Só para detalhes pequenos (um ícone, um realce em ilustração). Nunca em botão nem
em bloco grande: a marca é azul.

### Semânticas

| Papel | Fundo leve | Texto sobre o leve | Sólido (texto branco) |
|---|---|---|---|
| Sucesso | `success-50` `#f0fdf4` / `success-100` `#dcfce7` | `success-800` `#166534` | `success-700` `#15803d` |
| Aviso | `warning-50` `#fffbeb` / `warning-100` `#fef3c7` | `warning-800` `#92400e` | (não usar sólido com texto branco) |
| Erro/perigo | `danger-50` `#fef2f2` / `danger-100` `#fee2e2` | `danger-800` `#991b1b` | `danger-600` `#dc2626` (hover `danger-700` `#b91c1c`) |
| Informação | `info-50` `#f1f7ff` / `info-100` `#e1eeff` | `info-800` `#123f99` | `info-600` `#1a5fe5` |

### Contraste conferido (WCAG 2.x; AA = 4,5:1 texto, 3:1 texto grande e bordas de UI)

| Combinação | Contraste | |
|---|---|---|
| `ink` sobre branco | 17,85:1 | AAA |
| `ink` sobre `surface` | 16,76:1 | AAA |
| `muted` sobre branco / sobre `surface` | 7,58:1 / 7,11:1 | AAA |
| `subtle` sobre branco | 4,76:1 | AA (sobre `surface` cai para 4,47: não usar) |
| Branco sobre `brand-600` (botão primário) | 5,51:1 | AA |
| Branco sobre `brand-700` (hover) | 7,27:1 | AAA |
| `brand-600` sobre branco (link) | 5,51:1 | AA |
| `brand-700` sobre branco (botão secundário) | 7,27:1 | AAA |
| `brand-700` sobre `brand-50` | 6,63:1 | AA |
| `brand-100` sobre `brand-600` (texto de apoio no hero azul) | 4,69:1 | AA |
| Branco sobre `brand-950` (rodapé) | 15,72:1 | AAA |
| `brand-300` sobre `brand-950` (links do rodapé) | 8,84:1 | AAA |
| `brand-800` sobre `brand-100` (badge Confirmada) | 8,14:1 | AAA |
| `warning-800` sobre `warning-100` (badge Aguardando) | 6,37:1 | AA |
| `success-800` sobre `success-100` (badge Carro pronto) | 6,49:1 | AA |
| `slate-600` sobre `slate-100` (badge Cancelada) | 6,92:1 | AA |
| Branco sobre `success-700` | 5,02:1 | AA |
| Branco sobre `danger-600` / `danger-700` | 4,83:1 / 6,47:1 | AA |
| `danger-700` sobre branco (erro de campo) | 6,47:1 | AA |
| `danger-800` sobre `danger-50` (alerta) | 7,60:1 | AAA |
| `accent-700` sobre branco | 5,36:1 | AA |
| `line-strong` sobre branco (borda de input) | 3,50:1 | AA para UI |
| **Evitar:** branco sobre `brand-500` | 3,90:1 | reprova |
| **Evitar:** `slate-400` como texto sobre branco | 2,56:1 | reprova |
| **Evitar:** branco sobre `success-600` | 3,30:1 | reprova |

## 4. Tipografia

**Fonte: Manrope** (Google Fonts, via `next/font/google`). É geométrica e limpa, tem
números bem desenhados (bons para horários e preços) e acentuação completa em português.
Ela já está ligada no `src/app/layout.tsx`. A configuração esperada é esta:

```tsx
import { Manrope } from "next/font/google";
const manrope = Manrope({ variable: "--font-manrope", subsets: ["latin"], display: "swap" });
// <html lang="pt-BR" className={`${manrope.variable} antialiased`}>
```

O `theme.css` define `--font-sans` e `--font-display` apontando para `--font-manrope`, então
`font-sans` (padrão) e `font-display` usam a Manrope sem mais nada.

| Papel | Classe | Peso |
|---|---|---|
| Título do hero | `text-4xl sm:text-display` (56 px no desktop) | 800 (já embutido em `text-display`) |
| Título de seção | `text-3xl sm:text-headline` | 800 |
| Título de card / passo | `text-lg font-bold` | 700 |
| Texto | `text-base` (16 px; nunca menor no celular) | 400–500 |
| Texto de apoio | `text-sm text-muted` | 500 |
| Rótulo / eyebrow | `text-xs font-bold uppercase tracking-wider text-brand-700` | 700 |
| Horários, preços, contadores | `tabular-nums` (já automático em `<time>` e `[data-numeric]`) | 600–700 |

Use no máximo 3 tamanhos de texto por tela, além dos títulos.

## 5. Forma, sombra e espaço

| Token | Valor | Classe | Uso |
|---|---|---|---|
| `--radius-control` | 10 px | `rounded-control` | Botões, inputs, selects, chips de horário |
| `--radius-card` | 16 px | `rounded-card` | Cards, diálogos, painéis |
| `--radius-panel` | 24 px | `rounded-panel` | Mídia do hero, blocos grandes |
| `--shadow-card` | sombra de 1 px | `shadow-card` | Cards em repouso (junto com `border border-line`) |
| `--shadow-raised` | sombra suave | `shadow-raised` | Menus, diálogos, card em hover |
| `--shadow-brand` | brilho azul | `shadow-brand` | Só no botão primário grande do hero |
| `--spacing-section` / `-sm` | 80 / 48 px | `py-section-sm sm:py-section` | Seções do site |
| `--spacing-header` | 64 px | `h-header` | Altura do cabeçalho |
| `--container-site` | 1152 px | `max-w-site` | Largura do conteúdo |
| `--container-reading` | 672 px | `max-w-reading` | Termos, privacidade, textos longos |

## 6. Componentes (receitas)

**Botão primário** (uma ação principal por tela):
`inline-flex h-11 items-center justify-center gap-2 rounded-control bg-brand-600 px-5 font-semibold text-white hover:bg-brand-700 active:bg-brand-800 disabled:bg-slate-300 disabled:text-slate-600`
(hero: `h-12 px-6 text-base shadow-brand`)

**Botão secundário:**
`h-11 rounded-control border border-line-strong bg-white px-5 font-semibold text-brand-700 hover:bg-brand-50`

**Botão de texto / link:** `font-semibold text-brand-600 underline-offset-4 hover:underline`

**Botão de perigo** (cancelar reserva): `rounded-control bg-danger-600 text-white hover:bg-danger-700`

**Card:** `rounded-card border border-line bg-white p-5 shadow-card sm:p-6`
(clicável: `hover:border-brand-200 hover:shadow-raised transition`)

**Input:** `h-11 w-full rounded-control border border-line-strong bg-white px-3.5 text-base text-ink placeholder:text-subtle focus:border-brand-600 focus:ring-4 focus:ring-brand-100 focus:outline-none`
Erro: `border-danger-700` + mensagem `text-sm font-medium text-danger-700` abaixo do campo.
Rótulo: `text-sm font-semibold text-ink`, sempre visível (não use só placeholder).

**Chip de horário** (passo 3 da reserva): `h-11 rounded-control border border-line-strong bg-white font-semibold tabular-nums text-ink hover:border-brand-600`; selecionado:
`border-brand-600 bg-brand-600 text-white`.

**Badge de status da reserva** (`rounded-full px-2.5 py-0.5 text-xs font-bold`):

| Status | Texto na tela | Classes |
|---|---|---|
| `PENDING` | Aguardando | `bg-warning-100 text-warning-800` |
| `CONFIRMED` | Confirmada | `bg-brand-100 text-brand-800` |
| `READY` | Carro pronto | `bg-success-100 text-success-800` |
| `CANCELLED` | Cancelada | `bg-slate-100 text-slate-600` |

O status nunca depende só da cor: o texto do badge sempre aparece.

**Alerta:** `rounded-card border border-<papel>-200 bg-<papel>-50 p-4 text-<papel>-800`, com ícone.

## 7. Voz

Português simples, direto e confiante, com frases curtas e verbos de ação ("Reservar horário",
"Ver agenda", "Marcar carro pronto").
- Fale com "você". Nada de "prezado cliente".
- Sem exagero ("revolucionário", "o melhor do Brasil") e sem excesso de exclamações.
- **Nunca invente prova social:** nada de depoimentos, números de clientes, notas ou selos que
  não existam.
- Erros dizem o que aconteceu e o que fazer: "Esse horário acabou de ser reservado. Escolha outro."

## 8. O que não fazer

- Gradiente arco-íris, gradiente na logo, sombra pesada, brilho, vidro fosco.
- Mais de um azul "principal": botões e links são sempre `brand-600`.
- Texto branco sobre `brand-500` ou mais claro.
- Texto cinza claro (`slate-400`) para informação.
- Cards dentro de cards dentro de cards. Prefira espaço e divisórias.
- Ícones de clip-art, fotos de banco com gente sorrindo para a câmera, emoji na interface.
- Fontes diferentes da Manrope.
