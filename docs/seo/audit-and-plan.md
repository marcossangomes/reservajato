# Auditoria Inicial de SEO e Plano de Ação — Reservajato

**Data:** 2026-11-28  
**Autora:** Sofia (`seo`)  
**Escopo auditado:** `src/app/layout.tsx`, `src/app/page.tsx`, `src/app/para-lava-jatos/page.tsx`, `src/app/l/[slug]/page.tsx`, `src/app/reserva/[token]/page.tsx`, `src/app/privacidade/page.tsx`, `src/app/termos/page.tsx`, `src/app/entrar/page.tsx`, `src/app/cadastro/page.tsx`, `src/app/dashboard/layout.tsx`, `src/proxy.ts`, `next.config.ts`.

---

## 1. Resumo Executivo

O Reservajato já possui uma base sólida de renderização no servidor (Next.js App Router), textos claros em `pt-BR`, `<h1>` único nas páginas públicas, imagem Open Graph padrão (`/brand/og-image.png`) e proteção correta na rota privada `/reserva/[token]` (`noindex, nofollow`, `referrer: no-referrer` e HTTP 404 real via `src/proxy.ts`).

Por outro lado, **ainda faltam os pilares fundamentais de indexação e descoberta orgânica**:
- `metadataBase` não está definido (impede resolução absoluta de OG/canonical);
- `robots.ts` e `sitemap.ts` não existem;
- URLs canônicas (`alternates.canonical`) estão ausentes em todas as rotas;
- Dados estruturados (JSON-LD) ainda não foram implementados;
- Páginas de autenticação (`/entrar`, `/cadastro`) e área logada (`/dashboard`) não declaram `noindex` explícito;
- Ainda não há landing pages locais (`/lava-jatos/[cidade]`) para capturar buscas por cidade.

---

## 2. Diagnóstico Atual (O que está bom vs. Lacunas)

### 2.1 Pontos positivos já implementados
- **`lang="pt-BR"`** definido no `<html>` em `src/app/layout.tsx`.
- **Títulos e descrições** bem estruturados em `/`, `/para-lava-jatos`, `/privacidade`, `/termos` e dinâmico em `/l/[slug]` (`Agende no {name} · Reservajato`).
- **Open Graph base** em `src/app/layout.tsx` apontando para `/brand/og-image.png` (`1200x630`, arquivo existente em `public/brand/og-image.png`).
- **Rota privada `/reserva/[token]`** protegida com `robots: { index: false, follow: false }` e `referrer: "no-referrer"` em `src/app/reserva/[token]/page.tsx`, além de retornar HTTP 404 real via `src/proxy.ts` quando o token é inválido ou expirado.
- **404 real em `/l/[slug]`** via `src/proxy.ts` quando o slug não existe ou é inválido.
- **Hierarquia semântica**: exatamente um `<h1>` por página pública e `<details>` nativo nas FAQs de `/` e `/para-lava-jatos`.

### 2.2 Lacunas identificadas (por prioridade)

| Prioridade | Item | Situação atual | Impacto | Dono |
|---|---|---|---|---|
| **P0** | `metadataBase` | **Implementado** (`src/app/site.ts` + `src/app/layout.tsx`) | OG image e canonicals relativos resolvem para `https://www.reservajato.com.br` | `@frontend` |
| **P0** | `src/app/robots.ts` | **Implementado** (`src/app/robots.ts`) | Bloqueia `/dashboard`, `/dashboard/`, `/reserva/`, `/api/`, `/entrar`, `/cadastro` e aponta o sitemap | `@frontend` |
| **P0** | `src/app/sitemap.ts` | **Implementado** (`src/server/public/carWash.ts` + `src/app/sitemap.ts`) | Buscadores descobrem automaticamente `/`, `/para-lava-jatos`, `/como-funciona`, `/privacidade`, `/termos` e `/l/[slug]` ativos | `@frontend` + `@backend` |
| **P0** | URLs canônicas | **Implementado** (`alternates.canonical` em `/`, `/para-lava-jatos`, `/como-funciona`, `/l/[slug]`, `/privacidade`, `/termos`) | Evita indexar `/?q=...` ou `/?city=...` como duplicata da home | `@frontend` |
| **P1** | `noindex` em auth/painel | **Implementado** (`robots: { index: false, follow: false }` em `/entrar`, `/cadastro`, `/dashboard/layout.tsx`, além de `noindex, follow` em `/?q=`/`/?city=`) | Páginas utilitárias sem valor de busca ficam fora do índice | `@frontend` |
| **P1** | JSON-LD | **Implementado** (`src/components/seo/JsonLd.tsx`, `WebSite` + `FAQPage` em `/`, `FAQPage` em `/para-lava-jatos`, `AutoWash` em `/l/[slug]`, sem `aggregateRating` nem PII) | Habilita rich results e leitura estruturada segura | `@frontend` |
| **P1** | OG/Twitter por página | **Implementado** (`openGraph` por página + `twitter: { card: "summary_large_image" }` no root layout) | Compartilhamentos no WhatsApp/redes exibem `url`, `title`, `description` específicos por página | `@frontend` |
| **P2** | Páginas locais | Busca apenas via `/?q=` (próxima etapa) | Baixa captura orgânica para termos "lava-jato em [cidade]" | `@backend` + `@frontend` |

---

## 3. Especificações Técnicas para Implementação

> **Regra de propriedade:** A `@seo` não edita código de aplicação. As especificações abaixo estão prontas para `@frontend` e `@backend` implementarem em suas respectivas pastas.

### 3.1 Helper de URL base + `metadataBase` (`@frontend`)
Criar helper (ex.: `src/app/site.ts`) e atualizar `src/app/layout.tsx`:

- **Base URL:** usar `process.env.APP_BASE_URL || "https://www.reservajato.com.br"` (sem barra final; `APP_BASE_URL` já está configurado em produção conforme `HANDOFF.md`).
- Em `src/app/layout.tsx`:
  - `metadataBase: new URL(SITE_URL)`
  - `openGraph`:
    - `type: "website"`
    - `locale: "pt_BR"`
    - `siteName: "Reservajato"`
    - `images: [{ url: "/brand/og-image.png", width: 1200, height: 630, alt: "Reservajato — agenda online para lava-jatos" }]`
  - `twitter`:
    - `card: "summary_large_image"`

### 3.2 `src/app/robots.ts` (`@frontend`)
Implementar `MetadataRoute.Robots`:
- `rules`:
  - `userAgent: "*"`
  - `allow: "/"`
  - `disallow: ["/dashboard", "/dashboard/", "/reserva/", "/api/", "/entrar", "/cadastro"]`
- `sitemap: `${SITE_URL}/sitemap.xml``

### 3.3 `src/app/sitemap.ts` (`@backend` + `@frontend`)
**`@backend` (`src/server/public/carWash.ts`):**
Criar função `listIndexableCarWashSlugs(): Promise<{ slug: string; updatedAt: Date }[]>` retornando apenas lava-jatos **prontos para receber reservas**:
- `services: { some: { active: true } }`
- `bays: { some: { active: true } }`
- `businessHours: { some: {} }`
- `select: { slug: true, updatedAt: true }`
- `orderBy: { createdAt: "asc" }`

*Motivo:* evitar incluir no sitemap lava-jatos recém-cadastrados que ainda não configuraram serviços, boxes ou horários (evita páginas vazias/"soft thin content").

**`@frontend` (`src/app/sitemap.ts`):**
Implementar `MetadataRoute.Sitemap` dinâmico (com `await connection()` ou cache curto compatível com `cacheComponents`, sem quebrar o build quando o banco estiver offline):
- `/` (`changeFrequency: "daily"`, `priority: 1.0`)
- `/para-lava-jatos` (`changeFrequency: "weekly"`, `priority: 0.8`)
- `/privacidade` (`changeFrequency: "monthly"`, `priority: 0.3`)
- `/termos` (`changeFrequency: "monthly"`, `priority: 0.3`)
- `/l/${slug}` para cada item retornado por `listIndexableCarWashSlugs()` (`lastModified: updatedAt`, `changeFrequency: "daily"`, `priority: 0.9`)

### 3.4 URLs Canônicas, `noindex` e Open Graph por página (`@frontend`)

| Rota | `alternates.canonical` | `robots` | Open Graph específico |
|---|---|---|---|
| `/` | `"/"` | Se `searchParams.q` existir: `{ index: false, follow: true }` (via `generateMetadata`). Sem `q`: padrão indexável. | `title`, `description`, `url: "/"` |
| `/para-lava-jatos` | `"/para-lava-jatos"` | indexável | `title`, `description`, `url: "/para-lava-jatos"` |
| `/l/[slug]` | `` `/l/${slug}` `` | indexável (se `acceptingBookings === false`, avaliar manter indexável apenas se tiver dados completos; manter alinhado ao sitemap) | `title`, `description`, `url: `/l/${slug}`` |
| `/privacidade` | `"/privacidade"` | indexável | `title`, `description`, `url: "/privacidade"` |
| `/termos` | `"/termos"` | indexável | `title`, `description`, `url: "/termos"` |
| `/entrar` | — | `{ index: false, follow: false }` | — |
| `/cadastro` | — | `{ index: false, follow: false }` | — |
| `/dashboard` (`layout.tsx`) | — | `{ index: false, follow: false }` | — |
| `/reserva/[token]` | — | Já possui `{ index: false, follow: false }` | — |

### 3.5 Dados Estruturados — JSON-LD (`@frontend`)
**Cuidado técnico obrigatório:** serializar com `JSON.stringify(payload).replace(/</g, "\\u003c")` dentro de `<script type="application/ld+json">` para evitar quebra de tag/XSS em nomes e descrições dinâmicas.

**Proibições de conformidade:**
- **Nunca** incluir `aggregateRating` ou `review` (não há sistema de avaliações reais no Reservajato).
- **Nunca** incluir dados pessoais de clientes ou tokens de reserva.

#### A) Home (`/`) — `WebSite` + `FAQPage`
1. `WebSite`:
```json
{
  "@context": "https://schema.org",
  "@type": "WebSite",
  "name": "Reservajato",
  "url": "https://www.reservajato.com.br",
  "potentialAction": {
    "@type": "SearchAction",
    "target": "https://www.reservajato.com.br/?q={search_term_string}",
    "query-input": "required name=search_term_string"
  }
}
```
2. `FAQPage`: gerado dinamicamente a partir de `homeCopy.faq.items` (`mainEntity` com `Question` e `acceptedAnswer.Answer`).

#### B) Para lava-jatos (`/para-lava-jatos`) — `FAQPage`
- `FAQPage` gerado dinamicamente a partir de `partnerCopy.faq.items`.

#### C) Página pública do lava-jato (`/l/[slug]`) — `AutoWash`
Subtipo oficial do Schema.org (`AutomotiveBusiness` → `LocalBusiness`), usando apenas dados públicos já exibidos na página:
- `@context`: `"https://schema.org"`
- `@type`: `"AutoWash"`
- `name`: `carWash.name`
- `url`: `${SITE_URL}/l/${carWash.slug}`
- `description`: `carWash.about || copy.description(carWash.name, place)`
- `telephone`: `+55${carWash.ownerWhatsapp}` (contato comercial público do lava-jato)
- `sameAs`: `[buildInstagramUrl(carWash.instagram)]` (somente se `carWash.instagram` existir)
- `address` (`PostalAddress`): incluir se houver endereço completo (`hasAddress(carWash)`) ou ao menos `city`+`state`:
  - `streetAddress`: `carWash.addressLine` (quando existir)
  - `addressLocality`: `carWash.city`
  - `addressRegion`: `carWash.state`
  - `addressCountry`: `"BR"`
- `openingHoursSpecification`: mapear `businessHours` (`weekday` 0–6 → `Sunday`..`Saturday`, `opens: opensAt`, `closes: closesAt`)
- `makesOffer`: mapear `services` ativos para `Offer` com `priceCurrency: "BRL"`, `price: (s.priceCents / 100).toFixed(2)`, e `itemOffered: { "@type": "Service", "name": s.name }`

*Nota sobre `getCarWashProfile` em `src/app/l/[slug]/page.tsx`:* o JSON-LD pode ser renderizado dentro de `CarWashContent` (onde `data` completo já é carregado) ou com os dados já disponíveis no servidor.

---

## 4. Plano de Páginas Locais (`/lava-jatos/[cidade]`)

### 4.1 Objetivo
Capturar buscas locais de alta intenção no Google (ex.: *"lava-jato em campinas"*, *"lavagem de carro em são paulo"*, *"polimento automotivo belo horizonte"*), levando o motorista direto para a lista de lava-jatos daquela cidade com agendamento online.

### 4.2 Estrutura de URL
- **Fase 1 (agora / próxima entrega de SEO local):** `/lava-jatos/[cidade]`
  - Formato do slug: `{cidade-normalizada}-{uf}` (ex.: `/lava-jatos/sao-paulo-sp`, `/lava-jatos/campinas-sp`, `/lava-jatos/belo-horizonte-mg`).
  - Incluir a UF no slug evita colisões entre cidades homônimas no Brasil (ex.: `santa-maria-rs` vs `santa-maria-df`).
- **Fase 2 (somente quando houver densidade):** `/lava-jatos/[cidade]/[bairro]` — apenas quando um bairro tiver pelo menos 3 lava-jatos ativos.

### 4.3 Regras de qualidade (anti-thin-content e anti-duplicação)
1. **Zero páginas vazias:** cidades sem nenhum lava-jato ativo (`acceptingBookings: true`) **não** entram no sitemap e retornam `notFound()` (HTTP 404 real).
2. **Conteúdo único e útil por cidade:**
   - `title`: `Lava-jatos em {Cidade}/{UF} — agende online · Reservajato`
   - `description`: `Encontre lava-jatos em {Cidade}/{UF}, compare preços a partir de {minPrice} e reserve seu horário online pelo celular.`
   - `H1`: `Lava-jatos em {Cidade}/{UF} com agenda online`
   - Resumo real gerado a partir dos dados do banco (quantidade de lava-jatos ativos, serviços disponíveis na cidade e menor preço real).
   - Cards idênticos ao diretório da home com links diretos para `/l/[slug]`.
   - `BreadcrumbList` em JSON-LD (`Início` → `Lava-jatos em {Cidade}/{UF}`).
   - `ItemList` em JSON-LD opcional listando os `/l/[slug]` da cidade.
3. **Sem texto escondido, sem repetição artificial de palavras-chave e sem prova social inventada.**

### 4.4 Requisitos para `@backend` e `@frontend` (quando a tarefa for aberta)
- **`@backend`:**
  - Normalização consistente de `city` e `state` no cadastro/atualização do lava-jato.
  - Função `listActiveCities()` retornando cidades com `>= 1` lava-jato ativo (`city`, `state`, `citySlug`, `carWashCount`) para alimentar `sitemap.ts` e links internos na home.
  - Função `getPublicCarWashesByCitySlug(citySlug)` retornando os lava-jatos ativos daquela cidade (ou `null` se não houver nenhum).
- **`@frontend`:**
  - Rota `src/app/lava-jatos/[cidade]/page.tsx` com `generateMetadata` (incluindo `alternates.canonical`), `notFound()` quando vazia, `BreadcrumbList` JSON-LD e lista de lava-jatos.
  - Seção discreta na home (`/`) com links para as cidades ativas (melhora linkagem interna e descoberta pelo Googlebot).

---

## 5. Checklist de Verificação Pós-Implementação (P0/P1 — Validado em 2026-11-28)

Validado por `@seo` em build próprio (`NEXT_DIST_DIR=.next-seo`, porta `3600`):
1. `GET /robots.txt` → HTTP 200, `Disallow` em `/dashboard`, `/dashboard/`, `/reserva/`, `/api/`, `/entrar`, `/cadastro`, e `Sitemap: https://www.reservajato.com.br/sitemap.xml`. **OK.**
2. `GET /sitemap.xml` → HTTP 200, XML válido com `/`, `/para-lava-jatos`, `/privacidade`, `/termos` e 9 slugs ativos em `/l/[slug]`. **OK.**
3. `GET /` → `<link rel="canonical" href="https://www.reservajato.com.br"/>`, `og:*` e `twitter:*`, `WebSite` + `FAQPage` JSON-LD sem `aggregateRating`. **OK.**
4. `GET /?q=lavagem` → `canonical` apontando para `https://www.reservajato.com.br` e `<meta name="robots" content="noindex, follow"/>`. **OK.**
5. `GET /para-lava-jatos` → `canonical` `/para-lava-jatos`, `og:*` e `FAQPage` JSON-LD. **OK.**
6. `GET /l/joao` → `canonical` `/l/joao`, `og:*`, `AutoWash` JSON-LD com endereço, horário, `priceRange` e `makesOffer`, sem dados pessoais de clientes e sem `aggregateRating`. **OK.**
7. `GET /entrar` e `/cadastro` → `<meta name="robots" content="noindex, nofollow"/>` (e `/dashboard/layout.tsx` com `robots: { index: false, follow: false }`). **OK.**
8. `GET /privacidade` e `/termos` → `canonical` e `og:*` específicos. **OK.**
9. `GET /como-funciona` → HTTP 200, `<h1>` único, `canonical` `https://www.reservajato.com.br/como-funciona`, `og:*` e `twitter:*` completos, presente no `/sitemap.xml` (`priority: 0.7`, `changeFrequency: "monthly"`) e com links internos em `SiteHeader`, `MobileMenu` e `SiteFooter`. **OK.**

---

## 6. Revisão SEO da US19 — mapa na busca (2026-12-02, tarefa #31)

Revisão de `page.tsx`, `CarWashDirectorySearch.tsx`, `DirectoryMapLoader.tsx`, `CarWashDirectoryMap.tsx`, `MapPinCard.tsx` e `legal-copy.ts` (código não commitado), com build próprio (`NEXT_DIST_DIR=.next-seo`, porta 3104, encerrada ao final).

**Resultado: APROVADO, sem correções obrigatórias.**

| Item | Evidência | Status |
|---|---|---|
| `/` sem parâmetros indexável | `canonical` `https://www.reservajato.com.br`, sem `meta robots`, 48 links `<a href="/l/...">` no HTML | OK |
| `/?view=map` | `noindex, follow` + canonical `/` | OK |
| `/?view=map&q=lavagem&city=Belo Horizonte` | `noindex, follow` + canonical `/` | OK |
| `/?city=Belo Horizonte` | `noindex, follow` + canonical `/` (comportamento anterior preservado) | OK |
| Sem duplicação de conteúdo | A visão Mapa não renderiza a lista no HTML (0 links `/l/` no SSR de `?view=map`); a lista continua sendo o conteúdo canônico. Variações ficam `noindex` e apontam o canonical para `/` | OK |
| Links dos cartões | `MapPinCard` usa `next/link` (`<a href="/l/<slug>">`); `ACTIVE` "Ver horários livres", não `ACTIVE` "Ver perfil". Os mesmos links já existem na lista rastreável | OK |
| UNCLAIMED | `/l/<slug>` de perfil não reivindicado segue `robots: { index: false, follow: false }` (`src/app/l/[slug]/page.tsx`); sitemap usa `listIndexableCarWashSlugs` (inalterado) | OK |
| Leaflet sob demanda | `import("./CarWashDirectoryMap")` só no clique/URL com `view=map`; HTML de `/` e `/?view=map` têm 0 referências a leaflet/tile.openstreetmap; Leaflet está em chunk próprio (`3xshzruj1fptl.js`) que não consta nos `<script>` iniciais da `/`; nenhum chunk inicial contém markercluster/leaflet | OK |
| LCP/CLS | Estado de carregamento tem `min-h-[380px]` (reserva espaço, evita salto de layout); a visão Lista não muda | OK |
| `sitemap.ts` / `robots.ts` | Sem alteração no diff; sitemap com 14 URLs, 0 com `view=`; `robots.txt` igual ao validado em 2026-11-28 | OK |
| Textos em português | "Lista | Mapa", "Carregando mapa...", "Não foi possível carregar o mapa.", "Tentar de novo", "Alguns lava-jatos ainda não estão no mapa.", "Ainda não aceita reservas online", "Ver perfil" — claros, sem promessa falsa | OK |
| `/privacidade` | Citam OpenStreetMap (`tile.openstreetmap.org`), geolocalização sem gravar posição e nenhum cookie novo; `LEGAL_UPDATED_AT` atualizado | OK |

### Observações (não bloqueiam)
1. `?view=list` explícito também recebe `noindex` (qualquer valor de `view`). Está correto: evita variação duplicada de `/`. Manter.
2. Não conferi no navegador se o CSS do Leaflet (`0txp92xg4o572.css`) é carregado só com o chunk do mapa; o HTML de `/` não referencia leaflet, mas vale o `qa`/`devops` olhar a aba Network ao abrir `/` na Lista (já é critério US19.2).
3. Nenhum JSON-LD novo foi adicionado pelo mapa; `WebSite` + `FAQPage` da home seguem iguais. Nenhum `aggregateRating`.
4. Futuro: ao criar `/lava-jatos/[cidade]` (seção 4), o mapa pode ser reutilizado ali, mas a lista de links `<a>` deve continuar no HTML inicial.
