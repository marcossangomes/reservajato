"use client";

import { useState } from "react";
import { siteCopy } from "@/app/site-copy";
import { EyeIcon } from "@/components/ui/icons";
import { inputClass } from "./FormField";

interface PasswordInputProps {
  id: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: "current-password" | "new-password";
  required?: boolean;
  invalid?: boolean;
  describedBy?: string;
}

/** Password field with a show/hide button and a note about how it is stored. */
export function PasswordInput({
  id,
  value,
  onChange,
  autoComplete,
  required,
  invalid,
  describedBy,
}: PasswordInputProps) {
  const [visible, setVisible] = useState(false);
  const noteId = `${id}-note`;

  return (
    <>
      <div className="relative">
        <input
          id={id}
          type={visible ? "text" : "password"}
          autoComplete={autoComplete}
          required={required}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          aria-invalid={invalid}
          aria-describedby={[describedBy, noteId].filter(Boolean).join(" ")}
          className={`${inputClass(invalid)} pr-14`}
        />
        <button
          type="button"
          onClick={() => setVisible((current) => !current)}
          aria-label={visible ? siteCopy.auth.hidePassword : siteCopy.auth.showPassword}
          aria-pressed={visible}
          className="absolute right-1 top-1/2 flex size-11 -translate-y-1/2 items-center justify-center rounded-control text-muted hover:text-brand-800"
        >
          <EyeIcon off={visible} />
        </button>
      </div>
      <p id={noteId} className="mt-1 text-sm text-muted">
        {siteCopy.auth.passwordNote}
      </p>
    </>
  );
}
