"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { FullPageLoader } from "@/shared/ui/full-page-loader";
import { useAuth } from "./auth-provider";
import { safeNext } from "./safe-next";

function here() {
  return window.location.pathname + window.location.search;
}

/** Client-side guard for the authenticated app. Redirects to /setup or /login as needed. */
export function RequireAuth({ children, fallback }: { children: React.ReactNode; fallback?: React.ReactNode }) {
  const { status, ended, needsSetup } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (status !== "anonymous") return;
    if (needsSetup) router.replace("/setup");
    else if (ended === "signed-out") router.replace("/login");
    else router.replace(`/login?next=${encodeURIComponent(here())}${ended === "expired" ? "&expired=1" : ""}`);
  }, [status, ended, needsSetup, router]);

  if (status !== "authenticated") return fallback ?? <FullPageLoader />;
  return <>{children}</>;
}

/** For /login and /setup: bounce signed-in users to where they were going. */
export function GuestOnly({ children }: { children: React.ReactNode }) {
  const { status } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (status === "authenticated") {
      router.replace(safeNext(new URLSearchParams(window.location.search).get("next")));
    }
  }, [status, router]);

  if (status !== "anonymous") return <FullPageLoader />;
  return <>{children}</>;
}
