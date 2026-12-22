import { Suspense } from "react";
import { GuestOnly } from "@/entities/session";
import { AuthShell } from "@/features/auth";
import { FullPageLoader } from "@/shared/ui/full-page-loader";

// Auth state lives in localStorage, so this segment only renders in the browser.
export const instant = false;

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthShell>
      <Suspense fallback={<FullPageLoader />}>
        <GuestOnly>{children}</GuestOnly>
      </Suspense>
    </AuthShell>
  );
}
