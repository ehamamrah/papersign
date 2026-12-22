"use client";

import { useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AuthProvider } from "@/entities/session";
import { ApiError, setTransport } from "@/shared/api";
import { ConfirmProvider } from "@/shared/ui/confirm-dialog";
import { ToastProvider } from "@/shared/ui/toaster";

// Dev-only mock backend (NEXT_PUBLIC_MOCK_API=true with `next dev`). The condition is a literal `false` in
// production builds. Keep the import() inside it: a static import would put the mock in the build output.
if (process.env.NODE_ENV !== "production" && process.env.NEXT_PUBLIC_MOCK_API === "true") {
  setTransport({
    json: async (path, opts) => (await import("@/mocks")).mockTransport.json(path, opts),
    binary: async (path, opts) => (await import("@/mocks")).mockTransport.binary(path, opts),
  });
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
