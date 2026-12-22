import { request } from "@/shared/api/client";
import type { User, UserCreate, UserUpdate } from "./types";

export const usersApi = {
  list: () => request<User[]>("/users"),
  create: (body: UserCreate) => request<User>("/users", { method: "POST", body }),
  update: (id: number, body: UserUpdate) => request<User>(`/users/${id}`, { method: "PATCH", body }),
  remove: (id: number) => request<void>(`/users/${id}`, { method: "DELETE" }),
};
