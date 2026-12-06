// The one-commit changes to stairs that a click or a card makes. Each is checked against the doc as it is now.
import { stairDirection } from '../../core/stairs'
import { useHouse } from '../../core/store'
import type { Id, Stair } from '../../core/types'
import { useUI } from '../../core/ui'
import { STAIR_REFUSED, stairProblem } from './stairRules'

/** False, and nothing happens, where a stair cannot stand: the red ghost already says so. */
export function placeStair(choices: Omit<Stair, 'id'>): boolean {
  const { doc, commit } = useHouse.getState()
  const stair: Stair = { id: crypto.randomUUID(), ...choices }
  if (stairProblem(doc, stair)) return false
  commit('Place stair', (draft) => void (draft.stairs[stair.id] = stair))
  return true
}

/** The sides of a stair, as someone climbing it sees them. */
export type StairSide = 'right' | 'left'

const tidy = (metres: number) => Math.round(metres * 1e6) / 1e6

/**
 * The stair with one side pulled out (or in) until it is `width` wide (SPEC v7 Q2): the other side stays
 * where it is, so the foot's middle moves by half the change, toward the side that moved. Right is
 * (-along.z, along.x) for the climb direction, as in stairFootprint.
 */
export function widenSide(stair: Pick<Stair, 'at' | 'dir' | 'width'>, side: StairSide, width: number): Pick<Stair, 'at' | 'width'> {
  const along = stairDirection(stair.dir)
  const shift = ((side === 'right' ? 1 : -1) * (width - stair.width)) / 2
  return { width, at: { x: tidy(stair.at.x - along.z * shift), z: tidy(stair.at.z + along.x * shift) } }
}

/** Commits a changed copy of a stair, or says why not. */
function change(label: string, id: Id, patch: (stair: Stair) => Partial<Pick<Stair, 'dir' | 'width' | 'at'>>): void {
  const { doc, commit } = useHouse.getState()
  const current = doc.stairs[id]
  if (!current) return
  const next: Stair = { ...current, ...patch(current) }
  if (next.dir === current.dir && next.width === current.width && next.at.x === current.at.x && next.at.z === current.at.z) return
  if (stairProblem(doc, next)) {
    useUI.getState().toast(STAIR_REFUSED)
    return
  }
  commit(label, (draft) => void (draft.stairs[id] = next))
}

/** A quarter turn about the foot. */
export const rotateStair = (id: Id) =>
  change('Rotate stair', id, ({ dir }) => ({ dir: ((dir + 1) % 4) as Stair['dir'] }))

export const editStairWidth = (id: Id, width: number) => change('Edit stair', id, () => ({ width }))

/** The release of a side arrow: the stair wider or narrower on that side only. */
export const editStairSide = (id: Id, side: StairSide, width: number) =>
  change('Edit stair', id, (stair) => widenSide(stair, side, width))
