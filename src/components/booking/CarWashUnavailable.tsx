import { copy } from "@/app/l/[slug]/copy";
import { buttonClass } from "@/components/ui/buttonStyles";
import { WhatsappIcon } from "@/components/ui/icons";

/** Replaces the booking card when the car wash is not taking bookings yet; keeps a way to reach them. */
export function CarWashUnavailable({ whatsappUrl }: { whatsappUrl: string }) {
  return (
    <div className="py-4 text-center">
      <p className="text-lg font-bold text-slate-900">{copy.notAccepting}</p>
      <p className="mt-1 text-muted">{copy.notAcceptingHint}</p>
      <a
        href={whatsappUrl}
        target="_blank"
        rel="noopener noreferrer"
        className={`${buttonClass("whatsapp", "lg")} mt-5 w-full`}
      >
        <WhatsappIcon />
        {copy.header.whatsapp}
      </a>
    </div>
  );
}
