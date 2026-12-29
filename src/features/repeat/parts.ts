// Saved parts (SPEC v12 rule 5): selections kept in this browser as clipboard text, shared by every house, placed
// again as a paste is. The house file never holds them. v57 (SPEC v57 rules 8 and 9): which of them is in the hand, and which was last.
import { create } from 'zustand'
import { copyText, holdPart, levelMap, parseClip } from '../../core/clipboard'
import { usePlacing } from '../../core/groupActions'
import { keep, keptText, keptValue } from '../../core/kept'
import { useHouse } from '../../core/store'
import type { HouseDoc, Id } from '../../core/types'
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

function store(parts: Part[]): void {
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
  store([...useParts.getState().parts, part])
  return part
}

export function deletePart(id: string): void {
  const { parts } = useParts.getState()
  if (parts.some((part) => part.id === id)) store(parts.filter((part) => part.id !== id))
}

/** One that was deleted, back in its old place in the list. */
export function restorePart(part: Part, at: number): void {
  const { parts } = useParts.getState()
  if (!parts.some(({ id }) => id === part.id)) store([...parts.slice(0, at), part, ...parts.slice(at)])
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

const known = new WeakMap<Part, ReturnType<typeof parseClip>>()

/** What a part holds, read once for as long as it is kept; null for what this game cannot read. */
export function readPart(part: Part): ReturnType<typeof parseClip> {
  if (!known.has(part)) known.set(part, parseClip(part.text))
  return known.get(part)!
}

/** Why a part cannot be placed on this storey; null where it can. */
export function partProblem(part: Part, doc: HouseDoc, activeLevelId: Id): string | null {
  const held = readPart(part)
  if (!held) return 'it cannot be read any more'
  if ('opening' in held) return null
  const mapped = levelMap(doc, activeLevelId, held.clip)
  if (!('missing' in mapped)) return null
  return mapped.missing === 1 ? '1 more storey is needed above this one' : `${mapped.missing} more storeys are needed above this one`
}

const heldIn = ({ placing, opening }: ReturnType<typeof usePlacing.getState>): Id | null => placing?.part ?? opening

/** The part in the hand. */
export const heldPart = (): Id | null => heldIn(usePlacing.getState())
export const useHeldPart = (): Id | null => usePlacing(heldIn)

export const LAST_KEY = 'house-builder:part-last'

/** Puts a part in the hand, to be placed as a paste is (commit "Place part …"); nothing for one that cannot be placed here. */
export function placePart(id: Id): void {
  const part = useParts.getState().parts.find((one) => one.id === id)
  const held = part && readPart(part)
  const { activeLevelId, setSelected } = useUI.getState()
  if (!held || partProblem(part, useHouse.getState().doc, activeLevelId)) return
  // What is selected is what the hand just left: its bar would stand over the new one.
  setSelected([])
  holdPart(held, id)
  keep(LAST_KEY, { id })
}

/** The one that was in the hand last, else the newest (SPEC v57 rule 2); it stays what it is while one is there already. */
export function placeLastPart(): void {
  if (heldPart() !== null) return
  const { parts } = useParts.getState()
  const last = keptValue(keptText(LAST_KEY))?.id
  const part = parts.find((one) => one.id === last) ?? parts.at(-1)
  if (part) placePart(part.id)
}
