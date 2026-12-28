// The knife (SPEC v10 Q15, Q16; v50 rules 6-9): the outline being drawn on one face, and what clicks and keys do to it.
// Not stored and not in history; leaving the tool, the knife or the level drops it (ShapeTool).
import type { Ray } from 'three'
import { create } from 'zustand'
import { shapeStep } from '../../../core/snap'
import { currentLevel, levelBase } from '../../../core/levels'
import { lockedIn } from '../../../core/lockFlags'
import { snapsOff } from '../../../core/noSnap'
import { useHouse } from '../../../core/store'
import type { HouseDoc, Selection, Vec2 } from '../../../core/types'
import { useUI } from '../../../core/ui'
import { faceScale } from '../bend'
import type { WallHit } from '../../walls/wallMath'
import { cutIntoOf, MEETS_NEXT, pushed, type CutInto } from '../push'
import { useShapeTool } from '../shapeToolStore'
import { faceHit, faceOf, faceWorld, flatHit, onWall, sameFace, snapOnFace, type Face, type FaceRef } from './face'
import { canAdd, canClose, drawnFrom, knifePrism, samePoint } from './outline'
import { outlineWithin } from './inside'
import { hasRoom } from './seat'

/** what a click on the inside of a very tight curve is told */
export const TOO_TIGHT = 'That curve is too tight to draw on'

export interface KnifeOutline {
  face: FaceRef
  /** (along, up) on the face, in the order clicked; never empty */
  points: Vec2[]
  /** closed: the push arrow stands at its centre, and it takes no more points */
  closed: boolean
  /** v50: a closed rectangle's or circle's first click, which taking a step back returns to */
  first?: Vec2
}

/** The snapped point under the pointer, on the face it would go on. */
export interface KnifeCursor {
  face: FaceRef
  at: Vec2
  /** the step it was put on, which a rectangle's sides on a cone are whole ones of */
  step?: number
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
  /** v56: how near an outline's first point a click closes it, metres (useClosingReach) */
  reachAt?: (first: { x: number; z: number }, y: number) => number
}

/**
 * The face under the pointer before an outline has begun: the wall it is over, or a floor or flat roof of the active
 * level that the ray meets first (SPEC v50 rule 6).
 */
function faceUnder({ hit, ray }: KnifeSample): FaceRef | null {
  const { doc } = useHouse.getState()
  const level = currentLevel()
  // Roofs are met only while they are drawn: not in the plan, nor with the walls cut away (RoofsLayer).
  const { cameraMode, cutaway } = useUI.getState()
  const flat = flatHit(doc, level.id, ray, cameraMode !== 'plan' && cutaway === 'up')
  if (!hit) return flat?.ref ?? null
  const { origin, direction } = ray
  const wallAt = (hit.point.x - origin.x) * direction.x + (levelBase(doc, level.id) + hit.y - origin.y) * direction.y + (hit.point.z - origin.z) * direction.z
  return flat && flat.distance < wallAt ? flat.ref : { wallId: hit.wallId, side: hit.side }
}

/** v56 (SPEC v56 rule 14): the first point of an outline that may close, with Alt held and the pointer within reach of it. */
function closingPoint(face: Face, at: Vec2, reachAt: KnifeSample['reachAt']): Vec2 | null {
  const points = useKnife.getState().outline?.points ?? []
  if (!snapsOff() || !reachAt || useShapeTool.getState().draw !== 'points' || !canClose(points, face)) return null
  const [first] = points
  const [x, y, z] = faceWorld(face, first)
  return Math.hypot(at.x - first.x, at.z - first.z) <= reachAt({ x, z }, y) ? first : null
}

/**
 * The point a pointer names: once an outline has its first point, wherever the ray meets that face's plane (on the
 * face or off it); before, the spot on the face it is over. Snapped to the point grid.
 */
export function knifePoint(sample: KnifeSample, step = shapeStep()): KnifeCursor | null {
  const begun = useKnife.getState().outline?.face
  const ref = begun ?? faceUnder(sample)
  const face = ref && faceOf(useHouse.getState().doc, ref)
  // The wall says where on it the pointer is, its top and ends included, which its face's plane would miss.
  const { doc } = useHouse.getState()
  const on = face && (!begun && sample.hit && onWall(ref) ? { x: sample.hit.along * faceScale(doc.walls[ref.wallId], ref.side), z: sample.hit.y } : faceHit(face, sample.ray))
  // On a cone a rectangle's sides are whole steps instead, square to the line up to its tip: a corner put on the grid first would be put twice.
  const free = begun && face?.cone && useShapeTool.getState().draw === 'rectangle'
  return on ? { face: ref, at: closingPoint(face, on, sample.reachAt) ?? (free ? on : snapOnFace(on, step)), step } : null
}

/** What a click at the cursor would do: add a point, close the outline, nothing at all (a repeat), or be refused. */
export type KnifeStep = 'add' | 'close' | 'same' | 'refused'

/** The rectangle or circle a second click at the cursor would make (SPEC v50 rule 6); null while there is none. */
export function knifeDrawn({ at, step = shapeStep() }: KnifeCursor): Vec2[] | null {
  const { outline } = useKnife.getState()
  const mode = useShapeTool.getState().draw
  return outline && !outline.closed && mode !== 'points' ? drawnFrom(mode, outline.points[0], at, step, outlineFace(outline) ?? undefined) : null
}

export function knifeStep(cursor: KnifeCursor): KnifeStep {
  const outline = useKnife.getState().outline
  const points = outline?.points ?? []
  const face = faceOf(useHouse.getState().doc, cursor.face)
  if (!face || outline?.closed) return 'refused'
  if (points.length > 0 && samePoint(cursor.at, points[points.length - 1])) return 'same'
  if (points.length > 0 && useShapeTool.getState().draw !== 'points') {
    const drawn = knifeDrawn(cursor)
    return drawn && outlineWithin(face.rim, drawn) ? 'close' : 'refused'
  }
  if (points.length > 0 && samePoint(cursor.at, points[0])) return canClose(points, face) ? 'close' : 'refused'
  return canAdd(face, points, cursor.at) ? 'add' : 'refused'
}

/** Whether the knife leaves this face alone: a locked wall, floor or roof takes no cut (SPEC v14 rule 14). */
function lockedFace(ref: FaceRef | null | undefined): boolean {
  if (!ref || (!onWall(ref) && ref.on === 'room')) return false
  const on = (onWall(ref) ? { kind: 'wall', id: ref.wallId } : { kind: ref.on, id: ref.id }) as Selection
  return lockedIn(useHouse.getState().doc, on)
}

export function knifeHover(sample: KnifeSample): void {
  const { outline, cursor: was } = useKnife.getState()
  if (outline?.closed) return
  const found = knifePoint(sample)
  const cursor = lockedFace(found?.face) ? null : found
  const same = cursor && was && cursor.step === was.step && samePoint(cursor.at, was.at) && sameFace(cursor.face, was.face)
  if (!same && (cursor || was)) useKnife.setState({ cursor })
}

function close(points?: Vec2[]): void {
  const outline = useKnife.getState().outline
  if (outline) useKnife.setState({ outline: { ...outline, ...(points && { points, first: outline.points[0] }), closed: true }, cursor: null })
}

/** A click: a point added, the outline closed (on its first point, or by a rectangle's or circle's second click), or nothing for a refused spot. */
export function knifeClick(sample: KnifeSample): void {
  const { outline } = useKnife.getState()
  if (outline?.closed) return
  const ref = outline?.face ?? faceUnder(sample)
  if (!ref) return
  // A click on a locked wall, floor or roof does nothing, and says so (SPEC v14 rule 14).
  if (lockedFace(ref)) return useUI.getState().toast('Locked')
  if (onWall(ref) && !faceOf(useHouse.getState().doc, ref)) return useUI.getState().toast(TOO_TIGHT)
  const cursor = knifePoint(sample)
  if (!cursor) return
  const step = knifeStep(cursor)
  if (step === 'close') return close(knifeDrawn(cursor) ?? undefined)
  if (step !== 'add') return
  useKnife.setState({ outline: { face: cursor.face, points: [...(outline?.points ?? []), cursor.at], closed: false }, cursor })
}

/** The face the outline is on, as the house has it. */
const outlineFace = (outline: KnifeOutline): Face | null => faceOf(useHouse.getState().doc, outline.face)

/** Enter: closes an open outline that may close. True when there is an outline, so the key was the knife's. */
export function knifeEnter(): boolean {
  const { outline } = useKnife.getState()
  if (!outline) return false
  if (!outline.closed && canClose(outline.points, outlineFace(outline) ?? undefined)) close()
  return true
}

/** Backspace (and a right click): the last point taken back, reopening a closed outline. True when there was one. */
export function knifeBackspace(): boolean {
  const { outline } = useKnife.getState()
  if (!outline) return false
  // A rectangle or a circle goes back to its first click whole: its corners were never clicked.
  const points = outline.first ? [outline.first] : outline.points.slice(0, -1)
  useKnife.setState({ outline: points.length > 0 ? { face: outline.face, points, closed: false } : null, push: null })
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

/** What a cut from this outline goes into: on a slope that depends on where on it the outline is (its second stop, push.ts). */
export function outlineInto(doc: HouseDoc, face: Face, points: readonly Vec2[]): CutInto {
  return face.up.y > 0 && face.up.y < 1 ? cutIntoOf(doc, knifePrism(doc, face, points, { mode: 'cut', depth: 1 }, 'knife-into')) : face.into
}

/**
 * The push arrow let go (SPEC v10 Q16): a value that makes a prism creates it, on its wall, floor or roof, in one "Knife" commit, and
 * selects it. Let go near the face it places nothing and drops the outline; a drag given up (Escape, a lost
 * pointer, the house changed), v50: or a cut that would come out under the next slope, keeps the outline for another push.
 */
export function knifePush(value: number | null, released: boolean): void {
  const { outline } = useKnife.getState()
  useKnife.setState({ push: null })
  if (!outline?.closed) return
  if (value === null && !released) return
  const { doc, commit } = useHouse.getState()
  const face = outlineFace(outline)
  const result = value === null || !face ? null : pushed(value, outlineInto(doc, face, outline.points), face.curve?.radius)
  const id = crypto.randomUUID()
  const prism = result && face && knifePrism(doc, face, outline.points, result, id)
  if (prism && !hasRoom(doc, prism)) return useUI.getState().toast(MEETS_NEXT)
  resetKnife()
  if (!prism) return
  commit('Knife', (draft) => {
    draft.shapes[id] = prism
  })
  useUI.getState().setSelection({ kind: 'shape', id })
}
