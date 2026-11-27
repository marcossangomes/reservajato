import type { Metadata } from "next";
import { LegalPage } from "@/components/site/LegalPage";
import { privacyPolicy } from "../legal-copy";

export const metadata: Metadata = {
  title: privacyPolicy.title,
  description: privacyPolicy.description,
};

export default function PrivacyPage() {
  return <LegalPage document={privacyPolicy} />;
}
