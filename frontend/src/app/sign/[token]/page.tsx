import type { Metadata } from "next";
import { Suspense } from "react";
import { SigningSkeleton, SignView } from "@/features/signing";

// Fully client-rendered: the token is only known at request time and all data loads in the browser.
export const instant = false;

export const metadata: Metadata = {
  title: "Sign document",
  referrer: "no-referrer",
};

export default function SignPage() {
  return (
    <Suspense fallback={<SigningSkeleton />}>
      <SignView />
    </Suspense>
  );
}
