import { connection } from "next/server";
import { ZodError, type z } from "zod";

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
  | "LAST_ACTIVE_BAY";

/** Error carrying an HTTP status and a user-facing (Portuguese) message. */
export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: ErrorCode,
    message: string,
    public readonly fields?: Record<string, string>,
    /** Extra keys merged into the `error` object (e.g. `bookings`). */
    public readonly extra?: Record<string, unknown>,
  ) {
    super(message);
  }
}

export function json(body: unknown, status = 200, headers?: HeadersInit): Response {
  return Response.json(body, { status, headers });
}

/** Reads a JSON body; an empty body yields `undefined` when `optional`, else a 400. */
export async function readJson(request: Request, optional = false): Promise<unknown> {
  const text = await request.text();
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
    );
  }
  console.error("Unhandled API error", error);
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

/** Wraps a handler so any thrown error becomes the standard error response. */
export async function handle(fn: () => Promise<Response>): Promise<Response> {
  // Route handlers read request data at request time; never prerender them (cacheComponents).
  await connection();
  return fn().catch(errorResponse);
}
