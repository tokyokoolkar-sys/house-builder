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
  /**
   * Only for a tool with something to press above the ground, such as a roof's edge: asked where the pointer's ray meets the
   * plane off the lot, or above the horizon not at all. The point it gives stands in for the ground's in the other handlers;
   * null, and a tool without this, hears nothing there.
   */
  elsewhere?: (event: ThreeEvent<PointerEvent | MouseEvent>) => Vec2 | null
}

export interface GroundSubscriber {
  height: number
  /**
   * While any subscriber is exclusive, presses, releases and clicks on the ground go to the exclusive ones only (a
   * modal pick, such as the reference image's two scale points, that the active tool must not also act on). Hover
   * moves still reach everyone, so a tool's ghost keeps following the pointer.
   */
  exclusive?: boolean
  handlers: RefObject<GroundHandlers>
  point: RefObject<Vec2 | null>
}

/** Read by GroundCatcher, which owns the actual R3F events. */
export const groundSubscribers = new Set<GroundSubscriber>()

/** Who hears a press, release or click: the exclusive subscribers while there are any, else all. */
export function pressListeners(): GroundSubscriber[] {
  const all = [...groundSubscribers]
  const only = all.filter((subscriber) => subscriber.exclusive)
  return only.length > 0 ? only : all
}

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
export function useGroundPointer(height = 0, handlers: GroundHandlers = {}, exclusive = false): RefObject<Vec2 | null> {
  const latest = useRef(handlers)
  const point = useRef<Vec2 | null>(null)
  useLayoutEffect(() => {
    latest.current = handlers
  })
  useEffect(() => {
    const subscriber = { height, handlers: latest, point, exclusive }
    groundSubscribers.add(subscriber)
    return () => void groundSubscribers.delete(subscriber)
  }, [height, exclusive])
  return point
}
