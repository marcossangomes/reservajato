import { SiteShell } from "@/components/site/SiteShell";
import { NotFoundContent } from "./NotFoundContent";

export default function NotFound() {
  return (
    <SiteShell tone="soft">
      <NotFoundContent />
    </SiteShell>
  );
}
