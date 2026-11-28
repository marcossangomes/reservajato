import { SiteFooter } from "./SiteFooter";
import { SiteHeader } from "./SiteHeader";

/** Header + content + footer used by the institutional pages. */
export function SiteShell({
  children,
  tone = "white",
  authPage,
  hasPrimaryCta = false,
}: {
  children: React.ReactNode;
  tone?: "white" | "soft";
  /** Set on /entrar and /cadastro: the header drops its own primary call to action. */
  authPage?: "login" | "signup";
  /** Set on pages that already have a primary CTA in the hero. */
  hasPrimaryCta?: boolean;
}) {
  return (
    <>
      <SiteHeader authPage={authPage} hasPrimaryCta={hasPrimaryCta} />
      <main className={`flex-1 ${tone === "soft" ? "bg-surface" : "bg-white"}`}>{children}</main>
      <SiteFooter />
    </>
  );
}
