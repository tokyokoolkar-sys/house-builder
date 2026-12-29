// v57 (SPEC v57 rule 15): the place nearest to where something would stand, clear of the page's panels: for the messages and for what the
// labels in the scene say. Pure, in pixels of the window.
import type { ScreenRect } from './barPlace'

export interface FreePlaceInput {
  /** where its middle would be of itself */
  at: { x: number; y: number }
  size: { width: number; height: number }
  blocks: readonly ScreenRect[]
  /** it stays inside this */
  view: ScreenRect
  /** what it keeps between itself and a block */
  gap: number
}

const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(value, high))

/** The nearest place with nothing in the way; null when there is none. */
export function freePlace({ at, size: { width, height }, blocks, view, gap }: FreePlaceInput): ScreenRect | null {
  const [low, high] = [
    { x: view.left + width / 2, y: view.top + height / 2 },
    { x: view.right - width / 2, y: view.bottom - height / 2 },
  ]
  if (low.x > high.x || low.y > high.y) return null
  // Its middle keeps out of each block made larger by half of it, so that only a point is left to place.
  const kept = blocks.map(({ left, top, right, bottom }) => ({ left: left - gap - width / 2, top: top - gap - height / 2, right: right + gap + width / 2, bottom: bottom + gap + height / 2 }))
  const free = (x: number, y: number) => !kept.some(({ left, top, right, bottom }) => x > left && x < right && y > top && y < bottom)
  const rect = (x: number, y: number): ScreenRect => ({ left: x - width / 2, top: y - height / 2, right: x + width / 2, bottom: y + height / 2 })
  const home = { x: clamp(at.x, low.x, high.x), y: clamp(at.y, low.y, high.y) }
  if (free(home.x, home.y)) return rect(home.x, home.y)
  // The nearest free point is straight across an edge of one of them, or where the edges of two meet.
  const xs = [home.x, ...kept.flatMap(({ left, right }) => [left, right])].filter((x) => x >= low.x && x <= high.x)
  const ys = [home.y, ...kept.flatMap(({ top, bottom }) => [top, bottom])].filter((y) => y >= low.y && y <= high.y)
  let best: { x: number; y: number; far: number } | null = null
  for (const x of xs) {
    for (const y of ys) {
      const far = Math.hypot(x - at.x, y - at.y)
      if ((!best || far < best.far) && free(x, y)) best = { x, y, far }
    }
  }
  return best && rect(best.x, best.y)
}
