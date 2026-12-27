// v55 (SPEC v55 rules 38 to 42): what the strip offers for a new or a selected thing, which picture is framed, and what picking one
// does.
import { useMemo } from 'react'
import { currentLevel } from '../../core/levels'
import { useHouse } from '../../core/store'
import type { HouseDoc } from '../../core/types'
import { useUI } from '../../core/ui'
import { followerOfSelection } from '../follow/group'
import { setRailingLook } from '../railings/railingEdit'
import { lookOf, type RailingLook } from '../railings/railingLook'
import { pickedLook, useRailingSettings } from '../railings/railingSettings'
import { otherShapeProblem, setStairLook, shapedFor } from '../stairs/stairEdit'
import { useStairSettings } from '../stairs/stairSettings'
import { setVoidLook, voidLookOf, type VoidLook } from '../voids/voidEdits'
import { say, type Strip } from './barStore'
import type { BarThing } from './barThing'
import { RAILING_PICTURES, STAIR_PICTURES, stairLookOf, VOID_PICTURES, type Picture, type StairLook } from './pictures'

export const STAYS_SCREEN = 'It follows another part, so it stays a Screen'

export type AnyLook = StairLook | RailingLook | VoidLook

export const PICTURES = { stair: STAIR_PICTURES, railing: RAILING_PICTURES, void: VOID_PICTURES } as const

export const pictureOf = (kind: Strip['kind'], look: AnyLook): Picture<AnyLook> | undefined =>
  (PICTURES[kind] as readonly Picture<AnyLook>[]).find((picture) => picture.look === look)

/** How a thing looks now; null for one the house has no record of (a copy in a repeat). */
export function thingLook(doc: HouseDoc, { kind, id }: Pick<BarThing, 'kind' | 'id'>): AnyLook | null {
  if (kind === 'stair') return Object.hasOwn(doc.stairs, id) ? stairLookOf(doc.stairs[id]) : null
  if (kind === 'railing') return Object.hasOwn(doc.railings, id) ? lookOf(doc.railings[id]) : null
  return Object.hasOwn(doc.voids, id) ? voidLookOf(doc.voids[id]) : null
}

/** What the tool has in the hand; an opening has no tool of its own. */
export function useNewLook(kind: Strip['kind']): AnyLook {
  const stair = useStairSettings(stairLookOf)
  const railing = useRailingSettings((s) => s.look)
  return kind === 'stair' ? stair : railing
}

/** Rule 39: a picture under "New ...": that is in the hand from now on, and what was placed stays as it is. */
export function pickNew(kind: 'stair' | 'railing', look: AnyLook): void {
  if (kind === 'stair') {
    const settings = useStairSettings.getState()
    const style = look === 'plain' || look === 'spiral' ? undefined : (look as Exclude<StairLook, 'plain' | 'spiral'>)
    useStairSettings.setState({ ...shapedFor(settings, look as StairLook, currentLevel().climb), style }, true)
  } else useRailingSettings.setState((settings) => pickedLook(settings, look as RailingLook))
  useUI.getState().setTool(kind)
  say(`${pictureOf(kind, look)?.name} in the hand`)
}

/** Rule 39: a picture under "Change this ...": one commit, or a toast that says why not; none for what follows another part. */
export function pickChange({ kind, id }: BarThing, look: AnyLook): void {
  const { doc } = useHouse.getState()
  if (followerOfSelection(doc, { kind, id })) return
  if (kind === 'stair') setStairLook(id, look as StairLook)
  else if (kind === 'railing') setRailingLook(id, look as RailingLook)
  else setVoidLook(id, look as VoidLook)
  if (useHouse.getState().doc !== doc) say(`Changed to ${pictureOf(kind, look)?.name}`)
}

/**
 * The pictures a selected thing cannot take, and the line that says why: of what follows another part all of them, of a stair
 * those of the other shape (rule 41). Asked once for each state of the house, by the open strip alone.
 */
export function useRefused(thing: BarThing | null): { looks: readonly AnyLook[]; says: string } | null {
  const doc = useHouse((s) => s.doc)
  return useMemo(() => {
    if (thing && followerOfSelection(doc, thing)) return { looks: PICTURES[thing.kind].map(({ look }) => look), says: STAYS_SCREEN }
    const stair = thing?.kind === 'stair' ? doc.stairs[thing.id] : undefined
    const reason = stair ? otherShapeProblem(doc, stair) : null
    if (!stair || !reason) return null
    const spiral = stair.kind === 'spiral'
    // On a spiral it is all the others that cannot be: they are one shape, its flights.
    return { looks: STAIR_PICTURES.map(({ look }) => look).filter((look) => (look === 'spiral') !== spiral), says: `${spiral ? 'With flights' : 'As a spiral'}: ${reason}` }
  }, [doc, thing])
}
