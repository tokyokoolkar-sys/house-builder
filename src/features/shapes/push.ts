// Push (SPEC v10 Q16): one arrow out of a wall face sets a prism's depth by a signed value, out of the face for a
// solid, into it for a cut. Pure, apart from the commit at the end.
import { SHAPE_SIZE_MIN } from '../../core/constants'
import { useHouse } from '../../core/store'
import type { FreeShape, HouseDoc, Id, ShapeMode } from '../../core/types'
import { wallThickness } from '../../core/wallFaces'
import type { ValueRule } from '../../scene/arrowMath'
import { formatMetres } from '../walls/label'
import { settleJoins } from './join/joins'
import { throughDepth } from './wallSnap'

/** the furthest a solid stands out of its face, metres; also how deep a cut on no wall can go */
export const PUSH_OUT_MAX = 2
/** a cut this close to going right through the wall goes right through */
export const THROUGH_SNAP = 0.03
/** depth steps: hundredths, and thousandths with Shift */
const PUSH_STEPS = { step: 0.01, fineStep: 0.001 } as const

export interface Pushed {
  mode: ShapeMode
  /** metres, out of the face for a solid, into it for a cut */
  /** right through the wall */
  through?: boolean
  depth: number
}

/**
 * What the arrow's value makes: out of the face a solid, into it a cut, nothing nearer the face than the smallest
 * size a shape can have. A cut into a wall stops at the wall's thickness, and from 3 cm short of going right through
 * it goes right through (a little past the far face, so the hole opens cleanly). `onWall` is false for a prism
 * that has been detached: there is no wall to go through.
 */
export function pushed(value: number, onWall: OnWall): Pushed | null {
  if (Math.abs(value) < SHAPE_SIZE_MIN) return null
  if (value > 0) return { mode: 'solid', depth: Math.min(value, PUSH_OUT_MAX) }
  const depth = -value
  if (onWall === false) return { mode: 'cut', depth: Math.min(depth, PUSH_OUT_MAX) }
  const full = throughDepth(onWall)
  // The slack keeps a snapped 0.14 from missing the snap on float noise.
  const through = depth >= full - THROUGH_SNAP - 1e-9
  return through ? { mode: 'cut', depth: full, through } : { mode: 'cut', depth: Math.min(depth, onWall) }
}

/** The thickness of the wall a prism is on (v12: each wall its own), or false on no wall. */
export type OnWall = number | false

/** What `pushed` takes for a shape: its wall's thickness while attached. */
export const onWallOf = (doc: HouseDoc, shape: FreeShape): OnWall => {
  const wall = shape.attach && doc.walls[shape.attach.wallId]
  return wall ? wallThickness(wall) : false
}

/** How far the arrow goes: 2 m out; in, right through the wall, or 2 m for a prism on no wall. */
export const pushRule = (onWall: OnWall): ValueRule => ({
  min: onWall !== false ? -throughDepth(onWall) : -PUSH_OUT_MAX,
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

/**
 * A selected prism pushed to the arrow's value (SPEC v10 Q16): its new depth, switching between solid and cut when
 * dragged back past the face. One "Push" commit, none when nothing would change or the value makes nothing.
 */
export function pushShape(id: Id, value: number): boolean {
  const house = useHouse.getState()
  const shape = Object.hasOwn(house.doc.shapes, id) ? house.doc.shapes[id] : undefined
  if (shape?.kind !== 'prism') return false
  const result = pushed(value, onWallOf(house.doc, shape))
  if (!result || (result.mode === shape.mode && result.depth === shape.size.z)) return false
  house.commit('Push', (draft) => {
    draft.shapes[id].mode = result.mode
    draft.shapes[id].size = { ...shape.size, z: result.depth }
    // v16 rule 17: a cut leaves its join, and a partner left alone lets go too, in the same step.
    settleJoins(draft)
  })
  return true
}
