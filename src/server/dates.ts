import { z } from "zod";
import { parseLocalDate } from "@/lib/scheduling/timezone";

const MIN_YEAR = 2000;
const MAX_YEAR = 2100;

/** Calendar date "YYYY-MM-DD", real and within a sane range (absurd years would overflow later math). */
export const localDateSchema = (message = "Data inválida.") =>
  z
    .string({ error: message })
    .regex(/^\d{4}-\d{2}-\d{2}$/, message)
    .refine((value) => {
      const year = Number(value.slice(0, 4));
      if (year < MIN_YEAR || year > MAX_YEAR) return false;
      try {
        parseLocalDate(value);
        return true;
      } catch {
        return false;
      }
    }, message);

/** ISO instant with a sane year. */
export const instantSchema = (message: string) =>
  z.iso.datetime({ error: message }).refine((value) => {
    const year = new Date(value).getUTCFullYear();
    return year >= MIN_YEAR && year <= MAX_YEAR;
  }, message);
