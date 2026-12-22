import type { User } from "@/entities/user";
import { request } from "@/shared/api";
import type { ProfileUpdate } from "./types";

export const updateProfile = (body: ProfileUpdate) => request<User>("/profile", { method: "PATCH", body });
