"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ApiError, NetworkError, login } from "@/app/dashboard/_lib/api";
import { ownerCopy } from "@/app/dashboard/copy";
import { siteCopy } from "@/app/site-copy";
import { PasswordInput } from "./PasswordInput";
import { ErrorNotice, FormField, PrimaryButton, inputClass } from "./FormField";

export function LoginForm() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      await login(email.trim(), password);
      router.replace("/dashboard");
    } catch (err) {
      if (err instanceof NetworkError) setError(ownerCopy.offline);
      // Always the same message: never reveal which field is wrong.
      else if (err instanceof ApiError && err.status === 401) setError(ownerCopy.auth.loginError);
      // Blocked after too many attempts: the API message says for how long.
      else if (err instanceof ApiError && err.status === 429) setError(err.message || siteCopy.auth.tooManyAttempts);
      else setError(ownerCopy.genericError);
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <h1 className="text-2xl font-bold">{ownerCopy.auth.loginTitle}</h1>
      {error && <ErrorNotice>{error}</ErrorNotice>}
      <FormField id="login-email" label={ownerCopy.auth.email}>
        <input
          id="login-email"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className={inputClass()}
        />
      </FormField>
      <FormField id="login-password" label={ownerCopy.auth.password}>
        <PasswordInput
          id="login-password"
          autoComplete="current-password"
          required
          value={password}
          onChange={setPassword}
        />
      </FormField>
      <PrimaryButton type="submit" disabled={submitting}>
        {submitting ? ownerCopy.loading : ownerCopy.auth.loginSubmit}
      </PrimaryButton>
      <Link href="/cadastro" className="flex min-h-11 items-center justify-center font-semibold text-brand-800 underline">
        {ownerCopy.auth.noAccount}
      </Link>
    </form>
  );
}
