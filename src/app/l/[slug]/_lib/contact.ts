import type { CarWash, PublicBusinessHours } from "./api";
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

export type OpenStatus =
  | { isOpen: true; closesAt: string }
  | { isOpen: false; opensAt: string | null; daysAhead: number; weekday: number };

/** Weekday (0 = Sunday) and "HH:MM" of "now" in the car wash timezone. */
function getLocalNow(timezone: string): { weekday: number; time: string } {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date());
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return {
    weekday: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(get("weekday")),
    time: `${get("hour")}:${get("minute")}`,
  };
}

/** Display-only badge: is the car wash open right now, per its published hours. */
export function getOpenStatus(hours: PublicBusinessHours[], timezone: string): OpenStatus {
  const now = getLocalNow(timezone);
  const today = hours.find((rule) => rule.weekday === now.weekday);
  if (today) {
    if (now.time >= today.opensAt && now.time < today.closesAt) {
      const { breakStart, breakEnd } = today;
      if (breakStart && breakEnd && now.time >= breakStart && now.time < breakEnd) {
        return { isOpen: false, opensAt: breakEnd, daysAhead: 0, weekday: now.weekday };
      }
      return { isOpen: true, closesAt: today.closesAt };
    }
    if (now.time < today.opensAt) {
      return { isOpen: false, opensAt: today.opensAt, daysAhead: 0, weekday: now.weekday };
    }
  }
  for (let ahead = 1; ahead <= 7; ahead += 1) {
    const weekday = (now.weekday + ahead) % 7;
    const rule = hours.find((item) => item.weekday === weekday);
    if (rule) return { isOpen: false, opensAt: rule.opensAt, daysAhead: ahead, weekday };
  }
  return { isOpen: false, opensAt: null, daysAhead: 0, weekday: now.weekday };
}

export function formatOpenStatus(status: OpenStatus): string {
  const text = copy.openStatus;
  if (status.isOpen) return text.open(status.closesAt);
  if (!status.opensAt) return text.closedNoSchedule;
  if (status.daysAhead === 0) return text.closedOpensToday(status.opensAt);
  if (status.daysAhead === 1) return text.closedOpensTomorrow(status.opensAt);
  return text.closedOpensOn(copy.day.weekdaysLong[status.weekday], status.opensAt);
}
