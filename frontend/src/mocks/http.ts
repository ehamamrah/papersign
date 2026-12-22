import { ApiError, type RequestOptions } from "@/shared/api";

/** A request as the domain handlers see it. */
export interface MockRequest {
  path: string;
  method: string;
  body: Record<string, unknown>;
  opts: RequestOptions;
}

export function toRequest(path: string, opts: RequestOptions): MockRequest {
  return {
    path,
    method: (opts.method ?? "GET").toUpperCase(),
    body: (opts.body ?? {}) as Record<string, unknown>,
    opts,
  };
}

export const fail = (status: number, code: string, message: string, details?: Record<string, string[]>): never => {
  throw new ApiError(status, code, message, details);
};
