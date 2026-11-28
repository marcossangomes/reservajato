import type { MetadataRoute } from "next";
import { connection } from "next/server";
import { listIndexableCarWashSlugs } from "@/server/public/carWash";
import { SITE_URL } from "./site";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  await connection();

  const staticRoutes: MetadataRoute.Sitemap = [
    {
      url: `${SITE_URL}/`,
      changeFrequency: "daily",
      priority: 1.0,
    },
    {
      url: `${SITE_URL}/para-lava-jatos`,
      changeFrequency: "weekly",
      priority: 0.8,
    },
    {
      url: `${SITE_URL}/como-funciona`,
      changeFrequency: "monthly",
      priority: 0.7,
    },
    {
      url: `${SITE_URL}/privacidade`,
      changeFrequency: "monthly",
      priority: 0.3,
    },
    {
      url: `${SITE_URL}/termos`,
      changeFrequency: "monthly",
      priority: 0.3,
    },
  ];

  let carWashSlugs: { slug: string; updatedAt: Date }[] = [];
  try {
    carWashSlugs = await listIndexableCarWashSlugs();
  } catch {
    // Return static routes if the database is unavailable during build or transient errors.
    return staticRoutes;
  }

  const carWashRoutes: MetadataRoute.Sitemap = carWashSlugs.map(({ slug, updatedAt }) => ({
    url: `${SITE_URL}/l/${slug}`,
    lastModified: updatedAt,
    changeFrequency: "daily",
    priority: 0.9,
  }));

  return [...staticRoutes, ...carWashRoutes];
}
