"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ApiError, deleteAccount } from "@/app/dashboard/_lib/api";
import { ownerCopy } from "@/app/dashboard/copy";
import { buttonClass } from "@/components/ui/buttonStyles";
import { ErrorNotice, FormField } from "./FormField";
import { errorMessage } from "./messages";
import { PasswordInput } from "./PasswordInput";

/** Asks for the password before deleting the account; on success goes back to the home page. */
export function DeleteAccountDialog({ onClose }: { onClose: () => void }) {
  const copy = ownerCopy.profile;
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  async function confirm(event: React.FormEvent) {
    event.preventDefault();
    if (submitting) return;
    if (!password) {
      setError(copy.deletePasswordRequired);
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await deleteAccount(password);
      router.replace("/");
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiError && err.status === 401 ? err.message || copy.deleteError : errorMessage(err));
      setSubmitting(false);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      onCancel={(event) => submitting && event.preventDefault()}
      aria-labelledby="delete-account-title"
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-card p-5 text-ink backdrop:bg-black/60"
    >
      <form onSubmit={confirm} noValidate className="flex flex-col gap-4">
        <h2 id="delete-account-title" className="text-lg font-bold">
          {copy.deleteDialogTitle}
        </h2>
        <p className="text-muted">{copy.deleteDialogText}</p>
        {error && <ErrorNotice>{error}</ErrorNotice>}
        <FormField id="delete-account-password" label={copy.deletePassword}>
          <PasswordInput
            id="delete-account-password"
            autoComplete="current-password"
            value={password}
            onChange={setPassword}
            invalid={!!error}
          />
        </FormField>
        <div className="flex flex-col gap-2">
          <button type="submit" disabled={submitting} className={buttonClass("danger", "lg")}>
            {submitting ? copy.deleting : copy.deleteConfirm}
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className={buttonClass("secondary", "lg")}
          >
            {copy.deleteKeep}
          </button>
        </div>
      </form>
    </dialog>
  );
}
