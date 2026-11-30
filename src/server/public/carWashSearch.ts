import { db } from "@/server/db";

/**
 * Recomputes `search_text`, `name_key`, `service_key` and `city_key` of a car wash.
 * The database trigger already does this on every car_wash/service write; owner mutations call this
 * explicitly as well so the dependency stays visible (it is a cheap no-op update).
 */
export async function refreshCarWashSearch(carWashId: string): Promise<void> {
  await db.$executeRaw`UPDATE "car_wash" SET id = id WHERE id = ${carWashId}`;
}
