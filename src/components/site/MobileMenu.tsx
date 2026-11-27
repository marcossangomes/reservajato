"use client";

import Link from "next/link";
import { useState } from "react";
import { siteCopy } from "@/app/site-copy";
import { buttonClass } from "@/components/ui/buttonStyles";
import { CloseIcon, MenuIcon } from "@/components/ui/icons";

/** Menu of the site header on small screens. */
export function MobileMenu({ authPage }: { authPage?: "login" | "signup" }) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);

  return (
    <div className="md:hidden">
      <button
        type="button"
        aria-expanded={open}
        aria-controls="mobile-menu"
        aria-label={open ? siteCopy.nav.closeMenu : siteCopy.nav.openMenu}
        onClick={() => setOpen((value) => !value)}
        className="inline-flex size-11 items-center justify-center rounded-control border border-line-strong bg-white text-ink"
      >
        {open ? <CloseIcon /> : <MenuIcon />}
      </button>
      {open && (
        <div
          id="mobile-menu"
          className="absolute inset-x-0 top-full border-b border-line bg-white shadow-lg"
        >
          <nav
            aria-label={siteCopy.nav.mainMenu}
            className="container-site flex flex-col gap-1 py-3"
          >
            <Link
              href="/#como-funciona"
              onClick={close}
              className="flex min-h-12 items-center rounded-control px-2 text-lg font-semibold"
            >
              {siteCopy.nav.howItWorks}
            </Link>
            <Link
              href="/#perguntas"
              onClick={close}
              className="flex min-h-12 items-center rounded-control px-2 text-lg font-semibold"
            >
              {siteCopy.nav.faq}
            </Link>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {authPage !== "login" && (
                <Link href="/entrar" onClick={close} className={buttonClass("secondary")}>
                  {siteCopy.nav.login}
                </Link>
              )}
              {authPage !== "signup" && (
                <Link href="/cadastro" onClick={close} className={buttonClass(authPage ? "secondary" : "primary")}>
                  {siteCopy.nav.signup}
                </Link>
              )}
            </div>
          </nav>
        </div>
      )}
    </div>
  );
}
