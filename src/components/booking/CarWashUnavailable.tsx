import { copy } from "@/app/l/[slug]/copy";

export function CarWashUnavailable({ name }: { name: string }) {
  return (
    <div className="py-12 text-center">
      <h1 className="text-xl font-bold">{name}</h1>
      <p className="mt-3 text-lg text-slate-900">{copy.notAccepting}</p>
      <p className="mt-1 text-slate-700">{copy.notAcceptingHint}</p>
    </div>
  );
}
