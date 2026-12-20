import { nextTick, onBeforeUnmount, watch, type Ref } from 'vue'

const FOCUSABLE =
  'a[href],button:not([disabled]),textarea:not([disabled]),input:not([disabled]):not([type="hidden"]),select:not([disabled]),[tabindex]:not([tabindex="-1"])'

let openCount = 0

/** Traps Tab focus inside `el` while `active`, restores focus and closes on Escape. */
export function useFocusTrap(el: Ref<HTMLElement | null>, active: Ref<boolean>, onEscape: () => void) {
  let previous: HTMLElement | null = null

  function onKey(e: KeyboardEvent) {
    if (!el.value) return
    if (e.key === 'Escape') {
      e.stopPropagation()
      onEscape()
      return
    }
    if (e.key !== 'Tab') return
    const nodes = Array.from(el.value.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((n) => n.offsetParent !== null)
    if (!nodes.length) {
      e.preventDefault()
      return
    }
    const first = nodes[0]
    const last = nodes[nodes.length - 1]
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault()
      last.focus()
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault()
      first.focus()
    }
  }

  function enable() {
    previous = document.activeElement as HTMLElement | null
    document.addEventListener('keydown', onKey, true)
    if (openCount++ === 0) document.documentElement.style.overflow = 'hidden'
    nextTick(() => {
      const target = el.value?.querySelector<HTMLElement>('[autofocus],[data-autofocus]') ?? el.value?.querySelector<HTMLElement>(FOCUSABLE)
      ;(target ?? el.value)?.focus({ preventScroll: true })
    })
  }
  function disable() {
    document.removeEventListener('keydown', onKey, true)
    if (--openCount <= 0) {
      openCount = 0
      document.documentElement.style.overflow = ''
    }
    previous?.focus?.({ preventScroll: true })
  }

  watch(active, (v, old) => {
    if (v && !old) enable()
    else if (!v && old) disable()
  }, { immediate: true })
  onBeforeUnmount(() => {
    if (active.value) disable()
  })
}
