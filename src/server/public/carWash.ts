import { ApiError } from "@/server/http";
import { db } from "@/server/db";

export async function findCarWashBySlug(slug: string) {
  const carWash = await db.carWash.findUnique({ where: { slug } });
  if (!carWash) throw new ApiError(404, "NOT_FOUND", "Lava-jato não encontrado.");
  return carWash;
}

export async function findActiveService(carWashId: string, serviceId: string) {
  const service = await db.service.findFirst({ where: { id: serviceId, carWashId, active: true } });
  if (!service) throw new ApiError(404, "NOT_FOUND", "Serviço não encontrado.");
  return service;
}

/** Public car wash payload (same body as the public GET), or null when the slug does not exist. */
export async function getPublicCarWash(slug: string) {
  const carWash = await db.carWash.findUnique({ where: { slug } });
  if (!carWash) return null;
  const [services, bayCount, hours] = await Promise.all([
    db.service.findMany({
      where: { carWashId: carWash.id, active: true },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    }),
    db.bay.count({ where: { carWashId: carWash.id, active: true } }),
    db.businessHours.findMany({ where: { carWashId: carWash.id }, orderBy: { weekday: "asc" } }),
  ]);
  return {
    carWash: {
      slug: carWash.slug,
      name: carWash.name,
      ownerWhatsapp: carWash.ownerWhatsapp,
      timezone: carWash.timezone,
      addressLine: carWash.addressLine,
      neighborhood: carWash.neighborhood,
      city: carWash.city,
      state: carWash.state,
      instagram: carWash.instagram,
      about: carWash.about,
      autoConfirmBookings: carWash.autoConfirmBookings,
      whatsappNotificationsEnabled: carWash.whatsappNotificationsEnabled,
      acceptingBookings: services.length > 0 && bayCount > 0 && hours.length > 0,
    },
    businessHours: hours.map((h) => ({
      weekday: h.weekday,
      opensAt: h.opensAt,
      closesAt: h.closesAt,
      breakStart: h.breakStart,
      breakEnd: h.breakEnd,
    })),
    services: services.map((s) => ({
      id: s.id,
      name: s.name,
      durationMinutes: s.durationMinutes,
      priceCents: s.priceCents,
    })),
  };
}
