"use client";

import { createContext, useContext } from "react";
import type { OwnerCarWash } from "@/app/dashboard/_lib/api";

const OwnerContext = createContext<OwnerCarWash | null>(null);

export const OwnerProvider = OwnerContext.Provider;

export function useCarWash(): OwnerCarWash {
  const value = useContext(OwnerContext);
  if (!value) throw new Error("useCarWash must be used inside OwnerShell");
  return value;
}
