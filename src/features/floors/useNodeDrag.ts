// Dragging one node of a selected floor. The handle captures the pointer, so
// it keeps receiving moves wherever the cursor goes, and the ray is cut
// against the ground plane here. Same pattern as GroundCatcher.
import type { ThreeEvent } from '@react-three/fiber'
import { useEffect, useRef, useState } from 'react'
import { Plane, Vector3 } from 'three'
import { isSimplePolygon } from '../../core/geometry'
import { useHouse } from '../../core/store'
import type { FloorShape, Vec2 } from '../../core/types'
import { useUI } from '../../core/ui'
import { refusal, sameSpot, snapFloorPoint, wallEndpoints } from './shape'

export interface NodeDrag {
  index: number
  /** the snapped point the node is at */
  point: Vec2
  /** the whole outline with the node moved */
  nodes: Vec2[]
  valid: boolean
}

export interface NodeHandlers {
  onPointerDown: (event: ThreeEvent<PointerEvent>) => void
  onPointerMove: (event: ThreeEvent<PointerEvent>) => void
  onPointerUp: (event: ThreeEvent<PointerEvent>) => void
  onLostPointerCapture: () => void
}

const GROUND = new Plane(new Vector3(0, 1, 0), 0)
const hit = new Vector3()

export function useNodeDrag(floor: FloorShape) {
  const [drag, setDrag] = useState<NodeDrag | null>(null)
  // Events can outrun renders, so the handlers read this; the state is what is drawn.
  const active = useRef<NodeDrag | null>(null)
  useEffect(
    () => () => {
      active.current = null
    },
    [],
  )

  const show = (next: NodeDrag | null) => {
    active.current = next
    setDrag(next)
  }

  // A moved, valid outline is committed as one action; an invalid one is refused and reverted.
  const settle = (held: NodeDrag) => {
    if (!held.valid) {
      useUI.getState().toast(refusal(held.nodes))
      return
    }
    if (sameSpot(held.point, floor.nodes[held.index])) return
    if (!Object.hasOwn(useHouse.getState().doc.floors, floor.id)) return
    useHouse.getState().commit('Move floor point', (draft) => {
      draft.floors[floor.id].nodes = held.nodes
    })
  }

  const handlersFor = (index: number): NodeHandlers => ({
    onPointerDown: (event) => {
      if (event.button !== 0) return
      // The ground would otherwise treat this press as a click on empty lot.
      event.stopPropagation()
      ;(event.target as Element).setPointerCapture(event.pointerId)
      active.current = { index, point: floor.nodes[index], nodes: floor.nodes, valid: true }
    },
    onPointerMove: (event) => {
      const held = active.current
      if (!held || held.index !== index) return
      event.stopPropagation()
      // The button came up where we could not see it: the drag is over, and nothing commits.
      if (!(event.buttons & 1)) {
        show(null)
        return
      }
      if (!event.ray.intersectPlane(GROUND, hit)) return
      const point = snapFloorPoint({ x: hit.x, z: hit.z }, wallEndpoints(useHouse.getState().doc))
      if (sameSpot(point, held.point)) return
      const nodes = floor.nodes.map((node, i) => (i === index ? point : node))
      show({ index, point, nodes, valid: isSimplePolygon(nodes) })
    },
    onPointerUp: (event) => {
      const held = active.current
      if (!held || held.index !== index) return
      event.stopPropagation()
      show(null)
      settle(held)
      // After show(null): the lost-capture this causes finds nothing to cancel.
      ;(event.target as Element).releasePointerCapture(event.pointerId)
    },
    onLostPointerCapture: () => {
      // Capture lost without a release (cancelled): revert, commit nothing.
      if (active.current?.index === index) show(null)
    },
  })

  return { drag, handlersFor }
}
