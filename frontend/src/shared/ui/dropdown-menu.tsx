"use client";

import * as DM from "@radix-ui/react-dropdown-menu";
import { cn } from "@/shared/lib/utils";

export const DropdownMenu = DM.Root;
export const DropdownMenuTrigger = DM.Trigger;

export function DropdownMenuContent({
  className,
  align = "end",
  sideOffset = 6,
  ...rest
}: React.ComponentProps<typeof DM.Content>) {
  return (
    <DM.Portal>
      <DM.Content
        align={align}
        sideOffset={sideOffset}
        className={cn(
          "z-50 min-w-48 animate-pop-in rounded-xl border border-slate-200/80 bg-white p-1 shadow-overlay focus:outline-none",
          className,
        )}
        {...rest}
      />
    </DM.Portal>
  );
}

export function DropdownMenuItem({
  className,
  danger,
  ...rest
}: React.ComponentProps<typeof DM.Item> & { danger?: boolean }) {
  return (
    <DM.Item
      className={cn(
        "flex h-9 cursor-pointer items-center gap-2.5 rounded-lg px-2.5 text-sm outline-none select-none data-disabled:pointer-events-none data-disabled:opacity-40 [&_svg]:size-4 [&_svg]:shrink-0",
        danger
          ? "text-rose-600 data-highlighted:bg-rose-50"
          : "text-slate-700 data-highlighted:bg-slate-100 data-highlighted:text-slate-900 [&_svg]:text-slate-400",
        className,
      )}
      {...rest}
    />
  );
}

export function DropdownMenuSeparator({ className }: { className?: string }) {
  return <DM.Separator className={cn("my-1 h-px bg-slate-100", className)} />;
}

export function DropdownMenuLabel({ className, ...rest }: React.ComponentProps<typeof DM.Label>) {
  return <DM.Label className={cn("px-2.5 py-2 text-xs text-slate-500", className)} {...rest} />;
}
