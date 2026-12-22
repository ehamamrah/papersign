// DEV-ONLY in-memory mock of the PaperSign API, enabled with NEXT_PUBLIC_MOCK_API=true in `npm run dev`.
// app/providers.tsx loads it on the first request behind a `process.env.NODE_ENV !== "production"` check, so it
// never ships in production builds. It follows contracts/openapi.yaml as closely as practical.
import type { RequestOptions, Transport } from "@/shared/api";
import { currentUser, handleAccount, handlePublicAuth } from "./auth";
import { handleDocuments } from "./documents";
import { fail, toRequest } from "./http";
import { samplePdf } from "./sample-pdf";
import { byToken, handleSigning } from "./signing";
import { S, save, uploads } from "./state";
import { handleUsers } from "./users";
import { delay } from "./util";

async function json(path: string, opts: RequestOptions): Promise<unknown> {
  await delay();
  try {
    return route(path, opts);
  } finally {
    save();
  }
}

/** Each handler returns undefined for paths it doesn't know. */
function route(path: string, opts: RequestOptions): unknown {
  const req = toRequest(path, opts);
  if (path.startsWith("/sign/")) return handleSigning(req);
  const open = handlePublicAuth(req);
  if (open !== undefined) return open;
  const u = currentUser(opts);
  const res = handleAccount(req, u) ?? (path.startsWith("/users") ? handleUsers(req, u) : handleDocuments(req, u));
  if (res !== undefined) return res;
  return fail(404, "not_found", `Mock: no route for ${req.method} ${path}`);
}

async function binary(path: string): Promise<ArrayBuffer> {
  await delay(150);
  const s = path.match(/^\/sign\/([^/]+)/);
  const d = s ? byToken(decodeURIComponent(s[1])).d : S().docs.find((x) => x.id === Number(path.match(/^\/documents\/(\d+)/)?.[1]));
  if (!d) return fail(404, "not_found", "Not found.");
  if (path.endsWith("/signed_file") && !d.has_signed_file) return fail(404, "not_found", "The signed PDF isn't ready yet.");
  const up = uploads.get(d.id);
  return up ? up.slice(0) : samplePdf(d.title);
}

export const mockTransport: Transport = {
  async json(path, opts) {
    opts.onUploadProgress?.(1);
    return json(path, opts);
  },
  binary: (path) => binary(path),
};
