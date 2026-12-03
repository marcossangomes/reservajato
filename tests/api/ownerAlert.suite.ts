/**
 * US20 WhatsApp alert to the car wash owner (docs/user-stories.md; code in
 * src/server/notifications/ownerAlert.ts), against the "reservajato_test" database.
 *
 * The alert runs in next/server after(); tests/api/helpers/afterTasks.ts queues those tasks so the
 * test can check the HTTP response first and only then run what would happen after it.
 * Meta is always mocked (stubbed fetch): nothing leaves the machine.
 *
 * Loaded by tests/api/integration.test.ts. A skipped run is NOT an approval.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as cancelPublicBookingRoute } from "@/app/api/public/bookings/[token]/cancel/route";
import { captureAfterTasks, stopCapturingAfterTasks, type CapturedAfterTasks } from "./helpers/afterTasks";
import { createOwner, loginAs, transition } from "./helpers/ownerApi";
import { createP8CarWash, P8_OWNER_WHATSAPP, SIMPLE_WASH, type P8CarWash } from "./helpers/p8CarWash";
import { at, bookingBody, freezeNow, postBooking, restoreClock } from "./helpers/publicApi";
import { db, isTestDatabaseConfigured, resetDatabase } from "./helpers/testDatabase";
import { addDays, upcomingWeekday } from "../helpers/time";

const TODAY_TUESDAY = upcomingWeekday(2, 7);
const NEXT_WEDNESDAY = addDays(TODAY_TUESDAY, 8);
const NEXT_WEDNESDAY_DAY_MONTH = NEXT_WEDNESDAY.slice(8, 10) + "/" + NEXT_WEDNESDAY.slice(5, 7);
const OWNER_EMAIL = "owner-alert@example.com";
const CUSTOMER_PHONE = "11977775555";
const TEST_PLATE = "QAZ9W87";
const OUTSIDE_WINDOW = { error: { code: 131047, message: "Re-engagement message" } };

interface MetaCall {
  url: string;
  payload: {
    to: string;
    type: string;
    text?: { body: string; preview_url: boolean };
    template?: {
      name: string;
      language: { code: string };
      components: { type: string; sub_type?: string; index?: string; parameters: { type: string; text: string }[] }[];
    };
  };
}

/** Meta Cloud API stand-in: `respond(n)` answers the n-th call (1-based); a thrown error simulates a network failure. */
function mockMeta(respond: (callNumber: number) => Response = () => okResponse()): MetaCall[] {
  const calls: MetaCall[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({ url: String(input), payload: JSON.parse(String(init?.body ?? "{}")) });
      return respond(calls.length);
    }),
  );
  vi.stubEnv("WHATSAPP_PROVIDER", "meta");
  vi.stubEnv("WHATSAPP_ACCESS_TOKEN", "test-meta-token");
  vi.stubEnv("WHATSAPP_PHONE_NUMBER_ID", "1234567890");
  return calls;
}

function okResponse(): Response {
  return new Response(JSON.stringify({ messages: [{ id: "wamid.owner-alert" }] }), { status: 200 });
}

function errorResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status });
}

/** Every console line written during the test, to check that logs never carry the phone or the text. */
function captureLogs(): string[] {
  const lines: string[] = [];
  const record = (...args: unknown[]) => {
    lines.push(args.map((arg) => (arg instanceof Error ? `${arg.name} ${arg.message}` : String(arg))).join(" "));
  };
  for (const method of ["info", "log", "warn", "error"] as const) {
    vi.spyOn(console, method).mockImplementation(record);
  }
  return lines;
}

async function cancelByCustomer(token: string) {
  const response = await cancelPublicBookingRoute(
    new Request(`http://localhost/api/public/bookings/${token}/cancel`, { method: "POST" }),
    { params: Promise.resolve({ token }) } as Parameters<typeof cancelPublicBookingRoute>[1],
  );
  return { status: response.status, body: await response.json() };
}

describe.skipIf(!isTestDatabaseConfigured())("US20 WhatsApp alert to the owner (reservajato_test database)", () => {
  let p8: P8CarWash;
  let afterTasks: CapturedAfterTasks;

  beforeEach(async () => {
    await resetDatabase();
    freezeNow(TODAY_TUESDAY, "09:00");
    p8 = await createP8CarWash();
    afterTasks = captureAfterTasks();
  });

  afterEach(() => {
    stopCapturingAfterTasks();
    restoreClock();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  /** Public booking on NEXT_WEDNESDAY at `time` by "Maria Silva" (or the given name). */
  async function book(time = "09:00", customerName = "Maria Silva") {
    const response = await postBooking(
      p8.slug,
      bookingBody(p8.simpleWashId, at(NEXT_WEDNESDAY, time), {
        customer: { name: customerName, whatsapp: CUSTOMER_PHONE },
        plate: TEST_PLATE,
        carModel: "Gol",
      }),
    );
    expect(response.status).toBe(201);
    return response.body.booking!;
  }

  describe("US20.1/3/4 NEW_BOOKING", () => {
    it("sends one free-form text to 55+ownerWhatsapp with car wash, first name, service, local time and /dashboard, after the response", async () => {
      const calls = mockMeta();
      const logs = captureLogs();
      const booking = await book("09:00");

      // Answered before anything was sent: the alert is a post-response task.
      expect(calls).toHaveLength(0);
      expect(afterTasks.pending()).toBeGreaterThanOrEqual(1);
      await afterTasks.runAll();

      expect(calls).toHaveLength(1);
      const { payload } = calls[0];
      expect(payload.to).toBe(`55${P8_OWNER_WHATSAPP}`);
      expect(payload.type).toBe("text");
      expect(payload.text?.preview_url).toBe(false);
      const text = payload.text!.body;
      expect(text).toContain(`Car wash ${p8.slug}`);
      expect(text).toContain("Maria");
      expect(text).toContain(SIMPLE_WASH.name);
      // 09:00 in America/Sao_Paulo is 12:00 UTC: the text uses the car wash timezone.
      expect(booking.startsAt).toBe(`${NEXT_WEDNESDAY}T12:00:00.000Z`);
      expect(text).toContain(`${NEXT_WEDNESDAY_DAY_MONTH} às 09:00`);
      expect(text).toContain("/dashboard");
      // US20.4: never phone, plate, surname, model or the private booking link/token.
      expect(text).not.toContain(CUSTOMER_PHONE);
      expect(text).not.toContain(TEST_PLATE);
      expect(text).not.toContain("Silva");
      expect(text).not.toContain(booking.manageToken);
      expect(text).not.toContain("/reserva/");
      // US20.9: no log line carries the full owner number or the message text.
      expect(logs.join("\n")).not.toContain(P8_OWNER_WHATSAPP);
      expect(logs.join("\n")).not.toContain(text);
    });

    it("US20.5/R13-2 a customer name with a link becomes 'Cliente' in the message", async () => {
      const calls = mockMeta();
      await book("09:00", "https://golpe.example/pix Silva");
      await afterTasks.runAll();

      expect(calls).toHaveLength(1);
      const text = calls[0].payload.text!.body;
      // The name slot holds the fallback, and the only link in the text is the owner's dashboard.
      expect(text).toContain("Cliente: Cliente,");
      expect(text).not.toMatch(/golpe|pix/i);
      expect(text.match(/https?:\/\/\S+/g)).toEqual([expect.stringMatching(/^https?:\/\/[^/]+\/dashboard$/)]);
    });

    it("US20.5/R13-2 a customer name made of a phone number becomes 'Cliente' in the message", async () => {
      const calls = mockMeta();
      await book("09:00", "31999990001 Silva");
      await afterTasks.runAll();

      const text = calls[0].payload.text!.body;
      expect(text).toContain("Cliente: Cliente,");
      expect(text).not.toContain("31999990001");
    });
  });

  describe("US20.10/11 outside the 24 h window (Meta 131047)", () => {
    it("retries once with reservajato_dono_nova_reserva and [car wash, first name, service, 'dd/mm às HH:MM'], without a button parameter", async () => {
      const calls = mockMeta((n) => (n === 1 ? errorResponse(400, OUTSIDE_WINDOW) : okResponse()));
      await book("09:00", "João-Pedro Souza");
      await afterTasks.runAll();

      expect(calls).toHaveLength(2);
      expect(calls[0].payload.type).toBe("text");
      const template = calls[1].payload.template!;
      expect(calls[1].payload.type).toBe("template");
      expect(calls[1].payload.to).toBe(`55${P8_OWNER_WHATSAPP}`);
      expect(template.name).toBe("reservajato_dono_nova_reserva");
      expect(template.language.code).toBe("pt_BR");
      expect(template.components).toEqual([
        {
          type: "body",
          parameters: [`Car wash ${p8.slug}`, "João-Pedro", SIMPLE_WASH.name, `${NEXT_WEDNESDAY_DAY_MONTH} às 09:00`].map(
            (text) => ({ type: "text", text }),
          ),
        },
      ]);
    });

    it("uses reservajato_dono_cancelamento with the same 4 variables when the customer cancels", async () => {
      const booking = await book("10:00");
      await afterTasks.runAll(); // NEW_BOOKING went through the log provider
      const calls = mockMeta((n) => (n === 1 ? errorResponse(400, OUTSIDE_WINDOW) : okResponse()));

      expect((await cancelByCustomer(booking.manageToken)).status).toBe(200);
      await afterTasks.runAll();

      expect(calls).toHaveLength(2);
      expect(calls[1].payload.template?.name).toBe("reservajato_dono_cancelamento");
      expect(calls[1].payload.template?.components).toEqual([
        {
          type: "body",
          parameters: [`Car wash ${p8.slug}`, "Maria", SIMPLE_WASH.name, `${NEXT_WEDNESDAY_DAY_MONTH} às 10:00`].map(
            (text) => ({ type: "text", text }),
          ),
        },
      ]);
    });

    it("any other Meta error does not trigger the template and does not break anything", async () => {
      const calls = mockMeta(() => errorResponse(500, { error: { code: 131000, message: "Something went wrong" } }));
      captureLogs();
      await book("09:00");
      await expect(afterTasks.runAll()).resolves.toBeUndefined();
      expect(calls).toHaveLength(1);
      expect(calls[0].payload.type).toBe("text");
    });
  });

  describe("US20.6/7 when nothing is sent", () => {
    it("sends nothing when the owner turned notices off (whatsappNotificationsEnabled = false)", async () => {
      await db.carWash.update({ where: { id: p8.carWashId }, data: { whatsappNotificationsEnabled: false } });
      const calls = mockMeta();
      await book("09:00");
      await afterTasks.runAll();
      expect(calls).toHaveLength(0);
    });

    it.each(["", "3199999", "319999900011", "(31) 9999"])(
      "sends nothing and raises nothing when ownerWhatsapp is invalid (%j)",
      async (ownerWhatsapp) => {
        await db.carWash.update({ where: { id: p8.carWashId }, data: { ownerWhatsapp } });
        const calls = mockMeta();
        const logs = captureLogs();
        await book("09:00");
        await expect(afterTasks.runAll()).resolves.toBeUndefined();
        expect(calls).toHaveLength(0);
        expect(logs.filter((line) => line.includes("owner alert failed"))).toEqual([]);
      },
    );

    it("accepts a formatted owner number and sends to the digits with the 55 prefix", async () => {
      await db.carWash.update({ where: { id: p8.carWashId }, data: { ownerWhatsapp: "(31) 99999-0001" } });
      const calls = mockMeta();
      await book("09:00");
      await afterTasks.runAll();
      expect(calls.map((call) => call.payload.to)).toEqual(["5531999990001"]);
    });
  });

  describe("US20.8 a provider failure never affects the booking", () => {
    it("network failure: the booking is still created (201), the alert fails only in the log, without the number", async () => {
      vi.stubEnv("WHATSAPP_PROVIDER", "meta");
      vi.stubEnv("WHATSAPP_ACCESS_TOKEN", "test-meta-token");
      vi.stubEnv("WHATSAPP_PHONE_NUMBER_ID", "1234567890");
      const fetchMock = vi.fn(async () => {
        throw new TypeError("fetch failed");
      });
      vi.stubGlobal("fetch", fetchMock);
      const logs = captureLogs();

      const response = await postBooking(
        p8.slug,
        bookingBody(p8.simpleWashId, at(NEXT_WEDNESDAY, "09:00"), { customer: { name: "Maria Silva", whatsapp: CUSTOMER_PHONE } }),
      );
      expect(response.status).toBe(201);
      expect(response.body.booking?.status).toBe("PENDING");
      expect(fetchMock).not.toHaveBeenCalled();

      await expect(afterTasks.runAll()).resolves.toBeUndefined();
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(await db.booking.count({ where: { id: response.body.booking!.id, status: "PENDING" } })).toBe(1);
      expect(logs.some((line) => line.includes("owner alert failed"))).toBe(true);
      expect(logs.join("\n")).not.toContain(P8_OWNER_WHATSAPP);
    });

    it("customer cancel still answers 200 and frees the slot when the alert fails", async () => {
      const booking = await book("11:00");
      await afterTasks.runAll();
      mockMeta(() => errorResponse(503, { error: { code: 2, message: "Service unavailable" } }));
      captureLogs();

      const cancel = await cancelByCustomer(booking.manageToken);
      expect(cancel.status).toBe(200);
      expect(cancel.body.booking.status).toBe("CANCELLED");
      await expect(afterTasks.runAll()).resolves.toBeUndefined();
      expect(await db.booking.count({ where: { id: booking.id, status: "CANCELLED" } })).toBe(1);
    });
  });

  describe("US20.1b/2/13 which events alert", () => {
    it("alerts on a customer cancel once; repeating the cancel sends nothing new", async () => {
      const booking = await book("09:00");
      await afterTasks.runAll();
      const calls = mockMeta();

      expect((await cancelByCustomer(booking.manageToken)).status).toBe(200);
      await afterTasks.runAll();
      expect(calls).toHaveLength(1);
      expect(calls[0].payload.text?.body).toContain(`${NEXT_WEDNESDAY_DAY_MONTH} às 09:00`);

      expect((await cancelByCustomer(booking.manageToken)).status).toBe(409);
      await afterTasks.runAll();
      expect(calls).toHaveLength(1);
    });

    it("does not alert when the owner confirms, marks READY or cancels", async () => {
      await createOwner(p8, OWNER_EMAIL);
      const cookie = await loginAs(OWNER_EMAIL);
      const first = await book("09:00");
      const second = await book("10:00");
      await afterTasks.runAll();
      const calls = mockMeta();

      expect((await transition(cookie, first.id, "confirm")).status).toBe(200);
      expect((await transition(cookie, first.id, "ready")).status).toBe(200);
      expect((await transition(cookie, second.id, "cancel")).status).toBe(200);
      await afterTasks.runAll();
      expect(calls).toHaveLength(0);
    });

    it("a rejected booking (slot outside business hours) creates nothing and alerts nobody", async () => {
      const calls = mockMeta();
      const response = await postBooking(p8.slug, bookingBody(p8.simpleWashId, at(NEXT_WEDNESDAY, "17:40")));
      expect(response.status).not.toBe(201);
      await afterTasks.runAll();
      expect(calls).toHaveLength(0);
      expect(await db.booking.count()).toBe(0);
    });
  });
});
