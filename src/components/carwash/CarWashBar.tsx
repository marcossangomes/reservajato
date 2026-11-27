import Link from "next/link";
import { Avatar } from "./CarWashHeader";

/**
 * Slim top bar with the car wash identity, used on the customer's booking page.
 * The page h1 is the booking title, so the name here is not a heading.
 */
export function CarWashBar({ name, slug }: { name: string; slug: string }) {
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-white/90 backdrop-blur">
      <div className="container-site flex h-header items-center">
        <Link
          href={`/l/${encodeURIComponent(slug)}`}
          className="flex min-h-11 min-w-0 items-center gap-3 rounded-control"
        >
          <Avatar name={name} />
          <span className="truncate text-base font-extrabold text-ink">{name}</span>
        </Link>
      </div>
    </header>
  );
}
