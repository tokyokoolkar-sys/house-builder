// Dragging one node of a selected floor. The handle captures the pointer so it
// keeps receiving moves wherever the cursor goes; the ray is cut against the
// plane of the floor's level here. The release is a window-level pointerup, so a drag ends
// wherever the button is let go, including above the horizon.
import type { ThreeEvent } from '@react-three/fiber'
import { useEffect, useRef, useState } from 'react'
import { Plane, Vector3 } from 'three'
import { useHouse } from '../../core/store'
import { fingerCancelled } from '../../core/pointer'
import { useToolKey } from '../../core/toolKeys'
import type { FloorShape, Vec2 } from '../../core/types'
import { useUI } from '../../core/ui'
import { clearSnapMark, eventSnapRadius } from '../snapping'
import { curvesOnLot, isFloorOutline, moveFloorNode } from './floorOutline'
import { OFF_LOT } from '../../core/pullEdge'
import { hasSmooth } from '../roofs/smoothPoints'
import { handlePlaneY } from './platformGeometry'
import { landNode, refusal, sameSpot } from './shape'

export interface NodeDrag {
  index: number
  /** the snapped point the node is at */
  point: Vec2
  /** the whole outline with the node moved */
  nodes: Vec2[]
  /** v19: its bulges, the two edges at the node held as a roof's are (floorOutline `moveFloorNode`); absent = all straight */
  bulges?: number[]
  valid: boolean
  /** v46: why it is not valid when its points are fine but a curve through its Smooth points leaves the lot */
  offLot?: boolean
}

export interface NodeHandlers {
  onPointerDown: (event: ThreeEvent<PointerEvent>) => void
  onPointerMove: (event: ThreeEvent<PointerEvent>) => void
}

interface Session {
  /** commit: true when the button was released, false when the drag is abandoned */
  end: (commit: boolean) => void
}

/** moved to the dragged floor's level before each use */
const level = new Plane(new Vector3(0, 1, 0), 0)
const hit = new Vector3()

/** `enabled` is false once the floor's level stops being the active one, which abandons a drag. */
export function useNodeDrag(floor: FloorShape, enabled: boolean) {
  const [drag, setDrag] = useState<NodeDrag | null>(null)
  // Events can outrun renders, so the handlers read this; the state is what is drawn.
  const active = useRef<NodeDrag | null>(null)
  const session = useRef<Session | null>(null)
  // Unmounting mid-drag abandons it: nothing commits, the listener goes.
  useEffect(() => () => session.current?.end(false), [])
  // So does leaving its level (PageUp), which hides the handles without unmounting the floor.
  useEffect(() => {
    if (!enabled) session.current?.end(false)
  }, [enabled])
  // Escape gives it up too, and says so: in edit mode that press then leaves the mode on (SPEC v9 Q2).
  useToolKey('Escape', () => {
    if (!session.current) return false
    session.current.end(false)
    return true
  })

  const show = (next: NodeDrag | null) => {
    active.current = next
    setDrag(next)
  }

  // A moved, valid outline is committed as one action; an invalid one is refused and reverted.
  const settle = (held: NodeDrag) => {
    if (!held.valid) {
      useUI.getState().toast(held.offLot ? OFF_LOT : refusal(held.nodes))
      return
    }
    if (sameSpot(held.point, floor.nodes[held.index])) return
    if (!Object.hasOwn(useHouse.getState().doc.floors, floor.id)) return
    useHouse.getState().commit('Move floor point', (draft) => {
      const target = draft.floors[floor.id]
      target.nodes = held.nodes
      if (held.bulges) target.bulges = held.bulges
      else delete target.bulges
    })
  }

  const handlersFor = (index: number): NodeHandlers => ({
    onPointerDown: (event) => {
      if (event.button !== 0) return
      // The ground would otherwise treat this press as a click on empty lot.
      event.stopPropagation()
      session.current?.end(false)

      const target = event.target as Element
      target.setPointerCapture(event.pointerId)
      active.current = { index, point: floor.nodes[index], nodes: floor.nodes, bulges: floor.bulges, valid: true }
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
      session.current = { end }
    },
    onPointerMove: (event) => {
      const held = active.current
      if (!held || held.index !== index) return
      event.stopPropagation()
      // The button is no longer down, so the release went unseen: abandon, commit nothing.
      if (!(event.buttons & 1)) {
        session.current?.end(false)
        return
      }
      const { doc } = useHouse.getState()
      // The handles sit on the platform's top, so the drag moves on that plane (the level floor when flat).
      const planeY = handlePlaneY(doc, floor)
      level.constant = -planeY
      if (!event.ray.intersectPlane(level, hit)) return
      const at = { x: hit.x, z: hit.z }
      // Its own corners are excluded: a point never snaps to the floor it is part of.
      const point = landNode({
        point: at,
        y: planeY,
        levelId: floor.levelId,
        radius: eventSnapRadius(event, at, planeY),
        ctrlKey: event.nativeEvent.ctrlKey,
        exclude: new Set([floor.id]),
      })
      if (sameSpot(point, held.point)) return
      const moved = moveFloorNode(floor, index, point, doc)
      // v46 (SPEC v46 rules 6, 9): the curves through its Smooth points, worked out again, stay on the lot (its stored
      // bends are held to it as before).
      const crossing = !isFloorOutline(moved)
      const offLot = !crossing && hasSmooth(moved.smooth) && !curvesOnLot(doc, moved)
      show({ index, point, nodes: moved.nodes, bulges: moved.bulges, valid: !crossing && !offLot, offLot })
    },
  })

  return { drag, handlersFor }
}
