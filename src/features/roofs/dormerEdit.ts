// Adding, changing, moving and deleting a roof's dormers (SPEC v17 rule 12): each one commit through commitRoof, refused
// with a toast when the dormer would not fit.
import { create } from 'zustand'
import { DORMER_FRONT_DEFAULT, DORMER_FRONT_MIN, DORMER_WIDTH_DEFAULT, DORMER_WIDTH_MIN, OPENING_PRESETS, ROOF_PITCH_MIN } from '../../core/constants'
import { DEFAULT_FINISH } from '../../core/finishes'
import { useHouse } from '../../core/store'
import type { Dormer, HouseDoc, Id, RoofShape, Vec2, WallFinish } from '../../core/types'
import { useUI } from '../../core/ui'
import { commitRoof } from './edit'
import { DORMER_MISFIT, faceOfDormer, fittedDormer, fittedDormers, roofFaces } from './dormers'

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

/** how far a size steps down while a dormer is shrunk to fit (m) */
const SHRINK_STEP = 0.1
/** a shed's slope stays at least this many degrees shallower than the face it runs back into */
const SHED_UNDER_FACE = 10
/**
 * The shallowest a shed is made to fit: 5°, held at ROOF_PITCH_MIN, the shallowest pitch a save keeps for a dormer
 * (one below it would be dropped on load).
 */
const SHED_PITCH_FLOOR = Math.max(5, ROOF_PITCH_MIN)

/** From `from` down to `to` in SHRINK_STEP steps, `to` last; to the centimetre. */
function downTo(from: number, to: number): number[] {
  const out: number[] = []
  for (let value = from; value > to + 1e-9; value = Math.round((value - SHRINK_STEP) * 100) / 100) out.push(value)
  return [...out, to]
}

/**
 * The dormer, or the largest smaller version of it that fits where it stands (v17 fix pass): its front height stepping
 * down to DORMER_FRONT_MIN, then (with `widths`) its width down to DORMER_WIDTH_MIN; a shed's pitch at most its face's
 * less SHED_UNDER_FACE, and at least SHED_PITCH_FLOOR. Null when none fits.
 */
export function fitDormer(roof: RoofShape, dormer: Dormer, { widths = true }: { widths?: boolean } = {}): Dormer | null {
  const face = faceOfDormer(roofFaces(roof), dormer)
  if (!face) return null
  const facePitch = (Math.atan(Math.hypot(face.g.x, face.g.z)) * 180) / Math.PI
  const pitched = (d: Dormer): Dormer =>
    d.style === 'shed' ? { ...d, pitchDeg: Math.max(SHED_PITCH_FLOOR, Math.round(Math.min(d.pitchDeg, facePitch - SHED_UNDER_FACE) * 10) / 10) } : d
  const fronts = downTo(Math.max(dormer.frontHeight, DORMER_FRONT_MIN), DORMER_FRONT_MIN).map((frontHeight) => ({ ...dormer, frontHeight }))
  const narrower = widths ? downTo(Math.max(dormer.width, DORMER_WIDTH_MIN), DORMER_WIDTH_MIN).slice(1).map((width) => ({ ...dormer, frontHeight: DORMER_FRONT_MIN, width })) : []
  for (const candidate of [...fronts, ...narrower].map(pitched)) if (withDormer(roof, candidate)) return candidate
  return null
}

/**
 * The armed roof's click at a plan point: a new dormer there, shrunk to fit if the default does not (fitDormer), and the
 * placing ends; when none fits it says so and stays armed.
 */
export function placeDormerAt(roofId: Id, at: Vec2): boolean {
  const { doc } = useHouse.getState()
  const roof = doc.roofs[roofId]
  if (!roof) return false
  const fitted = fitDormer(roof, newDormer(doc, roof, at))
  if (!fitted) {
    useUI.getState().toast(DORMER_MISFIT)
    return false
  }
  const placed = commitDormer('Add dormer', roof, fitted)
  if (placed) armDormer(null)
  return placed
}

/**
 * The dormer in another style, as one commit. Made a shed, its pitch comes down below its face's (and its front, if
 * that is not enough) so that it meets the roof (fitDormer, its width kept); else it says so.
 */
export function restyleDormer(roof: RoofShape, dormer: Dormer, style: Dormer['style']): boolean {
  const next = { ...dormer, style }
  if (style !== 'shed') return commitDormer('Change dormer style', roof, next)
  const fitted = fitDormer(roof, next, { widths: false })
  if (!fitted) {
    useUI.getState().toast(DORMER_MISFIT)
    return false
  }
  return commitDormer('Change dormer style', roof, fitted)
}

/** The roof without one dormer, as one commit. */
export function deleteDormer(roof: RoofShape, id: Id): void {
  const kept = (roof.dormers ?? []).filter((d) => d.id !== id)
  const rest = { ...roof }
  delete rest.dormers
  commitRoof('Delete dormer', roof, kept.length ? { ...rest, dormers: kept } : rest)
}
