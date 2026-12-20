import { CheckCircle2 } from "lucide-react";
import { Suspense } from "react";
import { GuestOnly } from "@/components/layout/auth-gate";
import { FullPageLoader } from "@/components/layout/full-page-loader";
import { Logo } from "@/components/ui/logo";

const points = [
  "Upload a PDF and drag signature fields where they belong",
  "Signers fill and sign from any phone — no account needed",
  "Tamper-evident signed PDF with a full audit certificate",
];

// Auth state lives in localStorage, so this segment only renders in the browser.
export const instant = false;

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1fr_minmax(0,1.05fr)]">
      <aside className="relative hidden overflow-hidden bg-slate-950 p-12 text-white lg:flex lg:flex-col">
        <div
          className="absolute inset-0 opacity-90"
          style={{
            background:
              "radial-gradient(60rem 40rem at -10% -10%, rgb(99 102 241 / 0.55), transparent 60%), radial-gradient(40rem 30rem at 110% 110%, rgb(139 92 246 / 0.45), transparent 60%)",
          }}
          aria-hidden
        />
        <div className="relative">
          <span className="inline-flex items-center gap-2.5 rounded-2xl bg-white/95 px-3 py-2">
            <Logo />
          </span>
        </div>
        <div className="relative mt-auto max-w-md">
          <h2 className="text-3xl leading-tight font-semibold tracking-tight">
            Get documents signed, on your own servers.
          </h2>
          <p className="mt-3 text-[15px] leading-relaxed text-indigo-100/80">
            PaperSign is an open-source, self-hosted document signing platform for teams that want to keep their
            paperwork private.
          </p>
          <ul className="mt-8 space-y-3">
            {points.map((p) => (
              <li key={p} className="flex items-start gap-3 text-sm text-indigo-50/90">
                <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-indigo-300" />
                {p}
              </li>
            ))}
          </ul>
        </div>
        <SignatureArt />
      </aside>
      <main className="flex flex-col items-center justify-center px-5 py-10 sm:px-8">
        <div className="mb-8 lg:hidden">
          <Logo />
        </div>
        <div className="w-full max-w-sm">
          <Suspense fallback={<FullPageLoader />}>
            <GuestOnly>{children}</GuestOnly>
          </Suspense>
        </div>
      </main>
    </div>
  );
}

function SignatureArt() {
  return (
    <svg
      className="pointer-events-none absolute top-24 right-[-3rem] w-[26rem] text-white/10"
      viewBox="0 0 400 160"
      fill="none"
      aria-hidden
    >
      <path
        d="M10 120c30-4 50-70 80-70 22 0 6 60 30 60s38-44 58-44c16 0 14 30 34 30 14 0 26-10 40-18M250 80c20-30 60-60 90-50 22 8-10 50 10 60 14 6 30-6 40-14"
        stroke="currentColor"
        strokeWidth="5"
        strokeLinecap="round"
      />
    </svg>
  );
}
