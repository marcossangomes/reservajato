import { IosInstallHint } from "@/components/pwa/IosInstallHint";
import { SiteFooter } from "./SiteFooter";
import { SiteHeader } from "./SiteHeader";

/** Header + content + footer used by the institutional pages. */
export function SiteShell({
  children,
  tone = "white",
  authPage,
  hasPrimaryCta = false,
  showInstallHint = false,
}: {
  children: React.ReactNode;
  tone?: "white" | "soft";
  /** Set on /entrar and /cadastro: the header drops its own primary call to action. */
  authPage?: "login" | "signup";
  /** Set on pages that already have a primary CTA in the hero. */
  hasPrimaryCta?: boolean;
  /** iOS "add to home screen" hint; only the home/search page turns it on. */
  showInstallHint?: boolean;
}) {
  return (
    <>
      <SiteHeader authPage={authPage} hasPrimaryCta={hasPrimaryCta} />
      {showInstallHint ? <IosInstallHint /> : null}
      <main className={`flex-1 ${tone === "soft" ? "bg-surface" : "bg-white"}`}>{children}</main>
      <SiteFooter />
    </>
  );
}
