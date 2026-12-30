"use client";

import { useState, useSyncExternalStore } from "react";
import { isInApp } from "@/components/app-bridge/appBridge";
import { CloseIcon } from "@/components/ui/icons";
import { installHintCopy } from "./copy";

const STORAGE_KEY = "reservajato:install-hint-dismissed-at";
const HIDE_DAYS = 30;

/** True for iPhone/iPad Safari (not Chrome/Firefox/other iOS browsers, not in-app browsers). */
function isIosSafari(): boolean {
  const ua = navigator.userAgent;
  const isIos = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const isSafari = /Safari\//.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS|GSA|FBAN|FBAV|Instagram/.test(ua);
  return isIos && isSafari;
}

function isStandalone(): boolean {
  const iosStandalone = (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return iosStandalone || window.matchMedia("(display-mode: standalone)").matches;
}

function wasDismissedRecently(): boolean {
  try {
    const stored = Number(window.localStorage.getItem(STORAGE_KEY));
    return Number.isFinite(stored) && stored > 0 && Date.now() - stored < HIDE_DAYS * 86_400_000;
  } catch {
    return false;
  }
}

function isEligible(): boolean {
  return !isInApp() && !isStandalone() && isIosSafari() && !wasDismissedRecently();
}

const subscribeNever = () => () => {};

/**
 * Small in-flow strip telling iPhone Safari users how to add the site to the Home Screen.
 * It is hidden on the booking details step through html[data-booking-step="details"].
 */
export function IosInstallHint() {
  // Server snapshot is false, so nothing renders during SSR and hydration stays consistent.
  const eligible = useSyncExternalStore(subscribeNever, isEligible, () => false);
  const [dismissed, setDismissed] = useState(false);

  if (!eligible || dismissed) return null;

  function dismiss() {
    setDismissed(true);
    try {
      window.localStorage.setItem(STORAGE_KEY, String(Date.now()));
    } catch {
      // A storage failure must not break the page.
    }
  }

  return (
    <div className="install-hint border-b border-line bg-surface [html[data-booking-step='details']_&]:hidden">
      <div className="min-h-0 overflow-hidden">
        <div className="container-site flex items-center gap-2 py-1">
          <p className="flex-1 text-sm text-ink">{installHintCopy.prefix}
            <strong>{installHintCopy.share}</strong>
            {installHintCopy.middle}
            <strong>{installHintCopy.addToHome}</strong>
            {installHintCopy.suffix}
          </p>
          <button
            type="button"
            onClick={dismiss}
            aria-label={installHintCopy.close}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted"
          >
            <CloseIcon className="h-5 w-5" />
          </button>
        </div>
      </div>
    </div>
  );
}
