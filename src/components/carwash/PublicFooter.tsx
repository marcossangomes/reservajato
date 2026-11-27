import Link from "next/link";
import { copy } from "@/app/l/[slug]/copy";
import { LogoMark } from "@/components/brand/Logo";

const linkClass =
  "inline-flex min-h-11 items-center px-1 text-sm font-semibold text-muted underline-offset-4 hover:text-ink hover:underline";

/** Footer of the car wash page and of the booking management page. Our brand stays discreet. */
export function PublicFooter() {
  return (
    <footer className="border-t border-line bg-white">
      <div className="container-site flex flex-col items-center justify-between gap-1 py-3 sm:flex-row">
        <Link href="/" className="inline-flex min-h-11 items-center gap-2 text-xs text-muted hover:text-ink">
          <LogoMark size={16} />
          {copy.footer.poweredBy} Lavajato.app
        </Link>
        <nav className="flex gap-3">
          <Link href="/privacidade" className={linkClass}>
            {copy.footer.privacy}
          </Link>
          <Link href="/termos" className={linkClass}>
            {copy.footer.terms}
          </Link>
        </nav>
      </div>
    </footer>
  );
}
