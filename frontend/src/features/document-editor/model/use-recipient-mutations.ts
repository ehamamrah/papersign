"use client";

import { useState } from "react";
import { documentsApi, useDocumentCache, type Document, type Recipient } from "@/entities/document";
import { ApiError, errorMessage } from "@/shared/api";
import { plural } from "@/shared/lib/format";
import { useConfirm } from "@/shared/ui/confirm-dialog";
import { useToast } from "@/shared/ui/toaster";

export interface RecipientForm {
  name: string;
  email: string;
  /** As typed; only used with sequential signing */
  order: string;
}

/** The saved recipient, or messages to show next to the form's inputs. */
type SaveResult = { recipient: Recipient } | { errors: Record<string, string> };

/** Recipient changes. They are saved right away, unlike fields, and mirrored in the cached document. */
export function useRecipientMutations(doc: Pick<Document, "id" | "sequential_signing">) {
  const toast = useToast();
  const confirm = useConfirm();
  const cache = useDocumentCache();
  const [togglingSequential, setTogglingSequential] = useState(false);

  async function saving(run: () => Promise<Recipient>): Promise<SaveResult> {
    try {
      return { recipient: await run() };
    } catch (e) {
      if (e instanceof ApiError && Object.keys(e.details).length) return { errors: e.fieldErrors() };
      toast.error("Couldn't save recipient", errorMessage(e));
      return { errors: {} };
    }
  }

  const add = (f: RecipientForm) =>
    saving(async () => {
      const signing_order = doc.sequential_signing ? Number(f.order) : 1;
      const r = await documentsApi.addRecipient(doc.id, { name: f.name.trim(), email: f.email.trim(), signing_order });
      cache.patch(doc.id, (d) => ({ ...d, recipients: [...d.recipients, r] }));
      return r;
    });

  const update = (r: Recipient, f: RecipientForm) =>
    saving(async () => {
      const u = await documentsApi.updateRecipient(doc.id, r.id, {
        name: f.name.trim(),
        email: f.email.trim(),
        signing_order: doc.sequential_signing ? Number(f.order) : r.signing_order,
      });
      cache.patch(doc.id, (d) => ({ ...d, recipients: d.recipients.map((x) => (x.id === u.id ? u : x)) }));
      return u;
    });

  /** Asks first. Resolves to whether the recipient, and with them their fields, is gone. */
  async function remove(r: Pick<Recipient, "id" | "name">, fieldCount: number): Promise<boolean> {
    const { confirmed } = await confirm({
      title: `Remove ${r.name}?`,
      description: fieldCount
        ? `Their ${plural(fieldCount, "field")} will be removed from the document too.`
        : "They won't receive this document.",
      confirmLabel: "Remove",
      danger: true,
    });
    if (!confirmed) return false;
    try {
      await documentsApi.removeRecipient(doc.id, r.id);
      cache.patch(doc.id, (d) => ({
        ...d,
        recipients: d.recipients.filter((x) => x.id !== r.id),
        fields: d.fields.filter((x) => x.recipient_id !== r.id),
      }));
      return true;
    } catch (e) {
      toast.error("Couldn't remove recipient", errorMessage(e));
      return false;
    }
  }

  async function toggleSequential(sequential_signing: boolean) {
    setTogglingSequential(true);
    try {
      const d = await documentsApi.update(doc.id, { sequential_signing });
      cache.patch(doc.id, (old) => ({ ...old, sequential_signing: d.sequential_signing }));
    } catch (e) {
      toast.error("Couldn't update signing order", errorMessage(e));
    } finally {
      setTogglingSequential(false);
    }
  }

  return { add, update, remove, toggleSequential, togglingSequential };
}
