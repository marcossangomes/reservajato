import { randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { Prisma, type ClaimKind } from "@prisma/client";
import { z } from "zod";
import { db } from "@/server/db";
import { ApiError, parse } from "@/server/http";
import { consumeHit, hashKey } from "@/server/rateLimit";
import { hmac } from "@/server/secret";
import { logSecurity } from "@/server/securityLog";
import { getVerificationSender, type VerificationChannel, type VerificationNotice } from "@/server/verification/sender";

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
export const CODE_TTL_MS = 15 * MINUTE;
export const CLAIM_TOKEN_TTL_MS = HOUR;
export const MAX_CODE_ATTEMPTS = 3;
export const MAX_SENDS_PER_DAY = 3;
const START_MAX_PER_IP = 10; // per hour
const START_MAX_PER_CNPJ = 5; // per day
const VERIFY_MAX_PER_IP = 30; // per 15 minutes

const cnpjSchema = z
  .string({ error: "Informe o CNPJ." })
  .transform((value) => value.replace(/\D/g, ""))
  .pipe(z.string().regex(/^\d{14}$/, "Informe um CNPJ com 14 dígitos."));

const startSchema = z.object({ cnpj: cnpjSchema });
const claimStartSchema = z.object({
  slug: z.string({ error: "Informe o lava-jato." }).trim().min(1, "Informe o lava-jato.").max(80),
  cnpj: cnpjSchema,
});
const verifySchema = z.object({
  code: z
    .string({ error: "Informe o código de 6 dígitos." })
    .trim()
    .regex(/^\d{6}$/, "Informe o código de 6 dígitos."),
});

export const hashClaimCode = async (claimId: string, code: string) =>
  (await hmac("claim-code", `${claimId}:${code}`)).toString("hex");
export const hashClaimToken = async (token: string) => (await hmac("claim-token", token)).toString("hex");

function safeEqualHex(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  return bufA.length === bufB.length && timingSafeEqual(bufA, bufB);
}

/** "(31) 9****-**25" for phones, "j***@domain.com" for e-mails. */
export function maskDestination(channel: VerificationChannel, destination: string): string {
  if (channel === "EMAIL") {
    const [local, domain = ""] = destination.split("@");
    return `${local.slice(0, 1)}***@${domain}`;
  }
  const digits = destination.replace(/\D/g, "");
  const ddd = digits.slice(0, 2);
  const rest = digits.slice(2);
  const firstDigit = rest.slice(0, 1);
  return `(${ddd}) ${firstDigit}****-**${digits.slice(-2)}`;
}

const isPhone = (value: string | null): value is string => !!value && /^\d{10,11}$/.test(value);
const isEmail = (value: string | null): value is string => !!value && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

const noOfficialContact = () =>
  new ApiError(422, "NO_OFFICIAL_CONTACT", "Não temos um contato oficial para este CNPJ. Fale com o suporte.");

/**
 * True when another non-REMOVED profile has the same official phone (digits only) or e-mail (trimmed, lowercase).
 * Uses the expression indexes `car_wash_official_phone_norm_idx` / `car_wash_official_email_norm_idx`.
 */
async function hasSharedContact(carWashId: string, phone: string | null, email: string | null): Promise<boolean> {
  const normalizedPhone = phone?.replace(/\D/g, "") || null;
  const normalizedEmail = email?.trim().toLowerCase() || null;
  if (!normalizedPhone && !normalizedEmail) return false;
  const rows = await db.$queryRaw<{ one: number }[]>(Prisma.sql`
    SELECT 1 AS one FROM "car_wash" cw
    WHERE cw.id <> ${carWashId} AND cw.status <> 'REMOVED'::"car_wash_status"
      AND (
        ${normalizedPhone}::text IS NOT NULL AND regexp_replace(cw.official_phone, '\\D', '', 'g') = ${normalizedPhone}::text
        OR ${normalizedEmail}::text IS NOT NULL AND lower(btrim(cw.official_email)) = ${normalizedEmail}::text
      )
    LIMIT 1`);
  return rows.length > 0;
}

export interface StartedClaim {
  claimId: string;
  channel: VerificationChannel;
  maskedDestination: string;
}

/** Starts a CLAIM or REMOVAL: checks the CNPJ against the profile and sends a code to the OFFICIAL contact. */
async function startClaim(slug: string, rawCnpj: string, kind: ClaimKind, ipKey: string): Promise<StartedClaim> {
  const cnpj = rawCnpj;
  // Anything that does not match the registry counts only against the IP, so a third party who knows
  // a public CNPJ cannot lock the legitimate owner out (the per-CNPJ bucket is charged after the match).
  try {
    await consumeHit(`claim-start:ip:${ipKey}`, START_MAX_PER_IP, HOUR);
  } catch (error) {
    if (error instanceof ApiError && error.status === 429) throw tooManyForProfile(error);
    throw error;
  }
  const carWash = await db.carWash.findFirst({ where: { slug, status: { in: ["UNCLAIMED", "CLAIM_PENDING"] } } });
  // Same answer for unknown slug, non-claimable profile and wrong CNPJ: the pair is never confirmed.
  if (!carWash || !carWash.cnpj || carWash.cnpj !== cnpj) {
    throw new ApiError(409, "CNPJ_MISMATCH", "Esse CNPJ não confere com o cadastro deste lava-jato.", { cnpj: "CNPJ não confere." });
  }
  try {
    await consumeHit(`claim-start:cnpj:${await hashKey("claim-cnpj", cnpj)}`, START_MAX_PER_CNPJ, DAY);
  } catch (error) {
    if (error instanceof ApiError && error.status === 429) throw tooManyForProfile(error);
    throw error;
  }
  // The destination always comes from the registry (never from the request). Phone wins over e-mail.
  let channel: VerificationChannel;
  let destination: string;
  if (isPhone(carWash.officialPhone)) {
    channel = "PHONE";
    destination = carWash.officialPhone;
  } else if (isEmail(carWash.officialEmail)) {
    channel = "EMAIL";
    destination = carWash.officialEmail;
  } else {
    throw noOfficialContact();
  }
  // A contact shared with another profile (chain, accountant) cannot prove ownership of this one.
  // Only CLAIM is blocked; REMOVAL keeps working by code. Same answer as "no contact": nothing is revealed.
  if (kind === "CLAIM" && (await hasSharedContact(carWash.id, carWash.officialPhone, carWash.officialEmail))) {
    logSecurity("claim_blocked", { reason: "shared_contact", carWashId: carWash.id });
    throw noOfficialContact();
  }

  const now = new Date();
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const claimId = `cl_${randomBytes(12).toString("hex")}`;
  const codeHash = await hashClaimCode(claimId, code);
  await db.$transaction(async (tx) => {
    await tx.$executeRaw(Prisma.sql`SELECT pg_advisory_xact_lock(hashtext(${`claim:${carWash.id}`}))`);
    const active = await tx.carWashClaim.findFirst({
      where: { carWashId: carWash.id, verifiedAt: null, consumedAt: null, expiresAt: { gt: now }, attempts: { lt: MAX_CODE_ATTEMPTS } },
    });
    if (active) throw new ApiError(409, "CLAIM_IN_PROGRESS", "Já existe um código ativo para este lava-jato. Aguarde ele expirar para pedir outro.");
    const sendsToday = await tx.carWashClaim.count({
      where: { carWashId: carWash.id, createdAt: { gt: new Date(now.getTime() - DAY) } },
    });
    if (sendsToday >= MAX_SENDS_PER_DAY) {
      throw new ApiError(429, "TOO_MANY_ATTEMPTS", "Limite diário de códigos atingido. Tente de novo amanhã ou fale com o suporte.", undefined, undefined, {
        "Retry-After": String(DAY / 1000),
      });
    }
    await tx.carWashClaim.create({
      data: {
        id: claimId,
        carWashId: carWash.id,
        kind,
        cnpj,
        channel,
        codeHash,
        sendsToday: sendsToday + 1,
        expiresAt: new Date(now.getTime() + CODE_TTL_MS),
        ipHash: ipKey,
      },
    });
  });
  try {
    await getVerificationSender(channel).send({ channel, destination, code, purpose: kind });
  } catch {
    // Invalidate the unusable code so the owner can retry (the daily send count still includes it).
    await db.carWashClaim.update({ where: { id: claimId }, data: { expiresAt: now } });
    logSecurity("claim_send_failed", { channel });
    throw new ApiError(502, "SEND_FAILED", "Não foi possível enviar o código agora. Tente de novo em instantes.");
  }
  logSecurity("claim_started", { kind, channel });
  return { claimId, channel, maskedDestination: maskDestination(channel, destination) };
}

export async function startClaimFromBody(rawBody: unknown, ipKey: string): Promise<StartedClaim> {
  const { slug, cnpj } = parse(claimStartSchema, rawBody);
  return startClaim(slug, cnpj, "CLAIM", ipKey);
}

export async function startRemovalRequest(slug: string, rawBody: unknown, ipKey: string): Promise<StartedClaim> {
  const { cnpj } = parse(startSchema, rawBody);
  return startClaim(slug, cnpj, "REMOVAL", ipKey);
}

/** Keeps the Retry-After of the generic 429 but points the owner to support. */
const tooManyForProfile = (error: ApiError) =>
  new ApiError(429, "TOO_MANY_ATTEMPTS", `${error.message} Fale com o suporte.`, undefined, undefined, error.headers);

/** Sends the "was it not you?" notice to the official contact. A failure is logged and never breaks the flow. */
async function sendNotice(carWashId: string, channel: VerificationChannel, event: VerificationNotice["event"]): Promise<void> {
  try {
    const carWash = await db.carWash.findUnique({ where: { id: carWashId }, select: { officialPhone: true, officialEmail: true } });
    const destination = channel === "PHONE" ? carWash?.officialPhone : carWash?.officialEmail;
    if (!destination) return;
    await getVerificationSender(channel).notify({ channel, destination, event });
  } catch {
    logSecurity("claim_notice_failed", { channel, event });
  }
}

const expired = () => new ApiError(410, "CLAIM_EXPIRED", "Esse código expirou. Peça um novo.");

/**
 * Verifies the code. CLAIM -> `{ claimToken }`; REMOVAL -> profile becomes REMOVED and `{ removed: true }`.
 * The third wrong code invalidates the claim.
 */
export async function verifyClaim(
  claimId: string,
  rawBody: unknown,
  ipKey: string,
): Promise<{ claimToken: string } | { removed: true }> {
  const { code } = parse(verifySchema, rawBody);
  await consumeHit(`claim-verify:ip:${ipKey}`, VERIFY_MAX_PER_IP, 15 * MINUTE);
  const submittedHash = await hashClaimCode(claimId, code);
  // Failures are returned (not thrown) so the attempt counter commits before the error is reported.
  type Outcome = { error: ApiError } | { ok: { claimToken: string } | { removed: true } };
  let notice: { carWashId: string; channel: VerificationChannel; event: VerificationNotice["event"] } | undefined;
  const outcome = await db.$transaction(async (tx): Promise<Outcome> => {
    await tx.$executeRaw(Prisma.sql`SELECT pg_advisory_xact_lock(hashtext(${`claim-verify:${claimId}`}))`);
    const claim = await tx.carWashClaim.findUnique({ where: { id: claimId } });
    if (!claim) throw new ApiError(404, "NOT_FOUND", "Pedido não encontrado.");
    const now = new Date();
    if (claim.verifiedAt || claim.consumedAt || claim.expiresAt <= now || claim.attempts >= MAX_CODE_ATTEMPTS) return { error: expired() };
    if (!safeEqualHex(claim.codeHash, submittedHash)) {
      const attempts = claim.attempts + 1;
      await tx.carWashClaim.update({ where: { id: claim.id }, data: { attempts } });
      logSecurity("claim_wrong_code", { attempts });
      notice = { carWashId: claim.carWashId, channel: claim.channel, event: "WRONG_CODE" };
      return {
        error:
          attempts >= MAX_CODE_ATTEMPTS
            ? expired()
            : new ApiError(400, "INVALID_CODE", "Código incorreto.", { code: "Código incorreto." }),
      };
    }
    if (claim.kind === "REMOVAL") {
      await tx.carWashClaim.update({ where: { id: claim.id }, data: { verifiedAt: now, consumedAt: now } });
      await tx.carWash.updateMany({
        where: { id: claim.carWashId, status: { in: ["UNCLAIMED", "CLAIM_PENDING"] } },
        data: { status: "REMOVED" },
      });
      logSecurity("claim_removal_done", {});
      notice = { carWashId: claim.carWashId, channel: claim.channel, event: "REMOVAL_DONE" };
      return { ok: { removed: true as const } };
    }
    const claimToken = randomBytes(32).toString("hex");
    await tx.carWashClaim.update({
      where: { id: claim.id },
      data: { verifiedAt: now, claimTokenHash: await hashClaimToken(claimToken) },
    });
    logSecurity("claim_verified", {});
    notice = { carWashId: claim.carWashId, channel: claim.channel, event: "CLAIM_DONE" };
    return { ok: { claimToken } };
  });
  // After the commit, and never allowed to fail the request.
  if (notice) await sendNotice(notice.carWashId, notice.channel, notice.event);
  if ("error" in outcome) throw outcome.error;
  return outcome.ok;
}

/** Marks the claim token as consumed and returns the car wash it unlocks; used inside the signup transaction. */
export async function consumeClaimToken(tx: Prisma.TransactionClient, claimToken: string) {
  const tokenHash = await hashClaimToken(claimToken);
  const invalid = () => new ApiError(400, "INVALID_CLAIM_TOKEN", "Verificação inválida ou expirada. Comece a ativação de novo.");
  const claim = await tx.carWashClaim.findUnique({ where: { claimTokenHash: tokenHash } });
  if (!claim || claim.kind !== "CLAIM" || !claim.verifiedAt || claim.consumedAt) throw invalid();
  if (claim.verifiedAt.getTime() + CLAIM_TOKEN_TTL_MS <= Date.now()) throw invalid();
  const consumed = await tx.carWashClaim.updateMany({ where: { id: claim.id, consumedAt: null }, data: { consumedAt: new Date() } });
  if (consumed.count !== 1) throw invalid();
  const carWash = await tx.carWash.findFirst({
    where: { id: claim.carWashId, status: { in: ["UNCLAIMED", "CLAIM_PENDING"] }, owner: null },
  });
  if (!carWash) throw invalid();
  return carWash;
}
