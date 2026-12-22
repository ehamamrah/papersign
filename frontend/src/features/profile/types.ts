// TypeScript mirror of the profile schemas in contracts/openapi.yaml (v1.1.2). Keep 1:1 with them.

export interface ProfileUpdate {
  name?: string;
  email?: string;
  password?: string;
  current_password?: string;
}
