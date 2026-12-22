"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/** Scroll to a field and highlight it for a moment. `highlighted` is its id while it lasts. */
export function useFieldHighlight() {
  const [highlighted, setHighlighted] = useState<number | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  const flash = useCallback((id: number) => {
    const el = document.querySelector(`[data-sign-field="${id}"]`);
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
    setHighlighted(id);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setHighlighted(null), 2800);
  }, []);

  return { highlighted, flash };
}
