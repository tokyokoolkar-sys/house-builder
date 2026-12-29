// A drag of one shape: by its body (move), a size arrow (resize) or an edit-mode ring (turn). Until the button is
// released the shape is only drawn where the drag has it; the release commits it as one undo step. Escape, a tool
// switch, or a house that changed since the press drops it.
import type { ThreeEvent } from '@react-three/fiber'
import { create } from 'zustand'
import { onLot } from '../../core/lot'
import { OFF_LOT } from '../../core/pullEdge'
import { movedBy, shapeStep, snapToGrid } from '../../core/snap'
import { setCutDragging, setCutPreview } from './cut/cutStore'
import { useHouse } from '../../core/store'
import type { FreeShape, HouseDoc, Id, Vec2 } from '../../core/types'
import { useUI } from '../../core/ui'
import { clearSnapMark, snapPlanPoint } from '../snapping'
import { clickSlop, fingerCancelled } from '../../core/pointer'
import { goesRoundOnce, isSloped, laidMiddle } from './flat'
import { seated } from './knife/seat'
import { hostSurface } from './knife/surfaces'

/** Where a move's pointer sits for the shape to catch on objects: its reach in metres, and Ctrl (SPEC v11 rule 1). */
export interface ShapeSnap {
  radius: number
  ctrlKey?: boolean
}

export type ShapeDragKind = 'move' | 'resize' | 'turn'

/**
 * Where a move took hold: the height of the press, and the shape's centre from the point under it. Moving keeps
 * that grip, so a shape pressed high up does not jump to the floor point behind the press.
 */
export interface ShapeGrip {
  y: number
  offset: Vec2
}

export interface ShapeDrag {
  id: Id
  kind: ShapeDragKind
  /** the shape as it is drawn right now */
  shape: FreeShape
  /** the press, in client pixels, to tell a click from a drag (a move's only) */
  start: { x: number; y: number }
  /** set for a move only */
  grip: ShapeGrip | null
  /** the house the drag began on: a release after an undo or any other change commits nothing */
  doc: HouseDoc
  /** a move has said once that the shape must stay on the lot */
  toasted: boolean
  /** a joined shape's move (SPEC v16 rule 17): every member as drawn, the dragged one included, all moved alike */
  group?: FreeShape[]
  /** v57 (SPEC v57 rule 26): the others a size is dragged of, as drawn */
  also?: readonly FreeShape[]
}

/** All that a drag changes, as it draws them. */
const partsOf = ({ shape, group, also = [] }: ShapeDrag): readonly FreeShape[] => group ?? [shape, ...also]

/** The shape as the drag has it, where it is one of the dragged. */
export const drawnShape = (drag: ShapeDrag | null, shape: FreeShape): FreeShape => (drag && partsOf(drag).find(({ id }) => id === shape.id)) ?? shape

const LABELS: Record<ShapeDragKind, string> = { move: 'Move shape', resize: 'Resize shape', turn: 'Turn shape' }

export const useShapeDrag = create<{ drag: ShapeDrag | null }>()(() => ({ drag: null }))

// The cuts follow every body, arrow and ring drag as it is drawn (SPEC v10 Q18), and re-apply once when it ends.
useShapeDrag.subscribe(({ drag }, before) => {
  if (drag === before.drag) return
  if (!drag) return setCutDragging(false)
  setCutDragging(true)
  setCutPreview(partsOf(drag))
})

/** The element holding pointer capture for the move in progress. */
let captured: { element: Element; pointerId: number } | null = null

/** Starts moving a shape by its body and captures the pointer, so the moves keep coming wherever the cursor goes. */
export function beginShapeMove(shape: FreeShape, press: ThreeEvent<PointerEvent>, group?: readonly FreeShape[]): void {
  endShapeDrag(false)
  const element = press.target as Element
  element.setPointerCapture(press.pointerId)
  captured = { element, pointerId: press.pointerId }
  // On the window, so a release anywhere ends the drag, even above the horizon.
  window.addEventListener('pointerup', onRelease)
  // v20 rule 2: a second finger landing gives the drag up.
  window.addEventListener('pointercancel', onCancel)
  const grip = { y: press.point.y, offset: { x: shape.at.x - press.point.x, z: shape.at.z - press.point.z } }
  useShapeDrag.setState({
    drag: {
      id: shape.id,
      kind: 'move',
      shape: { ...shape },
      start: { x: press.clientX, y: press.clientY },
      grip,
      doc: useHouse.getState().doc,
      toasted: false,
      group: group?.map((member) => ({ ...member })),
    },
  })
}

/** False until the pointer has travelled past the click slop: a press that barely moves is a click. */
export function pastClickSlop(drag: ShapeDrag, event: { clientX: number; clientY: number }): boolean {
  return Math.hypot(event.clientX - drag.start.x, event.clientY - drag.start.y) > clickSlop()
}

/**
 * Moves the shape for a pointer over `point` at the grip's height: its centre caught on an object or the point grid.
 * Without `snap` (the pointer's reach is not known) it is the grid alone. A spot off the lot
 * is refused, as every placing rule refuses it: the shape stays where it last was, and says why once per drag.
 */
export function moveShapeTo(point: Vec2, snap?: ShapeSnap): void {
  const { drag } = useShapeDrag.getState()
  if (!drag || drag.kind !== 'move' || !drag.grip) return
  // The shape's own centre is the point that snaps, and the shape itself never catches (it is excluded).
  const at = snapPlanPoint({
    point: { x: point.x + drag.grip.offset.x, z: point.z + drag.grip.offset.z },
    y: drag.grip.y,
    levelId: drag.shape.levelId,
    radius: snap?.radius ?? 0,
    ctrlKey: snap?.ctrlKey,
    profile: 'shapes',
    exclude: new Set([drag.id]),
    grid: (p) => snapToGrid(p, shapeStep()),
  })
  if (at.x === drag.shape.at.x && at.z === drag.shape.at.z) return
  // A joined move carries every member by the same step; any one of them off the lot stops the whole move. The step is added to where
  // the last one left it, so what a sum is off by would add up as well.
  const dx = at.x - drag.shape.at.x
  const dz = at.z - drag.shape.at.z
  const group = drag.group?.map((member) => (member.id === drag.id ? { ...member, at } : { ...member, at: { x: movedBy(member.at.x, dx), z: movedBy(member.at.z, dz) } }))
  const { doc } = useHouse.getState()
  if (!onLot(doc, at) || (group && !group.every((member) => onLot(doc, member.at)))) {
    if (!drag.toasted) useUI.getState().toast(OFF_LOT)
    useShapeDrag.setState({ drag: { ...drag, toasted: true } })
    return
  }
  useShapeDrag.setState({ drag: { ...drag, shape: onSlope(doc, { ...drag.shape, at }), group } })
}

/** v50: a shape on a roof's slope moved to `at` on the plan: it is drawn up and down the slope, and tilts the other way over a ridge. */
function onSlope(doc: HouseDoc, shape: FreeShape): FreeShape {
  if (!shape.host || !isSloped(shape)) return shape
  // Laid from the stored shape each time, so that crossing a ridge and coming back is where it was.
  const moved = { ...doc.shapes[shape.id], at: shape.at }
  const surface = hostSurface(doc, shape.host, laidMiddle(moved))
  const next = surface ? seated(doc, moved, surface, 0) : shape
  // Over a cone's tip it has no way to be wrapped: it waits at the last place it had.
  return goesRoundOnce(next) ? next : (useShapeDrag.getState().drag?.shape ?? shape)
}

/** Shows the shape, and what else is sized with it, as an arrow or a ring has it, until endShapeDrag ends it (true commits it). */
export function previewShape(kind: 'resize' | 'turn', shape: FreeShape, also?: readonly FreeShape[]): void {
  const { drag } = useShapeDrag.getState()
  // The arrow and the ring give a drag up once the house changes under them, so the house now is the one it began on.
  const doc = drag?.id === shape.id && drag.kind === kind ? drag.doc : useHouse.getState().doc
  useShapeDrag.setState({ drag: { id: shape.id, kind, shape, start: { x: 0, y: 0 }, grip: null, doc, toasted: false, also } })
}

/** Ends the drag in progress. With commit, a changed shape is saved as one undo step; otherwise it goes back. */
export function endShapeDrag(commit: boolean): void {
  clearSnapMark()
  const { drag } = useShapeDrag.getState()
  if (!drag) return
  window.removeEventListener('pointerup', onRelease)
  window.removeEventListener('pointercancel', onCancel)
  captured?.element.releasePointerCapture(captured.pointerId)
  captured = null
  useShapeDrag.setState({ drag: null })
  if (commit) applyDrag(drag)
}

function onRelease(event: PointerEvent): void {
  if (event.button === 0) endShapeDrag(true)
}

function onCancel(event: Event): void {
  if (fingerCancelled(event)) endShapeDrag(false)
}

/** One commit per drag; none when nothing changed, a shape is gone, or the house is not the one it began on. */
function applyDrag(drag: ShapeDrag): void {
  const { kind, doc } = drag
  const house = useHouse.getState()
  const parts = partsOf(drag)
  if (house.doc !== doc || parts.some((part) => !house.doc.shapes[part.id])) return
  if (parts.every((part) => JSON.stringify(house.doc.shapes[part.id]) === JSON.stringify(part))) return
  house.commit(LABELS[kind], (draft) => {
    for (const part of parts) draft.shapes[part.id] = structuredClone(part)
  })
}
