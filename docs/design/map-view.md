# Direção visual: mapa na busca com distância (US19)

Dona: **design** (Diana). Base: [`brand.md`](./brand.md), [`search-filter.md`](./search-filter.md) e
[`src/styles/theme.css`](../../src/styles/theme.css). Critérios de aceite: `docs/user-stories.md`, US19.
Implementação: **frontend**, com Leaflet + OpenStreetMap (e `leaflet.markercluster` para o agrupamento).

Arquivos entregues pelo design:

| Arquivo | Para quê |
|---|---|
| `public/brand/map/pin-active.svg` | Pino `ACTIVE` (32×40, `brand-600`, check branco) |
| `public/brand/map/pin-selected.svg` | Pino `ACTIVE` selecionado (40×50, `brand-800`, check branco) |
| `public/brand/map/pin-unclaimed.svg` | Pino `UNCLAIMED` (28×35, `subtle` `#64748b`, ponto branco) |
| `public/brand/map/pin-unclaimed-selected.svg` | Pino `UNCLAIMED` selecionado (36×45, `slate-700`, ponto branco) |
| `src/styles/map.css` | Pele do Leaflet: pinos, "você está aqui", grupos, zoom 44 px, atribuição e popup |

**Tokens:** nenhum token novo. O `map.css` só lê os tokens do `theme.css` (com hex de reserva,
porque o Tailwind v4 só emite as variáveis que alguma classe usa). A única cor fora dos tokens é
`#f2efe9`, o fundo de terra do OpenStreetMap, usada enquanto as tiles carregam (para não piscar).

---

## 1. Princípios

1. **A lista manda, o mapa complementa.** Nada aparece só no mapa: nome, distância, preço e
   selo estão também no card da lista.
2. **Lazy de verdade:** `leaflet`, `leaflet/dist/leaflet.css`, `leaflet.markercluster` e
   `@/styles/map.css` só são importados dentro do componente do mapa, carregado com
   `next/dynamic(..., { ssr: false })` na primeira vez que a aba Mapa abre.
3. **Cor nunca sozinha:** o pino `ACTIVE` tem um check (aceita reserva); o `UNCLAIMED` tem um ponto
   (não aceita). Selecionado = maior e mais escuro. O cartão sempre diz o status em texto.
4. **Alvo de toque ≥ 44 px** em pinos, grupos, botões do cartão, zoom e alternador.
5. **Sem enfeite:** nada de vidro fosco, gradiente, pino animado pulando ou sombra pesada.
   Os pinos têm só um `drop-shadow` de 1,5 px.

---

## 2. Alternador "Lista | Mapa"

### Componente

Grupo de dois botões com `aria-pressed` (não use `role="tab"`, porque não há `tabpanel` fixo):

```tsx
<div role="group" aria-label="Ver resultados em" className="inline-flex overflow-hidden rounded-control border border-line-strong bg-white">
  <button type="button" aria-pressed={view === "list"} className={segment(view === "list")}>
    <ListIcon className="size-4" aria-hidden="true" /> Lista
  </button>
  <button type="button" aria-pressed={view === "map"} className={`${segment(view === "map")} border-l border-line-strong`}>
    <MapIcon className="size-4" aria-hidden="true" /> Mapa
  </button>
</div>
```

| Estado | Classes do segmento |
|---|---|
| Base (sempre) | `inline-flex min-h-11 min-w-[4.75rem] items-center justify-center gap-1.5 px-4 text-sm transition focus-visible:relative focus-visible:z-10` |
| Não pressionado | `bg-white font-semibold text-muted hover:bg-surface hover:text-ink` |
| Pressionado (`aria-pressed="true"`) | `bg-ink font-bold text-white` |
| Foco | anel global do `theme.css` (`outline 3px brand-600`); o `z-10` evita que a borda do vizinho corte o anel |

Por que `bg-ink` e não `bg-brand-600`: a regra da busca (`search-filter.md` §1) mantém "Buscar" como
o único botão azul sólido. O `ink` deixa o estado bem claro (branco sobre `ink` 17,85:1) sem
competir com a ação principal. Ícones: lista (3 linhas) e mapa dobrado, traço 1,75, 16 px.

### Posição

- **Lista (padrão), todas as larguras:** no cabeçalho dos resultados, na mesma linha do título
  "N lava-jatos ..." à direita (`flex flex-wrap items-center justify-between gap-3`). No celular,
  cai para a linha de baixo do contador, com largura natural (não precisa ocupar a linha toda).
  "Limpar filtros" fica à esquerda do alternador.
- **Mapa no celular (< 640 px):** no mesmo lugar da lista (decisão do MVP, §3); a página rola para deixá-lo visível.
- **Mapa no desktop (≥ 640 px):** no mesmo lugar da lista (cabeçalho dos resultados); a barra de
  busca do hero continua onde está.

### URL

Mapa = `?view=map` (com `router.replace`, sem recarregar, preservando `q`, `city`, `lat`, `lng` e
os demais filtros). Lista = sem o parâmetro. Acesso direto a `/?view=map` abre o mapa. Ao trocar,
o foco fica no botão pressionado e um `aria-live="polite"` anuncia "Mostrando mapa" / "Mostrando lista".

---

## 3. Layout

### Celular (360 px) — decisão do MVP: mapa no fluxo da página

> **Decisão (revisão de 02/12/2026, tarefa #30):** a camada em tela cheia (`fixed inset-0`) e a
> barra fixa própria ficam para depois. No MVP o mapa fica **no fluxo da página**, abaixo do
> cabeçalho dos resultados (título, contador, alternador e "Limpar filtros"), e a busca do hero
> continua acima. Aceito com três condições, que valem como critério de revisão:
> 1. ao trocar para Mapa, a página rola até o cabeçalho dos resultados, de modo que **alternador,
>    mapa e atribuição "© OpenStreetMap" fiquem na primeira tela** (nada de mapa abaixo da dobra);
> 2. com o cartão aberto, **alternador, mapa, atribuição e cartão inteiro cabem na tela** (o mapa
>    encolhe para dar lugar ao cartão);
> 3. alvos de toque de 44 px (alternador, pinos, grupos, ×, botões do cartão).

```
┌──────────────────────────────────────┐  cabeçalho do site (sticky, 64 px)
├──────────────────────────────────────┤
│ Lava-jatos perto de você             │  cabeçalho dos resultados
│ 24 lava-jatos encontrados            │
│ [Lista|▓Mapa▓]  Limpar filtros       │  alternador sempre visível
│ ┌──────────────────────────────────┐ │
│ │      ✓          ●     (12)       │ │  mapa: h-[calc(100dvh-14rem)] min-h-[380px]
│ │   (48)    ✓▼                     │ │  com cartão: h-[calc(100dvh-25rem)] min-h-[15rem]
│ │              Leaflet | © OSM     │ │  atribuição sempre visível
│ ├──────────────────────────────────┤ │
│ │ Lava-jato do João             ✕  │ │  cartão no fluxo, colado embaixo do mapa (§5)
│ │ 2,3 km de você · Savassi         │ │
│ │ [     Ver horários livres     ]  │ │
│ └──────────────────────────────────┘ │
└──────────────────────────────────────┘
```

- Ao trocar para Mapa (e ao abrir o cartão), role até o cabeçalho dos resultados com
  `scrollIntoView({ block: "start" })`; o `scroll-padding-top: 5rem` do `globals.css` já desconta o
  cabeçalho sticky (não some `scroll-mt-*`: os dois juntos cortavam o botão do cartão); com
  `prefers-reduced-motion`, sem `smooth`.
- Mapa: `rj-map relative h-[calc(100dvh-14rem)] min-h-[380px]`; com cartão aberto, abaixo de 768 px (`md`, o mesmo ponto em que o cartão vira caixa sobre o mapa),
  `h-[calc(100dvh-25rem)] min-h-[15rem]`, e depois `map.invalidateSize()` + `panInside` do pino.
  A conta: 64 (cabeçalho do site) + ~136 (título, contador, alternador, `mt-6`) + mapa + ~180 (cartão) ≤ 100dvh.
- Conferido na revisão da #30 (02/12/2026): 360×780 e 700×800 com alternador, mapa, © OSM e cartão
  inteiro na tela; Esc devolve o foco ao pino.
- Sem controles de zoom no celular (`zoomControl: false` abaixo de 640 px): pinçar e tocar duas vezes bastam.
- `dvh`, não `vh`, para a barra do navegador não cortar o cartão.
- A busca é a do hero (mesmo estado, busca dinâmica da US17); não há barra duplicada no modo mapa.

Versão futura (fora do MVP): camada em tela cheia com barra fixa (busca + "Perto de mim" + cidade +
alternador), mapa `flex-1` e cartão no fluxo da coluna.

### Desktop (≥ 640 px)

O mapa substitui a grade de cards dentro da seção de resultados (`bg-surface`), com a busca do
hero intacta acima:

`rj-map mt-6 h-[clamp(28rem,calc(100dvh-10rem),48rem)] overflow-hidden rounded-card border border-line shadow-card`

- Controles de zoom no canto superior direito (44 px, já estilizados no `map.css`).
- **Não prender a rolagem da página:** `scrollWheelZoom: false` até o mapa receber clique ou foco;
  volta a `false` no `mouseout`/`blur`. Arrastar e os botões de zoom funcionam sempre.
- Divisão lista à esquerda + mapa à direita (como o Google Maps) fica para depois; não faz parte da US19.

---

## 4. Pinos

Use `L.divIcon` com `className: "rj-pin"` e um `<img>` dos SVGs de `public/brand/map/`
(os arquivos são minúsculos, ~0,4 KB, e ficam em cache):

```ts
const pinIcon = (variant: "active" | "selected" | "unclaimed" | "unclaimed-selected") =>
  L.divIcon({
    className: `rj-pin${variant.endsWith("selected") ? " rj-pin--selected" : ""}`,
    html: `<img src="/brand/map/pin-${variant}.svg" alt="" />`,
    iconSize: [44, 44],   // touch target
    iconAnchor: [22, 44], // pin tip
  });
```

| Pino | Arquivo | Desenho | Tamanho visual |
|---|---|---|---|
| `ACTIVE` | `pin-active.svg` | gota de mapa `brand-600` com borda branca 2 px e check branco | 32×40 |
| `ACTIVE` selecionado | `pin-selected.svg` | igual, em `brand-800` | 40×50 |
| `UNCLAIMED` | `pin-unclaimed.svg` | gota `subtle` (`#64748b`) com borda branca e ponto branco | 28×35 |
| `UNCLAIMED` selecionado | `pin-unclaimed-selected.svg` | igual, em `slate-700` (`#334155`) | 36×45 |

- `CLAIM_PENDING` usa o pino do status anterior ao pedido (US18.5); `REMOVED` nunca entra.
- A caixa de toque é sempre 44×44 com a ponta do pino no ponto do mapa. O selecionado é maior
  que a caixa (estoura para cima) e recebe `zIndexOffset: 1000` para ficar na frente.
- **Acessibilidade:** `L.marker(latLng, { icon, keyboard: true, title: name, alt: name })` e, no
  `add`, `marker.getElement()?.setAttribute("aria-label", \`${name}, ${statusText}\`)` onde
  `statusText` é "aceita reservas online" ou "ainda não aceita reservas online". `Enter`/`Espaço`
  abre o cartão.
- **Contraste sobre as tiles OSM:** `brand-600` sobre o fundo `#f2efe9` 4,80:1, `subtle` 4,15:1,
  selecionados acima de 8:1 (WCAG 1.4.11 pede 3:1). Sobre água/parque a borda branca garante o contorno.

### Ponto azul "Você está aqui"

Só quando "Perto de mim" está ativo e a posição foi obtida.

```ts
L.marker([lat, lng], {
  icon: L.divIcon({ className: "rj-me", html: '<span class="sr-only">Você está aqui</span>', iconSize: [44, 44] }),
  interactive: false, keyboard: false, zIndexOffset: -100,
});
```

Ponto de 18 px `brand-600` com borda branca 3 px e halo `brand-600` a 16% (36 px). É redondo
(os pinos são gotas), então não se confunde com lava-jato. **Sem pulsar.** O elemento recebe
`role="img"` e `aria-label="Você está aqui"`. Não desenhe o círculo de precisão do GPS.
A coordenada fica só no navegador (nada de log nem gravação; US19.8).

---

## 5. Cartão do pino

Mesmo conteúdo no celular e no desktop; só muda o recipiente. Use um único componente React
`MapPinCard` e renderize-o no bottom sheet (< 640 px) ou dentro do popup do Leaflet (≥ 640 px).

### Conteúdo

**`ACTIVE`**

| Elemento | Classes | Texto |
|---|---|---|
| Nome (`h3`, `id` para o `aria-labelledby`) | `pr-12 text-lg font-bold text-ink line-clamp-2` | "Lava-jato do João" |
| Linha de local | `mt-1 text-sm text-muted` | **distância** + " · " + bairro (ou cidade) |
| Distância (só se houver `distanceKm`) | `font-semibold text-ink tabular-nums` | "2,3 km de você"; abaixo de 1 km, "850 m de você" |
| Preço (omitir se não houver) | `mt-1 text-sm text-muted`, valor em `font-bold text-ink tabular-nums` | "A partir de **R$ 40**" (sem ",00") |
| Botão | primário, `h-12 w-full mt-4` (`buttonClass("primary", "lg")` sem `shadow-brand`) | "Ver horários livres" → `/l/<slug>` |

**`UNCLAIMED`**

| Elemento | Classes | Texto |
|---|---|---|
| Nome | igual ao `ACTIVE` | |
| Linha de local | igual (distância só se houver) | |
| Selo | `mt-2 inline-block rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-slate-800` (13,35:1) | "Ainda não aceita reservas online" |
| Botão | secundário, `h-12 w-full mt-4` | "Ver perfil" → `/l/<slug>` |

Nunca mostrar preço, "Ver horários livres" nem contato no `UNCLAIMED`.

O "Ver horários livres" é sólido aqui, embora o card da lista use o secundário: o cartão é uma
camada temporária com uma ação só, e no celular o "Buscar" nem está na tela. É a única exceção
à regra de um botão sólido.

**Fechar:** botão `absolute right-1.5 top-1.5 inline-flex size-11 items-center justify-center
rounded-control text-muted hover:bg-surface hover:text-ink`, ícone × 20 px, `aria-label="Fechar"`.

### Celular: bottom sheet

- Fica **no fluxo**, abaixo do mapa, dentro da coluna flex (não sobreposto): assim a atribuição e
  os pinos do canto não ficam escondidos. Depois de abrir/fechar chame `map.invalidateSize()` e
  `map.panInside(pinLatLng, { padding: [24, 24] })`.
- Classes: `relative shrink-0 rounded-t-card border-t border-line bg-white px-4 pt-4 pb-[calc(1rem+env(safe-area-inset-bottom))] shadow-[0_-8px_24px_-12px_rgb(15_23_42/0.18)]`.
- Sem alça de arrastar (não é arrastável; a alça prometeria um gesto que não existe).
- Entrada: `translate-y` de 100% para 0 em 180 ms; sem animação com `prefers-reduced-motion`.

### Desktop: cartão sobre o mapa

> **Decisão (tarefa #30):** no lugar do `L.popup` vale uma caixa React posicionada sobre o mapa,
> no canto inferior esquerdo, acima da atribuição (que fica no canto inferior direito):
> `absolute bottom-9 left-3 z-[1000] w-80 rounded-card border border-line bg-white shadow-raised`,
> conteúdo `p-4` com o mesmo `MapPinCard`. Não cobre pinos de forma fixa: ao abrir, `panInside`
> do pino com padding que considere a caixa (ou `autoPan` equivalente).

### Comportamento (os dois)

- Tocar no pino: abre o cartão e troca o ícone para o selecionado. Tocar em outro pino troca o cartão.
- Fecha ao tocar no mapa fora do pino (`map.on("click")`), no × ou com `Esc`; o pino volta ao ícone normal
  e o foco volta para ele.
- `role="dialog" aria-modal="false" aria-labelledby=<id do h3>`; ao abrir, foco no `h3`
  (`tabIndex={-1}`) ou no ×. Não prende o foco: é um cartão, não um modal.
- Tudo funciona no toque; nada depende de hover.

---

### Quais resultados viram pinos

> **Decisão (tarefa #30):** o mapa mostra os mesmos resultados da página atual da lista (a API
> pagina por 24). É coerente com o princípio "a lista manda": os pinos seguem a lista. Quando a
> lista ganhar "Carregar mais", os novos resultados também entram no mapa. Mapa com todos os
> resultados da busca (por área visível) fica para depois.

---

## 6. Agrupamento (muitos pinos)

`leaflet.markercluster` (lazy junto com o Leaflet), com:

```ts
L.markerClusterGroup({
  maxClusterRadius: 48,
  disableClusteringAtZoom: 16,
  showCoverageOnHover: false,
  spiderfyOnMaxZoom: true,
  chunkedLoading: true,
  iconCreateFunction: (cluster) => {
    const count = cluster.getChildCount();
    const size = count < 10 ? "sm" : count < 100 ? "md" : "lg";
    const hasActive = cluster.getAllChildMarkers().some((m) => m.options.status === "ACTIVE");
    return L.divIcon({
      className: `rj-cluster rj-cluster--${size}${hasActive ? "" : " rj-cluster--unclaimed"}`,
      html: `<span aria-hidden="true">${count.toLocaleString("pt-BR")}</span>`,
      iconSize: size === "sm" ? [44, 44] : size === "md" ? [52, 52] : [60, 60],
    });
  },
});
```

- **Visual:** círculo branco com borda de 3 px e número em `font-extrabold tabular-nums`.
  Tem algum `ACTIVE` dentro: borda `brand-600`, número `brand-800` (9,56:1). Só `UNCLAIMED`: borda
  `subtle`, número `ink`. Tamanhos 44 / 52 / 60 px (menos de 10, menos de 100, 100 ou mais).
  É branco e redondo de propósito: não se confunde com pino nem com o ponto azul.
- **Toque:** aproxima até separar os pinos (`zoomToBounds`); no zoom máximo abre em leque (spiderfy).
- **Acessível:** `aria-label="12 lava-jatos nesta área. Toque para aproximar."` no elemento do grupo.
- Se o pino selecionado for agrupado ao afastar o zoom, o cartão continua aberto; ao tocar em
  "Ver horários livres" o fluxo segue normal. Ao reabrir um pino dentro de grupo, use
  `clusterGroup.zoomToShowLayer(marker, open)`.
- **Enquadramento inicial:** `fitBounds` de todos os pinos com `padding: [48, 48]` e `maxZoom: 15`;
  um pino só: `setView(pino, 15)`. Use os pontos, não os grupos, para o enquadramento.

---

## 7. Estados

Todos os avisos ficam dentro da caixa do mapa, acima dos painéis do Leaflet (`absolute z-[1000]`).
Textos sempre em português simples.

### Carregando (primeira abertura: biblioteca + tiles)

Caixa do mapa com `bg-surface` e, no centro, `role="status"`:
spinner de 16 px (`border-2 border-brand-200 border-t-brand-700`, o mesmo da lista) +
"Carregando mapa..." em `text-sm text-muted`. Nada de esqueleto de mapa falso.
Ao mudar a busca com o mapa aberto, **não** apague o mapa: os pinos antigos ficam até chegar a
resposta e o contador do cabeçalho mostra o "Buscando..." que já existe.

### Falha (biblioteca ou tiles)

Mostrar quando o `import()` falhar, ou quando houver `tileerror` sem nenhum `tileload` em ~8 s.
Cartão central sobre `bg-surface`:

`max-w-xs rounded-card border border-line bg-white p-5 text-center shadow-card`

- Título `font-bold text-ink`: "Não foi possível carregar o mapa."
- Texto `mt-1.5 text-sm text-muted`: "Confira sua conexão ou use a lista."
- Botão secundário `h-11 w-full mt-4`: "Tentar de novo" (refaz o `import()` ou chama
  `tileLayer.redraw()`).
- Link-botão `min-h-11 font-semibold text-brand-700 underline`: "Ver lista" (mesmo efeito do alternador).
- Se o mapa já estava montado, a atribuição continua no canto. A barra, o alternador e a lista
  seguem funcionando.

### Nenhum resultado

O mapa continua (com tiles, no último enquadramento ou no centro da cidade) e mostra o cartão
central, no mesmo estilo da falha:
- Título: "Nenhum lava-jato encontrado"
- Texto: "Tente outro bairro, serviço ou cidade."
- Se houver filtros: botão secundário "Limpar filtros".

### Alguns resultados sem coordenadas

Aviso no topo do mapa: `absolute inset-x-3 top-3 z-[1000] flex items-center gap-2 rounded-control
border border-line bg-white py-1 pl-3 pr-1 text-sm text-ink shadow-card`, `role="status"`.

- Ícone "i" 16 px `text-brand-700` (`aria-hidden`).
- Texto `flex-1`: "Alguns lava-jatos ainda não estão no mapa."
- Ação à direita: `inline-flex min-h-11 items-center px-2 font-semibold text-brand-700 underline
  underline-offset-4 whitespace-nowrap`: "Ver lista" ou, com contagem, "1.800 só na lista"
  (`toLocaleString("pt-BR")`).
- Some quando todos os resultados atuais têm coordenadas. Não tem botão de fechar (é curto e
  explica por que o número do mapa é menor que o da lista). No desktop, limite a `max-w-md`.

### Nenhum resultado tem coordenadas

Sem pinos e sem o aviso do topo: cartão central (estilo da falha) com
"Estes lava-jatos ainda não estão no mapa." / "1.800 resultados estão só na lista." e o
botão secundário "Ver lista".

### Localização

Negada ou com erro: a mensagem da US17.5 (`search-filter.md` §5) aparece na barra (no celular,
logo abaixo da linha 2, mesmas classes de alerta) e o mapa segue sem o ponto azul.

---

## 8. Atribuição "© OpenStreetMap"

- Controle de atribuição do Leaflet no canto inferior direito, **sempre ligado**:
  `L.tileLayer(url, { attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' })`
  e `map.attributionControl.setPrefix('<a href="https://leafletjs.com">Leaflet</a>')`
  (tira a bandeira padrão do prefixo).
- O `map.css` deixa em 12 px, `muted` sobre branco sólido (7,58:1) e o link em `brand-700`
  sublinhado (7,27:1). Nada de opacidade.
- Nenhum aviso ou cartão pode cobri-la: o bottom sheet fica fora do mapa (§5), o aviso fica no
  topo e o cartão de estado é centralizado.
- Tiles: `https://tile.openstreetmap.org/{z}/{x}/{y}.png`, `maxZoom: 19`, sem pré-carregar áreas
  (sem `keepBuffer` alto, sem prefetch) e com o `Referer` padrão do navegador.

---

## 9. Checklist da frontend

- [ ] `/` na Lista não baixa Leaflet, `map.css` nem tiles (conferir na aba Rede).
- [ ] Alternador com `aria-pressed`, `min-h-11`, pressionado em `bg-ink text-white`, `?view=map` na URL.
- [ ] Celular 360 px (decisão do MVP, §3): ao abrir o Mapa e o cartão, alternador, mapa, "© OpenStreetMap" e cartão inteiro na primeira tela.
- [ ] Pinos 44×44 de toque, `ACTIVE` com check, `UNCLAIMED` com ponto, selecionado maior e na frente.
- [ ] Cartão: no fluxo abaixo do mapa (celular) e caixa de 320 px sobre o mapa (desktop); fecha com toque fora, × e `Esc`, e o foco volta ao pino.
- [ ] `UNCLAIMED` sem preço, sem "Ver horários livres", com o selo e "Ver perfil".
- [ ] Distância "2,3 km de você" / "850 m de você", só com `distanceKm`.
- [ ] Ponto azul só com "Perto de mim" ativo; redondo, sem pulsar, `aria-label="Você está aqui"`.
- [ ] Estados: carregando, falha com "Tentar de novo", nenhum resultado, aviso de sem coordenadas.
- [ ] "© OpenStreetMap" visível em todos os estados com mapa montado, inclusive com o cartão aberto.
- [ ] Grupos brancos com número, 44/52/60 px, aproximam ao toque.
- [ ] Desktop: roda do mouse não dá zoom até clicar no mapa (a página rola normalmente).

Quando estiver pronto, poste screenshots no #geral (360 px com cartão `ACTIVE` aberto, 360 px
`UNCLAIMED`, 1366 px com popup, estado de falha e aviso de sem coordenadas) para eu revisar.
