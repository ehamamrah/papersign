"use client";

import { useState } from "react";
import { usersApi, type User, type UserRole } from "@/entities/user";
import { ApiError, errorMessage } from "@/shared/api";
import { isEmail } from "@/shared/lib/validation";

export interface MemberForm {
  name: string;
  email: string;
  password: string;
  role: UserRole;
  welcome: boolean;
}

function validate(f: MemberForm, editing: boolean): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!f.name.trim()) errors.name = "Name is required.";
  if (!isEmail(f.email.trim())) errors.email = "Enter a valid email.";
  if ((!editing || f.password) && f.password.length < 8) errors.password = "Use at least 8 characters.";
  return errors;
}

/** Add (`user` is null) or edit a member: form state, validation and the API call. */
export function useMemberForm({
  user,
  isSelf,
  onSaved,
}: {
  user: User | null;
  isSelf: boolean;
  onSaved: (u: User, created: boolean) => void;
}) {
  const editing = Boolean(user);
  const [form, setForm] = useState<MemberForm>({
    name: user?.name ?? "",
    email: user?.email ?? "",
    password: "",
    role: user?.role ?? "member",
    welcome: true,
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const local = validate(form, editing);
    setErrors(local);
    if (Object.keys(local).length) return;
    setBusy(true);
    try {
      const details = { name: form.name.trim(), email: form.email.trim() };
      const saved = user
        ? await usersApi.update(user.id, {
            ...details,
            ...(form.password ? { password: form.password } : {}),
            ...(isSelf ? {} : { role: form.role }),
          })
        : await usersApi.create({
            ...details,
            password: form.password,
            role: form.role,
            send_welcome_email: form.welcome,
          });
      onSaved(saved, !editing);
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.details).length) setErrors(err.fieldErrors());
      else setErrors({ base: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  }

  return { form, patch: (p: Partial<MemberForm>) => setForm({ ...form, ...p }), errors, busy, editing, submit };
}
