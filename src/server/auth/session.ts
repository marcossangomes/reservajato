import { createHash, randomBytes } from "node:crypto";
import type { CarWash } from "@prisma/client";
import { db } from "@/server/db";
import { ApiError } from "@/server/http";

export const SESSION_COOKIE = "session";
export const SESSION_DAYS = 30;
const SESSION_MAX_AGE_SECONDS = SESSION_DAYS * 24 * 60 * 60;

export interface OwnerSession {
  /** Session row id (hash of the cookie token). */
  sessionId: string;
  owner: { id: string; email: string };
  carWash: CarWash;
}

/** Owner and car wash of a session (what the auth responses expose); `OwnerSession` adds the session row id. */
export type OwnerProfile = Omit<OwnerSession, "sessionId">;

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function cookieAttributes(): string {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `Path=/; HttpOnly; SameSite=Lax${secure}`;
}

/** Creates a session row and returns the Set-Cookie header value. Only the hash is stored. */
export async function createSession(ownerId: string): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  await db.session.create({
    data: {
      id: hashToken(token),
      ownerId,
      expiresAt: new Date(Date.now() + SESSION_MAX_AGE_SECONDS * 1000),
    },
  });
  return `${SESSION_COOKIE}=${token}; ${cookieAttributes()}; Max-Age=${SESSION_MAX_AGE_SECONDS}`;
}

export function clearedSessionCookie(): string {
  return `${SESSION_COOKIE}=; ${cookieAttributes()}; Max-Age=0`;
}

export function readSessionToken(request: Request): string | null {
  const header = request.headers.get("cookie");
  if (!header) return null;
  for (const part of header.split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name === SESSION_COOKIE) return rest.join("=") || null;
  }
  return null;
}

export async function destroySession(request: Request): Promise<void> {
  const token = readSessionToken(request);
  if (token) await db.session.deleteMany({ where: { id: hashToken(token) } });
}

/** Looks up the session for a raw cookie token; null when missing, unknown or expired. */
export async function findOwnerSession(token: string | null | undefined): Promise<OwnerSession | null> {
  if (!token) return null;
  const session = await db.session.findUnique({
    where: { id: hashToken(token) },
    include: { owner: { include: { carWash: true } } },
  });
  if (!session || session.expiresAt.getTime() <= Date.now()) return null;
  const { carWash, ...owner } = session.owner;
  return { sessionId: session.id, owner: { id: owner.id, email: owner.email }, carWash };
}

/** Returns the logged-in owner and their car wash, or throws 401. */
export async function requireOwner(request: Request): Promise<OwnerSession> {
  const session = await findOwnerSession(readSessionToken(request));
  if (!session) throw new ApiError(401, "UNAUTHENTICATED", "Faça login para continuar.");
  return session;
}

export function publicSession(session: OwnerProfile) {
  return {
    owner: session.owner,
    carWash: {
      slug: session.carWash.slug,
      name: session.carWash.name,
      ownerWhatsapp: session.carWash.ownerWhatsapp,
      timezone: session.carWash.timezone,
    },
  };
}
