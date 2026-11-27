import { CheckIcon } from "@/components/ui/icons";
import { siteCopy } from "@/app/site-copy";
import { SiteShell } from "./SiteShell";

/** Site shell + a centered form card; on desktop, benefits sit in a column beside it. */
export function AuthLayout({
  asideTitle,
  page,
  children,
}: {
  asideTitle: string;
  page: "login" | "signup";
  children: React.ReactNode;
}) {
  return (
    <SiteShell tone="soft" authPage={page}>
      <div className="container-site grid items-center gap-12 py-8 sm:py-12 lg:min-h-[640px] lg:grid-cols-[1fr_480px] lg:gap-20 lg:py-16">
        <aside className="hidden lg:block">
          <h2 className="max-w-lg text-4xl font-extrabold leading-tight tracking-tight">
            {asideTitle}
          </h2>
          <ul className="mt-8 flex flex-col gap-4">
            {siteCopy.auth.benefits.map((benefit) => (
              <li key={benefit} className="flex items-start gap-3 text-lg text-slate-800">
                <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-accent-100 text-accent-700">
                  <CheckIcon className="size-4" />
                </span>
                {benefit}
              </li>
            ))}
          </ul>
        </aside>
        <div className="mx-auto w-full max-w-[480px] rounded-card border border-line bg-white p-6 shadow-raised sm:p-8 lg:order-last">
          {children}
        </div>
      </div>
    </SiteShell>
  );
}
