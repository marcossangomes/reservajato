import { timingSafeEqual } from "node:crypto";
import { ApiError } from "@/server/http";
import { logSecurity } from "@/server/securityLog";

/** Guards /api/internal/* with `Authorization: Bearer ${CRON_SECRET}`. Without the secret the endpoint is a 404. */
export function requireCronSecret(request: Request, event: string): void {
  const secret = process.env.CRON_SECRET;
  if (!secret) throw new ApiError(404, "NOT_FOUND", "Não encontrado.");
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    logSecurity(event);
    throw new ApiError(401, "UNAUTHENTICATED", "Não autorizado.");
  }
}
