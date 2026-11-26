import type { Metadata } from "next";
import { AgendaView } from "@/components/owner/AgendaView";

export const metadata: Metadata = { title: "Agenda do dia" };

export default function DashboardPage() {
  return <AgendaView />;
}
