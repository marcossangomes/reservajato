/**
 * Fake claim API for development without the backend (NEXT_PUBLIC_USE_MOCK_API=1).
 * CNPJ 00.000.000/0000-00 -> CNPJ_MISMATCH; 11.111.111/1111-11 -> NO_OFFICIAL_CONTACT;
 * 22.222.222/2222-22 -> CLAIM_IN_PROGRESS; 33... -> 429. Code 000000 -> INVALID_CODE,
 * 999999 -> CLAIM_EXPIRED; any other 6 digits works.
 */
import { ApiError } from "@/app/l/[slug]/_lib/api";
import type { ClaimStarted } from "./claims";

const delay = (ms = 500) => new Promise((resolve) => setTimeout(resolve, ms));

export async function mockSendInterest(): Promise<void> {
  await delay(300);
}

export async function mockStartClaim(cnpj: string): Promise<ClaimStarted> {
  await delay();
  const digits = cnpj.replace(/\D/g, "");
  if (digits === "00000000000000") throw new ApiError(409, "CNPJ_MISMATCH", "");
  if (digits === "11111111111111") throw new ApiError(422, "NO_OFFICIAL_CONTACT", "");
  if (digits === "22222222222222") throw new ApiError(409, "CLAIM_IN_PROGRESS", "");
  if (digits === "33333333333333") throw new ApiError(429, "RATE_LIMITED", "");
  return { claimId: "mock-claim", channel: "PHONE", maskedDestination: "(31) 9****-**25" };
}

export async function mockVerifyClaim(code: string): Promise<{ claimToken: string }> {
  await delay();
  if (code === "000000") throw new ApiError(400, "INVALID_CODE", "");
  if (code === "999999") throw new ApiError(410, "CLAIM_EXPIRED", "");
  return { claimToken: "mock-claim-token" };
}
