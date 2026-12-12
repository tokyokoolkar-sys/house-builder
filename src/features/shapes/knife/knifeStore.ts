// The knife (SPEC v10 Q15, Q16): the outline being drawn on one wall face, and what clicks and keys do to it. Not
// stored and not in history; leaving the tool, the knife or the level drops it (ShapeTool).
import type { Ray } from 'three'
import { create } from 'zustand'
import { shapeStep } from '../../../core/snap'
import { lockedIn } from '../../../core/lockFlags'
import { useHouse } from '../../../core/store'
import type { Id, Vec2 } from '../../../core/types'
import { useUI } from '../../../core/ui'
import { arcOf } from '../../walls/arc'
import type { WallHit } from '../../walls/wallMath'
import { pushed } from '../push'
import { faceHit, faceOf, snapOnFace, type FaceRef } from './face'
import { canAdd, canClose, knifePrism, samePoint } from './outline'

export const CURVED = 'Knife works on straight walls for now'

export interface KnifeOutline {
  face: FaceRef
  /** (along, up) on the face, in the order clicked; never empty */
  points: Vec2[]
  /** closed: the push arrow stands at its centre, and it takes no more points */
  closed: boolean
}

/** The snapped point under the pointer, on the face it would go on. */
export interface KnifeCursor {
  face: FaceRef
  at: Vec2
}

interface KnifeState {
  outline: KnifeOutline | null
  cursor: KnifeCursor | null
  /** the push arrow's value while it is held, for the preview; null otherwise */
  push: number | null
}

export const useKnife = create<KnifeState>()(() => ({ outline: null, cursor: null, push: null }))

export const resetKnife = () => useKnife.setState({ outline: null, cursor: null, push: null })

/** What the pointer is over: a wall of the active level (`y` from its floor) or nothing, and the ray it came down. */
export interface KnifeSample {
  hit: WallHit | null
  ray: Ray
}

/**
 * The point a pointer names: once an outline has its first point, wherever the ray meets that face's plane (on the
 * face or off it); before, the spot on the face of the straight wall it is over. Snapped to the point grid.
 */
export function knifePoint({ hit, ray }: KnifeSample, step = shapeStep()): KnifeCursor | null {
  const { doc } = useHouse.getState()
  const outline = useKnife.getState().outline
  if (outline) {
    const face = faceOf(doc, outline.face)
    const on = face && faceHit(face, ray)
    return on ? { face: outline.face, at: snapOnFace(on, step) } : null
  }
  if (!hit) return null
  const ref: FaceRef = { wallId: hit.wallId, side: hit.side }
  return faceOf(doc, ref) ? { face: ref, at: snapOnFace({ x: hit.along, z: hit.y }, step) } : null
}

/** What a click at the cursor would do: add a point, close the outline, nothing at all (a repeat), or be refused. */
export type KnifeStep = 'add' | 'close' | 'same' | 'refused'

export function knifeStep(cursor: KnifeCursor): KnifeStep {
  const outline = useKnife.getState().outline
  const points = outline?.points ?? []
  const face = faceOf(useHouse.getState().doc, cursor.face)
  if (!face || outline?.closed) return 'refused'
  if (points.length > 0 && samePoint(cursor.at, points[points.length - 1])) return 'same'
  if (points.length > 0 && samePoint(cursor.at, points[0])) return canClose(points) ? 'close' : 'refused'
  return canAdd(face, points, cursor.at) ? 'add' : 'refused'
}

/** Whether the knife leaves this wall alone: a locked wall takes no cut (SPEC v14 rule 14). */
const lockedWall = (wallId: Id | undefined): boolean => wallId !== undefined && lockedIn(useHouse.getState().doc, { kind: 'wall', id: wallId })

export function knifeHover(sample: KnifeSample): void {
  if (useKnife.getState().outline?.closed) return
  const cursor = lockedWall(sample.hit?.wallId) ? null : knifePoint(sample)
  const was = useKnife.getState().cursor
  const same = cursor && was && samePoint(cursor.at, was.at) && cursor.face.wallId === was.face.wallId && cursor.face.side === was.face.side
  if (!same && (cursor || was)) useKnife.setState({ cursor })
}

function close(): void {
  const outline = useKnife.getState().outline
  if (outline) useKnife.setState({ outline: { ...outline, closed: true }, cursor: null })
}

/** A click: a point added, the outline closed on its first point, or nothing for a refused spot. */
export function knifeClick(sample: KnifeSample): void {
  const { outline } = useKnife.getState()
  if (outline?.closed) return
  // A click on a locked wall does nothing, and says so (SPEC v14 rule 14).
  if (lockedWall(outline?.face.wallId ?? sample.hit?.wallId)) return useUI.getState().toast('Locked')
  const wall = !outline && sample.hit ? useHouse.getState().doc.walls[sample.hit.wallId] : undefined
  if (wall && arcOf(wall)) return useUI.getState().toast(CURVED)
  const cursor = knifePoint(sample)
  if (!cursor) return
  const step = knifeStep(cursor)
  if (step === 'close') return close()
  if (step !== 'add') return
  useKnife.setState({ outline: { face: cursor.face, points: [...(outline?.points ?? []), cursor.at], closed: false }, cursor })
}

/** Enter: closes an open outline that may close. True when there is an outline, so the key was the knife's. */
export function knifeEnter(): boolean {
  const { outline } = useKnife.getState()
  if (!outline) return false
  if (!outline.closed && canClose(outline.points)) close()
  return true
}

/** Backspace (and a right click): the last point taken back, reopening a closed outline. True when there was one. */
export function knifeBackspace(): boolean {
  const { outline } = useKnife.getState()
  if (!outline) return false
  const points = outline.points.slice(0, -1)
  useKnife.setState({ outline: points.length > 0 ? { ...outline, points, closed: false } : null, push: null })
  return true
}

/**
 * Escape: the outline dropped. True when there was one; with none, Escape leaves the tool (ShapeTool). While the
 * push arrow is held, Escape is the arrow's, which gives up its drag, and the outline stays.
 */
export function knifeEscape(): boolean {
  const { outline, push } = useKnife.getState()
  if (!outline) return false
  // Relies on running before the arrow's handler (ShapeTool subscribes first), while `push` is still set.
  if (push !== null) return true
  resetKnife()
  return true
}

/**
 * The push arrow let go (SPEC v10 Q16): a value that makes a prism creates it, attached, in one "Knife" commit, and
 * selects it. Let go near the face it places nothing and drops the outline; a drag given up (Escape, a lost
 * pointer, the house changed) keeps the outline for another push.
 */
export function knifePush(value: number | null, released: boolean): void {
  const { outline } = useKnife.getState()
  useKnife.setState({ push: null })
  if (!outline?.closed) return
  if (value === null && !released) return
  const { doc, commit } = useHouse.getState()
  const face = faceOf(doc, outline.face)
  const result = value === null || !face ? null : pushed(value, face.thickness)
  resetKnife()
  if (!result || !face) return
  const id = crypto.randomUUID()
  const prism = knifePrism(doc, face, outline.points, result, id)
  commit('Knife', (draft) => {
    draft.shapes[id] = prism
  })
  useUI.getState().setSelection({ kind: 'shape', id })
}
