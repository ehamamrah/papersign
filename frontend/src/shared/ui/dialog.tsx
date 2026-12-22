"use client";

import * as RD from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { cn } from "@/shared/lib/utils";

export interface DialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: React.ReactNode;
  description?: React.ReactNode;
  children?: React.ReactNode;
  footer?: React.ReactNode;
  /** "dialog": centered modal. "sheet": bottom sheet on phones, centered modal from `sm` up. */
  variant?: "dialog" | "sheet";
  size?: "sm" | "md" | "lg";
  className?: string;
  bodyClassName?: string;
  hideClose?: boolean;
  /** Prevent closing by outside click / escape (e.g. while saving). */
  dismissible?: boolean;
  onOpenAutoFocus?: (e: Event) => void;
}

const widths = { sm: "sm:max-w-sm", md: "sm:max-w-md", lg: "sm:max-w-xl" };

export function Dialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  variant = "dialog",
  size = "md",
  className,
  bodyClassName,
  hideClose,
  dismissible = true,
  onOpenAutoFocus,
}: DialogProps) {
  const sheet = variant === "sheet";
  return (
    <RD.Root open={open} onOpenChange={(o) => (dismissible || o ? onOpenChange(o) : undefined)}>
      <RD.Portal>
        <RD.Overlay className="fixed inset-0 z-50 animate-fade-in bg-slate-950/40 backdrop-blur-[2px]" />
        <RD.Content
          onOpenAutoFocus={onOpenAutoFocus}
          onPointerDownOutside={(e) => (!dismissible ? e.preventDefault() : undefined)}
          onEscapeKeyDown={(e) => (!dismissible ? e.preventDefault() : undefined)}
          className={cn(
            "fixed z-50 flex flex-col bg-white shadow-overlay focus:outline-none",
            sheet
              ? "inset-x-0 bottom-0 max-h-[92dvh] animate-sheet-up rounded-t-3xl sm:inset-x-auto sm:bottom-auto sm:top-1/2 sm:left-1/2 sm:w-[calc(100%-2rem)] sm:max-h-[85dvh] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:animate-pop-in sm:rounded-2xl"
              : "top-1/2 left-1/2 max-h-[88dvh] w-[calc(100%-1.5rem)] -translate-x-1/2 -translate-y-1/2 animate-pop-in rounded-2xl",
            widths[size],
            className,
          )}
        >
          {sheet ? (
            <div className="flex justify-center pt-2.5 sm:hidden" aria-hidden>
              <span className="h-1 w-10 rounded-full bg-slate-300" />
            </div>
          ) : null}
          <div className={cn("flex items-start justify-between gap-4 px-5 pb-1", sheet ? "pt-3 sm:pt-5" : "pt-5")}>
            <div className="min-w-0">
              <RD.Title className="text-[17px] font-semibold tracking-tight text-slate-900">{title}</RD.Title>
              {description ? (
                <RD.Description className="mt-1 text-sm leading-relaxed text-slate-500">{description}</RD.Description>
              ) : (
                <RD.Description className="sr-only">{typeof title === "string" ? title : "Dialog"}</RD.Description>
              )}
            </div>
            {hideClose ? null : (
              <RD.Close
                className="-mt-1 -mr-2 flex size-10 shrink-0 items-center justify-center rounded-xl text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
                aria-label="Close"
              >
                <X className="size-5" />
              </RD.Close>
            )}
          </div>
          {children ? (
            <div className={cn("min-h-0 flex-1 overflow-y-auto px-5 py-4", bodyClassName)}>{children}</div>
          ) : (
            <div className="h-3" />
          )}
          {footer ? (
            <div
              className={cn(
                "flex flex-col-reverse gap-2 border-t border-slate-100 px-5 py-4 sm:flex-row sm:justify-end",
                sheet && "pb-[max(1rem,env(safe-area-inset-bottom))]",
              )}
            >
              {footer}
            </div>
          ) : null}
        </RD.Content>
      </RD.Portal>
    </RD.Root>
  );
}
