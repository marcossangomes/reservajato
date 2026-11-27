import type { CarWash } from "./api";
import { copy } from "../copy";

type AddressParts = Pick<CarWash, "addressLine" | "neighborhood" | "city" | "state">;

/** wa.me link; API phones are digits with area code, no country code. */
export function buildWhatsappUrl(ownerWhatsapp: string, text?: string): string {
  const base = `https://wa.me/55${ownerWhatsapp}`;
  return text ? `${base}?text=${encodeURIComponent(text)}` : base;
}

export function buildCarWashWhatsappUrl(carWash: Pick<CarWash, "ownerWhatsapp" | "name">): string {
  return buildWhatsappUrl(carWash.ownerWhatsapp, copy.header.whatsappMessage(carWash.name));
}

export function buildInstagramUrl(handle: string): string {
  return `https://www.instagram.com/${encodeURIComponent(handle)}/`;
}

/** The address is all-or-nothing: street, city and state are required together. */
export function hasAddress(parts: AddressParts): boolean {
  return Boolean(parts.addressLine && parts.city && parts.state);
}

/** "Rua X, 10 - Bairro, Cidade/UF", or null without an address. */
export function formatAddress(parts: AddressParts): string | null {
  if (!hasAddress(parts)) return null;
  const place = parts.neighborhood ? `${parts.addressLine} - ${parts.neighborhood}` : parts.addressLine;
  return `${place}, ${parts.city}/${parts.state}`;
}

/** "Bairro, Cidade/UF" for the header (works with partial data). */
export function formatLocation(parts: AddressParts): string | null {
  const city = parts.city ? (parts.state ? `${parts.city}/${parts.state}` : parts.city) : null;
  const text = [parts.neighborhood, city].filter(Boolean).join(" · ");
  return text || null;
}

export function buildMapUrl(address: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;
}

/** "Lava-jato do João" -> "LJ"; up to two letters. */
export function getInitials(name: string): string {
  const words = name
    .split(/[\s-]+/)
    .filter((word) => word.length > 2 || /^[A-Za-zÀ-ú]$/.test(word));
  const source = words.length >= 2 ? words : name.split(/[\s-]+/).filter(Boolean);
  return source
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase() ?? "")
    .join("");
}

/** Weekday (0 = Sunday) of "now" in the car wash timezone, for highlighting today. */
export function getTodayWeekday(timezone: string): number {
  const name = new Intl.DateTimeFormat("en-US", { timeZone: timezone, weekday: "short" }).format(new Date());
  return ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(name);
}
