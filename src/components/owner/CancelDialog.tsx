"use client";

import { useEffect, useRef, useState } from "react";
import { ownerCopy } from "@/app/dashboard/copy";
import { SecondaryButton } from "./FormField";

interface CancelDialogProps {
  customerName: string;
  time: string;
  submitting: boolean;
  onConfirm: (reason: string) => void;
  onClose: () => void;
}

/** Modal asking for confirmation before cancelling; avoids cancelling by a single tap. */
export function CancelDialog({
  customerName,
  time,
  submitting,
  onConfirm,
  onClose,
}: CancelDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [reason, setReason] = useState("");

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      onCancel={(e) => submitting && e.preventDefault()}
      aria-labelledby="cancel-dialog-title"
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-card p-5 text-slate-900 backdrop:bg-black/60"
    >
      <h2 id="cancel-dialog-title" className="text-lg font-bold">
        {ownerCopy.cancelDialog.title(customerName, time)}
      </h2>
      <label htmlFor="cancel-reason" className="mt-4 block font-semibold">
        {ownerCopy.cancelDialog.reason}
      </label>
      <input
        id="cancel-reason"
        type="text"
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        className="mt-1 min-h-12 w-full rounded-control border border-line-strong px-3"
      />
      <div className="mt-5 flex flex-col gap-2">
        <button
          type="button"
          disabled={submitting}
          onClick={() => onConfirm(reason.trim())}
          className="min-h-12 rounded-control bg-danger-700 px-4 font-bold text-white disabled:bg-slate-600"
        >
          {submitting ? ownerCopy.cancelDialog.confirming : ownerCopy.cancelDialog.confirm}
        </button>
        <SecondaryButton type="button" disabled={submitting} onClick={onClose}>
          {ownerCopy.cancelDialog.keep}
        </SecondaryButton>
      </div>
    </dialog>
  );
}
