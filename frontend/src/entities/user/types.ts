// TypeScript mirror of the user schemas in contracts/openapi.yaml (v1.1.2). Keep 1:1 with them.

export type UserRole = "admin" | "member";

export interface User {
  id: number;
  name: string;
  email: string;
  role: UserRole;
  created_at: string;
}

export interface UserCreate {
  name: string;
  email: string;
  password: string;
  role: UserRole;
  send_welcome_email?: boolean;
}

export interface UserUpdate {
  name?: string;
  email?: string;
  password?: string;
  role?: UserRole;
}
