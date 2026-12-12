// Adding, changing, moving and deleting a roof's dormers (SPEC v17 rule 12): each one commit through commitRoof, refused
// with a toast when the dormer would not fit.
import { create } from 'zustand'
import { DORMER_FRONT_DEFAULT, DORMER_WIDTH_DEFAULT, OPENING_PRESETS } from '../../core/constants'
import { DEFAULT_FINISH } from '../../core/finishes'
import { useHouse } from '../../core/store'
import type { Dormer, HouseDoc, Id, RoofShape, Vec2, WallFinish } from '../../core/types'
import { useUI } from '../../core/ui'
import { commitRoof } from './edit'
import { DORMER_MISFIT, fittedDormer, fittedDormers, roofFaces } from './dormers'

/** The roof whose next click places a dormer ("Add dormer" armed), or none. Not saved, not in history. */
export const useDormerPlacing = create<{ roofId: Id | null }>()(() => ({ roofId: null }))

export const armDormer = (roofId: Id | null): void => useDormerPlacing.setState({ roofId })

// Another selection, or none, disarms it.
useUI.subscribe((state, before) => {
  if (state.selection?.kind !== before.selection?.kind || state.selection?.id !== before.selection?.id) armDormer(null)
})

/** The finish most of the walls of the roof's level wear, on either face; plaster when it has none. */
function houseWallFinish(doc: HouseDoc, levelId: Id): WallFinish {
  const counts = new Map<string, { finish: WallFinish; count: number }>()
  for (const wall of Object.values(doc.walls)) {
    if (wall.levelId !== levelId) continue
    for (const finish of [wall.finish.left, wall.finish.right]) {
      const key = JSON.stringify(finish)
      const known = counts.get(key) ?? { finish, count: 0 }
      counts.set(key, { finish, count: known.count + 1 })
    }
  }
  const best = [...counts.values()].sort((a, b) => b.count - a.count)[0]
  return best ? structuredClone(best.finish) : DEFAULT_FINISH.wall()
}

/** A new dormer with its front's middle at `at`: the default sizes, a gable at 35°, the default window, the house's walls and the roof's finish. */
export function newDormer(doc: HouseDoc, roof: RoofShape, at: Vec2, id: Id = crypto.randomUUID()): Dormer {
  const window = OPENING_PRESETS.windowSmall
  return {
    id,
    at: { x: at.x, z: at.z },
    width: DORMER_WIDTH_DEFAULT,
    frontHeight: DORMER_FRONT_DEFAULT,
    style: 'gable',
    pitchDeg: 35,
    windowStyle: window.style,
    panes: { ...window.panes },
    finish: houseWallFinish(doc, roof.levelId),
    roofFinish: structuredClone(roof.slopes),
  }
}

/** The roof with `dormer` put in place of the one of its id (or added), when it fits among the others; else null. */
export function withDormer(roof: RoofShape, dormer: Dormer): RoofShape | null {
  const others = fittedDormers({ ...roof, dormers: (roof.dormers ?? []).filter((d) => d.id !== dormer.id) }).map(({ shape }) => shape.footprint)
  if (!fittedDormer(roofFaces(roof), dormer, others)) return null
  const list = roof.dormers ?? []
  const dormers = list.some((d) => d.id === dormer.id) ? list.map((d) => (d.id === dormer.id ? dormer : d)) : [...list, dormer]
  return { ...roof, dormers }
}

/** Commits the roof with the dormer changed or added, or says why not. True when it went in. */
export function commitDormer(label: string, roof: RoofShape, dormer: Dormer): boolean {
  const next = withDormer(roof, dormer)
  if (!next) {
    useUI.getState().toast(DORMER_MISFIT)
    return false
  }
  commitRoof(label, roof, next)
  return true
}

/** The armed roof's click at a plan point: a new dormer there, and the placing ends; a misfit leaves it armed. */
export function placeDormerAt(roofId: Id, at: Vec2): boolean {
  const { doc } = useHouse.getState()
  const roof = doc.roofs[roofId]
  if (!roof) return false
  const placed = commitDormer('Add dormer', roof, newDormer(doc, roof, at))
  if (placed) armDormer(null)
  return placed
}

/** The roof without one dormer, as one commit. */
export function deleteDormer(roof: RoofShape, id: Id): void {
  const kept = (roof.dormers ?? []).filter((d) => d.id !== id)
  const rest = { ...roof }
  delete rest.dormers
  commitRoof('Delete dormer', roof, kept.length ? { ...rest, dormers: kept } : rest)
}
