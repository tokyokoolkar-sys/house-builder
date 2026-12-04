import type { ThreeEvent } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react'
import type { Vec2 } from '../core/types'

export interface GroundHandlers {
  /** left button pressed over the lot */
  onDown?: (point: Vec2, event: ThreeEvent<PointerEvent>) => void
  /** hovering over the lot, or anywhere while the left button drags */
  onMove?: (point: Vec2, event: ThreeEvent<PointerEvent>) => void
  /** left button released; the point may be off the lot, so clamp it */
  onUp?: (point: Vec2, event: ThreeEvent<PointerEvent>) => void
  /** left click over the lot; event.delta is how far the pointer travelled, in px */
  onClick?: (point: Vec2, event: ThreeEvent<MouseEvent>) => void
}

export interface GroundSubscriber {
  height: number
  handlers: RefObject<GroundHandlers>
  point: RefObject<Vec2 | null>
}

/** Read by GroundCatcher, which owns the actual R3F events. */
export const groundSubscribers = new Set<GroundSubscriber>()

/**
 * The pointer on the horizontal plane y = height, left button only. Subscribes
 * while mounted: Layers are always mounted, so either mount the subscribing
 * component only while your tool is active, or check the tool in each handler.
 *
 * Points are not snapped or clamped. A mesh nearer the camera that calls
 * stopPropagation() in an event keeps that event from reaching the ground.
 *
 * Returns the latest hover or drag point (null while off the lot); read it in
 * useFrame, it does not re-render.
 */
export function useGroundPointer(height = 0, handlers: GroundHandlers = {}): RefObject<Vec2 | null> {
  const latest = useRef(handlers)
  const point = useRef<Vec2 | null>(null)
  useLayoutEffect(() => {
    latest.current = handlers
  })
  useEffect(() => {
    const subscriber = { height, handlers: latest, point }
    groundSubscribers.add(subscriber)
    return () => void groundSubscribers.delete(subscriber)
  }, [height])
  return point
}
