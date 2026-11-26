import { Suspense } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { OwnerShell } from "@/components/owner/OwnerShell";
import { Spinner } from "@/components/booking/Spinner";
import { getSession } from "./_lib/api";
import { ownerCopy } from "./copy";

export default function DashboardLayout({ children }: LayoutProps<"/dashboard">) {
  return (
    <Suspense fallback={<Spinner label={ownerCopy.loading} />}>
      <AuthGate>{children}</AuthGate>
    </Suspense>
  );
}

/** Verifies the session on the server; no session means redirect to the login. */
async function AuthGate({ children }: { children: React.ReactNode }) {
  const cookieHeader = (await cookies()).toString();
  const session = await getSession(cookieHeader);
  if (!session) redirect("/entrar");
  return <OwnerShell carWash={session.carWash}>{children}</OwnerShell>;
}
