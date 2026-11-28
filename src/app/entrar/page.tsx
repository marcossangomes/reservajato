import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LoginForm } from "@/components/owner/LoginForm";
import { AuthLayout } from "@/components/site/AuthLayout";
import { getOwnerCarWash } from "@/app/dashboard/_lib/session";
import { siteCopy } from "@/app/site-copy";

export const metadata: Metadata = {
  title: "Entrar",
  robots: { index: false, follow: false },
};

export default function LoginPage() {
  return (
    <AuthLayout page="login" asideTitle={siteCopy.auth.loginAsideTitle}>
      <Suspense>
        <RedirectIfLoggedIn />
      </Suspense>
      <LoginForm />
    </AuthLayout>
  );
}

/** Owners who already have a session skip this screen. */
async function RedirectIfLoggedIn() {
  if (await getOwnerCarWash()) redirect("/dashboard");
  return null;
}
