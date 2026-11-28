import Link from "next/link";
import { siteCopy } from "@/app/site-copy";
import { Logo } from "@/components/brand/Logo";
import { buttonClass } from "@/components/ui/buttonStyles";
import { MobileMenu } from "./MobileMenu";

/** Fixed (sticky) top bar of the institutional site. */
export function SiteHeader({
  authPage,
  hasPrimaryCta = false,
}: {
  authPage?: "login" | "signup";
  hasPrimaryCta?: boolean;
}) {
  const signupVariant = authPage || hasPrimaryCta ? "secondary" : "primary";

  return (
    <header className="sticky top-0 z-40 border-b border-line bg-white">
      <div className="container-site flex h-header items-center justify-between gap-4">
        <Link
          href="/"
          aria-label={siteCopy.nav.home}
          className="inline-flex min-h-11 items-center rounded-control"
        >
          <Logo height={28} />
        </Link>

        <nav aria-label={siteCopy.nav.mainMenu} className="hidden items-center gap-1 md:flex">
          <Link
            href="/"
            className="inline-flex min-h-11 items-center rounded-control px-3 text-sm font-semibold text-muted hover:text-ink"
          >
            {siteCopy.nav.findCarWashes}
          </Link>
          <Link
            href="/para-lava-jatos"
            className="inline-flex min-h-11 items-center rounded-control px-3 text-sm font-semibold text-muted hover:text-ink"
          >
            {siteCopy.nav.forPartners}
          </Link>
          <Link
            href="/#como-funciona"
            className="inline-flex min-h-11 items-center rounded-control px-3 text-sm font-semibold text-muted hover:text-ink"
          >
            {siteCopy.nav.howItWorks}
          </Link>
        </nav>

        <div className="hidden items-center gap-2 md:flex">
          {authPage !== "login" && (
            <Link href="/entrar" className={buttonClass("secondary")}>
              {siteCopy.nav.login}
            </Link>
          )}
          {/* On auth pages or pages with a hero primary CTA, the header link stays secondary. */}
          {authPage !== "signup" && (
            <Link href="/cadastro" className={buttonClass(signupVariant)}>
              {siteCopy.nav.signup}
            </Link>
          )}
        </div>

        <MobileMenu authPage={authPage} hasPrimaryCta={hasPrimaryCta} />
      </div>
    </header>
  );
}
