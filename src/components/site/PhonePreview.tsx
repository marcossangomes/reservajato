import { partnerCopy } from "@/app/para-lava-jatos/copy";
import { LogoMark } from "@/components/brand/Logo";

/**
 * Decorative preview of the public booking page, built with HTML/CSS (no image).
 * Everything is static and hidden from assistive technology.
 */
export function PhonePreview() {
  const preview = partnerCopy.preview;
  return (
    <div
      aria-hidden="true"
      className="relative mx-auto w-[280px] rounded-[2.4rem] border-[10px] border-ink bg-ink shadow-raised sm:w-[300px]"
    >
      <div className="absolute left-1/2 top-0 z-10 h-5 w-24 -translate-x-1/2 rounded-b-2xl bg-ink" />
      <div className="overflow-hidden rounded-[1.7rem] bg-surface">
        <div className="flex items-center gap-2 border-b border-line bg-white px-3 pb-2 pt-6">
          <span className="flex size-8 items-center justify-center rounded-full bg-brand-700 text-xs font-bold text-white">
            LE
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-extrabold">{preview.name}</p>
            <p className="truncate text-[10px] text-muted">{preview.place}</p>
          </div>
          <span className="rounded-md border border-line-strong bg-white px-2 py-1 text-[10px] font-bold text-success-700">
            WhatsApp
          </span>
        </div>

        <div className="p-3">
          <div className="rounded-control border border-line bg-white p-3 shadow-card">
            <div className="flex gap-1">
              {[0, 1, 2, 3].map((index) => (
                <span
                  key={index}
                  className={`h-1.5 flex-1 rounded-full ${index < 2 ? "bg-brand-700" : "bg-slate-200"}`}
                />
              ))}
            </div>
            <p className="mt-1.5 text-[10px] text-muted">{preview.step}</p>

            <div className="mt-2 rounded-control border border-brand-200 bg-brand-50 px-2.5 py-2">
              <p className="text-xs font-bold">{preview.service}</p>
              <p className="text-[10px] text-muted">{preview.serviceMeta}</p>
            </div>

            <p className="mt-3 text-sm font-extrabold">{preview.title}</p>
            <div className="mt-2 grid grid-cols-3 gap-1.5">
              {preview.times.map((time, index) => (
                <span
                  key={time}
                  className={`rounded-control border py-2 text-center text-xs font-bold ${
                    index === 2
                      ? "border-brand-700 bg-brand-700 text-white"
                      : "border-line-strong bg-white text-ink"
                  }`}
                >
                  {time}
                </span>
              ))}
            </div>
            <span className="mt-3 flex items-center justify-center rounded-control bg-brand-700 py-2.5 text-xs font-bold text-white">
              Continuar
            </span>
          </div>
          <p className="mt-2 flex items-center justify-center gap-1 text-[10px] text-muted">
            <LogoMark size={12} /> Agendamento por Reservajato
          </p>
        </div>
      </div>
    </div>
  );
}
