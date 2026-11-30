import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/server/db";
import { isBookingLinkLive } from "@/server/public/booking";

/**
 * Gives a real HTTP 404 to `/l/{slug}` and `/reserva/{token}` that do not exist (or expired).
 * With Cache Components the page shell is streamed before notFound() can change the status,
 * so the decision is taken here, before rendering. Kept cheap: one indexed lookup at most
 * (the booking token is first verified with an HMAC, no query for garbage).
 */
const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** Same ceiling as the claim schema; the import generates slugs of up to 60 characters. */
const MAX_SLUG_LENGTH = 80;

function notFound(request: NextRequest) {
  return NextResponse.rewrite(new URL("/_not-found", request.url), { status: 404 });
}

export async function proxy(request: NextRequest) {
  const [, section, value] = request.nextUrl.pathname.split("/");
  if (!value) return NextResponse.next();
  try {
    if (section === "l") {
      if (!SLUG_PATTERN.test(value) || value.length > MAX_SLUG_LENGTH) return notFound(request);
      const found = await db.carWash.findUnique({ where: { slug: value }, select: { id: true } });
      return found ? NextResponse.next() : notFound(request);
    }
    if (section === "reserva") {
      return (await isBookingLinkLive(decodeURIComponent(value))) ? NextResponse.next() : notFound(request);
    }
  } catch (error) {
    // Never take the site down because of the lookup: let the page decide.
    console.error("Proxy lookup failed", error);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/l/:slug", "/reserva/:token"],
};
