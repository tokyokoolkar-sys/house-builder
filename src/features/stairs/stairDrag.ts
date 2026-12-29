// A drag of one stair by its body. The dragged stair is only drawn until the button is released; release commits
// it as one undo step if it can stand there. Esc or a tool switch drops it.
import type { ThreeEvent } from '@react-three/fiber'
import { create } from 'zustand'
import { useHouse } from '../../core/store'
import type { HouseDoc, Stair, Vec2 } from '../../core/types'
import { withStanding } from './landing'
import { fitAt, snapStairFoot, stairProblem } from './stairRules'
import { rememberStair } from './stairSettings'
import { clickSlop, fingerCancelled } from '../../core/pointer'

/** Where a drag's pointer sits for the stair to catch on walls: its reach in metres, and Ctrl (SPEC v11 Q11). */
export interface StairSnap {
  radius: number
  ctrlKey?: boolean
}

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
  /** v55: set while an arrow is at work: what its label says (SPEC v55 rule 31), and how far to the right of its place a bend's
   * cube has gone with the pointer. The stair's body does not move then */
  arrow?: { says: string; aside: number }
  /** v57 (SPEC v57 rule 26): the others selected with it, as the arrow has them */
  also?: readonly Stair[]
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
  // v20 rule 2: a second finger landing gives the drag up.
  window.addEventListener('pointercancel', onCancel)
  const grip = { y: press.point.y, offset: { x: stair.at.x - press.point.x, z: stair.at.z - press.point.z } }
  useStairDrag.setState({ drag: { stair: { ...stair }, start: { x: press.clientX, y: press.clientY }, grip, doc: useHouse.getState().doc } })
}

/**
 * False until the pointer has travelled past the click slop from where it was pressed: a press that barely moves is a
 * click. In whole pixels, as React Three Fiber measures the `delta` of the click that follows: Select goes by that.
 */
export function pastClickSlop(start: { x: number; y: number }, event: { clientX: number; clientY: number }): boolean {
  return Math.round(Math.hypot(event.clientX - start.x, event.clientY - start.y)) > clickSlop()
}

/**
 * Moves the dragged stair for a pointer at `point` on the grip's height: its foot on the grid, fitted to the walls
 * it lands beside when `snap` is given (SPEC v11 Q11). A stair with no snap moves on the grid alone.
 */
export function dragStairTo(point: Vec2, snap?: StairSnap): void {
  const { drag } = useStairDrag.getState()
  // An arrow's preview is not a move: the pointer over the stair's body must not drag it.
  if (!drag || drag.arrow) return
  const grid = snapStairFoot(useHouse.getState().doc, { x: point.x + drag.grip.offset.x, z: point.z + drag.grip.offset.z })
  const doc = useHouse.getState().doc
  const width = doc.stairs[drag.stair.id]?.width ?? drag.stair.width
  let at = grid
  let nextWidth = width
  if (snap) {
    const fitted = fitAt(doc, drag.stair.levelId, grid, drag.stair.dir, width, snap.radius, snap.ctrlKey, drag.stair)
    if (fitted) {
      at = fitted.at
      nextWidth = fitted.width
    }
  }
  if (at.x === drag.stair.at.x && at.z === drag.stair.at.z && nextWidth === drag.stair.width) return
  // Shown as it would stand: a foot on a platform lifts it there (v13 rule 10).
  const moved = withStanding(doc, { ...drag.stair, at, width: nextWidth })
  useStairDrag.setState({ drag: { ...drag, stair: moved } })
}

/** Shows the stair as an arrow has it, and what the arrow's label says, until endStairDrag(false) drops it. */
export function previewStair(stair: Stair, says: string, aside = 0, also: readonly Stair[] = []): void {
  // The arrow commits it itself (saveShaped), so this doc is never compared.
  const { doc } = useHouse.getState()
  useStairDrag.setState({ drag: { stair, start: { x: 0, y: 0 }, grip: { y: 0, offset: { x: 0, z: 0 } }, arrow: { says, aside }, also, doc } })
}

/** The stairs an arrow has hold of, as they are shown now; one dragged by its body is none (SPEC v55 rule 31). */
export const heldStairs = (drag: StairDrag | null): readonly Stair[] => (drag?.arrow ? [...(drag.also ?? []), drag.stair] : [])

/** The stair as an arrow or a drag of its body has it, or as it is. */
export const drawnStair = (drag: StairDrag | null, stair: Stair): Stair => (drag?.stair.id === stair.id ? drag.stair : (drag?.also?.find(({ id }) => id === stair.id) ?? stair))

/** Ends the drag in progress. With commit, a moved stair that can stand there is saved; otherwise it reverts. */
export function endStairDrag(commit: boolean): void {
  const { drag } = useStairDrag.getState()
  if (!drag) return
  window.removeEventListener('pointerup', onRelease)
  window.removeEventListener('pointercancel', onCancel)
  captured?.element.releasePointerCapture(captured.pointerId)
  captured = null
  useStairDrag.setState({ drag: null })
  if (!commit || useHouse.getState().doc !== drag.doc) return
  applyMove(drag.stair)
}

function onRelease(event: PointerEvent): void {
  if (event.button === 0) endStairDrag(true)
}

function onCancel(event: Event): void {
  if (fingerCancelled(event)) endStairDrag(false)
}

/** Saves a moved stair as it stands there: its bottom and climb go with its foot and head (v13 rules 10, 17). */
function applyMove({ id, at, width }: Stair): void {
  const { doc, commit } = useHouse.getState()
  const saved = doc.stairs[id]
  if (!saved) return
  const next = withStanding(doc, { ...saved, at: { ...at }, width })
  if (JSON.stringify(next) === JSON.stringify(saved)) return
  if (stairProblem(doc, next)) return
  commit('Move stair', (draft) => void (draft.stairs[id] = next))
  rememberStair(next)
}
