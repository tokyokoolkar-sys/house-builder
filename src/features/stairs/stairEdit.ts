// The one-commit changes to stairs that a click or a card makes. Each is checked against the doc as it is now.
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

/** Commits a changed copy of a stair, or says why not. */
function change(label: string, id: Id, patch: (stair: Stair) => Partial<Pick<Stair, 'dir' | 'width'>>): void {
  const { doc, commit } = useHouse.getState()
  const current = doc.stairs[id]
  if (!current) return
  const next: Stair = { ...current, ...patch(current) }
  if (next.dir === current.dir && next.width === current.width) return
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
