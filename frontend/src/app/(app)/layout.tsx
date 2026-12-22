import { Suspense } from "react";
import { RequireAuth } from "@/entities/session";
import { AppShell } from "@/features/app-shell";
import { FullPageLoader } from "@/shared/ui/full-page-loader";

// Auth state lives in localStorage, so this segment only renders in the browser.
export const instant = false;

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<FullPageLoader />}>
      <RequireAuth>
        <AppShell>{children}</AppShell>
      </RequireAuth>
    </Suspense>
  );
}
