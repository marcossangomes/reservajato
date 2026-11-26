import Link from "next/link";
import { homeCopy } from "./home-copy";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col bg-white px-5 py-10 text-slate-900">
      <p className="font-bold text-blue-800">{homeCopy.brand}</p>
      <h1 className="mt-3 text-3xl font-bold leading-tight">{homeCopy.headline}</h1>
      <p className="mt-3 text-lg text-slate-800">{homeCopy.subheadline}</p>

      <div className="mt-6 flex flex-col gap-3">
        <Link
          href="/cadastro"
          className="flex min-h-12 items-center justify-center rounded-xl bg-blue-700 px-5 text-lg font-bold text-white"
        >
          {homeCopy.signup}
        </Link>
        <Link
          href="/entrar"
          className="flex min-h-12 items-center justify-center rounded-xl border-2 border-slate-500 px-5 text-lg font-semibold"
        >
          {homeCopy.login}
        </Link>
      </div>

      <ul className="mt-10 flex flex-col gap-4">
        {homeCopy.features.map((feature) => (
          <li key={feature.title} className="rounded-xl border-2 border-slate-200 p-4">
            <h2 className="font-bold">{feature.title}</h2>
            <p className="mt-1 text-slate-800">{feature.text}</p>
          </li>
        ))}
      </ul>
    </main>
  );
}
