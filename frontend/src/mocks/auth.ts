import type { User } from "@/entities/user";
import type { RequestOptions } from "@/shared/api";
import { fail, type MockRequest } from "./http";
import { nextId, S } from "./state";
import type { State } from "./types";
import { now } from "./util";

type MockUser = State["users"][number];

export function currentUser(opts: RequestOptions) {
  if (opts.auth === false) return fail(401, "unauthorized", "Unauthorized");
  const t = localStorage.getItem("papersign.token");
  const id = t?.startsWith("mock-") ? Number(t.slice(5)) : NaN;
  const u = S().users.find((x) => x.id === id);
  if (!u) return fail(401, "unauthorized", "Your session has expired. Please sign in again.");
  return u;
}
export function pubUser(u: User & { password?: string }): User {
  return { id: u.id, name: u.name, email: u.email, role: u.role, created_at: u.created_at };
}

/** Endpoints that work without a session. `undefined` when the path is not one of them. */
export function handlePublicAuth({ path, method: m, body }: MockRequest): unknown {
  const st = S();
  if (path === "/setup" && m === "GET") return { data: { needs_setup: st.users.length === 0 } };
  if (path === "/setup" && m === "POST") {
    if (st.users.length) fail(403, "forbidden", "Setup has already been completed.");
    const u = { id: nextId(), name: String(body.name), email: String(body.email), role: "admin" as const, created_at: now(), password: String(body.password) };
    st.users.push(u);
    return { data: { token: `mock-${u.id}`, user: pubUser(u) } };
  }
  if (path === "/auth/login") {
    const u = st.users.find((x) => x.email.toLowerCase() === String(body.email).toLowerCase() && x.password === body.password);
    if (!u) return fail(401, "unauthorized", "Invalid email or password.");
    return { data: { token: `mock-${u.id}`, user: pubUser(u) } };
  }
  if (path === "/auth/logout") return null;
  return undefined;
}

/** The signed-in user's own account. */
export function handleAccount({ path, body }: MockRequest, u: MockUser): unknown {
  if (path === "/auth/me") return { data: pubUser(u) };
  if (path === "/profile") {
    if ((body.email && body.email !== u.email) || body.password) {
      if (body.current_password !== u.password)
        fail(422, "validation_failed", "Please fix the highlighted fields.", { current_password: ["is incorrect"] });
    }
    if (body.password && String(body.password).length < 8)
      fail(422, "validation_failed", "Please fix the highlighted fields.", { password: ["is too short (minimum is 8 characters)"] });
    for (const k of ["name", "email", "password"] as const) if (body[k]) (u as unknown as Record<string, unknown>)[k] = body[k];
    return { data: pubUser(u) };
  }
  return undefined;
}
