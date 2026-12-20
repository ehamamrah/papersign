import type { ErrorBody } from './types'

export const API_BASE = '/api'

// Dev-only mock backend. `import.meta.env.DEV` is false in production builds, so this
// branch (and the dynamic import of the mock) is dead-code eliminated and never ships.
const MOCK = import.meta.env.DEV && import.meta.env.VITE_MOCK_API === 'true'
async function mock() {
  return import('@/mock/server')
}
const TOKEN_KEY = 'papersign.token'

export class ApiError extends Error {
  status: number
  code: string
  details: Record<string, string[]>

  constructor(status: number, code: string, message: string, details?: Record<string, string[]>) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.details = details ?? {}
  }

  /** First message for a given attribute, if any. */
  field(name: string): string | undefined {
    return this.details[name]?.[0]
  }

  /** All detail messages flattened into readable sentences. */
  get detailMessages(): string[] {
    return Object.entries(this.details).flatMap(([key, msgs]) =>
      msgs.map((m) => (key === 'base' ? m : `${humanize(key)} ${m}`)),
    )
  }
}

function humanize(key: string): string {
  const s = key.replace(/_/g, ' ')
  return s.charAt(0).toUpperCase() + s.slice(1)
}

export function getToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY)
  } catch {
    return null
  }
}
export function setToken(token: string | null) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token)
    else localStorage.removeItem(TOKEN_KEY)
  } catch {
    /* storage unavailable */
  }
}

type UnauthorizedHandler = () => void
let onUnauthorized: UnauthorizedHandler | null = null
export function setUnauthorizedHandler(fn: UnauthorizedHandler) {
  onUnauthorized = fn
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE'
  body?: unknown
  query?: Record<string, string | number | boolean | undefined | null>
  /** Public endpoints: don't attach the bearer token, don't trigger logout on 401. */
  auth?: boolean
  signal?: AbortSignal
  onUploadProgress?: (fraction: number) => void
}

function buildUrl(path: string, query?: RequestOptions['query']): string {
  let url = API_BASE + path
  if (query) {
    const params = new URLSearchParams()
    for (const [k, v] of Object.entries(query)) {
      if (v !== undefined && v !== null && v !== '') params.set(k, String(v))
    }
    const qs = params.toString()
    if (qs) url += `?${qs}`
  }
  return url
}

function headersFor(opts: RequestOptions, json: boolean): Record<string, string> {
  const h: Record<string, string> = { Accept: 'application/json' }
  if (json) h['Content-Type'] = 'application/json'
  if (opts.auth !== false) {
    const t = getToken()
    if (t) h.Authorization = `Bearer ${t}`
  }
  return h
}

async function toApiError(res: Response, opts: RequestOptions): Promise<ApiError> {
  let body: ErrorBody | null = null
  try {
    body = (await res.json()) as ErrorBody
  } catch {
    /* not JSON */
  }
  const err = body?.error
    ? new ApiError(res.status, body.error.code, body.error.message, body.error.details)
    : new ApiError(res.status, res.status >= 500 ? 'server_error' : 'unknown', defaultMessage(res.status))
  if (res.status === 401 && opts.auth !== false && onUnauthorized) onUnauthorized()
  return err
}

function defaultMessage(status: number): string {
  if (status === 404) return 'We couldn’t find what you were looking for.'
  if (status === 429) return 'Too many requests. Please wait a moment and try again.'
  if (status >= 500) return 'Something went wrong on our side. Please try again.'
  return `Request failed (${status}).`
}

function networkError(e: unknown): ApiError {
  if (e instanceof DOMException && e.name === 'AbortError') throw e
  return new ApiError(0, 'network_error', 'Can’t reach the server. Check your connection and try again.')
}

/** JSON request; unwraps `{ data }` (and returns meta when present via requestList). */
export async function request<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  const env = await requestRaw<{ data: T }>(path, opts)
  return (env as { data: T } | undefined)?.data as T
}

export async function requestList<T, M>(path: string, opts: RequestOptions = {}): Promise<{ data: T; meta: M }> {
  return (await requestRaw<{ data: T; meta: M }>(path, opts)) as { data: T; meta: M }
}

async function requestRaw<E>(path: string, opts: RequestOptions): Promise<E | undefined> {
  if (MOCK) {
    opts.onUploadProgress?.(1)
    return (await mock()).handleJson(path, opts) as Promise<E | undefined>
  }
  const isForm = typeof FormData !== 'undefined' && opts.body instanceof FormData
  const hasBody = opts.body !== undefined
  if (isForm && opts.onUploadProgress) return xhrUpload<E>(path, opts)
  let res: Response
  try {
    res = await fetch(buildUrl(path, opts.query), {
      method: opts.method ?? 'GET',
      headers: headersFor(opts, hasBody && !isForm),
      body: hasBody ? (isForm ? (opts.body as FormData) : JSON.stringify(opts.body)) : undefined,
      signal: opts.signal,
    })
  } catch (e) {
    throw networkError(e)
  }
  if (!res.ok) throw await toApiError(res, opts)
  if (res.status === 204) return undefined
  const text = await res.text()
  return text ? (JSON.parse(text) as E) : undefined
}

function xhrUpload<E>(path: string, opts: RequestOptions): Promise<E> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open(opts.method ?? 'POST', buildUrl(path, opts.query))
    for (const [k, v] of Object.entries(headersFor(opts, false))) xhr.setRequestHeader(k, v)
    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable) opts.onUploadProgress?.(ev.loaded / ev.total)
    }
    xhr.onerror = () => reject(networkError(new Error('network')))
    xhr.onload = () => {
      let body: unknown = null
      try {
        body = xhr.responseText ? JSON.parse(xhr.responseText) : null
      } catch {
        /* ignore */
      }
      if (xhr.status >= 200 && xhr.status < 300) return resolve(body as E)
      const eb = body as ErrorBody | null
      if (xhr.status === 401 && opts.auth !== false && onUnauthorized) onUnauthorized()
      reject(
        eb?.error
          ? new ApiError(xhr.status, eb.error.code, eb.error.message, eb.error.details)
          : new ApiError(xhr.status, 'unknown', defaultMessage(xhr.status)),
      )
    }
    if (opts.signal) opts.signal.addEventListener('abort', () => xhr.abort())
    xhr.send(opts.body as FormData)
  })
}

/** Binary GET (PDFs), with bearer header unless auth=false. */
export async function requestBinary(path: string, opts: RequestOptions = {}): Promise<ArrayBuffer> {
  if (MOCK) return (await mock()).handleBinary(path)
  let res: Response
  try {
    res = await fetch(buildUrl(path, opts.query), {
      headers: { ...headersFor(opts, false), Accept: 'application/pdf' },
      signal: opts.signal,
    })
  } catch (e) {
    throw networkError(e)
  }
  if (!res.ok) throw await toApiError(res, opts)
  return res.arrayBuffer()
}

/** Download a binary endpoint as a file (works with bearer auth). */
export async function downloadFile(path: string, filename: string, opts: RequestOptions = {}) {
  const buf = await requestBinary(path, opts)
  const url = URL.createObjectURL(new Blob([buf], { type: 'application/pdf' }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

/** Human-friendly message from any thrown value. */
export function errorMessage(e: unknown, fallback = 'Something went wrong.'): string {
  if (e instanceof ApiError) return e.message || fallback
  if (e instanceof Error && e.message) return e.message
  return fallback
}
