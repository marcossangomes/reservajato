"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { logout, type OwnerCarWash } from "@/app/dashboard/_lib/api";
import { ownerCopy } from "@/app/dashboard/copy";
import { AppMessageOnMount } from "@/components/app-bridge/AppMessageOnMount";
import { AppPushBridge } from "@/components/app-bridge/AppPushBridge";
import { postToApp } from "@/components/app-bridge/appBridge";
import { Logo } from "@/components/brand/Logo";
import { OwnerProvider } from "./OwnerContext";
import { ReadinessProvider, useReadiness } from "./ReadinessContext";

export function OwnerShell({
  carWash,
  children,
}: {
  carWash: OwnerCarWash;
  children: React.ReactNode;
}) {
  return (
    <OwnerProvider value={carWash}>
      <ReadinessProvider>
        <OwnerFrame carWash={carWash}>{children}</OwnerFrame>
      </ReadinessProvider>
    </OwnerProvider>
  );
}

function OwnerFrame({
  carWash,
  children,
}: {
  carWash: OwnerCarWash;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const readiness = useReadiness();

  async function handleLogout() {
    try {
      // Ending the session also removes this device's owner push subscription (ON DELETE CASCADE).
      await logout();
    } finally {
      postToApp({ type: "owner-signed-out" });
      router.replace("/entrar");
    }
  }

  const links = [
    { href: "/dashboard", label: ownerCopy.nav.agenda },
    { href: "/dashboard/configuracoes", label: ownerCopy.nav.settings },
  ];
  const notReady = readiness.status === "ready" && !readiness.acceptingBookings;

  return (
    <div className="flex flex-1 flex-col bg-surface">
      <header className="sticky top-0 z-40 border-b border-line bg-white">
        <div className="container-site flex flex-wrap items-center gap-x-6 gap-y-1 py-2 lg:flex-nowrap lg:py-0">
          <Link href="/dashboard" className="hidden min-h-11 items-center lg:inline-flex" aria-label="Reservajato">
            <Logo height={28} />
          </Link>
          <p className="min-w-0 flex-1 truncate text-lg font-extrabold lg:flex-none lg:max-w-60 lg:border-l lg:border-line lg:pl-6">
            {carWash.name}
          </p>

          <nav
            aria-label={ownerCopy.nav.menu}
            className="order-last flex w-full min-w-0 gap-1 lg:order-none lg:w-auto lg:flex-1"
          >
            {links.map((link) => {
              const active = pathname === link.href;
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  aria-current={active ? "page" : undefined}
                  className={`flex min-h-11 items-center border-b-[3px] px-1.5 pt-1 sm:px-2 lg:px-3 font-semibold lg:min-h-16 ${
                    active ? "border-brand-700 text-brand-800" : "border-transparent text-muted hover:text-brand-800"
                  }`}
                >
                  {link.label}
                </Link>
              );
            })}
            <Link
              href={`/l/${carWash.slug}`}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={notReady ? ownerCopy.nav.viewPageNotReady : undefined}
              className="ml-auto inline-flex min-h-11 items-center gap-2 rounded-control px-1.5 text-right text-sm leading-tight sm:whitespace-nowrap sm:px-2 font-semibold lg:px-3 lg:text-base text-brand-800 underline underline-offset-4"
            >
              {ownerCopy.nav.viewPage}
              {notReady && <span aria-hidden="true" className="size-2.5 rounded-full bg-warning-500" />}
            </Link>
          </nav>

          <button
            type="button"
            onClick={handleLogout}
            className="min-h-11 shrink-0 rounded-control px-3 font-semibold text-slate-800 underline underline-offset-4"
          >
            {ownerCopy.auth.logout}
          </button>
        </div>
      </header>
      <main className="container-site flex-1 py-5 lg:py-8">{children}</main>
      <AppMessageOnMount message={{ type: "owner-signed-in" }} />
      <AppPushBridge />
    </div>
  );
}
