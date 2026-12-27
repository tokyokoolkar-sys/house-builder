import { useEffect, useLayoutEffect, useRef } from 'react'

export type ToolKey = 'Escape' | 'Enter' | 'R' | 'Backspace'
/** Return true to consume the key. For Backspace that means nothing gets deleted. */
export type ToolKeyHandler = () => boolean | void

const keySets = (): Record<ToolKey, Set<ToolKeyHandler>> => ({ Escape: new Set(), Enter: new Set(), R: new Set(), Backspace: new Set() })
const handlers = keySets()
/** v36: handlers asked first; one that consumes the key keeps it from the rest (a gesture that owns the key while it runs). */
const firstHandlers = keySets()

export function subscribeToolKey(key: ToolKey, handler: ToolKeyHandler, first = false): () => void {
  const set = (first ? firstHandlers : handlers)[key]
  set.add(handler)
  return () => void set.delete(handler)
}

const takes = (handler: ToolKeyHandler) => handler() === true

/**
 * True if any subscriber consumed the key. v55: the first ones are asked one by one, the newest before the older, for what was
 * begun last is given up first (SPEC v55 rule 51); one that consumes it ends it there. All the others hear it, whoever consumes it.
 */
export function emitToolKey(key: ToolKey): boolean {
  if ([...firstHandlers[key]].reverse().some(takes)) return true
  return [...handlers[key]].filter(takes).length > 0
}

/**
 * Subscribes while mounted. Layers are always mounted, so either mount the
 * subscribing component only while your tool is active, or check the tool in
 * the handler. `first`: asked before the others, and when it consumes the key they never hear it.
 */
export function useToolKey(key: ToolKey, handler: ToolKeyHandler, first = false): void {
  const latest = useRef(handler)
  useLayoutEffect(() => {
    latest.current = handler
  })
  useEffect(() => subscribeToolKey(key, () => latest.current(), first), [key, first])
}

// v14 typed sizes (SPEC v14 rule 11): while a drawing has points, digits, ".", "x", "c" and "m" build a size.

/** Return true to take the character: then the key does nothing else (no tool switch, no cutaway, no measure). */
export type TypedKeyHandler = (char: string) => boolean | void

const typedHandlers = new Set<TypedKeyHandler>()

export function subscribeTypedKey(handler: TypedKeyHandler): () => void {
  typedHandlers.add(handler)
  return () => void typedHandlers.delete(handler)
}

/** Offers the character to every subscriber; true if any of them took it. */
export function emitTypedKey(char: string): boolean {
  let consumed = false
  for (const handler of [...typedHandlers]) {
    if (handler(char) === true) consumed = true
  }
  return consumed
}

/** Subscribes while mounted, as useToolKey does: check in the handler that the drawing has points. */
export function useTypedKey(handler: TypedKeyHandler): void {
  const latest = useRef(handler)
  useLayoutEffect(() => {
    latest.current = handler
  })
  useEffect(() => subscribeTypedKey((char) => latest.current(char)), [])
}
