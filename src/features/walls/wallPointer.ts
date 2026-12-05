// The pointer on wall meshes, for tools that work on walls (openings, paint).
import type { ThreeEvent } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react'
import { activeLevel } from '../../core/levels'
import { useHouse } from '../../core/store'
import { useUI } from '../../core/ui'
import type { WallHit } from './wallMath'

export interface WallPointerHandlers {
  /** hovering a wall; null when the pointer leaves it */
  onMove?: (hit: WallHit | null) => void
  /** left click on a wall; event.delta is how far the pointer travelled, in px */
  onClick?: (hit: WallHit, event: ThreeEvent<MouseEvent>) => void
}

const subscribers = new Set<RefObject<WallPointerHandlers>>()

/**
 * The hit as tools see it: only walls of the active level count, and `y` is measured from
 * that level's floor (world y minus the level's base). Null for any other wall.
 */
export function onActiveLevel(hit: WallHit): WallHit | null {
  const { doc } = useHouse.getState()
  const level = activeLevel(doc, useUI.getState().activeLevelId)
  if (doc.walls[hit.wallId]?.levelId !== level.id) return null
  return { ...hit, y: hit.y - level.base }
}

export function emitWallMove(hit: WallHit | null): void {
  const seen = hit && onActiveLevel(hit)
  for (const { current } of [...subscribers]) current.onMove?.(seen)
}

export function emitWallClick(hit: WallHit, event: ThreeEvent<MouseEvent>): void {
  const seen = onActiveLevel(hit)
  if (!seen) return
  for (const { current } of [...subscribers]) current.onClick?.(seen, event)
}

/**
 * Subscribes while mounted and enabled. Handlers see only the active level's walls, with
 * `hit.y` from that level's floor. Walls only report the pointer while the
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
