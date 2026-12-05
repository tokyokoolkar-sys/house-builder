// A drag of one stair by its body. The dragged stair is only drawn until the button is released; release commits
// it as one undo step if it can stand there. Esc or a tool switch drops it.
import type { ThreeEvent } from '@react-three/fiber'
import { create } from 'zustand'
import { useHouse } from '../../core/store'
import type { Stair, Vec2 } from '../../core/types'
import { snapStairFoot, stairProblem } from './stairRules'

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
  useStairDrag.setState({ drag: { stair: { ...stair }, start: { x: press.clientX, y: press.clientY }, grip } })
}

/** False until the pointer has travelled past the click slop: a press that barely moves is a click. */
export function pastClickSlop(drag: StairDrag, event: { clientX: number; clientY: number }): boolean {
  return Math.hypot(event.clientX - drag.start.x, event.clientY - drag.start.y) > CLICK_SLOP_PX
}

/** Moves the dragged stair for a pointer at `point` on the grip's height. */
export function dragStairTo(point: Vec2): void {
  const { drag } = useStairDrag.getState()
  if (!drag) return
  const at = snapStairFoot({ x: point.x + drag.grip.offset.x, z: point.z + drag.grip.offset.z })
  if (at.x === drag.stair.at.x && at.z === drag.stair.at.z) return
  useStairDrag.setState({ drag: { ...drag, stair: { ...drag.stair, at } } })
}

/** Ends the drag in progress. With commit, a moved stair that can stand there is saved; otherwise it reverts. */
export function endStairDrag(commit: boolean): void {
  const { drag } = useStairDrag.getState()
  if (!drag) return
  window.removeEventListener('pointerup', onRelease)
  captured?.element.releasePointerCapture(captured.pointerId)
  captured = null
  useStairDrag.setState({ drag: null })
  if (commit) applyMove(drag.stair)
}

function onRelease(event: PointerEvent): void {
  if (event.button === 0) endStairDrag(true)
}

function applyMove({ id, at }: Stair): void {
  const { doc, commit } = useHouse.getState()
  const saved = doc.stairs[id]
  if (!saved || (saved.at.x === at.x && saved.at.z === at.z)) return
  if (stairProblem(doc, { ...saved, at })) return
  commit('Move stair', (draft) => void (draft.stairs[id].at = { ...at }))
}
