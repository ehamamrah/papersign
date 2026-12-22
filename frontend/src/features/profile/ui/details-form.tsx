"use client";

import type { User } from "@/entities/user";
import { Button } from "@/shared/ui/button";
import { Card, CardHeader } from "@/shared/ui/card";
import { Field, Input } from "@/shared/ui/input";
import { useDetailsForm } from "../model/use-details-form";

export function DetailsForm({ user }: { user: User }) {
  const f = useDetailsForm(user);
  return (
    <Card>
      <CardHeader title="Personal details" description="Your name appears on emails sent to signers." />
      <form onSubmit={f.submit} className="space-y-4 p-5" noValidate>
        <Field label="Full name" error={f.errors.name}>
          {(p) => <Input {...p} value={f.name} onChange={(e) => f.setName(e.target.value)} autoComplete="name" />}
        </Field>
        <Field label="Email" error={f.errors.email}>
          {(p) => (
            <Input {...p} type="email" value={f.email} onChange={(e) => f.setEmail(e.target.value)} autoComplete="email" />
          )}
        </Field>
        {f.emailChanged ? (
          <Field label="Current password" error={f.errors.current_password} hint="Required to change your email.">
            {(p) => (
              <Input
                {...p}
                type="password"
                value={f.currentPassword}
                onChange={(e) => f.setCurrentPassword(e.target.value)}
                autoComplete="current-password"
              />
            )}
          </Field>
        ) : null}
        <div className="flex justify-end pt-1">
          <Button type="submit" loading={f.saving} disabled={!f.dirty}>
            Save changes
          </Button>
        </div>
      </form>
    </Card>
  );
}
