// Adding, changing, moving and deleting a roof's dormers (SPEC v17 rule 12): each one commit through commitRoof, refused
// with a toast when the dormer would not fit.
import { create } from 'zustand'
import { DORMER_FRONT_DEFAULT, DORMER_FRONT_MIN, DORMER_WIDTH_DEFAULT, DORMER_WIDTH_MIN, OPENING_PRESETS, DORMER_PITCH_MIN } from '../../core/constants'
import { DEFAULT_FINISH } from '../../core/finishes'
import { useHouse } from '../../core/store'
import type { Dormer, HouseDoc, Id, RoofShape, Vec2, WallFinish } from '../../core/types'
import { useUI } from '../../core/ui'
import { commitRoof } from './edit'
import { DORMER_MISFIT, faceOfDormer, fittedDormer, fittedDormers, roofFaces } from './dormers'
import type { EdgeFace } from './edgeSupports'
import { takeDormer } from './heldDormer'
import { pitchedEdgeFaces } from './pitchedFaces'

/** The roof whose next click places a dormer ("Add dormer" armed), or none; `at`: where the pointer is on it. Not saved, not in history. */
export const useDormerPlacing = create<{ roofId: Id | null; at: Vec2 | null }>()(() => ({ roofId: null, at: null }))

export const armDormer = (roofId: Id | null): void => useDormerPlacing.setState({ roofId, at: null })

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

/**
 * The roof with `dormer` put in place of the one of its id (or added), when it fits among the others; else null.
 * `faces`: the walls' faces the roof is built on (pitchedEdgeFaces); left out, plain walls.
 */
export function withDormer(roof: RoofShape, dormer: Dormer, faces?: readonly EdgeFace[]): RoofShape | null {
  const others = fittedDormers({ ...roof, dormers: (roof.dormers ?? []).filter((d) => d.id !== dormer.id) }, undefined, faces).map(({ shape }) => shape.footprint)
  if (!fittedDormer(roofFaces(roof, undefined, faces), dormer, others)) return null
  const list = roof.dormers ?? []
  const dormers = list.some((d) => d.id === dormer.id) ? list.map((d) => (d.id === dormer.id ? dormer : d)) : [...list, dormer]
  return { ...roof, dormers }
}

/** The faces of the walls a stored roof stands on, as the house is now (SPEC R2 rule P2). */
export const facesNow = (roof: RoofShape): EdgeFace[] => pitchedEdgeFaces(useHouse.getState().doc, roof)

/** Commits the roof with the dormer changed or added, or says why not. True when it went in. */
export function commitDormer(label: string, roof: RoofShape, dormer: Dormer): boolean {
  const next = withDormer(roof, dormer, facesNow(roof))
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
/** The shallowest a shed is made to fit: DORMER_PITCH_MIN (5°), the shallowest dormer pitch a save keeps. */
const SHED_PITCH_FLOOR = DORMER_PITCH_MIN
/** how far a shed's pitch steps down while it is made to fit (degrees) */
const SHED_PITCH_STEP = 1

/** From `from` down to `to` in SHRINK_STEP steps, `to` last; to the centimetre. */
function downTo(from: number, to: number): number[] {
  const out: number[] = []
  for (let value = from; value > to + 1e-9; value = Math.round((value - SHRINK_STEP) * 100) / 100) out.push(value)
  return [...out, to]
}

/** From `from` down to `to` in SHED_PITCH_STEP steps, `to` last; to the tenth of a degree. */
function pitchesDownTo(from: number, to: number): number[] {
  const out: number[] = []
  for (let pitch = from; pitch > to + 1e-9; pitch = Math.round((pitch - SHED_PITCH_STEP) * 10) / 10) out.push(pitch)
  return [...out, to]
}

/**
 * The dormer, or the largest smaller version of it that fits where it stands (v17 fix pass): its front height stepping
 * down to DORMER_FRONT_MIN, then (with `widths`) its width down to DORMER_WIDTH_MIN; a shed's pitch at most its face's
 * less SHED_UNDER_FACE, and at least SHED_PITCH_FLOOR. A shed tries each lower pitch, a degree at a time, before its
 * size gives way (SPEC v19 rule 3): a flatter roof keeps the window it was given. Null when none fits. `faces`: the
 * walls' faces the roof is built on (pitchedEdgeFaces); left out, plain walls.
 */
export function fitDormer(roof: RoofShape, dormer: Dormer, { widths = true, faces }: { widths?: boolean; faces?: readonly EdgeFace[] } = {}): Dormer | null {
  const face = faceOfDormer(roofFaces(roof, undefined, faces), dormer)
  if (!face) return null
  const facePitch = (Math.atan(Math.hypot(face.g.x, face.g.z)) * 180) / Math.PI
  const pitches = (d: Dormer): Dormer[] =>
    d.style === 'shed'
      ? pitchesDownTo(Math.max(SHED_PITCH_FLOOR, Math.round(Math.min(d.pitchDeg, facePitch - SHED_UNDER_FACE) * 10) / 10), SHED_PITCH_FLOOR).map((pitchDeg) => ({ ...d, pitchDeg }))
      : [d]
  const fronts = downTo(Math.max(dormer.frontHeight, DORMER_FRONT_MIN), DORMER_FRONT_MIN).map((frontHeight) => ({ ...dormer, frontHeight }))
  const narrower = widths ? downTo(Math.max(dormer.width, DORMER_WIDTH_MIN), DORMER_WIDTH_MIN).slice(1).map((width) => ({ ...dormer, frontHeight: DORMER_FRONT_MIN, width })) : []
  for (const size of [...fronts, ...narrower]) for (const candidate of pitches(size)) if (withDormer(roof, candidate, faces)) return candidate
  return null
}

/** The dormer a click at a plan point would place: the default, shrunk to fit if it has to (fitDormer); `fits` is false where none does. */
export function dormerAt(doc: HouseDoc, roof: RoofShape, at: Vec2, id?: Id): { dormer: Dormer; fits: boolean } {
  const wanted = newDormer(doc, roof, at, id)
  const fitted = fitDormer(roof, wanted, { faces: pitchedEdgeFaces(doc, roof) })
  return { dormer: fitted ?? wanted, fits: fitted !== null }
}

/**
 * The armed roof's click at a plan point: a new dormer there, shrunk to fit if the default does not (fitDormer), and the
 * placing ends; when none fits it says so and stays armed.
 */
export function placeDormerAt(roofId: Id, at: Vec2): boolean {
  const { doc } = useHouse.getState()
  const roof = doc.roofs[roofId]
  if (!roof) return false
  const { dormer, fits } = dormerAt(doc, roof, at)
  if (!fits) {
    useUI.getState().toast(DORMER_MISFIT)
    return false
  }
  const placed = commitDormer('Add dormer', roof, dormer)
  if (placed) {
    armDormer(null)
    // v57: what was just placed is in the bar, as every part is.
    takeDormer(roofId, dormer.id)
  }
  return placed
}

/**
 * The dormer in another style, or null where that does not fit. Made a shed, its pitch comes down below its face's (and its
 * front, if that is not enough) so that it meets the roof (fitDormer, its width kept).
 */
export function restyledDormer(roof: RoofShape, dormer: Dormer, style: Dormer['style']): Dormer | null {
  const next = { ...dormer, style }
  const faces = facesNow(roof)
  if (style === 'shed') return fitDormer(roof, next, { widths: false, faces })
  return withDormer(roof, next, faces) ? next : null
}

/** That as one commit; else it says why not. */
export function restyleDormer(roof: RoofShape, dormer: Dormer, style: Dormer['style']): boolean {
  const next = restyledDormer(roof, dormer, style)
  if (next) return commitDormer('Change dormer style', roof, next)
  useUI.getState().toast(DORMER_MISFIT)
  return false
}

/** The roof without one dormer, as one commit. */
export function deleteDormer(roof: RoofShape, id: Id): void {
  const kept = (roof.dormers ?? []).filter((d) => d.id !== id)
  const rest = { ...roof }
  delete rest.dormers
  commitRoof('Delete dormer', roof, kept.length ? { ...rest, dormers: kept } : rest)
}
