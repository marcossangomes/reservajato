import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SignupForm } from "@/components/owner/SignupForm";
import { AuthLayout } from "@/components/site/AuthLayout";
import { getOwnerCarWash } from "@/app/dashboard/_lib/session";
import { siteCopy } from "@/app/site-copy";

export const metadata: Metadata = {
  title: "Criar conta",
  robots: { index: false, follow: false },
};

export default function SignupPage() {
  return (
    <AuthLayout page="signup" asideTitle={siteCopy.auth.signupAsideTitle}>
      <Suspense>
        <RedirectIfLoggedIn />
      </Suspense>
      <SignupForm />
    </AuthLayout>
  );
}

/** Owners who already have a session skip this screen. */
async function RedirectIfLoggedIn() {
  if (await getOwnerCarWash()) redirect("/dashboard");
  return null;
}
