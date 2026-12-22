"use client";

import { Button } from "@/shared/ui/button";
import { Card, CardHeader } from "@/shared/ui/card";
import { Field, Input } from "@/shared/ui/input";
import { usePasswordForm } from "../model/use-password-form";

export function PasswordForm() {
  const { form, patch, errors, saving, submit } = usePasswordForm();
  return (
    <Card>
      <CardHeader title="Password" description="Use at least 8 characters." />
      <form onSubmit={submit} className="space-y-4 p-5" noValidate>
        <Field label="Current password" error={errors.current_password}>
          {(p) => (
            <Input
              {...p}
              type="password"
              value={form.current}
              onChange={(e) => patch({ current: e.target.value })}
              autoComplete="current-password"
            />
          )}
        </Field>
        <Field label="New password" error={errors.password}>
          {(p) => (
            <Input
              {...p}
              type="password"
              value={form.next}
              onChange={(e) => patch({ next: e.target.value })}
              autoComplete="new-password"
            />
          )}
        </Field>
        <Field label="Confirm new password" error={errors.confirm}>
          {(p) => (
            <Input
              {...p}
              type="password"
              value={form.confirm}
              onChange={(e) => patch({ confirm: e.target.value })}
              autoComplete="new-password"
            />
          )}
        </Field>
        <div className="flex justify-end pt-1">
          <Button type="submit" loading={saving} disabled={!form.current || !form.next}>
            Change password
          </Button>
        </div>
      </form>
    </Card>
  );
}
