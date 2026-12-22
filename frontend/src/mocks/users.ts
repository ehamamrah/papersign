import type { User } from "@/entities/user";
import { pubUser } from "./auth";
import { fail, type MockRequest } from "./http";
import { nextId, S } from "./state";
import { now, validEmail } from "./util";

export function handleUsers({ path, method: m, body }: MockRequest, u: User): unknown {
  const st = S();
  if (u.role !== "admin") fail(403, "forbidden", "Only admins can manage the team.");
  if (path === "/users" && m === "GET") return { data: st.users.map(pubUser) };
  if (path === "/users" && m === "POST") {
    const details: Record<string, string[]> = {};
    if (!String(body.name ?? "").trim()) details.name = ["can't be blank"];
    if (!validEmail(body.email)) details.email = ["is invalid"];
    else if (st.users.some((x) => x.email.toLowerCase() === String(body.email).toLowerCase())) details.email = ["has already been taken"];
    if (String(body.password ?? "").length < 8) details.password = ["is too short (minimum is 8 characters)"];
    if (Object.keys(details).length) fail(422, "validation_failed", "Please fix the highlighted fields.", details);
    const nu = { id: nextId(), name: String(body.name), email: String(body.email), role: body.role as User["role"], created_at: now(), password: String(body.password) };
    st.users.push(nu);
    return { data: pubUser(nu) };
  }
  const p = path.match(/^\/users\/(\d+)$/);
  if (p) {
    const t = st.users.find((x) => x.id === Number(p[1]));
    if (!t) return fail(404, "not_found", "User not found.");
    if (m === "DELETE") {
      if (t.id === u.id) fail(403, "forbidden", "You can't delete your own account.");
      st.users = st.users.filter((x) => x !== t);
      for (const d of st.docs) if (d.owner.id === t.id) d.owner = { id: u.id, name: u.name, email: u.email };
      return null;
    }
    if (t.id === u.id && body.role && body.role !== u.role) fail(403, "forbidden", "You can't change your own role.");
    for (const k of ["name", "email", "password", "role"] as const) if (body[k]) (t as unknown as Record<string, unknown>)[k] = body[k];
    return { data: pubUser(t) };
  }
  return undefined;
}
