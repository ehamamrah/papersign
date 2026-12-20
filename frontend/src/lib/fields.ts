import type { Component } from 'vue'
import { AtSign, CalendarDays, CaseSensitive, Signature, SquareCheckBig, TextCursorInput, UserRound } from 'lucide-vue-next'
import type { FieldType } from '@/api/types'

export const fieldIcon: Record<FieldType, Component> = {
  signature: Signature,
  initials: CaseSensitive,
  date: CalendarDays,
  text: TextCursorInput,
  checkbox: SquareCheckBig,
  name: UserRound,
  email: AtSign,
}

/** Default size as fractions of the page WIDTH (height converted using the page aspect). */
const defaultSizeW: Record<FieldType, { w: number; h: number }> = {
  signature: { w: 0.26, h: 0.075 },
  initials: { w: 0.1, h: 0.06 },
  date: { w: 0.2, h: 0.04 },
  text: { w: 0.26, h: 0.04 },
  name: { w: 0.24, h: 0.04 },
  email: { w: 0.28, h: 0.04 },
  checkbox: { w: 0.03, h: 0.03 },
}

/** Normalized default size for a page with aspect = height / width. */
export function defaultSize(type: FieldType, aspect: number) {
  const s = defaultSizeW[type]
  return { width: s.w, height: s.h / aspect }
}

export const fieldPlaceholder: Record<FieldType, string> = {
  signature: 'Sign here',
  initials: 'Initials',
  date: 'Date',
  text: 'Text',
  checkbox: '',
  name: 'Full name',
  email: 'Email',
}
