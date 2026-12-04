import { useEffect, useLayoutEffect, useRef } from 'react'

export type ToolKey = 'Escape' | 'Enter' | 'R' | 'Backspace'
/** Return true to consume the key. For Backspace that means nothing gets deleted. */
export type ToolKeyHandler = () => boolean | void

const handlers: Record<ToolKey, Set<ToolKeyHandler>> = {
  Escape: new Set(),
  Enter: new Set(),
  R: new Set(),
  Backspace: new Set(),
}

export function subscribeToolKey(key: ToolKey, handler: ToolKeyHandler): () => void {
  handlers[key].add(handler)
  return () => void handlers[key].delete(handler)
}

/** Runs every subscriber; true if any of them consumed the key. */
export function emitToolKey(key: ToolKey): boolean {
  let consumed = false
  for (const handler of [...handlers[key]]) {
    if (handler() === true) consumed = true
  }
  return consumed
}

/**
 * Subscribes while mounted. Layers are always mounted, so either mount the
 * subscribing component only while your tool is active, or check the tool in
 * the handler.
 */
export function useToolKey(key: ToolKey, handler: ToolKeyHandler): void {
  const latest = useRef(handler)
  useLayoutEffect(() => {
    latest.current = handler
  })
  useEffect(() => subscribeToolKey(key, () => latest.current()), [key])
}
