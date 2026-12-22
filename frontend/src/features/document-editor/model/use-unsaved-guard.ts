"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect } from "react";
import { useLatest } from "@/shared/lib/hooks";
import { useConfirm } from "@/shared/ui/confirm-dialog";
import type { EditorState } from "./editor-state";

/**
 * Warn before unsaved changes are lost: on tab close/reload and on in-app link clicks.
 * Returns `leave(href)`, which asks first when needed and then navigates.
 */
export function useUnsavedGuard({
  dirty,
  stateRef,
  onDiscard,
}: {
  dirty: boolean;
  stateRef: React.RefObject<EditorState>;
  onDiscard: () => void;
}) {
  const router = useRouter();
  const confirm = useConfirm();
  const onDiscardRef = useLatest(onDiscard);

  const leave = useCallback(
    async (href: string) => {
      if (stateRef.current.dirty) {
        const { confirmed } = await confirm({
          title: "Leave without saving?",
          description: "You have unsaved field changes. They'll be lost if you leave now.",
          confirmLabel: "Discard changes",
          cancelLabel: "Stay",
          danger: true,
        });
        if (!confirmed) return;
        onDiscardRef.current();
      }
      router.push(href);
    },
    [confirm, router, stateRef, onDiscardRef],
  );

  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    // Intercept in-app link clicks (the App Router has no navigation-blocking API).
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as HTMLElement | null)?.closest("a[href]") as HTMLAnchorElement | null;
      if (!a || a.target === "_blank" || a.origin !== window.location.origin) return;
      e.preventDefault();
      e.stopPropagation();
      void leave(a.pathname + a.search);
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      document.removeEventListener("click", onClick, true);
    };
  }, [dirty, leave]);

  return leave;
}
