// The pointer on wall meshes, for tools that work on walls (openings, paint).
import type { ThreeEvent } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react'
import type { WallHit } from './wallMath'

export interface WallPointerHandlers {
  /** hovering a wall; null when the pointer leaves it */
  onMove?: (hit: WallHit | null) => void
  /** left click on a wall; event.delta is how far the pointer travelled, in px */
  onClick?: (hit: WallHit, event: ThreeEvent<MouseEvent>) => void
}

const subscribers = new Set<RefObject<WallPointerHandlers>>()

export function emitWallMove(hit: WallHit | null): void {
  for (const { current } of [...subscribers]) current.onMove?.(hit)
}

export function emitWallClick(hit: WallHit, event: ThreeEvent<MouseEvent>): void {
  for (const { current } of [...subscribers]) current.onClick?.(hit, event)
}

/**
 * Subscribes while mounted and enabled. Walls only report the pointer while the
 * tool is 'opening' or 'paint', and then keep it from reaching the ground.
 */
export function useWallPointer(enabled: boolean, handlers: WallPointerHandlers): void {
  const latest = useRef(handlers)
  useLayoutEffect(() => {
    latest.current = handlers
  })
  useEffect(() => {
    if (!enabled) return
    subscribers.add(latest)
    return () => void subscribers.delete(latest)
  }, [enabled])
}
