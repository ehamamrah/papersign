import { defineStore } from 'pinia'
import { ref } from 'vue'

export interface ConfirmOptions {
  title: string
  message?: string
  confirmText?: string
  cancelText?: string
  danger?: boolean
  /** When set, shows an optional textarea and resolves with its value. */
  input?: { label: string; placeholder?: string; maxLength?: number }
}
export type ConfirmResult = { confirmed: boolean; value: string }

export const useConfirm = defineStore('confirm', () => {
  const current = ref<(ConfirmOptions & { resolve: (r: ConfirmResult) => void }) | null>(null)

  function ask(opts: ConfirmOptions): Promise<ConfirmResult> {
    current.value?.resolve({ confirmed: false, value: '' })
    return new Promise((resolve) => {
      current.value = { ...opts, resolve }
    })
  }
  function settle(confirmed: boolean, value = '') {
    current.value?.resolve({ confirmed, value })
    current.value = null
  }
  return { current, ask, settle }
})
