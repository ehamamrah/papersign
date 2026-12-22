import type { AuditEvent } from "@/entities/document";

export function ev(
  id: number,
  action: AuditEvent["action"],
  actor: { name: string; email: string } | null,
  at: string,
  metadata: Record<string, unknown> = {},
): AuditEvent {
  return {
    id,
    action,
    actor_name: actor?.name ?? null,
    actor_email: actor?.email ?? null,
    ip_address: actor ? "203.0.113.24" : null,
    user_agent: actor ? "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/605.1.15 Safari/605.1.15" : null,
    metadata,
    created_at: at,
  };
}
