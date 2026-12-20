import type { Metadata } from "next";
import Link from "next/link";
import { buttonClasses } from "@/components/ui/button";
import { Logo } from "@/components/ui/logo";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center px-6 text-center">
      <Logo className="mb-10" />
      <p className="text-sm font-semibold text-brand-600">404</p>
      <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-900">We couldn&apos;t find that page</h1>
      <p className="mt-3 max-w-sm text-[15px] text-slate-500">
        The link may be broken, or the page may have moved. If you were sent a signing link, check your email for the
        latest one.
      </p>
      <Link href="/" className={buttonClasses({ className: "mt-8" })}>
        Go to documents
      </Link>
    </main>
  );
}
