"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError } from "@/shared/api";
import { usePdf } from "@/shared/pdf/use-pdf";
import { signingApi } from "../api";
import type { SigningSession } from "../types";

const signingKeys = {
  session: (token: string) => ["sign", token] as const,
  /** Polling for the signed PDF after completion, separate so it never replaces the session. */
  signedFile: (token: string) => ["sign-ready", token] as const,
};

/** What the link gives access to, and the PDF when it can still be signed. */
export function useSigningSession(token: string) {
  const qc = useQueryClient();
  const sessionQ = useQuery({
    queryKey: signingKeys.session(token),
    queryFn: () => signingApi.session(token),
    staleTime: Infinity,
    retry: (n, e) => n < 2 && !(e instanceof ApiError && e.status >= 400 && e.status < 500),
  });
  const pdf = usePdf(signingKeys.session(token), () => signingApi.file(token), Boolean(sessionQ.data?.can_sign));
  const setSession = (s: SigningSession) => qc.setQueryData<SigningSession>(signingKeys.session(token), s);
  return { sessionQ, pdf, setSession };
}

const MAX_CHECKS = 20;

/** After completion the signed PDF is generated asynchronously: poll a few times until it's ready. */
export function useSignedFileStatus(token: string, session: SigningSession) {
  const qc = useQueryClient();
  const key = signingKeys.signedFile(token);
  const q = useQuery({
    queryKey: key,
    queryFn: async () => ({
      s: await signingApi.session(token),
      n: (qc.getQueryData<{ n: number }>(key)?.n ?? 0) + 1,
    }),
    initialData: { s: session, n: 0 },
    enabled: session.document.status === "completed" && !session.document.has_signed_file,
    refetchInterval: (query) =>
      query.state.data?.s.document.has_signed_file || (query.state.data?.n ?? 0) >= MAX_CHECKS ? false : 2000,
  });
  return { document: q.data.s.document, gaveUp: q.data.n >= MAX_CHECKS };
}
