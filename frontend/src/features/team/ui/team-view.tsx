"use client";

import { ShieldAlert, UserPlus, Users } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import type { User } from "@/entities/user";
import { errorMessage } from "@/shared/api";
import { Button, buttonClasses } from "@/shared/ui/button";
import { Card } from "@/shared/ui/card";
import { EmptyState } from "@/shared/ui/empty-state";
import { PageHeader } from "@/shared/ui/page-header";
import { useTeam } from "../model/use-team";
import { MemberDialog } from "./member-dialog";
import { MemberRow, MembersSkeleton } from "./member-row";

export function TeamView() {
  const team = useTeam();
  const q = team.query;
  const [dialog, setDialog] = useState<{ user: User | null } | null>(null);

  if (!team.isAdmin) {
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
          <MembersSkeleton />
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
            {users.map((u) => (
              <MemberRow
                key={u.id}
                user={u}
                isSelf={u.id === team.myId}
                onEdit={() => setDialog({ user: u })}
                onRemove={() => void team.remove(u)}
              />
            ))}
          </ul>
        )}
      </Card>

      {dialog ? (
        <MemberDialog
          user={dialog.user}
          isSelf={dialog.user?.id === team.myId}
          onClose={() => setDialog(null)}
          onSaved={(u, created) => {
            team.saved(u, created);
            setDialog(null);
          }}
        />
      ) : null}
    </div>
  );
}
