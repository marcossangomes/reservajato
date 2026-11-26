import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LoginForm } from "@/components/owner/LoginForm";
import { getOwnerCarWash } from "@/app/dashboard/_lib/session";

export const metadata: Metadata = { title: "Entrar" };

export default function LoginPage() {
  return (
    <main className="mx-auto w-full max-w-md flex-1 bg-white px-4 py-6 text-slate-900">
      <Suspense>
        <RedirectIfLoggedIn />
      </Suspense>
      <LoginForm />
    </main>
  );
}

/** Owners who already have a session skip this screen. */
async function RedirectIfLoggedIn() {
  if (await getOwnerCarWash()) redirect("/dashboard");
  return null;
}
