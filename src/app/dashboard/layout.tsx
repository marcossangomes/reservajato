import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { OwnerShell } from "@/components/owner/OwnerShell";
import { Spinner } from "@/components/booking/Spinner";
import { getOwnerCarWash } from "./_lib/session";
import { ownerCopy } from "./copy";

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default function DashboardLayout({ children }: LayoutProps<"/dashboard">) {
  return (
    <Suspense fallback={<Spinner label={ownerCopy.loading} />}>
      <AuthGate>{children}</AuthGate>
    </Suspense>
  );
}

/** Verifies the session on the server; no session means redirect to the login. */
async function AuthGate({ children }: { children: React.ReactNode }) {
  const carWash = await getOwnerCarWash();
  if (!carWash) redirect("/entrar");
  return <OwnerShell carWash={carWash}>{children}</OwnerShell>;
}
