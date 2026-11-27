import { Suspense } from "react";
import type { Metadata } from "next";
import { SettingsView } from "@/components/owner/SettingsView";

export const metadata: Metadata = { title: "Configurações" };

export default function SettingsPage() {
  return (
    <Suspense>
      <SettingsView />
    </Suspense>
  );
}
