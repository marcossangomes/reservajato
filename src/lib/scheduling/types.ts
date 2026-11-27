export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6; // 0 = Sunday, same as Date#getDay()

export interface BusinessHoursRule {
  weekday: Weekday;
  opensAt: string; // local time "HH:mm", e.g. "08:00"
  closesAt: string; // local time "HH:mm", e.g. "18:00"
  breakStart?: string | null; // local time "HH:mm", e.g. "12:00"
  breakEnd?: string | null; // local time "HH:mm", e.g. "13:00"
}

export interface TimeOffRange {
  startsAt: Date; // UTC instant, inclusive
  endsAt: Date; // UTC instant, exclusive (a full-day TimeOff covers local 00:00 to next 00:00)
}

export type BookingStatus = "PENDING" | "CONFIRMED" | "READY" | "CANCELLED";

export interface ExistingBooking {
  bayId: string;
  startsAt: Date; // UTC instant, inclusive
  endsAt: Date; // UTC instant, exclusive
  status: BookingStatus; // CANCELLED bookings never block a bay
}

export interface AvailabilityInput {
  timezone: string; // IANA zone of the CarWash, e.g. "America/Sao_Paulo"
  date: string; // local calendar date "YYYY-MM-DD" in that timezone
  now: Date; // current UTC instant (injected, never read from the clock inside)
  serviceDurationMinutes: number;
  bayIds: string[]; // active bays only
  businessHours: BusinessHoursRule[]; // weekdays missing from the list are closed
  timeOff: TimeOffRange[];
  bookings: ExistingBooking[];
  slotStepMinutes?: number; // default 20; slot starts are local multiples of this from 00:00
  earliestStart?: Date; // optional UTC instant; slots starting before it are dropped (e.g. now + minimum lead)
  bookingWindowDays?: number; // default 14; dates after today + 14 (local) return []
}

export interface AvailableSlot {
  startsAt: Date; // UTC instant
  endsAt: Date; // startsAt + serviceDurationMinutes
  freeBayIds: string[]; // bays free for the whole [startsAt, endsAt), in bayIds order
}
