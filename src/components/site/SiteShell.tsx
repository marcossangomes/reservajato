import { SiteFooter } from "./SiteFooter";
import { SiteHeader } from "./SiteHeader";

/** Header + content + footer used by the institutional pages. */
export function SiteShell({
  children,
  tone = "white",
  authPage,
}: {
  children: React.ReactNode;
  tone?: "white" | "soft";
  /** Set on /entrar and /cadastro: the header drops its own primary call to action. */
  authPage?: "login" | "signup";
}) {
  return (
    <>
      <SiteHeader authPage={authPage} />
      <main className={`flex-1 ${tone === "soft" ? "bg-surface" : "bg-white"}`}>{children}</main>
      <SiteFooter />
    </>
  );
}
