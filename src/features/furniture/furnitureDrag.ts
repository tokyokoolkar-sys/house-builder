// v18: a drag of one piece by its body (SPEC v18 rule 4). The dragged piece is only drawn until the button is released;
// release commits it as one undo step, Esc or a tool switch drops it. Track P owns this file after phase A (snaps, turn).
import type { ThreeEvent } from '@react-three/fiber'
import { create } from 'zustand'
import { clampToLot } from '../../core/snap'
import { useHouse } from '../../core/store'
import type { Furniture, HouseDoc, Id, Vec2 } from '../../core/types'
import { snapPlacement } from './furniturePlace'

/** A left press that travelled no further than this is a click, not a drag. */
export const CLICK_SLOP_PX = 4

export interface FurnitureDrag {
  id: Id
  /** the piece as it is drawn right now */
  piece: Furniture
  /** the press, in client pixels, to tell a click from a drag */
  start: { x: number; y: number }
  /** the height of the press, and the piece's centre from the point under it: the piece keeps that grip */
  grip: { y: number; offset: Vec2 }
  /** the house the drag began on: a release after an undo or any other change commits nothing */
  doc: HouseDoc
}

export const useFurnitureDrag = create<{ drag: FurnitureDrag | null }>()(() => ({ drag: null }))

let captured: { element: Element; pointerId: number } | null = null

export function beginFurnitureDrag(piece: Furniture, press: ThreeEvent<PointerEvent>): void {
  endFurnitureDrag(false)
  const element = press.target as Element
  element.setPointerCapture(press.pointerId)
  captured = { element, pointerId: press.pointerId }
  // On the window, so a release anywhere ends the drag.
  window.addEventListener('pointerup', onRelease)
  useFurnitureDrag.setState({
    drag: {
      id: piece.id,
      piece: { ...piece },
      start: { x: press.clientX, y: press.clientY },
      grip: { y: press.point.y, offset: { x: piece.at.x - press.point.x, z: piece.at.z - press.point.z } },
      doc: useHouse.getState().doc,
    },
  })
}

export function pastClickSlop(drag: FurnitureDrag, event: { clientX: number; clientY: number }): boolean {
  return Math.hypot(event.clientX - drag.start.x, event.clientY - drag.start.y) > CLICK_SLOP_PX
}

/** The pointer is over `ground` (the plan point under it at the grip's height): the piece follows, through the snaps. */
export function dragFurnitureTo(ground: Vec2): void {
  const { drag } = useFurnitureDrag.getState()
  if (!drag) return
  const point = clampToLot({ x: ground.x + drag.grip.offset.x, z: ground.z + drag.grip.offset.z })
  const placed = snapPlacement(useHouse.getState().doc, drag.piece.levelId, drag.piece.kind, point, drag.piece.rotationDeg)
  const at = clampToLot(placed.at)
  if (at.x === drag.piece.at.x && at.z === drag.piece.at.z && placed.rotationDeg === drag.piece.rotationDeg) return
  useFurnitureDrag.setState({ drag: { ...drag, piece: { ...drag.piece, at, rotationDeg: placed.rotationDeg } } })
}

/** Ends the drag in progress. With commit, the dragged piece is saved if it moved; without, it goes back. */
export function endFurnitureDrag(commit: boolean): void {
  const { drag } = useFurnitureDrag.getState()
  if (!drag) return
  window.removeEventListener('pointerup', onRelease)
  captured?.element.releasePointerCapture(captured.pointerId)
  captured = null
  useFurnitureDrag.setState({ drag: null })
  if (commit) applyDrag(drag)
}

function onRelease(event: PointerEvent): void {
  if (event.button === 0) endFurnitureDrag(true)
}

/** One commit per drag, and none when nothing changed. */
function applyDrag({ id, piece, doc }: FurnitureDrag): void {
  const house = useHouse.getState()
  const saved = house.doc.furniture[id]
  if (!saved || house.doc !== doc) return
  if (saved.at.x === piece.at.x && saved.at.z === piece.at.z && saved.rotationDeg === piece.rotationDeg) return
  house.commit('Move furniture', (draft) => {
    draft.furniture[id].at = { x: piece.at.x, z: piece.at.z }
    draft.furniture[id].rotationDeg = piece.rotationDeg
  })
}
