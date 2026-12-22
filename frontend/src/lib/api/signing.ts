import { downloadFile, request, requestBinary } from "@/shared/api";
import type { SigningComplete, SigningSession } from "@/entities/document/types";
import { safeName } from "./documents";

const t = (token: string) => `/sign/${encodeURIComponent(token)}`;

export const signingApi = {
  session: (token: string) => request<SigningSession>(t(token), { auth: false }),
  file: (token: string, signal?: AbortSignal) => requestBinary(`${t(token)}/file`, { auth: false, signal }),
  downloadSigned: (token: string, title: string) =>
    downloadFile(`${t(token)}/signed_file`, `${safeName(title)} (signed).pdf`, { auth: false }),
  complete: (token: string, body: SigningComplete) =>
    request<SigningSession>(`${t(token)}/complete`, { method: "POST", body, auth: false }),
  decline: (token: string, reason?: string) =>
    request<SigningSession>(`${t(token)}/decline`, { method: "POST", body: reason ? { reason } : {}, auth: false }),
};
