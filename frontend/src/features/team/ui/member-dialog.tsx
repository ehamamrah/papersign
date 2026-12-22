"use client";

import { Wand2 } from "lucide-react";
import { useState } from "react";
import type { User, UserRole } from "@/entities/user";
import { Button } from "@/shared/ui/button";
import { Dialog } from "@/shared/ui/dialog";
import { Field, Input } from "@/shared/ui/input";
import { Select } from "@/shared/ui/select";
import { SwitchRow } from "@/shared/ui/switch";
import { generatePassword } from "../model/generate-password";
import { useMemberForm } from "../model/use-member-form";

export function MemberDialog({
  user,
  isSelf,
  onClose,
  onSaved,
}: {
  /** null to add a member */
  user: User | null;
  isSelf: boolean;
  onClose: () => void;
  onSaved: (u: User, created: boolean) => void;
}) {
  const { form, patch, errors, busy, editing, submit } = useMemberForm({ user, isSelf, onSaved });
  const [showPw, setShowPw] = useState(false);

  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      variant="sheet"
      title={editing ? `Edit ${user!.name}` : "Add a team member"}
      description={editing ? undefined : "They can sign in right away with the password you set."}
      dismissible={!busy}
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" form="member-form" loading={busy}>
            {editing ? "Save changes" : "Add member"}
          </Button>
        </>
      }
    >
      <form id="member-form" onSubmit={submit} className="space-y-4" noValidate>
        <Field label="Full name" error={errors.name}>
          {(p) => <Input {...p} value={form.name} onChange={(e) => patch({ name: e.target.value })} autoFocus />}
        </Field>
        <Field label="Email" error={errors.email}>
          {(p) => (
            <Input {...p} type="email" inputMode="email" value={form.email} onChange={(e) => patch({ email: e.target.value })} />
          )}
        </Field>
        <Field
          label={editing ? "New password" : "Password"}
          optional={editing}
          error={errors.password}
          hint={editing ? "Leave empty to keep their current password." : "At least 8 characters. Share it securely."}
        >
          {(p) => (
            <div className="flex gap-2">
              <Input
                {...p}
                type={showPw ? "text" : "password"}
                autoComplete="new-password"
                value={form.password}
                onChange={(e) => patch({ password: e.target.value })}
              />
              <Button
                variant="outline"
                size="icon"
                className="size-11 sm:size-10"
                onClick={() => {
                  patch({ password: generatePassword() });
                  setShowPw(true);
                }}
                aria-label="Generate password"
                title="Generate password"
              >
                <Wand2 />
              </Button>
            </div>
          )}
        </Field>
        <Field label="Role" error={errors.role} hint={isSelf ? "You can't change your own role." : form.role === "admin" ? "Admins manage the team and can see every document." : "Members see only their own documents."}>
          {(p) => (
            <Select {...p} value={form.role} disabled={isSelf} onChange={(e) => patch({ role: e.target.value as UserRole })}>
              <option value="member">Member</option>
              <option value="admin">Admin</option>
            </Select>
          )}
        </Field>
        {!editing ? (
          <SwitchRow
            label="Send welcome email"
            description="Email them a link to sign in."
            checked={form.welcome}
            onCheckedChange={(v) => patch({ welcome: v })}
          />
        ) : null}
        {errors.base ? <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{errors.base}</p> : null}
      </form>
    </Dialog>
  );
}
