"use client";

import { useAuth } from "@/entities/session";
import { shortDate } from "@/shared/lib/format";
import { Avatar } from "@/shared/ui/avatar";
import { Badge } from "@/shared/ui/badge";
import { Card } from "@/shared/ui/card";
import { PageHeader } from "@/shared/ui/page-header";
import { DetailsForm } from "./details-form";
import { PasswordForm } from "./password-form";

export function ProfileView() {
  const { user } = useAuth();
  if (!user) return null;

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
        <DetailsForm user={user} />
        <PasswordForm />
      </div>
    </div>
  );
}
