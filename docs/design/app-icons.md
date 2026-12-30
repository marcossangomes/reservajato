# Ícones e splash do app (US21) e do PWA (US22)

Dona: **design**. Arquivos em `mobile/assets/images/` (app) e `public/brand/pwa/` (PWA), gerados a partir do símbolo de
`public/brand/` (a gota com check, ver [`brand.md`](./brand.md)). Não desenhe à mão nem edite os PNG:
mude a marca ou o script e gere de novo.

Gerar de novo (na raiz do repositório, usa o Chromium do Playwright já instalado):

```bash
node docs/design/tools/render-app-icons.mjs                # gera os dois conjuntos (app + PWA)
node docs/design/tools/render-app-icons.mjs app            # só mobile/assets/images/
node docs/design/tools/render-app-icons.mjs pwa            # só public/brand/pwa/
node docs/design/tools/render-app-icons.mjs pwa /tmp/out   # um conjunto em outra pasta, para conferir
```

O script mede a gota e a encaixa num **círculo** (não só na caixa), então ela nunca é cortada pelas
máscaras redondas do Android.

## Arquivos

| Arquivo | Tamanho | Fundo | Conteúdo | Uso |
|---|---|---|---|---|
| `icon.png` | 1024×1024, RGB (sem canal alfa) | `#1a5fe5` sólido | Gota branca, ~63% da altura, centralizada | Ícone do iOS (a Apple recusa transparência) e ícone padrão |
| `android-icon-foreground.png` | 1024×1024, RGBA | transparente | Gota branca num círculo de 44% do lado (dentro da zona segura de 66%) | Camada da frente do ícone adaptativo |
| `android-icon-background.png` | 1024×1024, RGB | `#1a5fe5` sólido | só a cor | Camada de fundo do ícone adaptativo |
| `android-icon-monochrome.png` | 1024×1024, RGBA | transparente | Mesma gota branca do foreground | Ícone temático do Android 13+ (o sistema só usa o alfa e pinta) |
| `splash-icon.png` | 1024×1024, RGBA | transparente | Gota `#1a5fe5`, ~57% da altura | Imagem da tela de abertura, sobre fundo branco |
| `notification-icon.png` | 96×96, RGBA | transparente | Gota branca (versão "favicon", check mais grosso) em 20 dp de 24 dp | Ícone pequeno da barra de status no Android |

Removidos do template do Expo por não serem usados em `mobile/` (conferido com grep):
`assets/fonts/SpaceMono-Regular.ttf` e `assets/images/favicon.png` (o app não tem versão web).

Medidas que o ícone adaptativo respeita: camada de 108 dp, área visível de 72 dp (66,7% central) e
zona segura num círculo de 66 dp. A gota ocupa ~44 dp de diâmetro, dentro da guia de 48 dp, com a
mesma proporção visual do ícone do iOS.

## Cores

| Onde | Hex | Token |
|---|---|---|
| Fundo do ícone (iOS) e fundo do ícone adaptativo | `#1a5fe5` | `brand-600` |
| Gota no ícone e no adaptativo | `#ffffff` | branco |
| Fundo do splash | `#ffffff` | branco (o app abre o site, que é branco: sem "piscada" de cor) |
| Gota do splash | `#1a5fe5` | `brand-600` |
| Cor de destaque das notificações (Android `color`) | `#1a5fe5` | `brand-600` |
| Cor da luz/LED do canal de notificação (se usar) | `#1a5fe5` | `brand-600` |

Contraste: branco sobre `#1a5fe5` = 5,5:1 (passa AA). A gota azul sobre o splash branco tem o
mesmo contraste.

## Como entra no `mobile/app.config.ts` (dono: mobile)

```ts
icon: "./assets/images/icon.png",
android: {
  adaptiveIcon: {
    backgroundColor: "#1a5fe5",                               // hoje está #E6F4FE (template)
    foregroundImage: "./assets/images/android-icon-foreground.png",
    backgroundImage: "./assets/images/android-icon-background.png",
    monochromeImage: "./assets/images/android-icon-monochrome.png",
  },
},
plugins: [
  ["expo-splash-screen", {
    image: "./assets/images/splash-icon.png",
    imageWidth: 200,
    resizeMode: "contain",
    backgroundColor: "#ffffff",
  }],
  ["expo-notifications", {
    icon: "./assets/images/notification-icon.png",
    color: "#1a5fe5",
  }],
],
```

No canal Android criado em código (`setNotificationChannelAsync`), use `lightColor: "#1a5fe5"`.

## PWA: site instalável no iPhone e no Android (US22)

Arquivos em `public/brand/pwa/` (servidos em `/brand/pwa/...`), todos PNG **RGB, sem canal alfa**,
fundo `#1a5fe5` sólido e gota branca, com o mesmo desenho do `icon.png` do app:

| Arquivo | Tamanho | Gota | `purpose` / uso |
|---|---|---|---|
| `icon-192.png` | 192×192 | círculo de 66% do lado (igual ao app) | manifesto, `purpose: "any"` |
| `icon-512.png` | 512×512 | círculo de 66% do lado | manifesto, `purpose: "any"` (instalação e splash do Android) |
| `icon-maskable-512.png` | 512×512 | círculo de 56% do lado, dentro da zona segura de 80% | manifesto, `purpose: "maskable"` (Android corta em círculo/squircle) |
| `apple-touch-icon.png` | 180×180 | círculo de 66% do lado, cantos retos | `<link rel="apple-touch-icon">` (o iOS arredonda sozinho) |

Não declare `purpose: "any maskable"` num arquivo só: o ícone "any" com a gota grande seria cortado
na máscara e o maskable ficaria pequeno demais onde não há máscara.

### Cores do manifesto e da barra do navegador

O site **não tem tema escuro**; header (`SiteHeader`, `OwnerShell`) e fundo da página são brancos.
Então é uma cor só, sem variante `media="(prefers-color-scheme: dark)"`.

| Onde | Valor | Por quê |
|---|---|---|
| `manifest.theme_color` | `#ffffff` (`canvas`) | barra do app instalado continua o header branco, sem faixa azul em cima dele |
| `manifest.background_color` | `#ffffff` (`canvas`) | splash do Android = fundo da página; sem "piscada" de cor ao abrir |
| `<meta name="theme-color">` (`viewport.themeColor` no `layout.tsx`) | `#ffffff` | mesmo motivo; troca o `#1a5fe5` de hoje |
| `<meta name="apple-mobile-web-app-status-bar-style">` | `default` | iOS: barra de status clara com texto escuro, sobre o header branco |
| `<meta name="apple-mobile-web-app-title">` / `short_name` | `Reservajato` | cabe embaixo do ícone (11 caracteres) |

O azul da marca fica no ícone; repetir o azul na barra criaria duas faixas (azul + header branco).
Se um dia o site ganhar tema escuro, a variante escura é `#0f172a` (`ink`), com `media`.

Trecho sugerido para a **frontend** (`src/app/manifest.ts` e `layout.tsx`, pastas dela):

```ts
// src/app/manifest.ts
icons: [
  { src: "/brand/pwa/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
  { src: "/brand/pwa/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
  { src: "/brand/pwa/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
],
theme_color: "#ffffff",
background_color: "#ffffff",

// src/app/layout.tsx
metadata.icons = { apple: "/brand/pwa/apple-touch-icon.png" };
metadata.appleWebApp = { capable: true, title: "Reservajato", statusBarStyle: "default" };
viewport.themeColor = "#ffffff";
```

## Não fazer

- não usar o `icon.png` como ícone de notificação: o Android pinta tudo que não é transparente e vira
  um quadrado branco;
- não pôr cor, gradiente ou sombra no `notification-icon.png` nem no `android-icon-monochrome.png`;
- não pôr transparência nem cantos arredondados no `icon.png`, nos ícones do PWA nem no
  `apple-touch-icon.png` (iOS e Android aplicam a máscara; o iOS pinta transparência de preto);
- não aumentar a gota do foreground além do círculo de 66%: launchers com máscara redonda cortam;
- não trocar o fundo do splash por azul sem trocar a gota para branco (gota azul em fundo azul some).
