import type { MetadataRoute } from "next";
import { SITE_URL } from "./site";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/dashboard", "/dashboard/", "/reserva/", "/ativar/", "/remover/", "/api/", "/entrar", "/cadastro"],
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
