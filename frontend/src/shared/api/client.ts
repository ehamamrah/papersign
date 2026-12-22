import { httpTransport } from "./http-transport";
import type { RequestOptions, Transport } from "./transport";

let transport: Transport = httpTransport;

/** Replace the HTTP transport, e.g. with the dev-only mock backend. Call it before the first request. */
export function setTransport(t: Transport) {
  transport = t;
}

/** JSON request; unwraps `{ data }`. Returns undefined for 204. */
export async function request<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  const env = (await transport.json(path, opts)) as { data: T } | null;
  return env?.data as T;
}

/** JSON list request; returns `{ data, meta }`. */
export async function requestList<T, M>(path: string, opts: RequestOptions = {}): Promise<{ data: T; meta: M }> {
  return (await transport.json(path, opts)) as { data: T; meta: M };
}

/** Binary GET (PDFs) with the bearer header unless auth=false. */
export async function requestBinary(path: string, opts: RequestOptions = {}): Promise<ArrayBuffer> {
  return transport.binary(path, opts);
}

/** Fetch a binary endpoint and save it as a file (works with bearer auth). */
export async function downloadFile(path: string, filename: string, opts: RequestOptions = {}) {
  const buf = await requestBinary(path, opts);
  const url = URL.createObjectURL(new Blob([buf], { type: "application/pdf" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
