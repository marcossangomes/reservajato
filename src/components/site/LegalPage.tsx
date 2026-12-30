import Link from "next/link";
import type { LegalDocument } from "@/app/legal-copy";
import { SiteShell } from "./SiteShell";

/** Renders a legal document (privacy policy, terms) inside the site shell. */
export function LegalPage({ document }: { document: LegalDocument }) {
  return (
    <SiteShell tone="soft">
      <div className="container-site py-10 md:py-14">
        <article className="mx-auto max-w-3xl rounded-card border border-line bg-white p-6 shadow-card sm:p-10">
          <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">{document.title}</h1>
          <p className="mt-2 text-sm font-semibold text-muted">
            Última atualização: {document.updatedAt}
          </p>
          <p className="mt-6 text-lg text-slate-800">{document.intro}</p>

          {document.sections.map((section, index) => (
            <section key={index} id={section.id} className="mt-8 scroll-mt-20">
              {section.heading && <h2 className="text-xl font-bold">{section.heading}</h2>}
              {section.paragraphs?.map((text) => (
                <p key={text} className="mt-3 text-slate-800">
                  {text}
                </p>
              ))}
              {section.items && (
                <ul className="mt-3 list-disc space-y-2 pl-6 text-slate-800">
                  {section.items.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              )}
            </section>
          ))}

          <p className="mt-10 border-t border-line pt-4">
            <Link
              href="/"
              className="inline-flex min-h-11 items-center font-semibold text-brand-800 underline"
            >
              Voltar para o início
            </Link>
          </p>
        </article>
      </div>
    </SiteShell>
  );
}
