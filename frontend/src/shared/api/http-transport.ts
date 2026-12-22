import { ApiError, type ErrorBody } from "./errors";
import { getToken, notifyUnauthorized } from "./token";
import type { Query, RequestOptions, Transport } from "./transport";

const API_BASE = "/api";

function buildUrl(path: string, query?: Query): string {
  let url = API_BASE + path;
  if (query) {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(query)) {
      if (v !== undefined && v !== null && v !== "") params.set(k, String(v));
    }
    const qs = params.toString();
    if (qs) url += `?${qs}`;
  }
  return url;
}

function headersFor(opts: RequestOptions, json: boolean, accept = "application/json"): Record<string, string> {
  const h: Record<string, string> = { Accept: accept };
  if (json) h["Content-Type"] = "application/json";
  if (opts.auth !== false) {
    const t = getToken();
    if (t) h.Authorization = `Bearer ${t}`;
  }
  return h;
}

function defaultMessage(status: number): string {
  if (status === 401) return "Your session has expired. Please sign in again.";
  if (status === 403) return "You don't have permission to do that.";
  if (status === 404) return "We couldn't find what you were looking for.";
  if (status === 413) return "That file is too large.";
  if (status === 429) return "Too many requests. Please wait a moment and try again.";
  if (status >= 500) return "Something went wrong on our side. Please try again.";
  return `Request failed (${status}).`;
}

function errorFrom(status: number, body: unknown, opts: RequestOptions): ApiError {
  const eb = body as ErrorBody | null;
  const err = eb?.error?.code
    ? new ApiError(status, eb.error.code, eb.error.message || defaultMessage(status), eb.error.details)
    : new ApiError(status, status >= 500 ? "server_error" : "unknown", defaultMessage(status));
  if (status === 401 && opts.auth !== false) notifyUnauthorized();
  return err;
}

function networkError(e: unknown): never {
  if (e instanceof DOMException && e.name === "AbortError") throw e;
  throw new ApiError(0, "network_error", "Can't reach the server. Check your connection and try again.");
}

async function parseJson(res: Response): Promise<unknown> {
  const text = await res.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

async function json(path: string, opts: RequestOptions): Promise<unknown> {
  const isForm = typeof FormData !== "undefined" && opts.body instanceof FormData;
  if (isForm && opts.onUploadProgress) return xhrUpload(path, opts);
  const hasBody = opts.body !== undefined;
  let res: Response;
  try {
    res = await fetch(buildUrl(path, opts.query), {
      method: opts.method ?? "GET",
      headers: headersFor(opts, hasBody && !isForm),
      body: hasBody ? (isForm ? (opts.body as FormData) : JSON.stringify(opts.body)) : undefined,
      signal: opts.signal,
      cache: "no-store",
    });
  } catch (e) {
    networkError(e);
  }
  const body = res.status === 204 ? null : await parseJson(res);
  if (!res.ok) throw errorFrom(res.status, body, opts);
  return body;
}

function xhrUpload(path: string, opts: RequestOptions): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(opts.method ?? "POST", buildUrl(path, opts.query));
    for (const [k, v] of Object.entries(headersFor(opts, false))) xhr.setRequestHeader(k, v);
    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable) opts.onUploadProgress?.(ev.loaded / ev.total);
    };
    xhr.onerror = () => {
      try {
        networkError(new Error("network"));
      } catch (e) {
        reject(e);
      }
    };
    xhr.onabort = () => reject(new DOMException("Aborted", "AbortError"));
    xhr.onload = () => {
      let body: unknown = null;
      try {
        body = xhr.responseText ? JSON.parse(xhr.responseText) : null;
      } catch {
        /* not JSON */
      }
      if (xhr.status >= 200 && xhr.status < 300) resolve(body);
      else reject(errorFrom(xhr.status, body, opts));
    };
    opts.signal?.addEventListener("abort", () => xhr.abort());
    xhr.send(opts.body as FormData);
  });
}

async function binary(path: string, opts: RequestOptions): Promise<ArrayBuffer> {
  let res: Response;
  try {
    res = await fetch(buildUrl(path, opts.query), {
      headers: headersFor(opts, false, "application/pdf"),
      signal: opts.signal,
      cache: "no-store",
    });
  } catch (e) {
    networkError(e);
  }
  if (!res.ok) throw errorFrom(res.status, await parseJson(res), opts);
  return res.arrayBuffer();
}

export const httpTransport: Transport = { json, binary };
