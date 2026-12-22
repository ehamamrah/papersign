"use client";

import { KeyRound, MoreHorizontal, PencilLine, Trash2 } from "lucide-react";
import type { User } from "@/entities/user";
import { shortDate } from "@/shared/lib/format";
import { Avatar } from "@/shared/ui/avatar";
import { Badge } from "@/shared/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/shared/ui/dropdown-menu";
import { Skeleton } from "@/shared/ui/skeleton";

export function MemberRow({
  user,
  isSelf,
  onEdit,
  onRemove,
}: {
  user: User;
  isSelf: boolean;
  onEdit: () => void;
  onRemove: () => void;
}) {
  return (
    <li className="flex items-center gap-3 px-4 py-3.5 sm:gap-4 sm:px-5">
      <Avatar name={user.name} seed={user.email} />
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-2 truncate text-sm font-medium text-slate-900">
          <span className="truncate">{user.name}</span>
          {isSelf ? <span className="text-xs font-normal text-slate-400">(you)</span> : null}
        </p>
        <p className="truncate text-[13px] text-slate-500">{user.email}</p>
      </div>
      <span className="hidden text-xs text-slate-500 md:block">Joined {shortDate(user.created_at)}</span>
      <Badge tone={user.role === "admin" ? "brand" : "neutral"} className="w-16 justify-center">
        {user.role === "admin" ? "Admin" : "Member"}
      </Badge>
      <DropdownMenu>
        <DropdownMenuTrigger
          className="flex size-9 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 data-[state=open]:bg-slate-100"
          aria-label={`Actions for ${user.name}`}
        >
          <MoreHorizontal className="size-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem onSelect={onEdit}>
            <PencilLine /> Edit details
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={onEdit}>
            <KeyRound /> Reset password
          </DropdownMenuItem>
          {!isSelf ? (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem danger onSelect={onRemove}>
                <Trash2 /> Remove
              </DropdownMenuItem>
            </>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  );
}

export function MembersSkeleton() {
  return (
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
  );
}
