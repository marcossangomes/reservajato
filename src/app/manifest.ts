import type { MetadataRoute } from "next";

/** Web app manifest (US22). Icons live in public/brand/pwa; "any" and "maskable" are separate files. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Reservajato",
    short_name: "Reservajato",
    description: "Reserve a lavagem do seu carro em menos de 1 minuto.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    theme_color: "#ffffff",
    background_color: "#ffffff",
    lang: "pt-BR",
    icons: [
      { src: "/brand/pwa/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/brand/pwa/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/brand/pwa/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
