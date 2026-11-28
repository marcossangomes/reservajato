# Direção visual — Busca dinâmica, "Perto de mim" e distância (US17)

Dona: **design** (Diana). Base: [`docs/design/brand.md`](./brand.md) e [`src/styles/theme.css`](../../src/styles/theme.css).
Escopo: barra de busca dinâmica no hero da home (`/`), dropdown de sugestões, seletor e chips de cidade, botão `"Perto de mim"`, badge de distância no card do lava-jato e link `"Ver no mapa"`.

---

## 1. Princípios e restrições

1. **Um único botão primário sólido na tela:** `"Buscar"` (`bg-brand-600 text-white shadow-brand`) é a única ação primária sólida em `/`. Botões secundários (`"Perto de mim"`), chips ativos de cidade e links nos cards nunca usam fundo sólido `brand-600`.
2. **Contraste WCAG AA em todos os estados:** usar apenas pares validados em `brand.md` (`ink` sobre branco/`surface`, `muted` sobre branco/`surface`, `subtle` apenas sobre branco, `brand-700` sobre branco/`brand-50`, `brand-800` sobre `brand-50`/`brand-100`, `danger-700` sobre branco).
3. **Alvos de toque ≥ 44 px no mobile (360 px):** todo controle clicável (input, select, `"Buscar"`, `"Perto de mim"`, chips de cidade, opções do dropdown, link do card e `"Ver no mapa"`) tem altura mínima `min-h-11` (`44px`).
4. **Sem enfeites proibidos:** nada de vidro fosco (`backdrop-blur`), gradientes, sombras pesadas ou `slate-400` para texto informativo.
5. **Zero prova social inventada:** não exibir notas, estrelas, contadores de clientes ou selos que não existam na base.

---

## 2. Barra de busca no hero (`/`)

### Estrutura e layout

O formulário fica dentro do hero branco (`bg-white border-b border-line`), em um container `max-w-3xl`:

- **Mobile (`360px` – `< 640px`):** empilhado em coluna (`flex flex-col gap-3`), largura total (`w-full`).
  1. Campo de busca dinâmica (input com ícone de lupa à esquerda e botão de limpar `×` quando houver texto).
  2. Linha de apoio abaixo do input: `<select>` de cidade (`flex-1`) + botão `"Perto de mim"` (`shrink-0`) lado a lado, ou empilhados se o texto da cidade for longo; garantir que ambos tenham `min-h-11` (`44px`).
  3. Botão primário `"Buscar"` em largura total (`h-12 w-full`).
- **Desktop (`>= 640px`):**
  - **Linha principal (`flex items-stretch gap-2.5`):**
    - `<select>` de cidade (`h-12 sm:w-52 shrink-0`)
    - Wrapper `relative flex-1` contendo o `<input type="search">` (`h-12 w-full`) e o dropdown de sugestões ancorado abaixo dele
    - Botão `"Perto de mim"` (`h-12 shrink-0`)
    - Botão primário `"Buscar"` (`h-12 shrink-0`, único com `bg-brand-600 text-white shadow-brand`)

### Classes do input e select

- **Select de cidade:**
  `h-12 rounded-control border border-line-strong bg-white px-3.5 text-base text-ink focus:border-brand-600 focus:outline-none focus:ring-4 focus:ring-brand-100`
- **Input de busca:**
  - Ícone de lupa (`18px`, `text-subtle`, `pointer-events-none`) à esquerda (`pl-10`).
  - Se houver texto digitado, botão discreto `"Limpar busca"` à direita (`min-h-11 min-w-11` ou área clicável centralizada de `44×44px`, `text-muted hover:text-ink`).
  - Input: `h-12 w-full rounded-control border border-line-strong bg-white pl-10 pr-11 text-base text-ink placeholder:text-subtle focus:border-brand-600 focus:outline-none focus:ring-4 focus:ring-brand-100`
  - Placeholder sugerido: `"Nome do lava-jato, bairro, endereço ou serviço"`
  - Rótulo `<label className="sr-only">` sempre presente.

---

## 3. Dropdown de sugestões (busca dinâmica)

Exibido quando o campo está focado e há termo digitado (a partir de 2 caracteres, com debounce de ~250 ms) ou resultados carregados da API `GET /api/public/car-washes`.

### Container do painel

```text
absolute left-0 right-0 top-full z-30 mt-2 overflow-hidden
rounded-card border border-line bg-white shadow-raised
```

- Altura máxima: `max-h-80 overflow-y-auto` para não cobrir toda a tela no mobile 360 px.
- Semântica ARIA: `role="listbox"` no container, `role="option"` e `aria-selected` nos itens, navegação por setas (`ArrowDown`/`ArrowUp`), `Enter` para abrir/selecionar e `Escape` para fechar.

### Anatomia de cada item (`min-h-11`, `px-4 py-3`)

Cada sugestão é um bloco limpo dividido por `divide-y divide-line`:

- **Linha 1 (flex justify-between items-baseline gap-3):**
  - Nome do lava-jato: `text-sm font-bold text-ink truncate` (ou `text-base font-bold text-ink` para leitura confortável no mobile)
  - Direita (opcional): distância quando geolocalização ativa (`text-xs font-semibold tabular-nums text-brand-700`, ex.: `a 1,4 km`) ou preço mínimo (`text-xs font-semibold tabular-nums text-muted`, ex.: `A partir de R$ 50`)
- **Linha 2:**
  - Endereço curto / bairro / cidade: `mt-0.5 text-sm text-muted truncate` (ex.: `Av. Paulista, 1000 · Bela Vista, São Paulo/SP`)
- **Estados do item:**
  - Repouso: `bg-white`
  - Hover ou foco por teclado (`aria-selected="true"`): `bg-brand-50` com nome em `text-brand-800`
- **Rodapé opcional do dropdown (se houver mais resultados):**
  - Link/botão `"Ver todos os resultados para \"<termo>\""` (`min-h-11 w-full px-4 py-2.5 text-left text-sm font-semibold text-brand-700 hover:bg-brand-50 border-t border-line`).

### Estados do dropdown

- **Carregando:** linha única `px-4 py-3.5 text-sm text-muted` com spinner pequeno (`16px`) e texto `"Buscando lava-jatos..."`.
- **Sem resultados:** `px-4 py-4 text-sm text-muted` com texto `"Nenhum lava-jato encontrado para \"<termo>\"."` (sem sugestão inventada).
- **Erro de rede:** `px-4 py-3.5 text-sm font-medium text-danger-700` com `"Não foi possível carregar as sugestões. Tente buscar pelo botão."`.

---

## 4. Seletor e chips de cidade

Os chips ficam logo abaixo do formulário (`mt-4 flex flex-wrap gap-2`) dentro de `<nav aria-label="Cidades disponíveis">`:

- **Alvo de toque:** `min-h-11` (`44px`) em todos os viewports, `inline-flex items-center rounded-control border px-3.5 py-2 text-sm font-semibold transition`.
- **Chip em repouso:** `border-line-strong bg-white text-ink hover:border-brand-600 hover:bg-brand-50`
- **Chip selecionado (`aria-current="page"`):**
  `border-brand-600 bg-brand-50 text-brand-800`
  *(Importante: usar `bg-brand-50 text-brand-800` em vez de `bg-brand-600 text-white` para manter `"Buscar"` como o único botão primário sólido da tela.)*

---

## 5. Botão secundário `"Perto de mim"`

Permite ordenar os lava-jatos pela distância real (Haversine via `lat`/`lng` na API) usando a geolocalização do navegador.

### Aparência e estados

- **Ícone:** pin de localização (`18px`, traço `1.75`, `stroke="currentColor"`, sem preenchimento pesado).
- **Estado padrão:**
  - Classes: `inline-flex h-12 min-h-11 items-center justify-center gap-2 rounded-control border border-line-strong bg-white px-4 text-base font-semibold text-brand-700 transition hover:bg-brand-50 focus:outline-none focus:ring-4 focus:ring-brand-100`
  - Texto: `"Perto de mim"`
- **Estado carregando (`aria-busy="true"`, `disabled`):**
  - Substituir o pin por spinner pequeno (`16px`, `text-brand-700`).
  - Texto: `"Localizando..."` (ou `"Buscando..."`), `disabled:cursor-wait disabled:opacity-80`.
- **Estado ativo (localização obtida):**
  - Classes: `border-brand-600 bg-brand-50 text-brand-800 hover:bg-brand-100`
  - Texto: `"Perto de você"` com botão/ação clara para desativar (ex.: `×` ou clicar novamente para limpar `lat`/`lng`, com `aria-pressed="true"` e `aria-label="Remover filtro de localização"`).
- **Estado de erro (permissão negada, indisponível ou timeout):**
  - O botão volta ao estado padrão (não fica preso em vermelho).
  - Abaixo do formulário, exibir alerta inline discreto (`role="status"` ou `role="alert"`):
    `mt-3 flex items-start gap-2 rounded-control border border-danger-200 bg-danger-50 px-3.5 py-2.5 text-sm font-medium text-danger-800`
  - Copy por motivo:
    - Permissão negada: `"Localização bloqueada no navegador. Escolha uma cidade ou digite seu bairro."`
    - Indisponível / timeout: `"Não foi possível obter sua localização agora. Tente novamente ou filtre por cidade."`

---

## 6. Card do lava-jato: badge de distância e link `"Ver no mapa"`

### Hierarquia do card (`rounded-card border border-line bg-white p-5 shadow-card sm:p-6`)

> **Regra de HTML e acessibilidade:** como o card terá o link interno do lava-jato (`/l/<slug>`) **e** o link externo `"Ver no mapa"`, **não envolva o card inteiro em um `<Link>`**. Use `<article>` como container do card para evitar `<a>` aninhado dentro de `<a>`.

1. **Cabeçalho do card (`flex items-start justify-between gap-3`):**
   - Título `<h3>` (`min-w-0 break-words text-xl font-bold text-ink`) com `<Link href="/l/<slug>" className="hover:text-brand-700 hover:underline underline-offset-4">`
   - Badge de preço mínimo à direita (`shrink-0 rounded-full bg-brand-50 px-3 py-1 text-xs font-bold tabular-nums text-brand-800`): ex. `"A partir de R$ 50"`
2. **Linha de localização + badge de distância (`mt-1.5 flex flex-wrap items-center gap-2`):**
   - Endereço / cidade: `text-sm text-muted` (ex.: `Av. Paulista, 1000 · São Paulo/SP`)
   - **Badge de distância** (renderizado apenas quando `distanceKm` vier preenchido da API):
     `inline-flex items-center gap-1 rounded-full border border-line bg-surface px-2.5 py-0.5 text-xs font-semibold tabular-nums text-ink`
     - Formatação em pt-BR (`tabular-nums`):
       - `< 1 km`: `"a 850 m"` (arredondado para dezenas ou metros inteiros)
       - `>= 1 km`: `"a 1,4 km"` (1 casa decimal com vírgula; se `>= 10 km`, pode usar inteiro `"a 12 km"` ou `"a 12,3 km"`)
     - Ícone de pin opcional (`12px`, `text-brand-700`, `aria-hidden="true"`).
     - Fica visualmente subordinado ao badge de preço (`bg-surface` + `border-line` vs `bg-brand-50` do preço), mantendo a leitura limpa.
3. **Descrição curta (`about`) e chips de serviços:**
   - Mantém o padrão atual (`line-clamp-2 text-sm text-muted` e chips `rounded-control border border-line bg-surface px-2.5 py-1 text-xs font-semibold text-ink`).
4. **Rodapé de ações do card (`mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4`):**
   - **Ação principal do card (link para reserva):**
     `<Link href="/l/<slug>" className="inline-flex min-h-11 items-center gap-1.5 text-sm font-bold text-brand-700 hover:text-brand-800 hover:underline underline-offset-4">`
     Texto: `"Ver horários →"`
   - **Link discreto `"Ver no mapa"` (Google Maps):**
     Exibido quando houver endereço (`addressLine` + `city`) ou coordenadas (`latitude`/`longitude`).
     - URL: `https://www.google.com/maps/search/?api=1&query=<lat,lng ou endereço codificado>`
     - Atributos: `target="_blank" rel="noopener noreferrer"`
     - Classes: `inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-muted underline-offset-4 hover:text-brand-700 hover:underline`
     - Ícone discreto (`15px`, pin ou seta externa `aria-hidden="true"`) + texto `"Ver no mapa"` (com `<span className="sr-only">(abre o Google Maps em nova aba)</span>`).

---

## 7. Checklist rápido para implementação (`@frontend`)

- [ ] Apenas 1 botão sólido `bg-brand-600` na `/` (`"Buscar"`).
- [ ] Chips ativos de cidade e botão `"Perto de você"` usam `border-brand-600 bg-brand-50 text-brand-800`.
- [ ] Dropdown usa `rounded-card border border-line bg-white shadow-raised` e `min-h-11` por item.
- [ ] Badge de distância usa `tabular-nums` e formatação pt-BR com vírgula (`"a 1,4 km"`).
- [ ] Card usa `<article>` (sem `<a>` dentro de `<a>`), com `"Ver horários →"` e `"Ver no mapa"` tendo `min-h-11` no mobile 360 px.
- [ ] Contraste AA conferido (nenhum texto informativo em `slate-400` nem `subtle` sobre `surface`).
