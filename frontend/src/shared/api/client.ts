import type { ErrorBody, ErrorDetails } from "@/lib/api/types";

export const API_BASE = "/api";
const TOKEN_KEY = "papersign.token";

// Dev-only mock backend (NEXT_PUBLIC_MOCK_API=true with `next dev`). The guard is written inline at each
// call site so the bundler sees a literal `false` in production builds and drops the mock entirely.

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: ErrorDetails;

  constructor(status: number, code: string, message: string, details?: ErrorDetails) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details ?? {};
  }

  /** First message for an attribute key, if any. */
  field(key: string): string | undefined {
    return this.details[key]?.[0];
  }

  /** Map of attribute -> first message, handy for forms. */
  fieldErrors(): Record<string, string> {
    return Object.fromEntries(Object.entries(this.details).map(([k, v]) => [k, v[0] ?? ""]));
  }

  /** All detail messages as readable sentences. */
  get detailMessages(): string[] {
    return Object.entries(this.details).flatMap(([key, msgs]) =>
      msgs.map((m) => (key === "base" ? m : `${humanize(key)} ${m}`)),
    );
  }
}

export function humanize(key: string): string {
  const s = key.replace(/_/g, " ");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function getToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setToken(token: string | null) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* storage unavailable (private mode) */
  }
}

let onUnauthorized: (() => void) | null = null;
/** Called when an authenticated request gets a 401 (expired/revoked token). */
export function setUnauthorizedHandler(fn: (() => void) | null) {
  onUnauthorized = fn;
}

export type Query = Record<string, string | number | boolean | undefined | null>;

export interface RequestOptions {
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  body?: unknown;
  query?: Query;
  /** Public endpoints: no bearer token and no logout on 401. */
  auth?: boolean;
  signal?: AbortSignal;
  /** Multipart uploads only: progress 0..1 (uses XHR). */
  onUploadProgress?: (fraction: number) => void;
}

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
  if (status === 401 && opts.auth !== false) onUnauthorized?.();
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

async function requestRaw<E>(path: string, opts: RequestOptions): Promise<E> {
  if (process.env.NODE_ENV !== "production" && process.env.NEXT_PUBLIC_MOCK_API === "true") {
    opts.onUploadProgress?.(1);
    return (await (await import("@/lib/api/mock")).handleJson(path, opts)) as E;
  }
  const isForm = typeof FormData !== "undefined" && opts.body instanceof FormData;
  if (isForm && opts.onUploadProgress) return xhrUpload<E>(path, opts);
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
  return body as E;
}

function xhrUpload<E>(path: string, opts: RequestOptions): Promise<E> {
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
      if (xhr.status >= 200 && xhr.status < 300) resolve(body as E);
      else reject(errorFrom(xhr.status, body, opts));
    };
    opts.signal?.addEventListener("abort", () => xhr.abort());
    xhr.send(opts.body as FormData);
  });
}

/** JSON request; unwraps `{ data }`. Returns undefined for 204. */
export async function request<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  const env = await requestRaw<{ data: T } | null>(path, opts);
  return env?.data as T;
}

/** JSON list request; returns `{ data, meta }`. */
export async function requestList<T, M>(path: string, opts: RequestOptions = {}): Promise<{ data: T; meta: M }> {
  return requestRaw<{ data: T; meta: M }>(path, opts);
}

/** Binary GET (PDFs) with the bearer header unless auth=false. */
export async function requestBinary(path: string, opts: RequestOptions = {}): Promise<ArrayBuffer> {
  if (process.env.NODE_ENV !== "production" && process.env.NEXT_PUBLIC_MOCK_API === "true") {
    return (await import("@/lib/api/mock")).handleBinary(path);
  }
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

/** Human-friendly message from any thrown value. */
export function errorMessage(e: unknown, fallback = "Something went wrong."): string {
  if (e instanceof ApiError) return e.message || fallback;
  if (e instanceof Error && e.message) return e.message;
  return fallback;
}

export function isApiError(e: unknown, code?: string): e is ApiError {
  return e instanceof ApiError && (code === undefined || e.code === code);
}
