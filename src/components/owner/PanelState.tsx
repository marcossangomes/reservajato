import { ownerCopy } from "@/app/dashboard/copy";
import { Spinner } from "@/components/booking/Spinner";
import { SecondaryButton } from "./FormField";
import type { LoadStatus } from "./useLoader";

/** Shows spinner / error with retry; renders children only when ready. */
export function PanelState({
  status,
  onRetry,
  children,
}: {
  status: LoadStatus;
  onRetry: () => void;
  children: React.ReactNode;
}) {
  if (status === "loading") return <Spinner label={ownerCopy.loading} />;
  if (status === "error") {
    return (
      <div role="alert" className="py-6 text-center">
        <p>{ownerCopy.settings.loadError}</p>
        <SecondaryButton type="button" onClick={onRetry} className="mt-3">
          {ownerCopy.retry}
        </SecondaryButton>
      </div>
    );
  }
  return <>{children}</>;
}
