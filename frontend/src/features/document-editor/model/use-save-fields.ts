"use client";

import { useCallback, useRef, useState } from "react";
import { documentsApi, useDocumentCache } from "@/entities/document";
import { ApiError, errorMessage } from "@/shared/api";
import { useToast } from "@/shared/ui/toaster";
import { fromServer, mapFieldErrors, toInput, type EditorAction, type EditorState } from "./editor-state";

/** `clean`: nothing was edited while the request was in flight. */
type SaveResult = { ok: boolean; clean: boolean };

/** Save the editor's fields. `save` resolves to whether everything ended up saved. */
export function useSaveFields(
  docId: number,
  stateRef: React.RefObject<EditorState>,
  dispatch: (a: EditorAction) => void,
) {
  const toast = useToast();
  const cache = useDocumentCache();
  const [saving, setSaving] = useState(false);
  const inFlight = useRef<Promise<SaveResult> | null>(null);

  const saveOnce = useCallback(async (): Promise<SaveResult> => {
    const submitted = stateRef.current.fields;
    setSaving(true);
    try {
      const res = await documentsApi.saveFields(docId, submitted.map(toInput));
      // Edits made during the request were committed long before the response arrives.
      const clean = stateRef.current.fields === submitted;
      dispatch({ type: "saved", fields: fromServer(res), submitted });
      cache.patch(docId, (d) => ({ ...d, fields: res }));
      return { ok: true, clean };
    } catch (e) {
      if (e instanceof ApiError && Object.keys(e.details).length) {
        const { byField, general } = mapFieldErrors(e.details, submitted);
        dispatch({ type: "errors", errors: byField });
        const first = Object.keys(byField)[0];
        if (first) {
          dispatch({ type: "select", localId: first });
          document.querySelector(`[data-field="${first}"]`)?.scrollIntoView({ behavior: "smooth", block: "center" });
        }
        toast.error(e.message || "Some fields need attention", general[0] ?? "Check the highlighted fields.");
      } else {
        toast.error("Couldn't save fields", errorMessage(e));
      }
      return { ok: false, clean: false };
    } finally {
      setSaving(false);
    }
  }, [docId, cache, stateRef, dispatch, toast]);

  /**
   * One save at a time: a second request (Ctrl+S twice, Save then Send) waits for the running one
   * and then saves again only if there is still something unsaved, so overlapping PUTs never race.
   */
  const save = useCallback(async (): Promise<boolean> => {
    if (inFlight.current) {
      const previous = await inFlight.current;
      if (!previous.ok) return false;
      if (previous.clean) return true;
    }
    while (inFlight.current) await inFlight.current;
    const run = saveOnce();
    inFlight.current = run;
    try {
      return (await run).ok;
    } finally {
      inFlight.current = null;
    }
  }, [saveOnce]);

  return { save, saving };
}
