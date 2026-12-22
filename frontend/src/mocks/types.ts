import type { AuditEvent, Document, Field, Recipient } from "@/entities/document";
import type { User } from "@/entities/user";

export type MockRecipient = Recipient & { token: string };
export interface MockDoc extends Omit<Document, "recipients" | "fields"> {
  recipients: MockRecipient[];
  fields: Field[];
  audit: AuditEvent[];
}
export interface State {
  users: (User & { password: string })[];
  docs: MockDoc[];
  seq: number;
  tokens: Record<string, number>;
}
