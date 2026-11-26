import { ApiError, NetworkError } from "@/app/dashboard/_lib/api";
import { ownerCopy } from "@/app/dashboard/copy";

/** Turns any thrown value into a message that is safe to show to the owner. */
export function errorMessage(error: unknown): string {
  if (error instanceof NetworkError) return ownerCopy.offline;
  if (error instanceof ApiError && error.message) return error.message;
  return ownerCopy.genericError;
}
