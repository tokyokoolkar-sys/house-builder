// Push (SPEC v10 Q16): one arrow out of a face (a wall's, v50: a floor's or a roof's) sets a prism's depth by a signed
// value, out of the face for a solid, into it for a cut. Pure, apart from the commit at the end.
import { SHAPE_SIZE_MIN } from '../../core/constants'
import { useHouse } from '../../core/store'
import type { FreeShape, HouseDoc, Id, ShapeMode, ShapeThrough } from '../../core/types'
import { wallThickness } from '../../core/wallFaces'
import type { ValueRule } from '../../scene/arrowMath'
import { formatMetres } from '../walls/label'
import { isFlat } from './flat'
import { settleJoins } from './join/joins'
import { surfaceUnder } from './knife/seat'
import { throughDepth } from './wallSnap'

/** the furthest a solid stands out of its face, metres; also how deep a cut on no face can go */
export const PUSH_OUT_MAX = 2
/** a cut this close to going right through goes right through */
export const THROUGH_SNAP = 0.03
/** depth steps: hundredths, and thousandths with Shift */
const PUSH_STEPS = { step: 0.01, fineStep: 0.001 } as const

export interface Pushed {
  mode: ShapeMode
  /** right through what the face is on */
  through?: ShapeThrough
  /** metres, out of the face for a solid, into it for a cut */
  depth: number
}

/**
 * What there is to cut into behind a face, metres: the wall's thickness (v12: each wall its own), v50: from a floor's top
 * to its slab's underside or the ground, a flat roof's slab. `false` for a prism on no face, with nothing to go through;
 * 'none' where no cut goes in at all (a sunken floor: there is only the ground under it, SPEC v50 rule 8).
 */
export type CutInto = number | false | 'none'

/** what a cut into a sunken floor is told */
export const NOTHING_UNDER = 'Only the ground is under a sunken floor'

/** How deep a cut right through is: a little past the far side, and never less than a shape's smallest size (a floor's sheet is thinner). */
export const fullDepth = (into: number): number => Math.max(SHAPE_SIZE_MIN, throughDepth(into))

/**
 * What the arrow's value makes: out of the face a solid, into it a cut, nothing nearer the face than the smallest
 * size a shape can have. A cut stops at what is behind the face, and from 3 cm short of going right through it goes
 * right through (a little past the far side, so the hole opens cleanly).
 */
export function pushed(value: number, into: CutInto): Pushed | null {
  if (value > 0) return value < SHAPE_SIZE_MIN ? null : { mode: 'solid', depth: Math.min(value, PUSH_OUT_MAX) }
  const depth = -value
  if (depth === 0 || into === 'none') return null
  if (into === false) return depth < SHAPE_SIZE_MIN ? null : { mode: 'cut', depth: Math.min(depth, PUSH_OUT_MAX) }
  const full = fullDepth(into)
  // The slack keeps a snapped 0.14 from missing the snap on float noise.
  if (depth >= full - THROUGH_SNAP - 1e-9) return { mode: 'cut', depth: full, through: 'slab' }
  return depth < SHAPE_SIZE_MIN ? null : { mode: 'cut', depth: Math.min(depth, into) }
}

/** What `pushed` takes for a shape: what is behind the face it is on, as the house has it. */
export function cutIntoOf(doc: HouseDoc, shape: FreeShape): CutInto {
  const wall = shape.attach && doc.walls[shape.attach.wallId]
  if (wall) return wallThickness(wall)
  return isFlat(shape) ? (surfaceUnder(doc, shape)?.into ?? false) : false
}

/** How far the arrow goes: 2 m out; in, right through what is behind the face, or 2 m for a prism on none. */
export const pushRule = (into: CutInto): ValueRule => ({
  min: into === 'none' ? 0 : into === false ? -PUSH_OUT_MAX : -fullDepth(into),
  max: PUSH_OUT_MAX,
  ...PUSH_STEPS,
})

/** The value a prism stands at: its depth, out of the face for a solid and into it for a cut. */
export const pushValue = (shape: FreeShape): number => (shape.mode === 'solid' ? shape.size.z : -shape.size.z)

/** The label by the arrow while it is held. */
export function pushLabel(result: Pushed | null): string {
  if (!result) return 'Nothing'
  if (result.mode === 'solid') return `Out ${formatMetres(result.depth)}`
  return result.through ? 'Through' : `In ${formatMetres(result.depth)}`
}

/** The prism as a push makes it. One that belongs to a floor or a roof remembers that it goes right through. */
export function withPush(shape: FreeShape, { mode, depth, through }: Pushed): FreeShape {
  const next: FreeShape = { ...shape, mode, size: { ...shape.size, z: depth } }
  if (through && shape.host) next.through = through
  else delete next.through
  return next
}

/**
 * A selected prism pushed to the arrow's value (SPEC v10 Q16): its new depth, switching between solid and cut when
 * dragged back past the face. One "Push" commit, none when nothing would change or the value makes nothing.
 */
export function pushShape(id: Id, value: number): boolean {
  const house = useHouse.getState()
  const shape = Object.hasOwn(house.doc.shapes, id) ? house.doc.shapes[id] : undefined
  if (shape?.kind !== 'prism') return false
  const result = pushed(value, cutIntoOf(house.doc, shape))
  if (!result || (result.mode === shape.mode && result.depth === shape.size.z)) return false
  house.commit('Push', (draft) => {
    draft.shapes[id] = withPush(shape, result)
    // v16 rule 17: a cut leaves its join, and a partner left alone lets go too, in the same step.
    settleJoins(draft)
  })
  return true
}
