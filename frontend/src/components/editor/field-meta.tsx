import { AtSign, CalendarDays, CaseSensitive, Signature, SquareCheckBig, TextCursorInput, UserRound } from "lucide-react";
import type { FieldType } from "@/entities/document/types";

export const fieldIcon: Record<FieldType, React.ComponentType<{ className?: string }>> = {
  signature: Signature,
  initials: CaseSensitive,
  date: CalendarDays,
  text: TextCursorInput,
  checkbox: SquareCheckBig,
  name: UserRound,
  email: AtSign,
};

export const fieldHint: Record<FieldType, string> = {
  signature: "Drawn or typed signature",
  initials: "Signer's initials",
  date: "Pre-filled with the signing date",
  text: "Free text the signer types",
  checkbox: "Tick box",
  name: "Pre-filled with the signer's name",
  email: "Pre-filled with the signer's email",
};

export function FieldIcon({ type, className }: { type: FieldType; className?: string }) {
  const Icon = fieldIcon[type];
  return <Icon className={className} />;
}
