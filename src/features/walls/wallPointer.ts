// The pointer on wall meshes, for tools that work on walls (openings, paint).
import type { ThreeEvent } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react'
import { activeLevel, levelBase } from '../../core/levels'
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

interface Subscriber {
  handlers: RefObject<WallPointerHandlers>
  /** v44 (SPEC v44 E1): it takes the walls of every shown level, not only the active one's */
  anyLevel: boolean
}

const subscribers = new Set<Subscriber>()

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

/** v44 (SPEC v44 E1): the hit as a tool taking any shown level's walls sees it, `y` from that wall's own level's floor. */
export function onItsLevel(hit: WallHit): WallHit | null {
  const { doc } = useHouse.getState()
  const wall = doc.walls[hit.wallId]
  return wall ? { ...hit, y: hit.y - levelBase(doc, wall.levelId) } : null
}

/** Each subscriber with the hit as it sees it, those that see none left out. */
function seen(hit: WallHit): { handlers: WallPointerHandlers; hit: WallHit }[] {
  const [active, any] = [onActiveLevel(hit), onItsLevel(hit)]
  return [...subscribers].flatMap(({ handlers: { current }, anyLevel }) => {
    const one = anyLevel ? any : active
    return one ? [{ handlers: current, hit: one }] : []
  })
}

export function emitWallMove(hit: WallHit | null): void {
  if (!hit) {
    for (const { handlers } of [...subscribers]) handlers.current.onMove?.(null)
    return
  }
  // A subscriber that does not see this wall hears that the pointer left the walls it sees.
  const seeing = new Map(seen(hit).map((one) => [one.handlers, one.hit]))
  for (const { handlers } of [...subscribers]) handlers.current.onMove?.(seeing.get(handlers.current) ?? null)
}

export function emitWallClick(hit: WallHit, event: ThreeEvent<MouseEvent>): void {
  for (const one of seen(hit)) one.handlers.onClick?.(one.hit, event)
}

/** A finger's press on a wall (v20 rule 7); a mouse's is never reported. */
export function emitWallDown(hit: WallHit, event: ThreeEvent<PointerEvent>): void {
  for (const one of seen(hit)) one.handlers.onDown?.(one.hit, event)
}

/** A finger's release over a wall (v20 rule 7); a mouse's is never reported. */
export function emitWallUp(hit: WallHit, event: ThreeEvent<PointerEvent>): void {
  for (const one of seen(hit)) one.handlers.onUp?.(one.hit, event)
}

/**
 * Subscribes while mounted and enabled. Handlers see only the active level's walls, with
 * `hit.y` from that level's floor; v44 (SPEC v44 E1): with `anyLevel`, the walls of every shown level, `hit.y` from
 * the wall's own level's floor. Walls only report the pointer while the tool is 'opening' (every shown level's) or
 * 'shape' (the active level's), and then keep it from reaching the ground.
 */
export function useWallPointer(enabled: boolean, handlers: WallPointerHandlers, { anyLevel = false } = {}): void {
  const latest = useRef(handlers)
  useLayoutEffect(() => {
    latest.current = handlers
  })
  useEffect(() => {
    if (!enabled) return
    const subscriber = { handlers: latest, anyLevel }
    subscribers.add(subscriber)
    return () => void subscribers.delete(subscriber)
  }, [enabled, anyLevel])
}
