/**
 * API integration tests for US18: unclaimed profiles, ownership activation (claim) and removal.
 * Contract: docs/api.md, "Público (cliente, sem login)" (status US18, interest, claims, removal-request).
 *
 * Verification codes are never returned nor logged, so the tests spy on the sender
 * (src/server/verification/sender.ts) to read the code that would reach the official contact.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as listDirectoryRoute } from "@/app/api/public/car-washes/route";
import { POST as interestRoute } from "@/app/api/public/car-washes/[slug]/interest/route";
import { POST as removalRequestRoute } from "@/app/api/public/car-washes/[slug]/removal-request/route";
import { POST as startClaimRoute } from "@/app/api/public/claims/route";
import { POST as verifyClaimRoute } from "@/app/api/public/claims/[claimId]/verify/route";
import sitemap from "@/app/sitemap";
import { listIndexableCarWashSlugs } from "@/server/public/carWash";
import { emailSender, logSender, type VerificationMessage, type VerificationNotice } from "@/server/verification/sender";
import { addDays, toLocalDate, weekdayOf } from "../helpers/time";
import { signup } from "./helpers/ownerApi";
import { createP8CarWash } from "./helpers/p8CarWash";
import { at, bookingBody, getCarWash, getDays, getSlots, postBooking } from "./helpers/publicApi";
import { runReceitaImport, writeReceitaFixture } from "./helpers/receitaFixture";
import { normalizeIp } from "@/server/rateLimit";
import { purgeExpiredData } from "@/server/maintenance/purge";
import { db, isTestDatabaseConfigured, resetDatabase } from "./helpers/testDatabase";

const BASE_URL = "http://localhost";

const OFFICIAL_PHONE = "31987654325";
const OFFICIAL_EMAIL = "joao@dominio.com";
const CNPJ = "12345678000195";
const CNPJ_MASKED_INPUT = "12.345.678/0001-95";
const OTHER_CNPJ = "98765432000110";

type Status = "ACTIVE" | "UNCLAIMED" | "CLAIM_PENDING" | "REMOVED";

interface Json {
  status: number;
  body: Record<string, unknown> & { error?: { code: string; message: string; fields?: Record<string, string> } };
  text: string;
}

async function toJson(response: Response): Promise<Json> {
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : {}, text };
}

function slugContext(slug: string) {
  return { params: Promise.resolve({ slug }) } as never;
}

function postRequest(path: string, body?: unknown, ip = "203.0.113.10"): Request {
  return new Request(`${BASE_URL}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": ip },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

async function postInterest(slug: string, ip = "203.0.113.10") {
  return toJson(await interestRoute(postRequest(`/api/public/car-washes/${slug}/interest`, undefined, ip), slugContext(slug)));
}

async function startClaim(body: unknown, ip?: string) {
  return toJson(await startClaimRoute(postRequest("/api/public/claims", body, ip)));
}

async function startRemoval(slug: string, body: unknown, ip?: string) {
  return toJson(
    await removalRequestRoute(postRequest(`/api/public/car-washes/${slug}/removal-request`, body, ip), slugContext(slug)),
  );
}

async function verifyClaim(claimId: string, code: string, ip?: string) {
  return toJson(
    await verifyClaimRoute(postRequest(`/api/public/claims/${claimId}/verify`, { code }, ip), {
      params: Promise.resolve({ claimId }),
    } as never),
  );
}

async function listDirectory(query = "") {
  const response = await listDirectoryRoute(new Request(`${BASE_URL}/api/public/car-washes${query}`));
  return toJson(response) as Promise<Json & { body: { carWashes: { slug: string; status: string }[] } }>;
}

interface UnclaimedOptions {
  slug: string;
  name?: string;
  status?: Status;
  cnpj?: string | null;
  officialPhone?: string | null;
  officialEmail?: string | null;
  latitude?: number;
  longitude?: number;
}

/** Imported-like profile (no services, bays or hours), as prisma/scripts/import-receita.mjs creates it. */
async function createImportedProfile(options: UnclaimedOptions) {
  return db.carWash.create({
    data: {
      slug: options.slug,
      name: options.name ?? `Lava-jato ${options.slug}`,
      ownerWhatsapp: "",
      addressLine: "Rua dos Testes, 100",
      neighborhood: "Savassi",
      city: "Belo Horizonte",
      state: "MG",
      latitude: options.latitude,
      longitude: options.longitude,
      status: options.status ?? "UNCLAIMED",
      source: "receita",
      sourceId: options.cnpj ?? undefined,
      cnpj: options.cnpj === undefined ? CNPJ : options.cnpj,
      officialPhone: options.officialPhone === undefined ? OFFICIAL_PHONE : options.officialPhone,
      officialEmail: options.officialEmail === undefined ? OFFICIAL_EMAIL : options.officialEmail,
      importedAt: new Date(),
    },
  });
}

/** First Monday strictly after today (Sao Paulo), when the P8 car wash is open 08:00-18:00. */
function nextMonday(): string {
  let date = addDays(toLocalDate(new Date()), 1);
  while (weekdayOf(date) !== 1) date = addDays(date, 1);
  return date;
}

/** Captures every code handed to the verification senders (log for PHONE, e-mail stub for EMAIL). */
function captureCodes(): VerificationMessage[] {
  const sent: VerificationMessage[] = [];
  vi.spyOn(logSender, "send").mockImplementation(async (message) => {
    sent.push(message);
  });
  vi.spyOn(emailSender, "send").mockImplementation(async (message) => {
    sent.push(message);
  });
  return sent;
}

/** Captures every "was it not you?" notice handed to the senders (never carries a code). */
function captureNotices(): VerificationNotice[] {
  const notices: VerificationNotice[] = [];
  vi.spyOn(logSender, "notify").mockImplementation(async (notice) => {
    notices.push(notice);
  });
  vi.spyOn(emailSender, "notify").mockImplementation(async (notice) => {
    notices.push(notice);
  });
  return notices;
}

/** A 6-digit code different from `code`. */
function wrongCodeFor(code: string): string {
  return code === "000000" ? "111111" : "000000";
}

describe.skipIf(!isTestDatabaseConfigured())("US18 unclaimed profiles, activation and removal", () => {
  beforeEach(async () => {
    await resetDatabase();
    delete process.env.VERIFICATION_PROVIDER;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  describe("R10-1 regression: only ACTIVE profiles are public, bookable and indexable", () => {
    /**
     * One fully configured car wash (services, bays, business hours) per status, so any
     * blocking can only come from the status, never from missing configuration.
     */
    async function createOnePerStatus() {
      const result: Record<Status, Awaited<ReturnType<typeof createP8CarWash>>> = {} as never;
      const statuses: Status[] = ["ACTIVE", "UNCLAIMED", "CLAIM_PENDING", "REMOVED"];
      for (const [index, status] of statuses.entries()) {
        const slug = `status-${status.toLowerCase().replace("_", "-")}`;
        const created = await createP8CarWash({ slug });
        await db.carWash.update({
          where: { id: created.carWashId },
          data: {
            status,
            city: "Belo Horizonte",
            state: "MG",
            cnpj: `1111111100010${index}`,
            officialPhone: OFFICIAL_PHONE,
            officialEmail: OFFICIAL_EMAIL,
          },
        });
        result[status] = created;
      }
      return result;
    }

    it("GET by slug hides contacts, hours and services for UNCLAIMED and CLAIM_PENDING and returns 404 for REMOVED", async () => {
      const byStatus = await createOnePerStatus();

      const active = await getCarWash(byStatus.ACTIVE.slug);
      expect(active.status).toBe(200);
      expect(active.body.carWash).toMatchObject({ status: "ACTIVE", acceptingBookings: true });
      expect(active.body.services.length).toBeGreaterThan(0);

      for (const status of ["UNCLAIMED", "CLAIM_PENDING"] as const) {
        const response = await getCarWash(byStatus[status].slug);
        expect(response.status, status).toBe(200);
        const carWash = response.body.carWash as unknown as Record<string, unknown>;
        expect(carWash).toMatchObject({
          status: "UNCLAIMED",
          acceptingBookings: false,
          ownerWhatsapp: null,
          instagram: null,
          about: null,
        });
        expect(carWash).not.toHaveProperty("timezone");
        expect(carWash).not.toHaveProperty("officialPhone");
        expect(carWash).not.toHaveProperty("officialEmail");
        expect(carWash).not.toHaveProperty("cnpj");
        expect(response.body.services).toEqual([]);
        expect((response.body as unknown as { businessHours: unknown[] }).businessHours).toEqual([]);
        const raw = JSON.stringify(response.body);
        expect(raw).not.toContain(OFFICIAL_PHONE);
        expect(raw).not.toContain(OFFICIAL_EMAIL);
        expect(raw).not.toContain("11999990000"); // P8 owner WhatsApp
      }

      const removed = await getCarWash(byStatus.REMOVED.slug);
      expect(removed.status).toBe(404);
      expect(removed.body.error?.code).toBe("NOT_FOUND");
    });

    it("days, slots and POST booking answer 404 for every status other than ACTIVE", async () => {
      const byStatus = await createOnePerStatus();
      const monday = nextMonday();

      const activeDays = await getDays(byStatus.ACTIVE.slug, byStatus.ACTIVE.simpleWashId);
      expect(activeDays.status).toBe(200);
      const activeSlots = await getSlots(byStatus.ACTIVE.slug, byStatus.ACTIVE.simpleWashId, monday);
      expect(activeSlots.status).toBe(200);
      expect(activeSlots.body.slots.length).toBeGreaterThan(0);

      for (const status of ["UNCLAIMED", "CLAIM_PENDING", "REMOVED"] as const) {
        const carWash = byStatus[status];
        const days = await getDays(carWash.slug, carWash.simpleWashId);
        expect(days.status, `days ${status}`).toBe(404);
        const slots = await getSlots(carWash.slug, carWash.simpleWashId, monday);
        expect(slots.status, `slots ${status}`).toBe(404);
        const booking = await postBooking(carWash.slug, bookingBody(carWash.simpleWashId, at(monday, "09:00")));
        expect(booking.status, `booking ${status}`).toBe(404);
      }
      expect(await db.booking.count({ where: { carWashId: { not: byStatus.ACTIVE.carWashId } } })).toBe(0);
    });

    it("sitemap and the indexable list contain only ACTIVE profiles", async () => {
      const byStatus = await createOnePerStatus();

      const indexable = await listIndexableCarWashSlugs();
      expect(indexable.map((row) => row.slug)).toEqual([byStatus.ACTIVE.slug]);

      const urls = (await sitemap()).map((entry) => entry.url).filter((url) => url.includes("/l/"));
      expect(urls).toHaveLength(1);
      expect(urls[0]).toMatch(new RegExp(`/l/${byStatus.ACTIVE.slug}$`));
    });

    it("search lists ACTIVE before UNCLAIMED even when the UNCLAIMED one is closer or more relevant, and never REMOVED", async () => {
      // ACTIVE in Sao Paulo (far); UNCLAIMED and REMOVED in Belo Horizonte (where the customer is).
      const active = await createP8CarWash({ slug: "brilho-active" });
      await db.carWash.update({
        where: { id: active.carWashId },
        data: {
          name: "Auto Center Ativo",
          neighborhood: "Bairro Brilho",
          city: "Belo Horizonte",
          state: "MG",
          latitude: -23.55,
          longitude: -46.63,
        },
      });
      await createImportedProfile({
        slug: "lava-jato-unclaimed",
        name: "Lava Jato Lavagem Brilho",
        latitude: -19.93,
        longitude: -43.94,
      });
      await createImportedProfile({
        slug: "lava-jato-removed",
        name: "Lava Jato Lavagem Brilho Removido",
        status: "REMOVED",
        cnpj: OTHER_CNPJ,
        latitude: -19.931,
        longitude: -43.941,
      });

      const plain = await listDirectory();
      expect(plain.status).toBe(200);
      expect(plain.body.carWashes.map((c) => [c.slug, c.status])).toEqual([
        ["brilho-active", "ACTIVE"],
        ["lava-jato-unclaimed", "UNCLAIMED"],
      ]);
      const unclaimedItem = plain.body.carWashes[1] as unknown as Record<string, unknown>;
      expect(unclaimedItem).toMatchObject({ minPriceCents: null, serviceCount: 0, services: [], about: null });
      expect(JSON.stringify(plain.body)).not.toContain(OFFICIAL_PHONE);
      expect(JSON.stringify(plain.body)).not.toContain(OFFICIAL_EMAIL);

      // "brilho" is in the UNCLAIMED name (high relevance) but only in the ACTIVE neighborhood: ACTIVE still comes first.
      const relevance = await listDirectory("?q=brilho");
      expect(relevance.body.carWashes.map((c) => c.slug)).toEqual(["brilho-active", "lava-jato-unclaimed"]);

      // Customer in Belo Horizonte with a city filter: UNCLAIMED is ~0 km, ACTIVE ~500 km away.
      const nearby = await listDirectory("?city=Belo%20Horizonte&lat=-19.93&lng=-43.94");
      expect(nearby.body.carWashes.map((c) => c.slug)).toEqual(["brilho-active", "lava-jato-unclaimed"]);

      // Pure "near me": nothing ACTIVE within 5 km, so only the UNCLAIMED profile shows; REMOVED never does.
      const nearMe = await listDirectory("?lat=-19.93&lng=-43.94");
      expect(nearMe.body.carWashes.map((c) => c.slug)).not.toContain("lava-jato-removed");

      const removedByName = await listDirectory("?q=removido");
      expect(removedByName.body.carWashes).toEqual([]);
    });
  });

  describe("interest (\"Quero reservar aqui\")", () => {
    it("answers 204 and counts only once per IP, profile and 24 h", async () => {
      const profile = await createImportedProfile({ slug: "interest-unclaimed" });

      const first = await postInterest(profile.slug, "198.51.100.1");
      expect(first.status).toBe(204);
      expect(first.text).toBe("");
      const repeat = await postInterest(profile.slug, "198.51.100.1");
      expect(repeat.status).toBe(204);
      expect((await db.carWash.findUniqueOrThrow({ where: { id: profile.id } })).interestCount).toBe(1);

      // Another device/IP counts again.
      expect((await postInterest(profile.slug, "198.51.100.2")).status).toBe(204);
      expect((await db.carWash.findUniqueOrThrow({ where: { id: profile.id } })).interestCount).toBe(2);

      // The public GET exposes the counter.
      const publicView = await getCarWash(profile.slug);
      expect((publicView.body.carWash as unknown as { interestCount: number }).interestCount).toBe(2);

      // 24 h later the same IP counts again (only Date is faked so Prisma keeps working).
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date(Date.now() + 24 * 60 * 60 * 1000 + 60_000));
      expect((await postInterest(profile.slug, "198.51.100.1")).status).toBe(204);
      expect((await db.carWash.findUniqueOrThrow({ where: { id: profile.id } })).interestCount).toBe(3);
    });

    it("never stores the raw IP", async () => {
      const profile = await createImportedProfile({ slug: "interest-privacy" });
      await postInterest(profile.slug, "198.51.100.77");
      const hits = await db.rateLimitHit.findMany();
      expect(hits.length).toBeGreaterThan(0);
      for (const hit of hits) expect(hit.bucket).not.toContain("198.51.100.77");
    });

    it("answers 404 for ACTIVE, REMOVED and unknown slugs", async () => {
      const active = await createP8CarWash({ slug: "interest-active" });
      await createImportedProfile({ slug: "interest-removed", status: "REMOVED" });
      expect((await postInterest(active.slug)).status).toBe(404);
      expect((await postInterest("interest-removed")).status).toBe(404);
      expect((await postInterest("does-not-exist")).status).toBe(404);
    });
  });

  describe("activation: POST /api/public/claims and verify", () => {
    it("rejects a wrong CNPJ with a generic error that reveals no contact data", async () => {
      const sent = captureCodes();
      await createImportedProfile({ slug: "claim-wrong-cnpj" });

      const response = await startClaim({ slug: "claim-wrong-cnpj", cnpj: OTHER_CNPJ });
      expect(response.status).toBe(409);
      expect(response.body.error?.code).toBe("CNPJ_MISMATCH");
      expect(response.body.error?.message).toMatch(/CNPJ/);
      expect(response.text).not.toMatch(/\*\*\*/);
      expect(response.text).not.toContain("dominio.com");
      expect(sent).toHaveLength(0);
      expect(await db.carWashClaim.count()).toBe(0);
    });

    it("validates the CNPJ and slug and answers the same 409 CNPJ_MISMATCH for ACTIVE, REMOVED and unknown profiles", async () => {
      captureCodes();
      await createP8CarWash({ slug: "claim-active" });
      await db.carWash.update({ where: { slug: "claim-active" }, data: { cnpj: CNPJ } });
      await createImportedProfile({ slug: "claim-removed", status: "REMOVED", cnpj: OTHER_CNPJ });

      const shortCnpj = await startClaim({ slug: "claim-active", cnpj: "1234567800019" });
      expect(shortCnpj.status).toBe(400);
      expect(shortCnpj.body.error?.fields).toHaveProperty("cnpj");
      const noSlug = await startClaim({ cnpj: CNPJ });
      expect(noSlug.status).toBe(400);
      expect(noSlug.body.error?.fields).toHaveProperty("slug");

      // R12-4: the answer never reveals whether the slug exists or which status it has.
      for (const body of [
        { slug: "claim-active", cnpj: CNPJ },
        { slug: "claim-removed", cnpj: OTHER_CNPJ },
        { slug: "nope", cnpj: CNPJ },
      ]) {
        const response = await startClaim(body);
        expect(response.status, body.slug).toBe(409);
        expect(response.body.error?.code, body.slug).toBe("CNPJ_MISMATCH");
        const removal = await startRemoval(body.slug, { cnpj: body.cnpj });
        expect(removal.status, `removal ${body.slug}`).toBe(409);
        expect(removal.body.error?.code, `removal ${body.slug}`).toBe("CNPJ_MISMATCH");
      }
      expect(await db.carWashClaim.count()).toBe(0);
    });

    it("with the right CNPJ (masked input) sends a 6-digit code to the official phone and returns it masked", async () => {
      const sent = captureCodes();
      const profile = await createImportedProfile({ slug: "claim-phone" });

      const response = await startClaim({ slug: profile.slug, cnpj: CNPJ_MASKED_INPUT });
      expect(response.status).toBe(201);
      expect(response.body).toEqual({
        claimId: expect.any(String),
        channel: "PHONE",
        maskedDestination: "(31) 9****-**25",
      });
      expect(sent).toHaveLength(1);
      expect(sent[0]).toMatchObject({ channel: "PHONE", destination: OFFICIAL_PHONE, purpose: "CLAIM" });
      expect(sent[0].code).toMatch(/^\d{6}$/);
      expect(response.text).not.toContain(sent[0].code);

      // Only the hash of the code is stored.
      const claim = await db.carWashClaim.findUniqueOrThrow({ where: { id: response.body.claimId as string } });
      expect(claim.codeHash).not.toContain(sent[0].code);
      expect(claim.kind).toBe("CLAIM");
      // Contract (docs/api.md): the public profile stays UNCLAIMED while the claim is pending.
      expect((await getCarWash(profile.slug)).body.carWash).toMatchObject({ status: "UNCLAIMED" });
    });

    it("uses the official e-mail (masked) when there is no official phone", async () => {
      const sent = captureCodes();
      await createImportedProfile({ slug: "claim-email", officialPhone: null });
      const response = await startClaim({ slug: "claim-email", cnpj: CNPJ });
      expect(response.status).toBe(201);
      expect(response.body).toMatchObject({ channel: "EMAIL", maskedDestination: "j***@dominio.com" });
      expect(sent[0]).toMatchObject({ channel: "EMAIL", destination: OFFICIAL_EMAIL });
    });

    it("ignores any contact sent by the user: the code always goes to the official contact", async () => {
      const sent = captureCodes();
      await createImportedProfile({ slug: "claim-injected" });
      const response = await startClaim({
        slug: "claim-injected",
        cnpj: CNPJ,
        phone: "11911112222",
        email: "attacker@evil.test",
        destination: "11911112222",
      });
      expect(response.status).toBe(201);
      expect(sent).toHaveLength(1);
      expect(sent[0].destination).toBe(OFFICIAL_PHONE);
    });

    it("the log sender never writes the code or the full destination", async () => {
      const info = vi.spyOn(console, "info").mockImplementation(() => {});
      await logSender.send({ channel: "PHONE", destination: OFFICIAL_PHONE, code: "482913", purpose: "CLAIM" });
      const logged = info.mock.calls.flat().join(" ");
      expect(logged).not.toContain("482913");
      expect(logged).not.toContain(OFFICIAL_PHONE);
      expect(logged).toContain("***25");
    });

    it("sends people without an official contact to support and creates no claim", async () => {
      const sent = captureCodes();
      await createImportedProfile({ slug: "claim-no-contact", officialPhone: null, officialEmail: null });
      const response = await startClaim({ slug: "claim-no-contact", cnpj: CNPJ });
      expect(response.status).toBe(422);
      expect(response.body.error?.code).toBe("NO_OFFICIAL_CONTACT");
      expect(response.body.error?.message).toMatch(/suporte/i);
      expect(sent).toHaveLength(0);
      expect(await db.carWashClaim.count()).toBe(0);
      expect((await db.carWash.findUniqueOrThrow({ where: { slug: "claim-no-contact" } })).status).toBe("UNCLAIMED");
    });

    it("the right code returns a claimToken, the code cannot be reused and the token works only once at signup", async () => {
      const sent = captureCodes();
      const profile = await createImportedProfile({ slug: "claim-success" });
      const started = await startClaim({ slug: profile.slug, cnpj: CNPJ });
      const claimId = started.body.claimId as string;

      const verified = await verifyClaim(claimId, sent[0].code);
      expect(verified.status).toBe(200);
      expect(verified.body.claimToken).toMatch(/^[0-9a-f]{32,}$/);
      const claimToken = verified.body.claimToken as string;
      const stored = await db.carWashClaim.findUniqueOrThrow({ where: { id: claimId } });
      expect(stored.claimTokenHash).not.toBe(claimToken);

      // Same code again: already used.
      const reused = await verifyClaim(claimId, sent[0].code);
      expect(reused.status).toBe(410);
      expect(reused.body.error?.code).toBe("CLAIM_EXPIRED");

      const first = await signup({
        claimToken,
        email: "owner@claimed.test",
        password: "correct-horse-42",
        ownerWhatsapp: "31999998888",
        carWashName: "Ignored name",
        slug: "ignored-slug",
      });
      expect(first.status).toBe(201);
      const claimed = await db.carWash.findUniqueOrThrow({ where: { id: profile.id }, include: { owner: true } });
      expect(claimed.owner?.email).toBe("owner@claimed.test");
      expect(claimed.slug).toBe(profile.slug);
      expect(claimed.name).toBe(profile.name);
      expect(await db.carWash.count({ where: { slug: "ignored-slug" } })).toBe(0);

      // Not configured yet: never bookable nor listed as bookable / indexable.
      const view = await getCarWash(profile.slug);
      expect(view.body.carWash).toMatchObject({ acceptingBookings: false });
      expect((await listDirectory()).body.carWashes.map((c) => c.slug)).not.toContain(profile.slug);
      expect((await listIndexableCarWashSlugs()).map((row) => row.slug)).not.toContain(profile.slug);

      // Token reuse (even with another e-mail and IP) is rejected.
      const second = await signup({
        claimToken,
        email: "someone-else@claimed.test",
        password: "correct-horse-42",
        ownerWhatsapp: "31999997777",
      });
      expect(second.status).toBe(400);
      expect(second.body.error?.code).toBe("INVALID_CLAIM_TOKEN");
      expect(await db.owner.count()).toBe(1);
    });

    it("rejects a claimToken older than 1 hour", async () => {
      const sent = captureCodes();
      await createImportedProfile({ slug: "claim-token-old" });
      const started = await startClaim({ slug: "claim-token-old", cnpj: CNPJ });
      const verified = await verifyClaim(started.body.claimId as string, sent[0].code);
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date(Date.now() + 60 * 60 * 1000 + 1000));
      const late = await signup({
        claimToken: verified.body.claimToken,
        email: "late@claimed.test",
        password: "correct-horse-42",
        ownerWhatsapp: "31999998888",
      });
      expect(late.status).toBe(400);
      expect(late.body.error?.code).toBe("INVALID_CLAIM_TOKEN");
    });

    it("the third wrong code invalidates the code, even for the right code afterwards", async () => {
      const sent = captureCodes();
      await createImportedProfile({ slug: "claim-attempts" });
      const started = await startClaim({ slug: "claim-attempts", cnpj: CNPJ });
      const claimId = started.body.claimId as string;
      const wrong = wrongCodeFor(sent[0].code);

      const first = await verifyClaim(claimId, wrong);
      expect(first.status).toBe(400);
      expect(first.body.error?.code).toBe("INVALID_CODE");
      const second = await verifyClaim(claimId, wrong);
      expect(second.status).toBe(400);
      expect(second.body.error?.code).toBe("INVALID_CODE");
      const third = await verifyClaim(claimId, wrong);
      expect(third.status).toBe(410);
      expect(third.body.error?.code).toBe("CLAIM_EXPIRED");

      const right = await verifyClaim(claimId, sent[0].code);
      expect(right.status).toBe(410);
      expect(right.body).not.toHaveProperty("claimToken");
    });

    it("validates the code format and returns 404 for an unknown claimId", async () => {
      captureCodes();
      await createImportedProfile({ slug: "claim-format" });
      const started = await startClaim({ slug: "claim-format", cnpj: CNPJ });
      const claimId = started.body.claimId as string;
      for (const code of ["12345", "1234567", "abcdef"]) {
        const response = await verifyClaim(claimId, code);
        expect(response.status, code).toBe(400);
        expect(response.body.error?.code, code).toBe("VALIDATION_ERROR");
      }
      // Format errors do not burn attempts.
      expect((await db.carWashClaim.findUniqueOrThrow({ where: { id: claimId } })).attempts).toBe(0);
      expect((await verifyClaim("cl_does_not_exist", "123456")).status).toBe(404);
    });

    it("the code is valid for 15 minutes and expires after that", async () => {
      const sent = captureCodes();
      await createImportedProfile({ slug: "claim-ttl-ok" });
      await createImportedProfile({
        slug: "claim-ttl-late",
        cnpj: OTHER_CNPJ,
        officialPhone: "31987659999",
        officialEmail: "other-ttl@dominio.com",
      });
      const start = new Date();
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(start);
      const onTime = await startClaim({ slug: "claim-ttl-ok", cnpj: CNPJ });
      const late = await startClaim({ slug: "claim-ttl-late", cnpj: OTHER_CNPJ });

      vi.setSystemTime(new Date(start.getTime() + 14 * 60 * 1000 + 50 * 1000));
      expect((await verifyClaim(onTime.body.claimId as string, sent[0].code)).status).toBe(200);

      vi.setSystemTime(new Date(start.getTime() + 15 * 60 * 1000 + 1000));
      const expired = await verifyClaim(late.body.claimId as string, sent[1].code);
      expect(expired.status).toBe(410);
      expect(expired.body.error?.code).toBe("CLAIM_EXPIRED");
    });

    it("blocks a second request while another code is active, and allows a new one after it expires", async () => {
      captureCodes();
      await createImportedProfile({ slug: "claim-in-progress" });
      const first = await startClaim({ slug: "claim-in-progress", cnpj: CNPJ });
      expect(first.status).toBe(201);

      const second = await startClaim({ slug: "claim-in-progress", cnpj: CNPJ }, "203.0.113.99");
      expect(second.status).toBe(409);
      expect(second.body.error?.code).toBe("CLAIM_IN_PROGRESS");
      expect(second.body.error?.message).toBeTruthy();

      // A removal request on the same profile is also blocked while the claim is active.
      const removal = await startRemoval("claim-in-progress", { cnpj: CNPJ });
      expect(removal.status).toBe(409);

      await db.carWashClaim.update({ where: { id: first.body.claimId as string }, data: { expiresAt: new Date(Date.now() - 1000) } });
      expect((await startClaim({ slug: "claim-in-progress", cnpj: CNPJ })).status).toBe(201);
    });

    it("lets only one of two parallel requests start a claim", async () => {
      const sent = captureCodes();
      await createImportedProfile({ slug: "claim-race" });
      const results = await Promise.all([
        startClaim({ slug: "claim-race", cnpj: CNPJ }, "203.0.113.1"),
        startClaim({ slug: "claim-race", cnpj: CNPJ }, "203.0.113.2"),
      ]);
      expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
      expect(await db.carWashClaim.count()).toBe(1);
      expect(sent).toHaveLength(1);
    });

    it("blocks the 4th code sent to the same profile in a day", async () => {
      const sent = captureCodes();
      await createImportedProfile({ slug: "claim-daily" });
      for (let send = 1; send <= 3; send++) {
        const started = await startClaim({ slug: "claim-daily", cnpj: CNPJ }, `203.0.113.${send}`);
        expect(started.status, `send ${send}`).toBe(201);
        // Burn the code with 3 wrong attempts so it is no longer active.
        const wrong = wrongCodeFor(sent[send - 1].code);
        for (let attempt = 0; attempt < 3; attempt++) await verifyClaim(started.body.claimId as string, wrong);
      }
      const fourth = await startClaim({ slug: "claim-daily", cnpj: CNPJ }, "203.0.113.4");
      expect(fourth.status).toBe(429);
      expect(fourth.body.error?.code).toBe("TOO_MANY_ATTEMPTS");
      expect(sent).toHaveLength(3);
    });

    it("invalidates the code and answers 502 when sending fails", async () => {
      vi.spyOn(logSender, "send").mockRejectedValue(new Error("provider down"));
      await createImportedProfile({ slug: "claim-send-fail" });
      const response = await startClaim({ slug: "claim-send-fail", cnpj: CNPJ });
      expect(response.status).toBe(502);
      expect(response.body.error?.code).toBe("SEND_FAILED");
      // Not blocked by CLAIM_IN_PROGRESS: the failed code is no longer active.
      vi.restoreAllMocks();
      captureCodes();
      expect((await startClaim({ slug: "claim-send-fail", cnpj: CNPJ })).status).toBe(201);
    });
  });

  describe("removal: removal-request and verify", () => {
    it("takes the profile to REMOVED: 404, out of search, interest and new claims", async () => {
      const sent = captureCodes();
      const profile = await createImportedProfile({ slug: "remove-me" });

      const wrongCnpj = await startRemoval(profile.slug, { cnpj: OTHER_CNPJ });
      expect(wrongCnpj.status).toBe(409);
      expect(wrongCnpj.body.error?.code).toBe("CNPJ_MISMATCH");

      const started = await startRemoval(profile.slug, { cnpj: CNPJ_MASKED_INPUT });
      expect(started.status).toBe(201);
      expect(started.body).toMatchObject({ channel: "PHONE", maskedDestination: "(31) 9****-**25" });
      expect(sent[0]).toMatchObject({ purpose: "REMOVAL", destination: OFFICIAL_PHONE });

      const verified = await verifyClaim(started.body.claimId as string, sent[0].code);
      expect(verified.status).toBe(204);
      expect(verified.text).toBe("");

      expect((await db.carWash.findUniqueOrThrow({ where: { id: profile.id } })).status).toBe("REMOVED");
      expect((await getCarWash(profile.slug)).status).toBe(404);
      expect((await listDirectory()).body.carWashes.map((c) => c.slug)).not.toContain(profile.slug);
      expect((await postInterest(profile.slug)).status).toBe(404);
      const claimAfter = await startClaim({ slug: profile.slug, cnpj: CNPJ });
      expect(claimAfter.status).toBe(409);
      expect(claimAfter.body.error?.code).toBe("CNPJ_MISMATCH");
      const removalAfter = await startRemoval(profile.slug, { cnpj: CNPJ });
      expect(removalAfter.status).toBe(409);
      expect(removalAfter.body.error?.code).toBe("CNPJ_MISMATCH");
    });

    it("a removal code does not return a claimToken and the 3rd wrong code invalidates it", async () => {
      const sent = captureCodes();
      await createImportedProfile({ slug: "remove-attempts" });
      const started = await startRemoval("remove-attempts", { cnpj: CNPJ });
      const claimId = started.body.claimId as string;
      const wrong = wrongCodeFor(sent[0].code);
      expect((await verifyClaim(claimId, wrong)).status).toBe(400);
      expect((await verifyClaim(claimId, wrong)).status).toBe(400);
      expect((await verifyClaim(claimId, wrong)).status).toBe(410);
      expect((await verifyClaim(claimId, sent[0].code)).status).toBe(410);
      expect((await db.carWash.findUniqueOrThrow({ where: { slug: "remove-attempts" } })).status).toBe("UNCLAIMED");
    });

    it("the import creates UNCLAIMED profiles once per CNPJ and never brings a removed profile back", async () => {
      const sent = captureCodes();
      const cacheDir = await writeReceitaFixture([
        { cnpj: CNPJ, fantasyName: "LAVA JATO DO JOAO", ddd: "31", phone: "987654325", email: "JOAO@DOMINIO.COM" },
        { cnpj: "22222222000122", fantasyName: "", neighborhood: "FUNCIONARIOS" },
        // Closed CNPJ: ignored.
        { cnpj: "33333333000133", fantasyName: "LAVA JATO FECHADO", registrationStatus: "08" },
        // Other main activity, car wash only as secondary activity: only with a car wash keyword in the name.
        { cnpj: "44444444000144", fantasyName: "AUTO POSTO SEM PALAVRA", mainCnae: "4731800", secondaryCnaes: ["4520005"] },
        { cnpj: "55555555000155", fantasyName: "POSTO E LAVAGEM BOA", mainCnae: "4731800", secondaryCnaes: ["4520005"] },
      ]);

      const firstRun = runReceitaImport(cacheDir);
      expect(firstRun.status, firstRun.stderr).toBe(0);
      const imported = await db.carWash.findMany({ where: { source: "receita" }, orderBy: { cnpj: "asc" } });
      expect(imported.map((row) => row.cnpj)).toEqual([CNPJ, "22222222000122", "55555555000155"]);
      for (const row of imported) {
        expect(row.status).toBe("UNCLAIMED");
        expect(row.importedAt).not.toBeNull();
      }
      const joao = imported.find((row) => row.cnpj === CNPJ)!;
      expect(joao.name).toBe("Lava Jato do Joao");
      expect(joao.officialPhone).toBe(OFFICIAL_PHONE);
      const noFantasy = imported.find((row) => row.cnpj === "22222222000122")!;
      expect(noFantasy.name).toBe("Lava-jato Funcionarios");

      // Reimport does not duplicate.
      const secondRun = runReceitaImport(cacheDir);
      expect(secondRun.status, secondRun.stderr).toBe(0);
      expect(await db.carWash.count({ where: { cnpj: CNPJ } })).toBe(1);

      // Owner removes the profile; the next import must keep it REMOVED.
      const started = await startRemoval(joao.slug, { cnpj: CNPJ });
      expect(started.status).toBe(201);
      expect((await verifyClaim(started.body.claimId as string, sent[0].code)).status).toBe(204);

      const thirdRun = runReceitaImport(cacheDir);
      expect(thirdRun.status, thirdRun.stderr).toBe(0);
      expect(thirdRun.counts?.skippedRemoved).toBe(1);
      const afterImport = await db.carWash.findMany({ where: { cnpj: CNPJ } });
      expect(afterImport).toHaveLength(1);
      expect(afterImport[0].status).toBe("REMOVED");
      expect((await getCarWash(joao.slug)).status).toBe(404);
    }, 60_000);

    it("the monthly import removes UNCLAIMED profiles whose CNPJ disappeared but never an ACTIVE one", async () => {
      const cacheDir = await writeReceitaFixture([
        { cnpj: CNPJ, fantasyName: "LAVA JATO UM", ddd: "31", phone: "987654325" },
        { cnpj: OTHER_CNPJ, fantasyName: "LAVA JATO DOIS", ddd: "31", phone: "987654326" },
      ]);
      expect(runReceitaImport(cacheDir).status).toBe(0);
      await db.carWash.updateMany({ where: { cnpj: OTHER_CNPJ }, data: { status: "ACTIVE" } });

      // Next month: both CNPJs are now closed.
      await writeReceitaFixture(
        [
          { cnpj: CNPJ, fantasyName: "LAVA JATO UM", registrationStatus: "08" },
          { cnpj: OTHER_CNPJ, fantasyName: "LAVA JATO DOIS", registrationStatus: "08" },
        ],
        cacheDir,
      );
      const run = runReceitaImport(cacheDir);
      expect(run.status, run.stderr).toBe(0);
      const gone = await db.carWash.findFirstOrThrow({ where: { cnpj: CNPJ } });
      expect(gone.status).toBe("REMOVED");
      const kept = await db.carWash.findFirstOrThrow({ where: { cnpj: OTHER_CNPJ } });
      expect(kept.status).toBe("ACTIVE");
      expect(kept.sourceInactiveAt).not.toBeNull();
    }, 60_000);
  });

  describe("criterion 9: \"was it not you?\" notice to the official contact", () => {
    it("notifies the official contact on a wrong code, on a confirmed activation code and on a completed removal", async () => {
      const sent = captureCodes();
      const notices = captureNotices();
      await createImportedProfile({ slug: "notice-claim", officialEmail: "notice-claim@dominio.com" });
      await createImportedProfile({ slug: "notice-removal", cnpj: OTHER_CNPJ, officialPhone: null });

      const claim = await startClaim({ slug: "notice-claim", cnpj: CNPJ });
      // Starting a claim sends the code only, no notice yet.
      expect(notices).toHaveLength(0);
      expect((await verifyClaim(claim.body.claimId as string, wrongCodeFor(sent[0].code))).status).toBe(400);
      expect(notices).toEqual([{ channel: "PHONE", destination: OFFICIAL_PHONE, event: "WRONG_CODE" }]);
      expect((await verifyClaim(claim.body.claimId as string, sent[0].code)).status).toBe(200);
      expect(notices[1]).toEqual({ channel: "PHONE", destination: OFFICIAL_PHONE, event: "CLAIM_DONE" });

      // Removal through the official e-mail (no official phone on this profile).
      const removal = await startRemoval("notice-removal", { cnpj: OTHER_CNPJ });
      expect(removal.body.channel).toBe("EMAIL");
      expect((await verifyClaim(removal.body.claimId as string, sent[1].code)).status).toBe(204);
      expect(notices[2]).toEqual({ channel: "EMAIL", destination: OFFICIAL_EMAIL, event: "REMOVAL_DONE" });
      expect(notices).toHaveLength(3);
      // A notice never carries a code.
      for (const notice of notices) expect(notice).not.toHaveProperty("code");
    });

    it("a failing notice never breaks the wrong-code, activation or removal flow", async () => {
      const sent = captureCodes();
      vi.spyOn(logSender, "notify").mockRejectedValue(new Error("provider down"));
      vi.spyOn(emailSender, "notify").mockRejectedValue(new Error("provider down"));
      await createImportedProfile({ slug: "notice-fail-claim" });
      await createImportedProfile({
        slug: "notice-fail-removal",
        cnpj: OTHER_CNPJ,
        officialPhone: "31987658888",
        officialEmail: "notice-fail-removal@dominio.com",
      });

      const claim = await startClaim({ slug: "notice-fail-claim", cnpj: CNPJ });
      const claimId = claim.body.claimId as string;
      const wrong = await verifyClaim(claimId, wrongCodeFor(sent[0].code));
      expect(wrong.status).toBe(400);
      expect(wrong.body.error?.code).toBe("INVALID_CODE");
      // The attempt was still counted.
      expect((await db.carWashClaim.findUniqueOrThrow({ where: { id: claimId } })).attempts).toBe(1);
      const right = await verifyClaim(claimId, sent[0].code);
      expect(right.status).toBe(200);
      expect(right.body.claimToken).toMatch(/^[0-9a-f]{32,}$/);

      const removal = await startRemoval("notice-fail-removal", { cnpj: OTHER_CNPJ });
      const removed = await verifyClaim(removal.body.claimId as string, sent[1].code);
      expect(removed.status).toBe(204);
      expect((await db.carWash.findUniqueOrThrow({ where: { slug: "notice-fail-removal" } })).status).toBe("REMOVED");
      expect(logSender.notify).toHaveBeenCalled();
    });
  });

  describe("R12-1 regression: the per-CNPJ limit is charged only when slug and CNPJ match", () => {
    it("5 attempts with a fake slug and the victim CNPJ do not lock out the legitimate owner on another IP", async () => {
      const sent = captureCodes();
      await createImportedProfile({ slug: "victim-profile" });

      for (let attempt = 1; attempt <= 5; attempt++) {
        const response = await startClaim({ slug: `fake-slug-${attempt}`, cnpj: CNPJ }, "198.51.100.66");
        expect(response.status, `attempt ${attempt}`).toBe(409);
        expect(response.body.error?.code).toBe("CNPJ_MISMATCH");
        const removal = await startRemoval(`fake-slug-${attempt}`, { cnpj: CNPJ }, "198.51.100.66");
        expect(removal.status, `removal ${attempt}`).toBe(409);
      }

      const owner = await startClaim({ slug: "victim-profile", cnpj: CNPJ }, "203.0.113.200");
      expect(owner.status).toBe(201);
      expect(sent).toHaveLength(1);
    });
  });

  describe("R12-7 regression: IPv6 addresses are limited per /64", () => {
    it("normalizes addresses of the same /64 to one key and keeps different /64 and IPv4 apart", () => {
      expect(normalizeIp("2001:db8:abcd:12::1")).toBe(normalizeIp("2001:0db8:abcd:0012:ffff:eeee:dddd:cccc"));
      expect(normalizeIp("[2001:db8:abcd:12::1]")).toBe(normalizeIp("2001:DB8:ABCD:12:0:0:0:2"));
      expect(normalizeIp("2001:db8:abcd:12::1")).not.toBe(normalizeIp("2001:db8:abcd:13::1"));
      expect(normalizeIp("::ffff:198.51.100.7")).toBe("198.51.100.7");
      expect(normalizeIp("198.51.100.7")).toBe("198.51.100.7");
    });

    it("two IPv6 addresses of the same /64 count as one for interest and for the claim limit", async () => {
      captureCodes();
      const profile = await createImportedProfile({ slug: "ipv6-interest" });
      expect((await postInterest(profile.slug, "2001:db8:abcd:12::1")).status).toBe(204);
      expect((await postInterest(profile.slug, "2001:db8:abcd:12:aaaa:bbbb:cccc:dddd")).status).toBe(204);
      expect((await db.carWash.findUniqueOrThrow({ where: { id: profile.id } })).interestCount).toBe(1);
      // Another /64 counts again.
      expect((await postInterest(profile.slug, "2001:db8:abcd:13::1")).status).toBe(204);
      expect((await db.carWash.findUniqueOrThrow({ where: { id: profile.id } })).interestCount).toBe(2);

      // Claim start allows 10 per IP per hour: rotating inside the same /64 does not dodge it.
      for (let attempt = 1; attempt <= 10; attempt++) {
        const response = await startClaim({ slug: "nope", cnpj: CNPJ }, `2001:db8:feed:1::${attempt.toString(16)}`);
        expect(response.status, `attempt ${attempt}`).toBe(409);
      }
      const blocked = await startClaim({ slug: "nope", cnpj: CNPJ }, "2001:db8:feed:1:ffff::99");
      expect(blocked.status).toBe(429);
      expect((await startClaim({ slug: "nope", cnpj: CNPJ }, "2001:db8:feed:2::1")).status).toBe(409);
    });
  });

  describe("US18.17-19: shared official contact blocks activation but allows removal", () => {
    it("blocks CLAIM with 422 NO_OFFICIAL_CONTACT when phone or email matches another non-REMOVED profile, and ignores REMOVED profiles", async () => {
      const sent = captureCodes();
      await createImportedProfile({
        slug: "shared-one",
        cnpj: CNPJ,
        officialPhone: "31999990001",
        officialEmail: "Shared@Contador.com",
      });
      await createImportedProfile({
        slug: "shared-two",
        cnpj: OTHER_CNPJ,
        officialPhone: "31999990002",
        officialEmail: " shared@contador.com ",
      });

      const blocked = await startClaim({ slug: "shared-one", cnpj: CNPJ });
      expect(blocked.status).toBe(422);
      expect(blocked.body.error?.code).toBe("NO_OFFICIAL_CONTACT");
      expect(sent).toHaveLength(0);
      expect(await db.carWashClaim.count()).toBe(0);

      // Removal still works via code even with shared contact.
      const removal = await startRemoval("shared-two", { cnpj: OTHER_CNPJ });
      expect(removal.status).toBe(201);
      expect(sent).toHaveLength(1);
      const verified = await verifyClaim(removal.body.claimId as string, sent[0].code);
      expect(verified.status).toBe(204);

      // Once shared-two is REMOVED, shared-one is no longer sharing with any active/unclaimed profile.
      const unblocked = await startClaim({ slug: "shared-one", cnpj: CNPJ }, "198.51.100.77");
      expect(unblocked.status).toBe(201);
      expect(sent).toHaveLength(2);
    });
  });

  describe("US19: directory API exposes coordinates rounded to 5 decimals", () => {
    it("returns latitude and longitude rounded to 5 decimals or null when missing", async () => {
      await createImportedProfile({
        slug: "with-coords",
        cnpj: CNPJ,
        latitude: -19.916681234,
        longitude: -43.934498765,
      });
      await createImportedProfile({
        slug: "without-coords",
        cnpj: OTHER_CNPJ,
      });

      const response = await listDirectoryRoute(new Request("http://localhost/api/public/car-washes"));
      expect(response.status).toBe(200);
      const body = await response.json();
      const withCoords = body.carWashes.find((item: { slug: string }) => item.slug === "with-coords");
      const withoutCoords = body.carWashes.find((item: { slug: string }) => item.slug === "without-coords");
      expect(withCoords.latitude).toBe(-19.91668);
      expect(withCoords.longitude).toBe(-43.9345);
      expect(withoutCoords.latitude).toBeNull();
      expect(withoutCoords.longitude).toBeNull();
    });
  });
  describe("R13 regressions", () => {
    const THIRD_CNPJ = "11222333000181";

    it("R13-3 detects a shared phone stored with formatting: '(31) 99999-0001' vs '31999990001'", async () => {
      const sent = captureCodes();
      await createImportedProfile({
        slug: "shared-formatted-one",
        cnpj: CNPJ,
        officialPhone: "31999990001",
        officialEmail: "one@dominio.com",
      });
      await createImportedProfile({
        slug: "shared-formatted-two",
        cnpj: OTHER_CNPJ,
        officialPhone: "(31) 99999-0001",
        officialEmail: "two@dominio.com",
      });
      // US18.18: the answer is identical to a profile without any official contact.
      await createImportedProfile({ slug: "no-contact", cnpj: THIRD_CNPJ, officialPhone: null, officialEmail: null });
      const noContact = await startClaim({ slug: "no-contact", cnpj: THIRD_CNPJ }, "198.51.100.30");
      expect(noContact.status).toBe(422);

      const one = await startClaim({ slug: "shared-formatted-one", cnpj: CNPJ }, "198.51.100.31");
      const two = await startClaim({ slug: "shared-formatted-two", cnpj: OTHER_CNPJ }, "198.51.100.32");
      for (const blocked of [one, two]) {
        expect(blocked.status).toBe(422);
        expect(blocked.body.error?.code).toBe("NO_OFFICIAL_CONTACT");
        expect(blocked.text).toBe(noContact.text);
      }
      expect(sent).toHaveLength(0);
      expect(await db.carWashClaim.count()).toBe(0);
      const statuses = await db.carWash.findMany({
        where: { slug: { in: ["shared-formatted-one", "shared-formatted-two"] } },
        select: { status: true },
      });
      expect(statuses.map((row) => row.status)).toEqual(["UNCLAIMED", "UNCLAIMED"]);
    });

    it("R13-12 GET /api/public/car-washes geocodes an address only with geocode=1 (never per keystroke)", async () => {
      await createImportedProfile({ slug: "geo-target", latitude: -19.93, longitude: -43.94 });
      const fetchMock = vi.fn(async () => new Response("[]", { status: 200, headers: { "content-type": "application/json" } }));
      vi.stubGlobal("fetch", fetchMock);
      // The geocoder is switched off under tests; lift that guard so "no fetch" really means "not requested".
      vi.stubEnv("VITEST", "");
      vi.stubEnv("NODE_ENV", "development");
      const purgeDone = vi.spyOn(db.carWashClaim, "updateMany");
      try {
        const query = `Rua Qualquer Coisa ${Date.now()}`;
        const list = (suffix: string) =>
          listDirectoryRoute(
            new Request(`${BASE_URL}/api/public/car-washes?q=${encodeURIComponent(query)}${suffix}`, {
              headers: { "x-forwarded-for": "198.51.100.40" },
            }),
          );

        for (const suffix of ["", "&geocode=0", "&geocode=true"]) {
          expect((await list(suffix)).status).toBe(200);
        }
        expect(fetchMock).not.toHaveBeenCalled();

        // Control: with geocode=1 the same search does call the geocoder (so the check above is meaningful).
        expect((await list("&geocode=1")).status).toBe(200);
        expect(fetchMock).toHaveBeenCalledTimes(1);
        expect(String((fetchMock.mock.calls[0] as unknown[])[0])).toContain("nominatim.openstreetmap.org");
      } finally {
        // NODE_ENV != test also lets handle() start its once-per-hour purge: wait for it before leaving.
        await vi.waitFor(() => expect(purgeDone).toHaveBeenCalled(), { timeout: 5000 }).catch(() => {});
        vi.unstubAllEnvs();
        vi.unstubAllGlobals();
      }
    });

    it("purge clears the IP hash of claims older than 90 days (91 days) and keeps it at 89 days", async () => {
      const profile = await createImportedProfile({ slug: "purge-claims" });
      const now = new Date();
      const daysAgo = (days: number) => new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
      const claim = (createdAt: Date) =>
        db.carWashClaim.create({
          data: {
            carWashId: profile.id,
            kind: "CLAIM",
            cnpj: CNPJ,
            channel: "PHONE",
            codeHash: "0".repeat(64),
            expiresAt: new Date(createdAt.getTime() + 15 * 60 * 1000),
            createdAt,
            ipHash: "a".repeat(64),
          },
        });
      const old = await claim(daysAgo(91));
      const recent = await claim(daysAgo(89));

      const result = await purgeExpiredData(now);

      expect(result.clearedClaimIpHashes).toBe(1);
      expect((await db.carWashClaim.findUniqueOrThrow({ where: { id: old.id } })).ipHash).toBeNull();
      expect((await db.carWashClaim.findUniqueOrThrow({ where: { id: recent.id } })).ipHash).toBe("a".repeat(64));
      // The claim row itself (audit of who activated/removed) stays.
      expect(await db.carWashClaim.count()).toBe(2);
    });
  });
});
