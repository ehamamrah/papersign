"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useAuth } from "@/entities/session";
import { FullPageLoader } from "@/shared/ui/full-page-loader";
import { safeNext } from "../safe-next";

function here() {
  return window.location.pathname + window.location.search;
}

/** Client-side guard for the authenticated app. Redirects to /setup or /login as needed. */
export function RequireAuth({ children, fallback }: { children: React.ReactNode; fallback?: React.ReactNode }) {
  const { status, needsSetup } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (status !== "anonymous") return;
    if (needsSetup) router.replace("/setup");
    else router.replace(`/login?next=${encodeURIComponent(here())}`);
  }, [status, needsSetup, router]);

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
