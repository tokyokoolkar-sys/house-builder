// A drag of one stair by its body. The dragged stair is only drawn until the button is released; release commits
// it as one undo step if it can stand there. Esc or a tool switch drops it.
import type { ThreeEvent } from '@react-three/fiber'
import { create } from 'zustand'
import { useHouse } from '../../core/store'
import type { HouseDoc, Stair, Vec2 } from '../../core/types'
import { useUI } from '../../core/ui'
import { TOO_NARROW } from './fit'
import { fitAt, snapStairFoot, stairProblem } from './stairRules'

/** Where a drag's pointer sits for the stair to catch on walls: its reach in metres, and Ctrl (SPEC v11 Q11). */
export interface StairSnap {
  radius: number
  ctrlKey?: boolean
}

/** A left press that travelled no further than this is a click, not a drag. */
export const CLICK_SLOP_PX = 4

export interface StairDrag {
  /** the stair as it is drawn right now */
  stair: Stair
  /** the press, in client pixels, to tell a click from a drag */
  start: { x: number; y: number }
  /**
   * Where the press took hold: its height, and the foot relative to the point under it. Moving keeps
   * that grip, so the stair does not jump to the ground behind the pressed step.
   */
  grip: { y: number; offset: Vec2 }
  /** set while a side arrow is at work: the stair is shown wider or narrower, and its body does not move */
  widening?: boolean
  /** set while the stair would be fitted into a gap too narrow for it: release says so and moves nothing */
  refused?: boolean
  /** the house the drag began on: a release after an undo or any other change commits nothing */
  doc: HouseDoc
}

export const useStairDrag = create<{ drag: StairDrag | null }>()(() => ({ drag: null }))

/** The element holding pointer capture for the drag in progress. */
let captured: { element: Element; pointerId: number } | null = null

/** Starts a drag from a press and captures the pointer, so the moves keep coming wherever the cursor goes. */
export function beginStairDrag(stair: Stair, press: ThreeEvent<PointerEvent>): void {
  endStairDrag(false)
  const element = press.target as Element
  element.setPointerCapture(press.pointerId)
  captured = { element, pointerId: press.pointerId }
  // On the window, so a release anywhere ends the drag, even above the horizon.
  window.addEventListener('pointerup', onRelease)
  const grip = { y: press.point.y, offset: { x: stair.at.x - press.point.x, z: stair.at.z - press.point.z } }
  useStairDrag.setState({ drag: { stair: { ...stair }, start: { x: press.clientX, y: press.clientY }, grip, doc: useHouse.getState().doc } })
}

/** False until the pointer has travelled past the click slop: a press that barely moves is a click. */
export function pastClickSlop(drag: StairDrag, event: { clientX: number; clientY: number }): boolean {
  return Math.hypot(event.clientX - drag.start.x, event.clientY - drag.start.y) > CLICK_SLOP_PX
}

/**
 * Moves the dragged stair for a pointer at `point` on the grip's height: its foot on the grid, fitted to the walls
 * it lands beside when `snap` is given (SPEC v11 Q11). A stair with no snap moves on the grid alone.
 */
export function dragStairTo(point: Vec2, snap?: StairSnap): void {
  const { drag } = useStairDrag.getState()
  // A side arrow's preview is not a move: the pointer over the stair's body must not drag it.
  if (!drag || drag.widening) return
  const grid = snapStairFoot({ x: point.x + drag.grip.offset.x, z: point.z + drag.grip.offset.z })
  const doc = useHouse.getState().doc
  const width = doc.stairs[drag.stair.id]?.width ?? drag.stair.width
  let at = grid
  let nextWidth = width
  let refused = false
  if (snap) {
    const fitted = fitAt(doc, drag.stair.levelId, grid, drag.stair.dir, width, snap.radius, snap.ctrlKey)
    if (fitted && 'error' in fitted) refused = true
    else if (fitted) {
      at = fitted.at
      nextWidth = fitted.width
    }
  }
  if (at.x === drag.stair.at.x && at.z === drag.stair.at.z && nextWidth === drag.stair.width && refused === !!drag.refused) return
  useStairDrag.setState({ drag: { ...drag, stair: { ...drag.stair, at, width: nextWidth }, refused } })
}

/** Shows the stair as a side arrow has it, until endStairDrag(false) drops it (the arrow commits through editStairSide). */
export function previewStair(stair: Stair): void {
  // A side arrow ends this with endStairDrag(false) and commits through editStairSide, so this doc is never compared.
  const { doc } = useHouse.getState()
  useStairDrag.setState({ drag: { stair, start: { x: 0, y: 0 }, grip: { y: 0, offset: { x: 0, z: 0 } }, widening: true, doc } })
}

/** Ends the drag in progress. With commit, a moved stair that can stand there is saved; otherwise it reverts. */
export function endStairDrag(commit: boolean): void {
  const { drag } = useStairDrag.getState()
  if (!drag) return
  window.removeEventListener('pointerup', onRelease)
  captured?.element.releasePointerCapture(captured.pointerId)
  captured = null
  useStairDrag.setState({ drag: null })
  if (!commit || useHouse.getState().doc !== drag.doc) return
  // A stair the gap cannot take is not moved, and the release says why (SPEC v11 Q11).
  if (drag.refused) return useUI.getState().toast(TOO_NARROW)
  applyMove(drag.stair)
}

function onRelease(event: PointerEvent): void {
  if (event.button === 0) endStairDrag(true)
}

function applyMove({ id, at, width }: Stair): void {
  const { doc, commit } = useHouse.getState()
  const saved = doc.stairs[id]
  if (!saved || (saved.at.x === at.x && saved.at.z === at.z && saved.width === width)) return
  if (stairProblem(doc, { ...saved, at, width })) return
  commit('Move stair', (draft) => {
    draft.stairs[id].at = { ...at }
    draft.stairs[id].width = width
  })
}
