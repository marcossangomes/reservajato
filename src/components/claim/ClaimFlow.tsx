"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  ApiError,
  NetworkError,
  maskCnpj,
  startClaim,
  startRemoval,
  verifyClaim,
  verifyRemoval,
  type ClaimStarted,
} from "@/app/_lib/claims";
import { claimCopy } from "@/app/_lib/claim-copy";
import { SignupForm } from "@/components/owner/SignupForm";
import { ErrorNotice, FormField, PrimaryButton, inputClass } from "@/components/owner/FormField";
import { buttonClass } from "@/components/ui/buttonStyles";

/** The backend keeps a code active for 15 minutes and answers 409 CLAIM_IN_PROGRESS meanwhile. */
const CODE_TTL_MS = 15 * 60 * 1000;

function formatTime(timestamp: number): string {
  return new Date(timestamp).toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "America/Sao_Paulo",
  });
}

function formatClock(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${String(seconds % 60).padStart(2, "0")}`;
}

interface ClaimFlowProps {
  mode: "activate" | "remove";
  slug: string;
  carWashName: string;
}

type Step = "cnpj" | "code" | "signup" | "removed";

/** Message for an error of the claim endpoints; support is shown separately. */
function errorMessage(err: unknown): string {
  const text = claimCopy.errors;
  if (err instanceof NetworkError) return text.offline;
  if (err instanceof ApiError) {
    if (err.status === 429) return text.TOO_MANY;
    if (err.code in text) return text[err.code as keyof typeof text];
  }
  return text.generic;
}

/** Steps: CNPJ -> code -> (activate) owner signup | (remove) confirmation. */
export function ClaimFlow({ mode, slug, carWashName }: ClaimFlowProps) {
  const [step, setStep] = useState<Step>("cnpj");
  const [cnpj, setCnpj] = useState("");
  const [code, setCode] = useState("");
  const [started, setStarted] = useState<ClaimStarted | null>(null);
  const [claimToken, setClaimToken] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [needsSupport, setNeedsSupport] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // When the active code stops being valid (and a new one can be requested); 0 = unknown/none.
  const [expiresAt, setExpiresAt] = useState(0);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (expiresAt <= Date.now()) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [expiresAt]);

  const secondsLeft = Math.max(0, Math.ceil((expiresAt - now) / 1000));

  const cnpjDigits = cnpj.replace(/\D/g, "");
  const total = mode === "activate" ? 3 : 2;
  const stepNumber = step === "cnpj" ? 1 : step === "code" ? 2 : 3;

  function fail(err: unknown) {
    if (err instanceof ApiError && err.code === "CLAIM_IN_PROGRESS") {
      // The previous code is still valid; say until when when we know it.
      const text = claimCopy.code;
      setError(expiresAt > Date.now() ? text.inProgressUntil(formatTime(expiresAt)) : text.inProgressSoon);
    } else {
      if (err instanceof ApiError && err.code === "CLAIM_EXPIRED") setExpiresAt(0);
      setError(errorMessage(err));
    }
    setNeedsSupport(err instanceof ApiError && err.code === "NO_OFFICIAL_CONTACT");
    setNotice(null);
  }

  async function begin(resend = false) {
    if (busy) return;
    if (cnpjDigits.length !== 14) {
      setError(claimCopy.cnpj.invalid);
      return;
    }
    setBusy(true);
    setError(null);
    setNeedsSupport(false);
    try {
      const result =
        mode === "activate" ? await startClaim(slug, cnpjDigits) : await startRemoval(slug, cnpjDigits);
      setStarted(result);
      setCode("");
      const until = Date.now() + CODE_TTL_MS;
      setNow(Date.now());
      setExpiresAt(until);
      setStep("code");
      setNotice(resend ? claimCopy.code.resent : null);
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  }

  async function confirmCode() {
    if (busy || !started) return;
    if (code.length !== 6) {
      setError(claimCopy.code.invalid);
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      if (mode === "activate") {
        const result = await verifyClaim(started.claimId, code);
        setClaimToken(result.claimToken);
        setStep("signup");
      } else {
        await verifyRemoval(started.claimId, code);
        setStep("removed");
      }
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  }

  if (step === "removed") {
    return (
      <div role="status" className="text-center">
        <h1 className="text-2xl font-extrabold">{claimCopy.remove.doneTitle}</h1>
        <p className="mt-2 text-muted">{claimCopy.remove.doneText}</p>
        <Link href="/" className={`${buttonClass("primary", "lg")} mt-6 w-full`}>
          {claimCopy.remove.doneCta}
        </Link>
      </div>
    );
  }

  if (step === "signup" && claimToken) {
    return <SignupForm claim={{ claimToken, carWashName, slug }} />;
  }

  const text = mode === "activate" ? claimCopy.activate : claimCopy.remove;

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm font-semibold text-muted">{claimCopy.steps(stepNumber, total)}</p>
      <h1 className="text-2xl font-bold">{text.title(carWashName)}</h1>

      {error && (
        <ErrorNotice>
          {error}
          {needsSupport && (
            <>
              {" "}
              {claimCopy.supportText}{" "}
              <a href={claimCopy.supportHref} className="font-semibold underline">
                {claimCopy.support}
              </a>
            </>
          )}
        </ErrorNotice>
      )}
      {notice && (
        <p role="status" className="font-semibold text-success-700">
          {notice}
        </p>
      )}

      {step === "cnpj" && (
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            void begin();
          }}
        >
          <p className="text-slate-800">{text.intro}</p>
          <FormField id="claim-cnpj" label={claimCopy.cnpj.label} hint={claimCopy.cnpj.hint}>
            <input
              id="claim-cnpj"
              type="text"
              inputMode="numeric"
              autoComplete="off"
              placeholder={claimCopy.cnpj.placeholder}
              value={cnpj}
              onChange={(e) => {
                setCnpj(maskCnpj(e.target.value));
                setError(null);
              }}
              className={inputClass(!!error)}
            />
          </FormField>
          <PrimaryButton type="submit" disabled={busy}>
            {busy ? claimCopy.loading : claimCopy.cnpj.submit}
          </PrimaryButton>
        </form>
      )}

      {step === "code" && started && (
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            void confirmCode();
          }}
        >
          <p className="text-slate-800">{claimCopy.code.sentTo(started.maskedDestination)}</p>
          <FormField id="claim-code" label={claimCopy.code.label}>
            <input
              id="claim-code"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={code}
              onChange={(e) => {
                setCode(e.target.value.replace(/\D/g, "").slice(0, 6));
                setError(null);
              }}
              className={`${inputClass(!!error)} text-center text-2xl tracking-[0.5em]`}
            />
          </FormField>
          <PrimaryButton type="submit" disabled={busy}>
            {busy ? claimCopy.loading : mode === "remove" ? claimCopy.remove.codeSubmit : claimCopy.code.submit}
          </PrimaryButton>
          {secondsLeft > 0 && (
            <p className="text-sm text-muted">{claimCopy.code.resendHint(formatTime(expiresAt))}</p>
          )}
          <button
            type="button"
            onClick={() => void begin(true)}
            disabled={busy || secondsLeft > 0}
            className={buttonClass("secondary")}
          >
            {secondsLeft > 0 ? claimCopy.code.resendIn(formatClock(secondsLeft)) : claimCopy.code.resend}
          </button>
          <button
            type="button"
            onClick={() => {
              setStep("cnpj");
              setError(null);
              setNotice(null);
            }}
            className="min-h-11 font-semibold text-brand-800 underline"
          >
            {claimCopy.code.changeCnpj}
          </button>
        </form>
      )}

      <Link
        href={`/l/${slug}`}
        className="flex min-h-11 items-center justify-center text-sm text-muted underline underline-offset-4"
      >
        {text.back}
      </Link>
    </div>
  );
}
