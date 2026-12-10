// Saved parts (SPEC v12 rule 5): selections kept in this browser as clipboard text, shared by every house, placed
// again as a paste is. The house file never holds them.
import { create } from 'zustand'
import { copyText, pasteText } from '../../core/clipboard'
import { useHouse } from '../../core/store'
import { useUI } from '../../core/ui'

export const PARTS_KEY = 'house-builder:parts'

export interface Part {
  id: string
  name: string
  /** the clipboard text of the selection it was saved from (core/clipboard) */
  text: string
  /** when it was saved, ms since 1970 */
  savedAt: number
}

/** This browser's storage, when there is one (tests and private windows may have none). */
const storage = (): Storage | null => {
  try {
    return globalThis.localStorage ?? null
  } catch {
    return null
  }
}

const isPart = (value: unknown): value is Part => {
  if (typeof value !== 'object' || value === null) return false
  const { id, name, text, savedAt } = value as Record<string, unknown>
  return typeof id === 'string' && typeof name === 'string' && typeof text === 'string' && typeof savedAt === 'number'
}

/** The parts as stored; none when there are none or what is there is not a list of parts. */
export function readParts(): Part[] {
  try {
    const value: unknown = JSON.parse(storage()?.getItem(PARTS_KEY) ?? '[]')
    return Array.isArray(value) ? value.filter(isPart) : []
  } catch {
    return []
  }
}

export const useParts = create<{ parts: Part[] }>()(() => ({ parts: readParts() }))

function keep(parts: Part[]): void {
  useParts.setState({ parts })
  try {
    storage()?.setItem(PARTS_KEY, JSON.stringify(parts))
  } catch {
    useUI.getState().toast("The browser did not keep the part: it is here until the page is closed")
  }
}

/** "Part N", the lowest N no part is called. */
export function nextPartName(parts: readonly Pick<Part, 'name'>[] = useParts.getState().parts): string {
  const taken = new Set(parts.map((part) => part.name))
  let n = 1
  while (taken.has(`Part ${n}`)) n++
  return `Part ${n}`
}

export function savePart(name: string, text: string): Part {
  const part: Part = { id: crypto.randomUUID(), name: name.trim() || nextPartName(), text, savedAt: Date.now() }
  keep([...useParts.getState().parts, part])
  return part
}

export function deletePart(id: string): void {
  const { parts } = useParts.getState()
  if (parts.some((part) => part.id === id)) keep(parts.filter((part) => part.id !== id))
}

/** Saves the selection as a part; false, with a toast, when there is nothing in it to save. */
export function saveSelectionAsPart(name: string): boolean {
  const copy = copyText(useHouse.getState().doc, useUI.getState().selected)
  if (!copy) {
    useUI.getState().toast('Nothing to save as a part')
    return false
  }
  savePart(name, copy.text)
  useUI.getState().toast(`Saved ${name.trim() || 'the part'}`)
  return true
}

/** Starts placing a part as a paste does (commit "Place part …"), under the select tool. */
export function placePart(id: string): void {
  const part = useParts.getState().parts.find((one) => one.id === id)
  if (!part) return
  // The tool first: switching it cancels a placing.
  if (useUI.getState().tool !== 'select') useUI.getState().setTool('select')
  pasteText(part.text, 'Place part')
}
