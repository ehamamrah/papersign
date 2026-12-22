"use client";

import { useState } from "react";
import { Button } from "@/shared/ui/button";
import { Dialog } from "@/shared/ui/dialog";
import { Textarea } from "@/shared/ui/input";

/** Kept mounted while closed so a typed reason survives "Go back". */
export function DeclineDialog({
  open,
  onOpenChange,
  ownerName,
  busy,
  onDecline,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  ownerName: string;
  busy: boolean;
  onDecline: (reason: string) => void;
}) {
  const [reason, setReason] = useState("");
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      variant="sheet"
      title="Decline to sign?"
      description={`${ownerName} will be notified and the document will be cancelled for everyone.`}
      dismissible={!busy}
      footer={
        <>
          <Button variant="outline" size="lg" onClick={() => onOpenChange(false)} disabled={busy}>
            Go back
          </Button>
          <Button variant="danger" size="lg" onClick={() => onDecline(reason)} loading={busy}>
            Decline
          </Button>
        </>
      }
    >
      <label htmlFor="decline-reason" className="mb-1.5 block text-sm font-medium text-slate-700">
        Reason <span className="font-normal text-slate-400">(optional)</span>
      </label>
      <Textarea
        id="decline-reason"
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        maxLength={500}
        placeholder="Let the sender know why"
        className="text-base"
      />
    </Dialog>
  );
}
