import { downloadFile, request, requestBinary } from './client'
import type { CompleteRequest, SigningSession } from './types'
import { safeName } from './documents'

const base = (token: string) => `/sign/${encodeURIComponent(token)}`

export const signingApi = {
  session: (token: string) => request<SigningSession>(base(token), { auth: false }),
  file: (token: string) => requestBinary(`${base(token)}/file`, { auth: false }),
  downloadSigned: (token: string, title: string) =>
    downloadFile(`${base(token)}/signed_file`, `${safeName(title)} (signed).pdf`, { auth: false }),
  complete: (token: string, body: CompleteRequest) =>
    request<SigningSession>(`${base(token)}/complete`, { method: 'POST', body, auth: false }),
  decline: (token: string, reason?: string) =>
    request<SigningSession>(`${base(token)}/decline`, {
      method: 'POST',
      body: reason ? { reason } : {},
      auth: false,
    }),
}
