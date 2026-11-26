"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { logout, type OwnerCarWash } from "@/app/dashboard/_lib/api";
import { ownerCopy } from "@/app/dashboard/copy";
import { OwnerProvider } from "./OwnerContext";

export function OwnerShell({
  carWash,
  children,
}: {
  carWash: OwnerCarWash;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();

  async function handleLogout() {
    try {
      await logout();
    } finally {
      router.replace("/entrar");
    }
  }

  const links = [
    { href: "/dashboard", label: ownerCopy.nav.agenda },
    { href: "/dashboard/configuracoes", label: ownerCopy.nav.settings },
  ];

  return (
    <OwnerProvider value={carWash}>
      <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col bg-white text-slate-900">
        <header className="border-b border-slate-200 px-4 pt-3">
          <div className="flex items-center justify-between gap-2">
            <p className="truncate text-lg font-bold">{carWash.name}</p>
            <button
              type="button"
              onClick={handleLogout}
              className="min-h-11 shrink-0 rounded-lg px-3 font-semibold text-blue-800 underline"
            >
              {ownerCopy.auth.logout}
            </button>
          </div>
          <nav className="mt-1 flex gap-2" aria-label="Menu">
            {links.map((link) => {
              const active = pathname === link.href;
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  aria-current={active ? "page" : undefined}
                  className={`flex min-h-11 items-center border-b-4 px-3 font-semibold ${
                    active ? "border-blue-700 text-blue-800" : "border-transparent text-slate-700"
                  }`}
                >
                  {link.label}
                </Link>
              );
            })}
          </nav>
        </header>
        <main className="flex-1 px-4 py-4">{children}</main>
      </div>
    </OwnerProvider>
  );
}
