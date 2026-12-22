import { AtSign, CalendarDays, CaseSensitive, Signature, SquareCheckBig, TextCursorInput, UserRound } from "lucide-react";
import type { FieldType } from "../types";

const fieldIcon: Record<FieldType, React.ComponentType<{ className?: string }>> = {
  signature: Signature,
  initials: CaseSensitive,
  date: CalendarDays,
  text: TextCursorInput,
  checkbox: SquareCheckBig,
  name: UserRound,
  email: AtSign,
};

export function FieldIcon({ type, className }: { type: FieldType; className?: string }) {
  const Icon = fieldIcon[type];
  return <Icon className={className} />;
}
