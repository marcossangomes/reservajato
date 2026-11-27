import Link from "next/link";
import { SiteShell } from "@/components/site/SiteShell";
import { buttonClass } from "@/components/ui/buttonStyles";
import { copy } from "./copy";

export default function CarWashNotFound() {
  return (
    <SiteShell tone="soft">
      <div className="container-site flex flex-col items-center py-20 text-center">
        <h1 className="text-2xl font-extrabold">{copy.notFoundTitle}</h1>
        <p className="mt-2 text-lg text-muted">{copy.notFoundText}</p>
        <Link href="/" className={`${buttonClass("primary")} mt-6`}>
          {copy.notFoundHome}
        </Link>
      </div>
    </SiteShell>
  );
}
