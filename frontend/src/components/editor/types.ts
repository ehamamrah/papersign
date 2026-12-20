import type { FieldType } from '@/api/types'

export interface EditorField {
  localId: string
  id?: number
  recipient_id: number
  field_type: FieldType
  page: number
  x: number
  y: number
  width: number
  height: number
  required: boolean
  label: string | null
}

let n = 0
export const newLocalId = () => `f${Date.now().toString(36)}${(n++).toString(36)}`
