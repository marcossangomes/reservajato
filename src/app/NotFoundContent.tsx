"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { manageCopy } from "@/app/reserva/[token]/copy";
import { copy as carWashCopy } from "@/app/l/[slug]/copy";
import { buttonClass } from "@/components/ui/buttonStyles";
import { notFoundCopy } from "./not-found-copy";

/**
 * 404 body. src/proxy.ts rewrites unknown car washes and booking links to the root not-found,
 * and the browser keeps the original path, so the pathname tells which message to show.
 */
export function NotFoundContent() {
  const pathname = usePathname();
  const texts = pathname.startsWith("/l/")
    ? { title: carWashCopy.notFoundTitle, text: carWashCopy.notFoundText, home: carWashCopy.notFoundHome }
    : pathname.startsWith("/reserva/")
      ? { title: manageCopy.notFoundTitle, text: manageCopy.notFoundText, home: manageCopy.notFoundHome }
      : notFoundCopy;
  return (
    <div className="container-site flex flex-col items-center py-20 text-center">
      <h1 className="text-2xl font-extrabold">{texts.title}</h1>
      <p className="mt-2 max-w-xl text-lg text-muted">{texts.text}</p>
      <Link href="/" className={`${buttonClass("primary")} mt-6`}>
        {texts.home}
      </Link>
    </div>
  );
}
