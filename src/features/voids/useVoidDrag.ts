// Dragging one node of a selected void, as a floor's node drags (floors/useNodeDrag): the handle
// captures the pointer, the ray is cut against the plane of the void's level, and the release is a
// window-level pointerup.
import type { ThreeEvent } from '@react-three/fiber'
import { useEffect, useRef, useState } from 'react'
import { Plane, Vector3 } from 'three'
import { levelBase } from '../../core/levels'
import { OFF_LOT } from '../../core/pullEdge'
import { useHouse } from '../../core/store'
import { fingerCancelled } from '../../core/pointer'
import { useToolKey } from '../../core/toolKeys'
import type { Vec2, Void } from '../../core/types'
import { useUI } from '../../core/ui'
import { clearSnapMark, eventSnapRadius } from '../snapping'
import { curvesOnLot, floorOutline, isFloorOutline, moveOutlineNode } from '../floors/floorOutline'
import { landNode, refusal, sameSpot } from '../floors/shape'
import { moveVoidPoint } from './voidEdits'

export interface VoidDrag {
  index: number
  /** the snapped point the node is at */
  point: Vec2
  /** the whole outline with the node moved */
  nodes: Vec2[]
  /** v39: its bulges, the two edges at the node held as a floor's are, a round void kept round; absent = all straight */
  bulges?: number[]
  valid: boolean
  /** v39: why it is refused, while it is: judged by its curves, and the lot's when they leave it */
  refused?: string
}

export interface NodeHandlers {
  onPointerDown: (event: ThreeEvent<PointerEvent>) => void
  onPointerMove: (event: ThreeEvent<PointerEvent>) => void
}

/** moved to the dragged void's level before each use */
const level = new Plane(new Vector3(0, 1, 0), 0)
const hit = new Vector3()

/** Unmounting the caller mid-drag abandons it, as leaving the void's level or the select tool does. */
export function useVoidDrag(shape: Void) {
  const [drag, setDrag] = useState<VoidDrag | null>(null)
  // Events can outrun renders, so the handlers read this; the state is what is drawn.
  const active = useRef<VoidDrag | null>(null)
  /** ends the drag in progress: commit true when the button was released, false when abandoned */
  const session = useRef<((commit: boolean) => void) | null>(null)
  // Abandoned: nothing commits, the listener goes.
  useEffect(() => () => session.current?.(false), [])
  // Escape gives it up too, and says so: in edit mode that press then leaves the mode on (SPEC v9 Q2).
  useToolKey('Escape', () => {
    if (!session.current) return false
    session.current(false)
    return true
  })

  const show = (next: VoidDrag | null) => {
    active.current = next
    setDrag(next)
  }

  // A moved, valid outline is committed as one action; an invalid one is refused and reverted.
  const settle = (held: VoidDrag) => {
    if (!held.valid) useUI.getState().toast(held.refused ?? refusal(held.nodes))
    else if (!sameSpot(held.point, shape.nodes[held.index])) moveVoidPoint(shape.id, held.nodes, held.bulges)
  }

  const handlersFor = (index: number): NodeHandlers => ({
    onPointerDown: (event) => {
      if (event.button !== 0) return
      // The ground would otherwise treat this press as a click on empty lot.
      event.stopPropagation()
      session.current?.(false)

      const target = event.target as Element
      target.setPointerCapture(event.pointerId)
      active.current = { index, point: shape.nodes[index], nodes: shape.nodes, bulges: shape.bulges, valid: true }
      // An undo or any other change while held leaves the outline it was dragging behind: the release commits nothing.
      const pressedOn = useHouse.getState().doc

      const end = (commit: boolean) => {
        window.removeEventListener('pointerup', onUp)
        window.removeEventListener('pointercancel', onCancel)
        session.current = null
        clearSnapMark()
        const finished = active.current
        show(null)
        target.releasePointerCapture(event.pointerId)
        if (commit && finished && useHouse.getState().doc === pressedOn) settle(finished)
      }
      const onUp = () => end(true)
      window.addEventListener('pointerup', onUp)
      // v20 rule 2: a second finger landing gives the drag up.
      const onCancel = (cancel: Event) => {
        if (fingerCancelled(cancel)) end(false)
      }
      window.addEventListener('pointercancel', onCancel)
      session.current = end
    },
    onPointerMove: (event) => {
      const held = active.current
      if (!held || held.index !== index) return
      event.stopPropagation()
      // The button is no longer down, so the release went unseen: abandon, commit nothing.
      if (!(event.buttons & 1)) {
        session.current?.(false)
        return
      }
      const planeY = levelBase(useHouse.getState().doc, shape.levelId)
      level.constant = -planeY
      if (!event.ray.intersectPlane(level, hit)) return
      const at = { x: hit.x, z: hit.z }
      // Its own corners are excluded: a point never snaps to the void it is part of.
      const point = landNode({
        point: at,
        y: planeY,
        levelId: shape.levelId,
        radius: eventSnapRadius(event, at, planeY),
        ctrlKey: event.nativeEvent.ctrlKey,
        exclude: new Set([shape.id]),
      })
      if (sameSpot(point, held.point)) return
      // v39 (SPEC v39 rule 4): the edges at the node keep their bends; a round void stays round, and must stay on the lot.
      const doc = useHouse.getState().doc
      const moved = moveOutlineNode(shape, index, point, doc)
      const refused = !isFloorOutline(moved) ? refusal(floorOutline(moved)) : !curvesOnLot(doc, moved) ? OFF_LOT : undefined
      show({ index, point, nodes: moved.nodes, bulges: moved.bulges, valid: !refused, ...(refused ? { refused } : {}) })
    },
  })

  return { drag, handlersFor }
}
