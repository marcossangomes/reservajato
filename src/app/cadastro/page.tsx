import type { Metadata } from "next";
import { SignupForm } from "@/components/owner/SignupForm";

export const metadata: Metadata = { title: "Criar conta" };

export default function SignupPage() {
  return (
    <main className="mx-auto w-full max-w-md flex-1 bg-white px-4 py-6 text-slate-900">
      <SignupForm />
    </main>
  );
}
