import Link from "next/link";
import { SUPPORT_EMAIL } from "@/app/site";
import { siteCopy } from "@/app/site-copy";
import { Logo } from "@/components/brand/Logo";

const linkClass =
  "inline-flex min-h-11 items-center font-semibold text-brand-300 underline-offset-4 hover:text-white hover:underline";

export function SiteFooter() {
  return (
    <footer className="bg-brand-950 text-brand-100">
      <div className="container-site grid gap-8 py-12 md:grid-cols-[1.4fr_1fr_1fr]">
        <div>
          <Logo variant="white" height={28} />
          <p className="mt-3 max-w-sm text-brand-100">{siteCopy.footer.tagline}</p>
        </div>

        <div>
          <h2 className="font-bold text-white">{siteCopy.footer.product}</h2>
          <ul className="mt-1 flex flex-col">
            <li>
              <Link href="/" className={linkClass}>
                {siteCopy.nav.findCarWashes}
              </Link>
            </li>
            <li>
              <Link href="/para-lava-jatos" className={linkClass}>
                {siteCopy.nav.forPartners}
              </Link>
            </li>
            <li>
              <Link href="/como-funciona" className={linkClass}>
                {siteCopy.nav.howItWorks}
              </Link>
            </li>
            <li>
              <Link href="/entrar" className={linkClass}>
                {siteCopy.nav.login}
              </Link>
            </li>
          </ul>
        </div>

        <div>
          <h2 className="font-bold text-white">{siteCopy.footer.legal}</h2>
          <ul className="mt-1 flex flex-col">
            <li>
              <Link href="/privacidade" className={linkClass}>
                {siteCopy.footer.privacy}
              </Link>
            </li>
            <li>
              <Link href="/termos" className={linkClass}>
                {siteCopy.footer.terms}
              </Link>
            </li>
            <li>
              <a href={`mailto:${SUPPORT_EMAIL}`} className={linkClass}>
                {SUPPORT_EMAIL}
              </a>
            </li>
          </ul>
        </div>
      </div>
      <div className="border-t border-white/10">
        <p className="container-site py-4 text-sm text-brand-300">{siteCopy.footer.rights}</p>
      </div>
    </footer>
  );
}
