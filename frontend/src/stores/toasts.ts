import { defineStore } from 'pinia'
import { ref } from 'vue'

export type ToastKind = 'success' | 'error' | 'info'
export interface Toast {
  id: number
  kind: ToastKind
  title: string
  body?: string
}

let seq = 0

export const useToasts = defineStore('toasts', () => {
  const items = ref<Toast[]>([])

  function push(kind: ToastKind, title: string, body?: string, timeout = kind === 'error' ? 6000 : 3500) {
    const id = ++seq
    items.value.push({ id, kind, title, body })
    if (items.value.length > 4) items.value.shift()
    setTimeout(() => dismiss(id), timeout)
    return id
  }
  function dismiss(id: number) {
    items.value = items.value.filter((t) => t.id !== id)
  }

  return {
    items,
    dismiss,
    success: (title: string, body?: string) => push('success', title, body),
    error: (title: string, body?: string) => push('error', title, body),
    info: (title: string, body?: string) => push('info', title, body),
  }
})
