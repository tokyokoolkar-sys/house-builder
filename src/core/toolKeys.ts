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
