// TypeScript mirror of the setup and auth schemas in contracts/openapi.yaml (v1.1.2). Keep 1:1 with them.

import type { User } from "@/entities/user";

export interface SetupStatus {
  needs_setup: boolean;
}

export interface SetupRequest {
  name: string;
  email: string;
  password: string;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface AuthSuccess {
  token: string;
  user: User;
}
