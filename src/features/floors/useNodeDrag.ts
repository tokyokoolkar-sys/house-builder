// Dragging one node of a selected floor. The handle captures the pointer so it
// keeps receiving moves wherever the cursor goes; the ray is cut against the
// ground plane here. The release is a window-level pointerup, so a drag ends
// wherever the button is let go, including above the horizon.
import type { ThreeEvent } from '@react-three/fiber'
import { useEffect, useRef, useState } from 'react'
import { Plane, Vector3 } from 'three'
import { isSimplePolygon } from '../../core/geometry'
import { useHouse } from '../../core/store'
import type { FloorShape, Vec2 } from '../../core/types'
import { useUI } from '../../core/ui'
import { refusal, sameSpot, snapFloorPoint, wallSnapTargets } from './shape'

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
}

interface Session {
  /** commit: true when the button was released, false when the drag is abandoned */
  end: (commit: boolean) => void
}

const GROUND = new Plane(new Vector3(0, 1, 0), 0)
const hit = new Vector3()

export function useNodeDrag(floor: FloorShape) {
  const [drag, setDrag] = useState<NodeDrag | null>(null)
  // Events can outrun renders, so the handlers read this; the state is what is drawn.
  const active = useRef<NodeDrag | null>(null)
  const session = useRef<Session | null>(null)
  // Unmounting mid-drag abandons it: nothing commits, the listener goes.
  useEffect(() => () => session.current?.end(false), [])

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
      session.current?.end(false)

      const target = event.target as Element
      target.setPointerCapture(event.pointerId)
      active.current = { index, point: floor.nodes[index], nodes: floor.nodes, valid: true }

      const end = (commit: boolean) => {
        window.removeEventListener('pointerup', onUp)
        session.current = null
        const finished = active.current
        show(null)
        target.releasePointerCapture(event.pointerId)
        if (commit && finished) settle(finished)
      }
      const onUp = () => end(true)
      window.addEventListener('pointerup', onUp)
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
      if (!event.ray.intersectPlane(GROUND, hit)) return
      const point = snapFloorPoint({ x: hit.x, z: hit.z }, wallSnapTargets(useHouse.getState().doc))
      if (sameSpot(point, held.point)) return
      const nodes = floor.nodes.map((node, i) => (i === index ? point : node))
      show({ index, point, nodes, valid: isSimplePolygon(nodes) })
    },
  })

  return { drag, handlersFor }
}
