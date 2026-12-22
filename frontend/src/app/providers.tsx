"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import { ConfirmProvider } from "@/shared/ui/confirm-dialog";
import { ToastProvider } from "@/shared/ui/toaster";
import { mockTransport } from "@/mocks";
import { ApiError, setTransport } from "@/shared/api";
import { AuthProvider } from "@/lib/auth";

// Dev-only mock backend (NEXT_PUBLIC_MOCK_API=true with `next dev`). The condition is a literal `false`
// in production builds, so the bundler drops the mock entirely.
if (process.env.NODE_ENV !== "production" && process.env.NEXT_PUBLIC_MOCK_API === "true") {
  setTransport(mockTransport);
}

export function Providers({ children }: { children: React.ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 15_000,
            refetchOnWindowFocus: false,
            // Don't retry client errors (404, 403, 401...); retry network/server errors once.
            retry: (count, err) => count < 1 && !(err instanceof ApiError && err.status >= 400 && err.status < 500),
          },
          mutations: { retry: 0 },
        },
      }),
  );
  return (
    <QueryClientProvider client={client}>
      <ToastProvider>
        <ConfirmProvider>
          <AuthProvider>{children}</AuthProvider>
        </ConfirmProvider>
      </ToastProvider>
    </QueryClientProvider>
  );
}
