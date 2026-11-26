import type { Metadata } from "next";
import { LoginForm } from "@/components/owner/LoginForm";

export const metadata: Metadata = { title: "Entrar" };

export default function LoginPage() {
  return (
    <main className="mx-auto w-full max-w-md flex-1 bg-white px-4 py-6 text-slate-900">
      <LoginForm />
    </main>
  );
}
