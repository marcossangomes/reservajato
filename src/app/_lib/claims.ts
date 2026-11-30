/**
 * Client for the claim / removal / interest endpoints (docs/api.md, US18).
 * With NEXT_PUBLIC_USE_MOCK_API=1 an in-memory fake answers instead.
 */
import { ApiError, NetworkError } from "@/app/l/[slug]/_lib/api";

export { ApiError, NetworkError };

export type ClaimChannel = "PHONE" | "EMAIL";

export interface ClaimStarted {
  claimId: string;
  channel: ClaimChannel;
  /** Already masked by the API, e.g. "(31) 9****-**25". */
  maskedDestination: string;
}

const isMockApi = () => process.env.NEXT_PUBLIC_USE_MOCK_API === "1";
const enc = encodeURIComponent;

async function post<T>(path: string, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api/public${path}`, {
      method: "POST",
      cache: "no-store",
      headers: body !== undefined ? { "Content-Type": "application/json" } : {},
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new NetworkError();
  }
  if (response.status === 204) return undefined as T;

  let data: unknown;
  try {
    data = await response.json();
  } catch {
    if (response.ok) throw new NetworkError();
    throw new ApiError(response.status, "UNKNOWN", "");
  }
  if (!response.ok) {
    const error = (data as { error?: { code?: string; message?: string; fields?: Record<string, string> } })?.error;
    throw new ApiError(response.status, error?.code ?? "UNKNOWN", error?.message ?? "", error?.fields);
  }
  return data as T;
}

/** "I want to book here": tells the car wash a customer is interested. */
export async function sendInterest(slug: string): Promise<void> {
  if (isMockApi()) return (await import("./claims-mock")).mockSendInterest();
  await post<void>(`/car-washes/${enc(slug)}/interest`);
}

export async function startClaim(slug: string, cnpj: string): Promise<ClaimStarted> {
  if (isMockApi()) return (await import("./claims-mock")).mockStartClaim(cnpj);
  return post<ClaimStarted>("/claims", { slug, cnpj });
}

export async function verifyClaim(claimId: string, code: string): Promise<{ claimToken: string }> {
  if (isMockApi()) return (await import("./claims-mock")).mockVerifyClaim(code);
  return post<{ claimToken: string }>(`/claims/${enc(claimId)}/verify`, { code });
}

export async function startRemoval(slug: string, cnpj: string): Promise<ClaimStarted> {
  if (isMockApi()) return (await import("./claims-mock")).mockStartClaim(cnpj);
  return post<ClaimStarted>(`/car-washes/${enc(slug)}/removal-request`, { cnpj });
}

/** The removal verify answers 204. */
export async function verifyRemoval(claimId: string, code: string): Promise<void> {
  if (isMockApi()) {
    await (await import("./claims-mock")).mockVerifyClaim(code);
    return;
  }
  await post<void>(`/claims/${enc(claimId)}/verify`, { code });
}

/** Keeps only digits and applies 00.000.000/0000-00. */
export function maskCnpj(value: string): string {
  const d = value.replace(/\D/g, "").slice(0, 14);
  let out = d.slice(0, 2);
  if (d.length > 2) out += `.${d.slice(2, 5)}`;
  if (d.length > 5) out += `.${d.slice(5, 8)}`;
  if (d.length > 8) out += `/${d.slice(8, 12)}`;
  if (d.length > 12) out += `-${d.slice(12, 14)}`;
  return out;
}
