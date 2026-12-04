// Dragging one node of a selected floor. Window listeners, not pointer capture:
// the handle's own events would otherwise hide the ground's moves from us.
import type { ThreeEvent } from '@react-three/fiber'
import { useThree } from '@react-three/fiber'
import { useEffect, useRef, useState } from 'react'
import { Plane, Raycaster, Vector2, Vector3 } from 'three'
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

const GROUND = new Plane(new Vector3(0, 1, 0), 0)
const ndc = new Vector2()
const ray = new Raycaster()
const hit = new Vector3()

export function useNodeDrag(floor: FloorShape) {
  const camera = useThree((s) => s.camera)
  const canvas = useThree((s) => s.gl.domElement)
  const [drag, setDrag] = useState<NodeDrag | null>(null)
  const stopCurrent = useRef<(() => void) | null>(null)
  // Unmounting mid-drag must not leave listeners behind.
  useEffect(() => () => stopCurrent.current?.(), [])

  const pointOnGround = (event: PointerEvent): Vec2 | null => {
    const box = canvas.getBoundingClientRect()
    ndc.set(((event.clientX - box.left) / box.width) * 2 - 1, -((event.clientY - box.top) / box.height) * 2 + 1)
    ray.setFromCamera(ndc, camera)
    return ray.ray.intersectPlane(GROUND, hit) ? { x: hit.x, z: hit.z } : null
  }

  const grab = (index: number, event: ThreeEvent<PointerEvent>) => {
    if (event.button !== 0) return
    // The ground would otherwise treat this press as a click on empty lot.
    event.stopPropagation()
    stopCurrent.current?.()

    let current: NodeDrag | null = null
    const move = (pointer: PointerEvent) => {
      const raw = pointOnGround(pointer)
      if (!raw) return
      const point = snapFloorPoint(raw, wallEndpoints(useHouse.getState().doc))
      if (current && sameSpot(current.point, point)) return
      const nodes = floor.nodes.map((node, i) => (i === index ? point : node))
      current = { index, point, nodes, valid: isSimplePolygon(nodes) }
      setDrag(current)
    }
    const release = () => {
      stop()
      const finished: NodeDrag | null = current
      if (!finished) return
      if (!finished.valid) {
        useUI.getState().toast(refusal(finished.nodes))
        return
      }
      if (sameSpot(finished.point, floor.nodes[index])) return
      if (!Object.hasOwn(useHouse.getState().doc.floors, floor.id)) return
      useHouse.getState().commit('Move floor point', (draft) => {
        draft.floors[floor.id].nodes = finished.nodes
      })
    }
    const stop = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', release)
      stopCurrent.current = null
      setDrag(null)
    }

    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', release)
    stopCurrent.current = stop
  }

  return { drag, grab }
}
