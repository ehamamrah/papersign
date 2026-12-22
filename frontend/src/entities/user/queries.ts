"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { usersApi } from "./api";
import type { User } from "./types";

/** Every TanStack Query key for users. */
export const userKeys = {
  list: ["users"] as const,
};

export function useUsers(enabled: boolean) {
  return useQuery({ queryKey: userKeys.list, queryFn: usersApi.list, enabled });
}

/** Cache updates after a mutation. The returned object is stable. */
export function useUserCache() {
  const qc = useQueryClient();
  return useMemo(() => {
    const update = (change: (users: User[] | undefined) => User[] | undefined) =>
      qc.setQueryData<User[]>(userKeys.list, change);
    return {
      add: (user: User) => update((l) => [...(l ?? []), user]),
      replace: (user: User) => update((l) => l?.map((x) => (x.id === user.id ? user : x))),
      remove: (id: number) => update((l) => l?.filter((x) => x.id !== id)),
    };
  }, [qc]);
}
