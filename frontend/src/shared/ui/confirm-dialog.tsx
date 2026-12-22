"use client";

import { createContext, useCallback, useContext, useRef, useState } from "react";
import { Button } from "./button";
import { Dialog } from "./dialog";
import { Textarea } from "./input";

export interface ConfirmOptions {
  title: string;
  description?: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  /** Ask for an optional free-text reason; the promise resolves with it. */
  reason?: { label: string; placeholder?: string; maxLength?: number };
}

type ConfirmResult = { confirmed: boolean; reason: string };
type ConfirmFn = (opts: ConfirmOptions) => Promise<ConfirmResult>;

const ConfirmContext = createContext<ConfirmFn | null>(null);

/** `const confirm = useConfirm(); if ((await confirm({...})).confirmed) ...` */
export function useConfirm(): ConfirmFn {
  const ctx = useContext(ConfirmContext);
  if (!ctx) throw new Error("useConfirm must be used inside <ConfirmProvider>");
  return ctx;
}

export function ConfirmProvider({ children }: { children: React.ReactNode }) {
  const [opts, setOpts] = useState<ConfirmOptions | null>(null);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const resolver = useRef<((r: ConfirmResult) => void) | null>(null);

  const confirm = useCallback<ConfirmFn>((o) => {
    resolver.current?.({ confirmed: false, reason: "" });
    setOpts(o);
    setReason("");
    setOpen(true);
    return new Promise<ConfirmResult>((resolve) => {
      resolver.current = resolve;
    });
  }, []);

  const finish = (confirmed: boolean) => {
    resolver.current?.({ confirmed, reason: reason.trim() });
    resolver.current = null;
    setOpen(false);
  };

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      <Dialog
        open={open}
        onOpenChange={(o) => (!o ? finish(false) : undefined)}
        title={opts?.title ?? ""}
        description={opts?.description}
        size="sm"
        footer={
          <>
            <Button variant="outline" onClick={() => finish(false)}>
              {opts?.cancelLabel ?? "Cancel"}
            </Button>
            <Button variant={opts?.danger ? "danger" : "primary"} onClick={() => finish(true)}>
              {opts?.confirmLabel ?? "Confirm"}
            </Button>
          </>
        }
      >
        {opts?.reason ? (
          <div className="space-y-1.5">
            <label htmlFor="confirm-reason" className="block text-sm font-medium text-slate-700">
              {opts.reason.label}
            </label>
            <Textarea
              id="confirm-reason"
              value={reason}
              maxLength={opts.reason.maxLength ?? 500}
              placeholder={opts.reason.placeholder}
              onChange={(e) => setReason(e.target.value)}
              className="min-h-20"
            />
          </div>
        ) : null}
      </Dialog>
    </ConfirmContext.Provider>
  );
}
