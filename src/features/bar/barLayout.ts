// v55 (SPEC v55 rule 37): the sizes the bar's place depends on. They are measured when one of them changes and only read in the
// frame loop: reading a size there would have the browser lay the page out again every frame.

import { SIDE_GAP } from './barPlace'
import type { ScreenPoint } from './panelPlace'

/** What of the page the bar goes by; the whole overlay is the window. */
type Part = 'hud' | 'top' | 'levels' | 'tools' | 'strip' | 'more' | 'bar'

export interface BarLayout {
  bar: { width: number; height: number }
  view: { width: number; height: number }
  /** the right end of the storeys, or of More */
  left: number
  /** the bottom of the top bar */
  ceiling: number
  /** the top of the row of tools, or of the strip over it */
  floor: number
}

export const layout: BarLayout = { bar: { width: 0, height: 0 }, view: { width: 0, height: 0 }, left: 0, ceiling: 0, floor: 0 }

/** between things that stand over one another */
const GAP = 12

const elements = new Map<Part, HTMLElement>()
let observer: ResizeObserver | null = null
let docked = false

const right = (element: HTMLElement | undefined) => (element ? element.offsetLeft + element.offsetWidth : 0)

function measure(): void {
  const hud = elements.get('hud')
  if (!hud) return
  const { offsetWidth: width, offsetHeight: height } = hud
  const [top, tools, strip, bar] = (['top', 'tools', 'strip', 'bar'] as const).map((part) => elements.get(part))
  layout.view = { width, height }
  layout.ceiling = top ? top.offsetTop + top.offsetHeight : 0
  layout.floor = strip?.offsetTop ?? tools?.offsetTop ?? height
  layout.left = Math.max(right(elements.get('levels')), right(elements.get('more')))
  layout.bar = { width: bar?.offsetWidth ?? 0, height: bar?.offsetHeight ?? 0 }
  // What else stands in the middle at the bottom stands over these: the toasts, and More in a window with no room beside them.
  const over = height - layout.floor + GAP + (docked ? layout.bar.height + GAP : 0)
  hud.style.setProperty('--above-bar', `${over}px`)
  // Where the bar does not fit in one row beside More it goes on in a second (bar.css).
  hud.style.setProperty('--bar-room', `${width - layout.left - 2 * SIDE_GAP}px`)
}

/** The ref of one of the parts: from then on its size, and that it is there, count. */
export const measured = (part: Part) => (element: HTMLElement | null) => {
  if (!element) return
  observer ??= new ResizeObserver(measure)
  elements.set(part, element)
  observer.observe(element)
  measure()
  return () => {
    observer?.unobserve(element)
    if (elements.get(part) === element) elements.delete(part)
    measure()
  }
}

let outline: () => readonly ScreenPoint[] = () => []

/** The outermost points on screen of the bar's thing and its arrows, as they are now: asked as a panel opens, not kept every frame. */
export const thingOutline = (): readonly ScreenPoint[] => outline()

/** BarTracker's, for as long as it is there. */
export function giveOutline(next: () => readonly ScreenPoint[]): () => void {
  outline = next
  return () => {
    if (outline === next) outline = () => []
  }
}

/** The bar while there is one, for the tracker to move. */
export const barElement = (): HTMLElement | null => elements.get('bar') ?? null

/** Whether the bar stands over the row of tools, where the toasts have to clear it. */
export function setDocked(next: boolean): void {
  if (next === docked) return
  docked = next
  measure()
}
