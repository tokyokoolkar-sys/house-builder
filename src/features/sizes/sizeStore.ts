// The size being typed into a drawing (SPEC v14 rule 11). Not saved, not in history: it lives while a drag or an outline is in progress.
import { useEffect } from 'react'
import { create } from 'zustand'
import { subscribeTypedKey } from '../../core/toolKeys'
import { appendKey, parseSize, type TypedSize } from './typedSize'

interface TypedSizeState {
  /** what has been typed so far, as the keys left it: "4.2", "4x3" */
  text: string
  type: (char: string) => void
  back: () => void
  clear: () => void
}

export const useTypedSizeStore = create<TypedSizeState>()((set) => ({
  text: '',
  type: (char) => set((s) => ({ text: appendKey(s.text, char) })),
  back: () => set((s) => ({ text: s.text.slice(0, -1) })),
  clear: () => set({ text: '' }),
}))

/** The size typed so far, or null while none is complete enough to use. */
export function currentTypedSize(): TypedSize | null {
  return parseSize(useTypedSizeStore.getState().text)
}

export function clearTypedSize(): void {
  useTypedSizeStore.getState().clear()
}

/**
 * Backspace or Escape while a size is typed: edits or clears it, and says so. False when nothing is typed, so the
 * tool's own key (drop a node, cancel the drag) runs instead.
 */
export function sizeKey(key: 'Backspace' | 'Escape'): boolean {
  const { text, back, clear } = useTypedSizeStore.getState()
  if (!text) return false
  if (key === 'Backspace') back()
  else clear()
  return true
}

/**
 * While `active`, the digits, ".", "x", "c" and "m" build a size and are taken, so they switch no tool. When the
 * tool stops being active (or unmounts), the size is dropped.
 */
export function useTypedSize(active: boolean): void {
  useEffect(() => {
    if (!active) return
    const off = subscribeTypedKey((char) => {
      useTypedSizeStore.getState().type(char)
      return true
    })
    return () => {
      off()
      clearTypedSize()
    }
  }, [active])
}
