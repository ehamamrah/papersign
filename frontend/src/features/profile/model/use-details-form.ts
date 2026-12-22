"use client";

import { useState } from "react";
import { useAuth } from "@/entities/session";
import type { User } from "@/entities/user";
import { ApiError, errorMessage } from "@/shared/api";
import { isEmail } from "@/shared/lib/validation";
import { useToast } from "@/shared/ui/toaster";
import { updateProfile } from "../api";
import type { ProfileUpdate } from "../types";

/** Name and email. Changing the email also needs the current password. */
export function useDetailsForm(user: User) {
  const { setUser } = useAuth();
  const toast = useToast();
  const [name, setName] = useState(user.name);
  const [email, setEmail] = useState(user.email);
  const [currentPassword, setCurrentPassword] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const emailChanged = email.trim().toLowerCase() !== user.email.toLowerCase();
  const dirty = name.trim() !== user.name || emailChanged;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const local: Record<string, string> = {};
    if (!name.trim()) local.name = "Name can't be blank.";
    if (!isEmail(email.trim())) local.email = "Please enter a valid email.";
    if (emailChanged && !currentPassword) local.current_password = "Enter your current password to change your email.";
    setErrors(local);
    if (Object.keys(local).length) return;
    const body: ProfileUpdate = { name: name.trim() };
    if (emailChanged) Object.assign(body, { email: email.trim(), current_password: currentPassword });
    setSaving(true);
    try {
      setUser(await updateProfile(body));
      setCurrentPassword("");
      toast.success("Profile updated");
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.details).length) setErrors(err.fieldErrors());
      else toast.error("Couldn't update profile", errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return {
    name,
    setName,
    email,
    setEmail,
    currentPassword,
    setCurrentPassword,
    emailChanged,
    dirty,
    errors,
    saving,
    submit,
  };
}
