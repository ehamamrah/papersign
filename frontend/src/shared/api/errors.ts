// Error side of the contract envelope: `{ "error": { "code", "message", "details"? } }`.

export type ErrorCode =
  | "unauthorized"
  | "forbidden"
  | "not_found"
  | "method_not_allowed"
  | "validation_failed"
  | "invalid_state"
  | "not_ready"
  | "rate_limited"
  | "server_error";

/** `details` keys: attribute names; `fields[<index>].<attr>` for PUT /fields; `fields.<id>` / `consent` for /sign/complete (CR-002). */
export type ErrorDetails = Record<string, string[]>;

export interface ErrorBody {
  error: {
    code: ErrorCode | string;
    message: string;
    details?: ErrorDetails;
  };
}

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

/** The resource is gone (or was never visible), as opposed to a request that merely failed. */
export function isNotFound(e: unknown): boolean {
  return e instanceof ApiError && e.status === 404;
}

/** Human-friendly message from any thrown value. */
export function errorMessage(e: unknown, fallback = "Something went wrong."): string {
  if (e instanceof ApiError) return e.message || fallback;
  if (e instanceof Error && e.message) return e.message;
  return fallback;
}
