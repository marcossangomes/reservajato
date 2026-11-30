"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ApiError, NetworkError, signup } from "@/app/dashboard/_lib/api";
import { digitsOnly, isValidWhatsapp, maskWhatsapp } from "@/app/l/[slug]/_lib/format";
import { isValidSlug, sanitizeSlug } from "@/app/dashboard/_lib/format";
import { ownerCopy } from "@/app/dashboard/copy";
import { PasswordInput } from "./PasswordInput";
import { ErrorNotice, FormField, PrimaryButton, inputClass } from "./FormField";

type Field = "carWashName" | "slug" | "email" | "password" | "ownerWhatsapp";
type Errors = Partial<Record<Field, string>>;

interface SignupFormProps {
  /** Set when the owner is activating an existing profile (US18). */
  claim?: { claimToken: string; carWashName: string; slug: string };
}

export function SignupForm({ claim }: SignupFormProps = {}) {
  const router = useRouter();
  const [values, setValues] = useState({
    carWashName: claim?.carWashName ?? "",
    slug: claim?.slug ?? "",
    email: "",
    password: "",
    ownerWhatsapp: "",
  });
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  function update(field: Field, value: string) {
    setValues((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
  }

  function validate(): Errors {
    const found: Errors = {};
    if (!values.carWashName.trim()) found.carWashName = ownerCopy.auth.required;
    if (!values.slug || !isValidSlug(values.slug)) found.slug = ownerCopy.auth.slugInvalid;
    if (!/^\S+@\S+\.\S+$/.test(values.email.trim())) found.email = ownerCopy.auth.emailInvalid;
    if (values.password.length < 8) found.password = ownerCopy.auth.passwordShort;
    if (!isValidWhatsapp(digitsOnly(values.ownerWhatsapp))) found.ownerWhatsapp = ownerCopy.auth.whatsappInvalid;
    return found;
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (submitting) return;
    const found = validate();
    setErrors(found);
    setFormError(null);
    const first = Object.keys(found)[0];
    if (first) {
      document.getElementById(`signup-${first}`)?.focus();
      return;
    }

    setSubmitting(true);
    try {
      await signup({
        carWashName: values.carWashName.trim(),
        slug: values.slug,
        email: values.email.trim(),
        password: values.password,
        ownerWhatsapp: digitsOnly(values.ownerWhatsapp),
        ...(claim ? { claimToken: claim.claimToken } : {}),
      });
      router.replace("/dashboard");
    } catch (err) {
      setSubmitting(false);
      if (err instanceof NetworkError) {
        setFormError(ownerCopy.offline);
      } else if (err instanceof ApiError && err.code === "SLUG_TAKEN") {
        setErrors({ slug: ownerCopy.auth.slugTaken });
      } else if (err instanceof ApiError && err.code === "EMAIL_TAKEN") {
        setErrors({ email: ownerCopy.auth.emailTaken });
      } else if (err instanceof ApiError && err.fields) {
        const mapped: Errors = {};
        for (const [key, text] of Object.entries(err.fields)) {
          if (key in values) mapped[key as Field] = text;
        }
        setErrors(mapped);
        if (err.message) setFormError(err.message);
      } else {
        setFormError(err instanceof ApiError && err.message ? err.message : ownerCopy.genericError);
      }
    }
  }

  const describe = (field: Field) => (errors[field] ? `signup-${field}-error` : undefined);

  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
      <h1 className="text-2xl font-bold">
        {claim ? ownerCopy.auth.claimSignupTitle : ownerCopy.auth.signupTitle}
      </h1>
      {formError && <ErrorNotice>{formError}</ErrorNotice>}

      <FormField id="signup-carWashName" label={ownerCopy.auth.carWashName} error={errors.carWashName}>
        <input
          id="signup-carWashName"
          type="text"
          autoComplete="organization"
          value={values.carWashName}
          readOnly={!!claim}
          onChange={(e) => update("carWashName", e.target.value)}
          aria-invalid={!!errors.carWashName}
          aria-describedby={describe("carWashName")}
          className={`${inputClass(!!errors.carWashName)} ${claim ? "bg-slate-100" : ""}`}
        />
      </FormField>

      {!claim && (
      <FormField
        id="signup-slug"
        label={ownerCopy.auth.slug}
        hint={ownerCopy.auth.slugHint}
        error={errors.slug}
      >
        <input
          id="signup-slug"
          type="text"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          value={values.slug}
          onChange={(e) => update("slug", sanitizeSlug(e.target.value))}
          aria-invalid={!!errors.slug}
          aria-describedby={describe("slug")}
          className={inputClass(!!errors.slug)}
        />
        <p className="mt-1 break-all text-sm font-semibold text-slate-800">
          {ownerCopy.auth.slugPreview(values.slug)}
        </p>
      </FormField>
      )}

      <FormField id="signup-email" label={ownerCopy.auth.email} error={errors.email}>
        <input
          id="signup-email"
          type="email"
          autoComplete="email"
          value={values.email}
          onChange={(e) => update("email", e.target.value)}
          aria-invalid={!!errors.email}
          aria-describedby={describe("email")}
          className={inputClass(!!errors.email)}
        />
      </FormField>

      <FormField
        id="signup-password"
        label={ownerCopy.auth.password}
        hint={ownerCopy.auth.passwordHint}
        error={errors.password}
      >
        <PasswordInput
          id="signup-password"
          autoComplete="new-password"
          value={values.password}
          onChange={(value) => update("password", value)}
          invalid={!!errors.password}
          describedBy={describe("password")}
        />
      </FormField>

      <FormField id="signup-ownerWhatsapp" label={ownerCopy.auth.whatsapp} error={errors.ownerWhatsapp}>
        <input
          id="signup-ownerWhatsapp"
          type="tel"
          inputMode="numeric"
          autoComplete="tel-national"
          placeholder="(11) 98888-7777"
          value={values.ownerWhatsapp}
          onChange={(e) => update("ownerWhatsapp", maskWhatsapp(e.target.value))}
          aria-invalid={!!errors.ownerWhatsapp}
          aria-describedby={describe("ownerWhatsapp")}
          className={inputClass(!!errors.ownerWhatsapp)}
        />
      </FormField>

      <PrimaryButton type="submit" disabled={submitting}>
        {submitting ? ownerCopy.loading : claim ? ownerCopy.auth.claimSignupSubmit : ownerCopy.auth.signupSubmit}
      </PrimaryButton>
      {!claim && <Link href="/entrar" className="flex min-h-11 items-center justify-center font-semibold text-brand-800 underline">
        {ownerCopy.auth.haveAccount}
      </Link>}
    </form>
  );
}
