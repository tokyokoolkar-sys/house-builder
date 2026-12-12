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
  /** v20 rule 7: a finger pressed on a wall (a finger has no hover, so the press is the first a tool hears of it) */
  onDown?: (hit: WallHit, event: ThreeEvent<PointerEvent>) => void
  /** v20 rule 7: a finger released over a wall */
  onUp?: (hit: WallHit, event: ThreeEvent<PointerEvent>) => void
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

/** A finger's press on a wall (v20 rule 7); a mouse's is never reported. */
export function emitWallDown(hit: WallHit, event: ThreeEvent<PointerEvent>): void {
  const seen = onActiveLevel(hit)
  if (!seen) return
  for (const { current } of [...subscribers]) current.onDown?.(seen, event)
}

/** A finger's release over a wall (v20 rule 7); a mouse's is never reported. */
export function emitWallUp(hit: WallHit, event: ThreeEvent<PointerEvent>): void {
  const seen = onActiveLevel(hit)
  if (!seen) return
  for (const { current } of [...subscribers]) current.onUp?.(seen, event)
}

/**
 * Subscribes while mounted and enabled. Handlers see only the active level's walls, with
 * `hit.y` from that level's floor. Walls only report the pointer while the
 * tool is 'opening' or 'shape', and then keep it from reaching the ground.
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
