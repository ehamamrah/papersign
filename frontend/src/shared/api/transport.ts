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

/** Moves requests to a backend and back. Bodies keep the contract envelope; failures are thrown as ApiError. */
export interface Transport {
  json(path: string, opts: RequestOptions): Promise<unknown>;
  binary(path: string, opts: RequestOptions): Promise<ArrayBuffer>;
}
