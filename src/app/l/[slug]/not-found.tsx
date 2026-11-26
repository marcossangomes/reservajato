import { copy } from "./copy";

export default function CarWashNotFound() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center bg-white px-4 py-12 text-center text-slate-900">
      <h1 className="text-xl font-bold">{copy.notFoundTitle}</h1>
      <p className="mt-2 text-slate-700">{copy.notFoundText}</p>
    </main>
  );
}
