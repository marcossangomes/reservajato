import { z } from "zod";
import { db } from "@/server/db";
import { parse } from "@/server/http";
import { phoneSchema } from "@/server/auth/service";
import type { OwnerSession } from "@/server/auth/session";
import { refreshCarWashSearch } from "@/server/public/carWashSearch";
import { geocodeBrazilianAddress } from "@/server/public/geocode";

const BRAZILIAN_STATES = [
  "AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA", "MT", "MS", "MG", "PA",
  "PB", "PR", "PE", "PI", "RJ", "RN", "RS", "RO", "RR", "SC", "SP", "SE", "TO",
] as const;

const INSTAGRAM_HANDLE = /^[a-z0-9._]{1,30}$/;
const INSTAGRAM_URL = /^(?:https?:\/\/)?(?:www\.)?instagram\.com\/([^/?#\s]+)\/?(?:[?#].*)?$/i;

/** Optional text: absent, null, empty or whitespace-only becomes null. Non-strings fail validation. */
const optionalText = z
  .union([z.string(), z.null()], { error: "Texto inválido." })
  .optional()
  .transform((value) => (value == null || value.trim() === "" ? null : value.trim()));

const INSTAGRAM_ERROR = "Informe um usuário do Instagram válido (ex.: lavagemdojoao).";

const putSchema = z
  .object({
    name: z
      .string({ error: "Informe o nome do lava-jato." })
      .trim()
      .min(2, "Informe o nome do lava-jato.")
      .max(80, "Nome muito longo."),
    ownerWhatsapp: phoneSchema("Informe o WhatsApp com DDD (10 ou 11 dígitos)."),
    autoConfirmBookings: z.boolean({ error: "Informe se as reservas entram confirmadas." }),
    // Optional so older clients keep working: absent leaves the current value.
    whatsappNotificationsEnabled: z.boolean({ error: "Valor inválido." }).optional(),
    addressLine: optionalText,
    neighborhood: optionalText,
    city: optionalText,
    state: optionalText,
    instagram: optionalText,
    about: optionalText,
  })
  .superRefine((value, ctx) => {
    const fail = (path: string, message: string) => ctx.addIssue({ code: "custom", path: [path], message });
    const { addressLine, city, state } = value;
    if (addressLine !== null && (addressLine.length < 3 || addressLine.length > 120)) {
      fail("addressLine", "O endereço precisa ter de 3 a 120 caracteres.");
    }
    if (value.neighborhood !== null && value.neighborhood.length > 60) {
      fail("neighborhood", "Bairro muito longo (máximo 60 caracteres).");
    }
    if (city !== null && (city.length < 2 || city.length > 60)) {
      fail("city", "A cidade precisa ter de 2 a 60 caracteres.");
    }
    if (state !== null && !(BRAZILIAN_STATES as readonly string[]).includes(state.toUpperCase())) {
      fail("state", "Informe um estado válido (UF).");
    }
    if (value.about !== null && value.about.length > 280) {
      fail("about", "O texto precisa ter no máximo 280 caracteres.");
    }
    // Address is all-or-nothing: street, city and state go together.
    if (addressLine !== null || city !== null || state !== null) {
      if (addressLine === null) fail("addressLine", "Informe a rua e o número.");
      if (city === null) fail("city", "Informe a cidade.");
      if (state === null) fail("state", "Informe o estado (UF).");
    }
    if (value.instagram !== null && normalizeInstagram(value.instagram) === null) {
      fail("instagram", INSTAGRAM_ERROR);
    }
  });

/** Accepts `handle`, `@handle` or an instagram.com URL; returns the lowercase handle or null if invalid. */
export function normalizeInstagram(raw: string): string | null {
  let candidate = raw.trim();
  const fromUrl = INSTAGRAM_URL.exec(candidate);
  if (fromUrl) candidate = fromUrl[1];
  candidate = candidate.replace(/^@/, "").toLowerCase();
  return INSTAGRAM_HANDLE.test(candidate) ? candidate : null;
}

type CarWashRow = OwnerSession["carWash"];

export function serializeOwnerCarWash(carWash: CarWashRow) {
  return {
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
  };
}

export function getOwnerCarWash({ carWash }: OwnerSession) {
  return { carWash: serializeOwnerCarWash(carWash) };
}

/** Replaces the whole profile (absent optional fields become null). The slug is never editable. */
export async function updateOwnerCarWash({ carWash }: OwnerSession, rawBody: unknown) {
  const input = parse(putSchema, rawBody);
  const normalizedState = input.state?.toUpperCase() ?? null;
  const addressChanged =
    input.addressLine !== carWash.addressLine ||
    input.neighborhood !== carWash.neighborhood ||
    input.city !== carWash.city ||
    normalizedState !== carWash.state;

  let latitude = carWash.latitude;
  let longitude = carWash.longitude;

  if (input.addressLine === null || input.city === null || normalizedState === null) {
    latitude = null;
    longitude = null;
  } else if (addressChanged || latitude === null || longitude === null) {
    const coords = await geocodeBrazilianAddress({
      addressLine: input.addressLine,
      neighborhood: input.neighborhood,
      city: input.city,
      state: normalizedState,
    });
    if (coords) {
      latitude = coords.latitude;
      longitude = coords.longitude;
    } else if (addressChanged) {
      latitude = null;
      longitude = null;
    }
  }

  const updated = await db.carWash.update({
    where: { id: carWash.id },
    data: {
      name: input.name,
      ownerWhatsapp: input.ownerWhatsapp,
      addressLine: input.addressLine,
      neighborhood: input.neighborhood,
      city: input.city,
      state: normalizedState,
      latitude,
      longitude,
      instagram: input.instagram === null ? null : normalizeInstagram(input.instagram),
      about: input.about,
      autoConfirmBookings: input.autoConfirmBookings,
      ...(input.whatsappNotificationsEnabled !== undefined && {
        whatsappNotificationsEnabled: input.whatsappNotificationsEnabled,
      }),
    },
  });
  await refreshCarWashSearch(updated.id);
  return { carWash: serializeOwnerCarWash(updated) };
}
