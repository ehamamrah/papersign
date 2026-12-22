import { request } from "@/shared/api/client";
import type { AuthSuccess, LoginRequest, ProfileUpdate, SetupRequest, SetupStatus, User } from "./types";

export const authApi = {
  setupStatus: () => request<SetupStatus>("/setup", { auth: false }),
  setup: (body: SetupRequest) => request<AuthSuccess>("/setup", { method: "POST", body, auth: false }),
  login: (body: LoginRequest) => request<AuthSuccess>("/auth/login", { method: "POST", body, auth: false }),
  logout: () => request<void>("/auth/logout", { method: "DELETE" }),
  me: () => request<User>("/auth/me"),
  updateProfile: (body: ProfileUpdate) => request<User>("/profile", { method: "PATCH", body }),
};
