import { connection } from "next/server";
import { ZodError, type z } from "zod";
import { logSecurity } from "@/server/securityLog";

export type ErrorCode =
  | "VALIDATION_ERROR"
  | "UNAUTHENTICATED"
  | "NOT_FOUND"
  | "SLOT_TAKEN"
  | "SLUG_TAKEN"
  | "EMAIL_TAKEN"
  | "INVALID_TRANSITION"
  | "SLOT_UNAVAILABLE"
  | "BAY_HAS_BOOKINGS"
  | "LAST_ACTIVE_BAY"
  | "TOO_MANY_ATTEMPTS"
  | "CANCEL_WINDOW_CLOSED"
  | "TOO_MANY_ACTIVE_BOOKINGS"
  | "INVALID_PASSWORD"
  | "FORBIDDEN_ORIGIN"
  | "PAYLOAD_TOO_LARGE"
  | "CNPJ_MISMATCH"
  | "CLAIM_IN_PROGRESS"
  | "NO_OFFICIAL_CONTACT"
  | "INVALID_CODE"
  | "CLAIM_EXPIRED"
  | "INVALID_CLAIM_TOKEN"
  | "SEND_FAILED";

/** Error carrying an HTTP status and a user-facing (Portuguese) message. */
export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: ErrorCode,
    message: string,
    public readonly fields?: Record<string, string>,
    /** Extra keys merged into the `error` object (e.g. `bookings`). */
    public readonly extra?: Record<string, unknown>,
    /** Extra response headers (e.g. `Retry-After`). */
    public readonly headers?: Record<string, string>,
  ) {
    super(message);
  }
}

export function json(body: unknown, status = 200, headers?: HeadersInit): Response {
  return Response.json(body, { status, headers });
}

/** Maximum accepted request body size in bytes. */
export const MAX_BODY_BYTES = 16 * 1024;

function payloadTooLarge(): ApiError {
  return new ApiError(413, "PAYLOAD_TOO_LARGE", "Requisição grande demais.");
}

/** Reads the body as text, aborting with 413 as soon as it exceeds MAX_BODY_BYTES (before parsing). */
export async function readBodyText(request: Request): Promise<string> {
  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) throw payloadTooLarge();
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_BODY_BYTES) {
      await reader.cancel().catch(() => undefined);
      throw payloadTooLarge();
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

/** Reads a JSON body; an empty body yields `undefined` when `optional`, else a 400. */
export async function readJson(request: Request, optional = false): Promise<unknown> {
  const text = await readBodyText(request);
  if (!text.trim()) {
    if (optional) return undefined;
    throw new ApiError(400, "VALIDATION_ERROR", "Corpo da requisição inválido.");
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new ApiError(400, "VALIDATION_ERROR", "Corpo da requisição inválido.");
  }
}

/** Parses data with a zod schema or throws a 400 VALIDATION_ERROR. */
export function parse<T>(schema: z.ZodType<T>, data: unknown): T {
  const result = schema.safeParse(data);
  if (!result.success) throw validationError(result.error);
  return result.data;
}

export function errorResponse(error: unknown): Response {
  if (error instanceof ApiError) {
    return json(
      { error: { code: error.code, message: error.message, ...(error.fields && { fields: error.fields }), ...error.extra } },
      error.status,
      error.headers,
    );
  }
  // Never log the raw error object: Prisma errors can carry request data (personal data).
  const safe =
    error instanceof Error
      ? { name: error.name, message: error.message, stack: error.stack }
      : { name: typeof error };
  console.error("Unhandled API error", safe);
  return Response.json(
    { error: { code: "INTERNAL_ERROR", message: "Algo deu errado. Tente de novo." } },
    { status: 500 },
  );
}

/** Converts a zod error into a 400 VALIDATION_ERROR keyed by the flat field name (last path segment). */
export function validationError(error: ZodError): ApiError {
  const fields: Record<string, string> = {};
  for (const issue of error.issues) {
    // Flat key (last segment), except `rules.{index}.{field}` for business hours.
    const key =
      issue.path[0] === "rules"
        ? issue.path.join(".")
        : String(issue.path[issue.path.length - 1] ?? "body");
    if (!(key in fields)) fields[key] = issue.message;
  }
  return new ApiError(400, "VALIDATION_ERROR", "Confira os campos e tente de novo.", fields);
}

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/** Rejects state-changing requests whose `Origin` host differs from the request `Host`. No `Origin` is allowed. */
function assertSameOrigin(request: Request): void {
  if (SAFE_METHODS.has(request.method.toUpperCase())) return;
  const origin = request.headers.get("origin");
  if (origin === null) return;
  let originHost: string | null = null;
  try {
    originHost = new URL(origin).host;
  } catch {
    originHost = null;
  }
  const host = request.headers.get("host") ?? new URL(request.url).host;
  if (originHost === null || originHost.toLowerCase() !== host.toLowerCase()) {
    logSecurity("forbidden_origin", { method: request.method, path: new URL(request.url).pathname });
    throw new ApiError(403, "FORBIDDEN_ORIGIN", "Origem da requisição não permitida.");
  }
}

/** Wraps a handler so any thrown error becomes the standard error response. Also enforces the CSRF origin check. */
export async function handle(request: Request, fn: () => Promise<Response>): Promise<Response> {
  // Route handlers read request data at request time; never prerender them (cacheComponents).
  await connection();
  let response: Response;
  try {
    assertSameOrigin(request);
    response = await fn();
  } catch (error) {
    response = errorResponse(error);
  }
  // API responses can carry personal data: never let a browser or proxy cache them.
  if (!response.headers.has("Cache-Control")) response.headers.set("Cache-Control", "no-store");
  void runOpportunisticPurge();
  return response;
}

const PURGE_INTERVAL_MS = 60 * 60 * 1000;
let lastPurgeAt = 0;

/** At most once per hour per instance; the cron route is the reliable trigger. Skipped under tests. */
async function runOpportunisticPurge(): Promise<void> {
  if (process.env.NODE_ENV === "test" || Date.now() - lastPurgeAt < PURGE_INTERVAL_MS) return;
  lastPurgeAt = Date.now();
  try {
    const { purgeExpiredData } = await import("@/server/maintenance/purge");
    await purgeExpiredData(new Date());
  } catch (error) {
    console.error("Opportunistic purge failed", error);
  }
}
