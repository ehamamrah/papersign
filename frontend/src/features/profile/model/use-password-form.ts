"use client";

import { useState } from "react";
import { ApiError, errorMessage } from "@/shared/api";
import { useToast } from "@/shared/ui/toaster";
import { updateProfile } from "../api";

const empty = { current: "", next: "", confirm: "" };

export function usePasswordForm() {
  const toast = useToast();
  const [form, setForm] = useState(empty);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const local: Record<string, string> = {};
    if (!form.current) local.current_password = "Enter your current password.";
    if (form.next.length < 8) local.password = "Use at least 8 characters.";
    else if (form.next !== form.confirm) local.confirm = "Passwords don't match.";
    setErrors(local);
    if (Object.keys(local).length) return;
    setSaving(true);
    try {
      await updateProfile({ password: form.next, current_password: form.current });
      setForm(empty);
      toast.success("Password changed");
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.details).length) setErrors(err.fieldErrors());
      else toast.error("Couldn't change password", errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return { form, patch: (p: Partial<typeof empty>) => setForm((s) => ({ ...s, ...p })), errors, saving, submit };
}
