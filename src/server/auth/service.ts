import { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "@/server/db";
import { ApiError, parse } from "@/server/http";
import { clearHits, consumeHit, consumeHits, hashKey, refundHits } from "@/server/rateLimit";
import { logSecurity } from "@/server/securityLog";
import { consumeClaimToken } from "@/server/claims/service";
import { hashPassword, needsRehash, verifyPassword } from "./password";
import { createSession, type OwnerProfile, type OwnerSession } from "./session";

const RESERVED_SLUGS = new Set(["api", "dashboard", "entrar", "cadastro", "l", "admin"]);

export const phoneSchema = (message: string) =>
  z
    .string({ error: message })
    .transform((value) => value.replace(/[\s()-]/g, ""))
    .pipe(z.string().regex(/^\d{10,11}$/, message));

const signupSchema = z.object({
  carWashName: z
    .string({ error: "Informe o nome do lava-jato." })
    .trim()
    .min(2, "Informe o nome do lava-jato.")
    .max(80, "Nome muito longo."),
  slug: z
    .string({ error: "Informe o endereço." })
    .trim()
    .min(3, "O endereço precisa ter de 3 a 40 caracteres.")
    .max(40, "O endereço precisa ter de 3 a 40 caracteres.")
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Use só letras minúsculas, números e hífen."),
  email: z
    .string({ error: "Informe um e-mail válido." })
    .trim()
    .toLowerCase()
    .pipe(z.email("Informe um e-mail válido.")),
  password: z
    .string({ error: "A senha precisa ter 8 ou mais caracteres." })
    .min(8, "A senha precisa ter 8 ou mais caracteres.")
    .max(200, "Senha muito longa."),
  ownerWhatsapp: phoneSchema("Informe o WhatsApp com DDD (10 ou 11 dígitos)."),
});

const claimSignupSchema = signupSchema
  .pick({ email: true, password: true, ownerWhatsapp: true })
  .extend({ claimToken: z.string({ error: "Verificação inválida." }).min(16, "Verificação inválida.").max(200, "Verificação inválida.") });

const loginSchema = z.object({
  email: z.string({ error: "Informe o e-mail." }).trim().toLowerCase().min(1, "Informe o e-mail."),
  password: z
    .string({ error: "Informe a senha." })
    .min(1, "Informe a senha.")
    .max(200, "E-mail ou senha incorretos."),
});

const MINUTE = 60 * 1000;
const LOGIN_WINDOW_MS = 15 * MINUTE;
const LOGIN_MAX_FAILURES_PER_EMAIL_AND_IP = 5;
const LOGIN_MAX_FAILURES_PER_EMAIL = 50;
const LOGIN_MAX_FAILURES_PER_IP = 30;
const SIGNUP_WINDOW_MS = 60 * MINUTE;
const SIGNUP_MAX_PER_IP = 5;
const SIGNUP_MAX_TAKEN_PER_IP = 20; // failed attempts (e-mail or slug already used) per hour

const slugTaken = () => new ApiError(409, "SLUG_TAKEN", "Esse endereço já está em uso.", { slug: "Esse endereço já está em uso." });
const emailTaken = () => new ApiError(409, "EMAIL_TAKEN", "Esse e-mail já está cadastrado.", { email: "Esse e-mail já está cadastrado." });

/** Creates Owner + CarWash in one transaction and returns the new session cookie. `ipKey` is the hashed client IP. */
export async function signup(
  rawBody: unknown,
  ipKey: string,
): Promise<{ session: OwnerProfile; cookie: string }> {
  const claimToken =
    rawBody && typeof rawBody === "object" && "claimToken" in rawBody && rawBody.claimToken != null
      ? (rawBody as { claimToken: unknown }).claimToken
      : undefined;
  // With a claimToken, carWashName and slug (if sent) are ignored: the existing profile keeps its own.
  const input = claimToken !== undefined ? null : parse(signupSchema, rawBody);
  const claimInput = claimToken !== undefined ? parse(claimSignupSchema, rawBody) : null;
  const email = (input ?? claimInput!).email;
  // Charged before the work: accounts per hour, and failed attempts (taken e-mail/slug) per hour.
  const [accountHit, takenHit] = await consumeHits([
    { bucket: `signup:ip:${ipKey}`, limit: SIGNUP_MAX_PER_IP, windowMs: SIGNUP_WINDOW_MS },
    { bucket: `signup-taken:ip:${ipKey}`, limit: SIGNUP_MAX_TAKEN_PER_IP, windowMs: SIGNUP_WINDOW_MS },
  ]);
  let wasTaken = false;
  try {
    if (input && RESERVED_SLUGS.has(input.slug)) {
      wasTaken = true;
      throw slugTaken();
    }
    const passwordHash = await hashPassword((input ?? claimInput!).password);
    const carWash = input
      ? await db.carWash.create({
          data: {
            slug: input.slug,
            name: input.carWashName,
            ownerWhatsapp: input.ownerWhatsapp,
            owner: { create: { email: input.email, passwordHash } },
          },
          include: { owner: true },
        })
      : await db.$transaction(async (tx) => {
          // Links the imported profile to the new owner; the token is consumed exactly once.
          const claimed = await consumeClaimToken(tx, claimInput!.claimToken);
          return tx.carWash.update({
            where: { id: claimed.id },
            data: {
              status: "ACTIVE", // listed as bookable only once `bookable` is true (service + bay + hours)
              ownerWhatsapp: claimInput!.ownerWhatsapp,
              owner: { create: { email, passwordHash } },
            },
            include: { owner: true },
          });
        });
    const owner = carWash.owner!;
    const cookie = await createSession(owner.id);
    await refundHits([takenHit]); // success: only the account counter stays charged
    return { session: { owner: { id: owner.id, email: owner.email }, carWash }, cookie };
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      wasTaken = true;
      const target = String(error.meta?.target ?? "");
      await refundHits([accountHit]);
      throw target.includes("email") ? emailTaken() : slugTaken();
    }
    // Any other failure created no account: give the account hit back; a failed "taken" keeps its own hit.
    await refundHits(wasTaken ? [accountHit] : [accountHit, takenHit]);
    throw error;
  }
}

// Verified when the e-mail does not exist so response time does not reveal valid e-mails.
let dummyHash: Promise<string> | undefined;

export async function login(
  rawBody: unknown,
  ipKey: string,
): Promise<{ session: OwnerProfile; cookie: string }> {
  const input = parse(loginSchema, rawBody);
  const emailKey = await hashKey("email", input.email);
  const emailAndIpBucket = `login:email-ip:${emailKey}:${ipKey}`;
  const emailBucket = `login:email:${emailKey}`;
  // Every attempt is charged BEFORE the password is checked (atomic, so bursts cannot beat the
  // limit) and given back on success. Blocked attempts never reach the password check, and the
  // path is identical for unknown e-mails.
  const [, , ipHit] = await consumeHits([
    { bucket: emailAndIpBucket, limit: LOGIN_MAX_FAILURES_PER_EMAIL_AND_IP, windowMs: LOGIN_WINDOW_MS },
    { bucket: emailBucket, limit: LOGIN_MAX_FAILURES_PER_EMAIL, windowMs: LOGIN_WINDOW_MS },
    { bucket: `login:ip:${ipKey}`, limit: LOGIN_MAX_FAILURES_PER_IP, windowMs: LOGIN_WINDOW_MS },
  ]);
  const owner = await db.owner.findUnique({
    where: { email: input.email },
    include: { carWash: true },
  });
  dummyHash ??= hashPassword("dummy-password-for-timing");
  // A weak/legacy stored hash verifies faster than the current parameters: run the dummy derivation
  // first so the response time matches an unknown e-mail (SEC-20).
  if (owner && needsRehash(owner.passwordHash)) await verifyPassword(input.password, await dummyHash);
  const valid = await verifyPassword(input.password, owner?.passwordHash ?? (await dummyHash));
  if (!owner || !valid) {
    logSecurity("login_failed", { emailHash: emailKey, ipHash: ipKey });
    throw new ApiError(401, "UNAUTHENTICATED", "E-mail ou senha incorretos.");
  }
  await Promise.all([clearHits(emailAndIpBucket), clearHits(emailBucket), refundHits([ipHit])]);
  if (needsRehash(owner.passwordHash)) {
    // Transparent upgrade of old hashes; a failure here must not break the login.
    await db.owner
      .update({ where: { id: owner.id }, data: { passwordHash: await hashPassword(input.password) } })
      .catch((error) => console.error("Password rehash failed", error));
  }
  const cookie = await createSession(owner.id);
  return {
    session: { owner: { id: owner.id, email: owner.email }, carWash: owner.carWash },
    cookie,
  };
}

/** Deletes the owner, the car wash and all its data (cascade). Requires the current password. */
export async function deleteAccount(session: OwnerSession, rawBody: unknown): Promise<void> {
  const { password } = parse(
    z.object({ password: z.string({ error: "Informe a senha." }).min(1, "Informe a senha.").max(200, "Senha incorreta.") }),
    rawBody,
  );
  // A stolen session must not be able to guess the password: same atomic limiter as the login.
  await consumeHit(`account-delete:owner:${session.owner.id}`, 5, LOGIN_WINDOW_MS);
  const owner = await db.owner.findUnique({ where: { id: session.owner.id } });
  const valid = owner ? await verifyPassword(password, owner.passwordHash) : false;
  if (!owner || !valid) {
    throw new ApiError(401, "INVALID_PASSWORD", "Senha incorreta.", { password: "Senha incorreta." });
  }
  await db.$transaction([
    // Bookings first: they reference service and bay with RESTRICT, which cascades cannot satisfy.
    db.booking.deleteMany({ where: { carWashId: session.carWash.id } }),
    db.carWash.delete({ where: { id: session.carWash.id } }),
  ]);
  await clearHits(`account-delete:owner:${session.owner.id}`);
  logSecurity("account_deleted", { carWashId: session.carWash.id });
}
