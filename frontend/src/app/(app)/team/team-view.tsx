"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { KeyRound, MoreHorizontal, PencilLine, ShieldAlert, Trash2, UserPlus, Users, Wand2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button, buttonClasses } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { Dialog } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { EmptyState } from "@/components/ui/empty-state";
import { Field, Input } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { SwitchRow } from "@/components/ui/switch";
import { useToast } from "@/components/ui/toaster";
import { ApiError, errorMessage } from "@/lib/api/client";
import { usersApi } from "@/lib/api/users";
import type { User, UserRole } from "@/lib/api/types";
import { useAuth } from "@/lib/auth";
import { shortDate } from "@/lib/format";

function generatePassword() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(14));
  return Array.from(bytes, (b) => chars[b % chars.length]).join("");
}

interface FormState {
  name: string;
  email: string;
  password: string;
  role: UserRole;
  welcome: boolean;
}

function MemberDialog({
  user,
  isSelf,
  onClose,
  onSaved,
}: {
  user: User | null;
  isSelf: boolean;
  onClose: () => void;
  onSaved: (u: User, created: boolean) => void;
}) {
  const editing = Boolean(user);
  const [f, setF] = useState<FormState>({
    name: user?.name ?? "",
    email: user?.email ?? "",
    password: "",
    role: user?.role ?? "member",
    welcome: true,
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [showPw, setShowPw] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const local: Record<string, string> = {};
    if (!f.name.trim()) local.name = "Name is required.";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim())) local.email = "Enter a valid email.";
    if (!editing && f.password.length < 8) local.password = "Use at least 8 characters.";
    if (editing && f.password && f.password.length < 8) local.password = "Use at least 8 characters.";
    setErrors(local);
    if (Object.keys(local).length) return;
    setBusy(true);
    try {
      const u = user
        ? await usersApi.update(user.id, {
            name: f.name.trim(),
            email: f.email.trim(),
            ...(f.password ? { password: f.password } : {}),
            ...(isSelf ? {} : { role: f.role }),
          })
        : await usersApi.create({
            name: f.name.trim(),
            email: f.email.trim(),
            password: f.password,
            role: f.role,
            send_welcome_email: f.welcome,
          });
      onSaved(u, !editing);
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.details).length) setErrors(err.fieldErrors());
      else setErrors({ base: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  }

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
          {(p) => <Input {...p} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoFocus />}
        </Field>
        <Field label="Email" error={errors.email}>
          {(p) => (
            <Input {...p} type="email" inputMode="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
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
                value={f.password}
                onChange={(e) => setF({ ...f, password: e.target.value })}
              />
              <Button
                variant="outline"
                size="icon"
                className="size-11 sm:size-10"
                onClick={() => {
                  setF({ ...f, password: generatePassword() });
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
        <Field label="Role" error={errors.role} hint={isSelf ? "You can't change your own role." : f.role === "admin" ? "Admins manage the team and can see every document." : "Members see only their own documents."}>
          {(p) => (
            <Select {...p} value={f.role} disabled={isSelf} onChange={(e) => setF({ ...f, role: e.target.value as UserRole })}>
              <option value="member">Member</option>
              <option value="admin">Admin</option>
            </Select>
          )}
        </Field>
        {!editing ? (
          <SwitchRow
            label="Send welcome email"
            description="Email them a link to sign in."
            checked={f.welcome}
            onCheckedChange={(v) => setF({ ...f, welcome: v })}
          />
        ) : null}
        {errors.base ? <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{errors.base}</p> : null}
      </form>
    </Dialog>
  );
}

export function TeamView() {
  const { user: me, isAdmin, setUser } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const [dialog, setDialog] = useState<{ user: User | null } | null>(null);

  const q = useQuery({ queryKey: ["users"], queryFn: usersApi.list, enabled: isAdmin });

  const del = useMutation({
    mutationFn: (u: User) => usersApi.remove(u.id),
    onSuccess: (_, u) => {
      qc.setQueryData<User[]>(["users"], (l) => l?.filter((x) => x.id !== u.id));
      void qc.invalidateQueries({ queryKey: ["documents"] });
      toast.success(`${u.name} was removed`, "Their documents are now yours.");
    },
    onError: (e) => toast.error("Couldn't remove member", errorMessage(e)),
  });

  if (!isAdmin) {
    return (
      <EmptyState
        icon={<ShieldAlert />}
        title="Admins only"
        description="Only workspace admins can manage the team."
        action={
          <Link href="/" className={buttonClasses({ variant: "outline" })}>
            Back to documents
          </Link>
        }
      />
    );
  }

  async function remove(u: User) {
    const { confirmed } = await confirm({
      title: `Remove ${u.name}?`,
      description: "They'll lose access immediately. Their documents are kept and reassigned to you.",
      confirmLabel: "Remove member",
      danger: true,
    });
    if (confirmed) del.mutate(u);
  }

  const users = q.data ?? [];
  const admins = users.filter((u) => u.role === "admin").length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Team"
        description={q.data ? `${users.length} member${users.length === 1 ? "" : "s"} · ${admins} admin${admins === 1 ? "" : "s"}` : "People who can send documents"}
        actions={
          <Button onClick={() => setDialog({ user: null })}>
            <UserPlus /> Add member
          </Button>
        }
      />

      <Card className="overflow-hidden">
        {q.isPending ? (
          <ul className="divide-y divide-slate-100">
            {Array.from({ length: 3 }).map((_, i) => (
              <li key={i} className="flex items-center gap-4 px-5 py-4">
                <Skeleton className="size-9 rounded-full" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-4 w-40" />
                  <Skeleton className="h-3 w-56" />
                </div>
              </li>
            ))}
          </ul>
        ) : q.isError ? (
          <EmptyState
            icon={<Users />}
            title="Couldn't load the team"
            description={errorMessage(q.error)}
            action={
              <Button variant="outline" onClick={() => void q.refetch()}>
                Try again
              </Button>
            }
          />
        ) : (
          <ul className="divide-y divide-slate-100">
            {users.map((u) => {
              const self = u.id === me?.id;
              return (
                <li key={u.id} className="flex items-center gap-3 px-4 py-3.5 sm:gap-4 sm:px-5">
                  <Avatar name={u.name} seed={u.email} />
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-2 truncate text-sm font-medium text-slate-900">
                      <span className="truncate">{u.name}</span>
                      {self ? <span className="text-xs font-normal text-slate-400">(you)</span> : null}
                    </p>
                    <p className="truncate text-[13px] text-slate-500">{u.email}</p>
                  </div>
                  <span className="hidden text-xs text-slate-500 md:block">Joined {shortDate(u.created_at)}</span>
                  <Badge tone={u.role === "admin" ? "brand" : "neutral"} className="w-16 justify-center">
                    {u.role === "admin" ? "Admin" : "Member"}
                  </Badge>
                  <DropdownMenu>
                    <DropdownMenuTrigger
                      className="flex size-9 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 data-[state=open]:bg-slate-100"
                      aria-label={`Actions for ${u.name}`}
                    >
                      <MoreHorizontal className="size-4" />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent>
                      <DropdownMenuItem onSelect={() => setDialog({ user: u })}>
                        <PencilLine /> Edit details
                      </DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => setDialog({ user: u })}>
                        <KeyRound /> Reset password
                      </DropdownMenuItem>
                      {!self ? (
                        <>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem danger onSelect={() => void remove(u)}>
                            <Trash2 /> Remove
                          </DropdownMenuItem>
                        </>
                      ) : null}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      {dialog ? (
        <MemberDialog
          user={dialog.user}
          isSelf={dialog.user?.id === me?.id}
          onClose={() => setDialog(null)}
          onSaved={(u, created) => {
            qc.setQueryData<User[]>(["users"], (l) => (created ? [...(l ?? []), u] : l?.map((x) => (x.id === u.id ? u : x))));
            if (u.id === me?.id) setUser(u);
            toast.success(created ? `${u.name} was added` : "Changes saved");
            setDialog(null);
          }}
        />
      ) : null}
    </div>
  );
}
