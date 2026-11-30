import type { CarWash, PublicBusinessHours, Service } from "@/app/l/[slug]/_lib/api";
import {
  buildCarWashWhatsappUrl,
  buildInstagramUrl,
  buildMapUrl,
  formatAddress,
  getTodayWeekday,
} from "@/app/l/[slug]/_lib/contact";
import { formatDuration, formatPrice } from "@/app/l/[slug]/_lib/format";
import { copy } from "@/app/l/[slug]/copy";
import { buttonClass } from "@/components/ui/buttonStyles";
import { ChevronDownIcon, InstagramIcon, MapPinIcon, WhatsappIcon } from "@/components/ui/icons";

function Card({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-card border border-line bg-white p-5 shadow-card sm:p-6">
      <h2 className="text-xl font-extrabold">{title}</h2>
      <div className="mt-3">{children}</div>
    </section>
  );
}

function formatShifts(rule: PublicBusinessHours): string {
  const { shift, shiftSeparator } = copy.info;
  if (rule.breakStart && rule.breakEnd) {
    return [shift(rule.opensAt, rule.breakStart), shift(rule.breakEnd, rule.closesAt)].join(
      shiftSeparator,
    );
  }
  return shift(rule.opensAt, rule.closesAt);
}

function AboutSection({ about }: { about: string }) {
  return (
    <Card title={copy.info.about}>
      <p className="whitespace-pre-line text-slate-800">{about}</p>
    </Card>
  );
}

function ServicesSection({ services }: { services: Service[] }) {
  return (
    <Card title={copy.info.services}>
      <ul className="divide-y divide-line">
        {services.map((service) => (
          <li key={service.id} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
            <div>
              <p className="font-semibold">{service.name}</p>
              <p className="text-sm text-muted">{formatDuration(service.durationMinutes)}</p>
            </div>
            <p className="font-bold text-brand-800">{formatPrice(service.priceCents)}</p>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function HoursSection({ hours, timezone }: { hours: PublicBusinessHours[]; timezone: string }) {
  const today = getTodayWeekday(timezone);
  return (
    <section className="rounded-card border border-line bg-white shadow-card">
      <details className="group">
        <summary className="flex min-h-14 cursor-pointer list-none flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-card px-5 py-3 sm:px-6 [&::-webkit-details-marker]:hidden">
          <span className="min-w-0 text-xl font-extrabold">{copy.info.hours}</span>
          <span className="inline-flex basis-full items-center gap-1 text-sm font-bold text-brand-800 sm:basis-auto sm:shrink-0 sm:text-base">
            {copy.hoursToggle}
            <ChevronDownIcon className="shrink-0 transition-transform group-open:rotate-180" />
          </span>
        </summary>
        <div className="px-5 pb-5 sm:px-6">
      <dl className="flex flex-col gap-1">
        {copy.info.weekdayOrder.map((weekday) => {
          const rule = hours.find((item) => item.weekday === weekday);
          const isToday = weekday === today;
          return (
            <div
              key={weekday}
              aria-current={isToday ? "date" : undefined}
              className={`flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-control px-3 py-2 ${
                isToday ? "bg-brand-50 font-bold text-brand-900 ring-1 ring-brand-200" : ""
              }`}
            >
              <dt className="whitespace-nowrap">
                {copy.info.weekdayNames[weekday]}
                {isToday && (
                  <span className="ml-2 rounded-full bg-brand-700 px-2 py-0.5 text-xs font-bold text-white">
                    {copy.info.today}
                  </span>
                )}
              </dt>
              <dd className={`text-right tabular-nums ${rule ? "" : "text-muted"}`}>
                {rule ? formatShifts(rule) : copy.info.closed}
              </dd>
            </div>
          );
        })}
      </dl>
        </div>
      </details>
    </section>
  );
}

function AddressSection({ address }: { address: string }) {
  return (
    <Card title={copy.info.address}>
      <p className="flex items-start gap-2 text-slate-800">
        <MapPinIcon className="mt-0.5 shrink-0 text-brand-700" />
        <span>{address}</span>
      </p>
      <a
        href={buildMapUrl(address)}
        target="_blank"
        rel="noopener noreferrer"
        className="mt-2 inline-flex min-h-11 items-center font-bold text-brand-800 underline underline-offset-4"
      >
        {copy.info.viewMap}
      </a>
    </Card>
  );
}

function ContactSection({ carWash }: { carWash: CarWash }) {
  return (
    <Card title={copy.info.contact}>
      <p className="text-slate-800">{copy.info.contactText}</p>
      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <a
          href={buildCarWashWhatsappUrl(carWash)}
          target="_blank"
          rel="noopener noreferrer"
          className={buttonClass("whatsapp")}
        >
          <WhatsappIcon />
          {copy.header.whatsapp}
        </a>
        {carWash.instagram && (
          <a
            href={buildInstagramUrl(carWash.instagram)}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={copy.header.instagramLabel(carWash.name)}
            className={buttonClass("secondary")}
          >
            <InstagramIcon />@{carWash.instagram}
          </a>
        )}
      </div>
    </Card>
  );
}

/** Information column of the car wash page. Every section is optional. */
export function CarWashInfo({
  carWash,
  services,
  businessHours,
  showServices = false,
}: {
  carWash: CarWash;
  services: Service[];
  businessHours?: PublicBusinessHours[];
  /** Services already appear in the booking flow; list them here only when it is hidden. */
  showServices?: boolean;
}) {
  const address = formatAddress(carWash);
  const hours = businessHours ?? carWash.businessHours ?? [];
  return (
    <div className="flex flex-col gap-5">
      {carWash.about && <AboutSection about={carWash.about} />}
      {showServices && services.length > 0 && <ServicesSection services={services} />}
      {hours.length > 0 && <HoursSection hours={hours} timezone={"timezone" in carWash ? carWash.timezone : "America/Sao_Paulo"} />}
      {address && <AddressSection address={address} />}
      <ContactSection carWash={carWash} />
    </div>
  );
}
