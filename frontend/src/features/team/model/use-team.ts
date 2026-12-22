"use client";

import { useMutation } from "@tanstack/react-query";
import { useDocumentCache } from "@/entities/document";
import { useAuth } from "@/entities/session";
import { usersApi, useUserCache, useUsers, type User } from "@/entities/user";
import { errorMessage } from "@/shared/api";
import { useConfirm } from "@/shared/ui/confirm-dialog";
import { useToast } from "@/shared/ui/toaster";

/** The member list and what happens after someone is added, changed or removed. */
export function useTeam() {
  const { user: me, isAdmin, setUser } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const users = useUserCache();
  const documents = useDocumentCache();
  const query = useUsers(isAdmin);

  const del = useMutation({
    mutationFn: (u: User) => usersApi.remove(u.id),
    onSuccess: (_, u) => {
      users.remove(u.id);
      documents.invalidateLists();
      toast.success(`${u.name} was removed`, "Their documents are now yours.");
    },
    onError: (e) => toast.error("Couldn't remove member", errorMessage(e)),
  });

  async function remove(u: User) {
    const { confirmed } = await confirm({
      title: `Remove ${u.name}?`,
      description: "They'll lose access immediately. Their documents are kept and reassigned to you.",
      confirmLabel: "Remove member",
      danger: true,
    });
    if (confirmed) del.mutate(u);
  }

  function saved(u: User, created: boolean) {
    if (created) users.add(u);
    else users.replace(u);
    if (u.id === me?.id) setUser(u);
    toast.success(created ? `${u.name} was added` : "Changes saved");
  }

  return { query, isAdmin, myId: me?.id, remove, saved };
}
