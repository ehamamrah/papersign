"use client";

import { useState } from "react";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { useToast } from "@/components/ui/toaster";
import { authApi } from "@/lib/api/auth";
import { ApiError, errorMessage } from "@/lib/api/client";
import type { ProfileUpdate } from "@/lib/api/types";
import { useAuth } from "@/lib/auth";
import { shortDate } from "@/lib/format";

export function ProfileView() {
  const { user, setUser } = useAuth();
  const toast = useToast();
  const [name, setName] = useState(user?.name ?? "");
  const [email, setEmail] = useState(user?.email ?? "");
  const [currentForDetails, setCurrentForDetails] = useState("");
  const [pw, setPw] = useState({ current: "", next: "", confirm: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pwErrors, setPwErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState<"details" | "password" | null>(null);

  if (!user) return null;
  const emailChanged = email.trim().toLowerCase() !== user.email.toLowerCase();
  const detailsDirty = name.trim() !== user.name || emailChanged;

  async function saveDetails(e: React.FormEvent) {
    e.preventDefault();
    const local: Record<string, string> = {};
    if (!name.trim()) local.name = "Name can't be blank.";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) local.email = "Please enter a valid email.";
    if (emailChanged && !currentForDetails) local.current_password = "Enter your current password to change your email.";
    setErrors(local);
    if (Object.keys(local).length) return;
    const body: ProfileUpdate = { name: name.trim() };
    if (emailChanged) Object.assign(body, { email: email.trim(), current_password: currentForDetails });
    setSaving("details");
    try {
      const u = await authApi.updateProfile(body);
      setUser(u);
      setCurrentForDetails("");
      toast.success("Profile updated");
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.details).length) setErrors(err.fieldErrors());
      else toast.error("Couldn't update profile", errorMessage(err));
    } finally {
      setSaving(null);
    }
  }

  async function savePassword(e: React.FormEvent) {
    e.preventDefault();
    const local: Record<string, string> = {};
    if (!pw.current) local.current_password = "Enter your current password.";
    if (pw.next.length < 8) local.password = "Use at least 8 characters.";
    else if (pw.next !== pw.confirm) local.confirm = "Passwords don't match.";
    setPwErrors(local);
    if (Object.keys(local).length) return;
    setSaving("password");
    try {
      await authApi.updateProfile({ password: pw.next, current_password: pw.current });
      setPw({ current: "", next: "", confirm: "" });
      toast.success("Password changed");
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.details).length) setPwErrors(err.fieldErrors());
      else toast.error("Couldn't change password", errorMessage(err));
    } finally {
      setSaving(null);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Profile" description="Manage your personal details and password." />

      <Card className="flex items-center gap-4 p-5">
        <Avatar name={user.name} seed={user.email} size="lg" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="truncate font-semibold text-slate-900">{user.name}</p>
            <Badge tone={user.role === "admin" ? "brand" : "neutral"}>{user.role === "admin" ? "Admin" : "Member"}</Badge>
          </div>
          <p className="truncate text-sm text-slate-500">
            {user.email} · Joined {shortDate(user.created_at)}
          </p>
        </div>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Personal details" description="Your name appears on emails sent to signers." />
          <form onSubmit={saveDetails} className="space-y-4 p-5" noValidate>
            <Field label="Full name" error={errors.name}>
              {(p) => <Input {...p} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />}
            </Field>
            <Field label="Email" error={errors.email}>
              {(p) => (
                <Input {...p} type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
              )}
            </Field>
            {emailChanged ? (
              <Field label="Current password" error={errors.current_password} hint="Required to change your email.">
                {(p) => (
                  <Input
                    {...p}
                    type="password"
                    value={currentForDetails}
                    onChange={(e) => setCurrentForDetails(e.target.value)}
                    autoComplete="current-password"
                  />
                )}
              </Field>
            ) : null}
            <div className="flex justify-end pt-1">
              <Button type="submit" loading={saving === "details"} disabled={!detailsDirty}>
                Save changes
              </Button>
            </div>
          </form>
        </Card>

        <Card>
          <CardHeader title="Password" description="Use at least 8 characters." />
          <form onSubmit={savePassword} className="space-y-4 p-5" noValidate>
            <Field label="Current password" error={pwErrors.current_password}>
              {(p) => (
                <Input
                  {...p}
                  type="password"
                  value={pw.current}
                  onChange={(e) => setPw((s) => ({ ...s, current: e.target.value }))}
                  autoComplete="current-password"
                />
              )}
            </Field>
            <Field label="New password" error={pwErrors.password}>
              {(p) => (
                <Input
                  {...p}
                  type="password"
                  value={pw.next}
                  onChange={(e) => setPw((s) => ({ ...s, next: e.target.value }))}
                  autoComplete="new-password"
                />
              )}
            </Field>
            <Field label="Confirm new password" error={pwErrors.confirm}>
              {(p) => (
                <Input
                  {...p}
                  type="password"
                  value={pw.confirm}
                  onChange={(e) => setPw((s) => ({ ...s, confirm: e.target.value }))}
                  autoComplete="new-password"
                />
              )}
            </Field>
            <div className="flex justify-end pt-1">
              <Button type="submit" loading={saving === "password"} disabled={!pw.current || !pw.next}>
                Change password
              </Button>
            </div>
          </form>
        </Card>
      </div>
    </div>
  );
}
