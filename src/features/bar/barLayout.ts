// v55 (SPEC v55 rule 37): the sizes the bar's place depends on. They are measured when one of them changes and only read in the
// frame loop: reading a size there would have the browser lay the page out again every frame.

import { SIDE_GAP, type ScreenRect } from './barPlace'
import { freePlace } from './freePlace'
import type { ScreenPoint } from './panelPlace'

/** What of the page the bar goes by; the whole overlay is the window. v57: the old card, the texture panel, the top bar's open panel and what opens out of the bar are only in the way of the numbers. */
type Part = 'hud' | 'top' | 'levels' | 'tools' | 'strip' | 'more' | 'wide' | 'bar' | 'card' | 'textures' | 'brief' | 'menu' | 'pop' | 'messages'

export interface BarLayout {
  bar: { width: number; height: number }
  view: { width: number; height: number }
  /** the right end of the storeys, or of More */
  left: number
  /** v57: the left end of the wide panel, or of the window's right edge */
  right: number
  /** v57: the left end and the bottom of a challenge's brief, in the corner under the top bar */
  corner: { left: number; bottom: number } | null
  /** the bottom of the top bar */
  ceiling: number
  /** the top of the row of tools, or of the strip over it */
  floor: number
  /** v57 (SPEC v57 rule 15): the page's panels, which the numbers in the scene keep clear of */
  panels: ScreenRect[]
  /** the list or picker that is open, from the bar's corner */
  pop: ScreenRect | null
  /** where the messages stand; null while there is none */
  message: ScreenRect | null
}

export const layout: BarLayout = { bar: { width: 0, height: 0 }, view: { width: 0, height: 0 }, left: 0, right: 0, corner: null, ceiling: 0, floor: 0, panels: [], pop: null, message: null }

/** between things that stand over one another */
const GAP = 12

const elements = new Map<Part, HTMLElement>()
let observer: ResizeObserver | null = null
let docked = false
let barAt: { x: number; y: number } | null = null
/** how far down the top bar's open panel may reach, for a message to have room under it; null: as far as there is room */
let menuEnd: number | null = null
/** the strip is behind the top bar's open panel, and out of sight for as long */
let stripUnder = false

const right = (element: HTMLElement | undefined) => (element ? element.offsetLeft + element.offsetWidth : 0)

const PANELS = ['top', 'levels', 'tools', 'strip', 'more', 'wide', 'card', 'textures', 'brief', 'menu'] as const

/**
 * The strip, the line in its place and the row of tools are put in the middle by a shift their offsets do not tell. They only rise as
 * they come, so where they start from the left on screen is already where they will.
 */
function shiftedIn(element: HTMLElement, corner: HTMLElement): ScreenRect {
  const { top, bottom } = rectIn(element, corner)
  const left = element.getBoundingClientRect().left - corner.getBoundingClientRect().left
  return { left, top, right: left + element.offsetWidth, bottom }
}

/** An element from the corner of one it lies in; its own offsets, for what grows in is not yet as large on screen as it will be. */
function rectIn(element: HTMLElement, corner: HTMLElement): ScreenRect {
  let [left, top] = [0, 0]
  for (let one: Element | null = element; one instanceof HTMLElement && one !== corner; one = one.offsetParent) [left, top] = [left + one.offsetLeft, top + one.offsetTop]
  return { left, top, right: left + element.offsetWidth, bottom: top + element.offsetHeight }
}

const overlap = (a: ScreenRect, b: ScreenRect) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom

/** how wide a message may be, the widest it finds room for: narrower it goes on in more lines */
const MESSAGE_WIDTHS = [null, 480, 340, 240]
/** the top bar's panel is never cut shorter than this for one */
const LEAST_MENU = 160

/**
 * The messages stand in the middle over the strip, or where the nearest free place is, so that they never lie on words. With no free
 * place at all the top bar's open panel ends higher, for as long as they are there.
 */
function placeMessages(hud: HTMLElement): void {
  const box = elements.get('messages')
  const menu = elements.get('menu')
  layout.message = null
  if (!box?.childElementCount || !menu) setMenuEnd(hud, null)
  if (!box?.childElementCount) return
  const { width, height } = layout.view
  const floor = stripUnder ? (elements.get('tools')?.offsetTop ?? height) : layout.floor
  const view = { left: SIDE_GAP, top: SIDE_GAP, right: width - SIDE_GAP, bottom: height - SIDE_GAP }
  const find = (): ScreenRect | null => {
    for (const most of MESSAGE_WIDTHS) {
      box.style.maxWidth = most === null ? '' : `${most}px`
      const size = { width: box.offsetWidth, height: box.offsetHeight }
      const free = freePlace({ at: { x: width / 2, y: floor - GAP - size.height / 2 }, size, blocks: inTheWay(), view, gap: GAP })
      if (free) return free
    }
    box.style.maxWidth = ''
    return null
  }
  let free = find()
  if (!free && menu) {
    setMenuEnd(hud, Math.max(rectIn(menu, hud).top + LEAST_MENU, floor - 2 * GAP - box.offsetHeight))
    layout.panels = panelsIn(hud)
    free = find()
  }
  if (!free) return void (box.style.left = box.style.bottom = box.style.translate = '')
  box.style.translate = 'none'
  box.style.left = `${free.left}px`
  box.style.bottom = `${height - free.bottom}px`
  layout.message = free
}

function setMenuEnd(hud: HTMLElement, next: number | null): void {
  if (next === menuEnd) return
  menuEnd = next
  if (next === null) hud.style.removeProperty('--menu-end')
  else hud.style.setProperty('--menu-end', `${next}px`)
}

const panelsIn = (hud: HTMLElement): ScreenRect[] =>
  PANELS.flatMap((part) => {
    const element = elements.get(part)
    if (!element || (part === 'strip' && stripUnder)) return []
    return part === 'strip' || part === 'tools' ? shiftedIn(element, hud) : rectIn(element, hud)
  })

function measure(): void {
  const hud = elements.get('hud')
  if (!hud) return
  const { offsetWidth: width, offsetHeight: height } = hud
  const [top, tools, strip, bar] = (['top', 'tools', 'strip', 'bar'] as const).map((part) => elements.get(part))
  layout.view = { width, height }
  layout.ceiling = top ? top.offsetTop + top.offsetHeight : 0
  layout.floor = strip?.offsetTop ?? tools?.offsetTop ?? height
  layout.left = Math.max(right(elements.get('levels')), right(elements.get('more')))
  layout.right = elements.get('wide')?.offsetLeft ?? width
  const brief = elements.get('brief')
  layout.corner = brief ? { left: brief.offsetLeft, bottom: brief.offsetTop + brief.offsetHeight } : null
  layout.bar = { width: bar?.offsetWidth ?? 0, height: bar?.offsetHeight ?? 0 }
  const menu = elements.get('menu')
  // One that ends higher for a message is over the strip as before, or the two would take turns.
  if (!menu || !strip) stripUnder = false
  else if (menuEnd === null) stripUnder = overlap(rectIn(menu, hud), shiftedIn(strip, hud))
  hud.toggleAttribute('data-strip-under', stripUnder)
  layout.panels = panelsIn(hud)
  const pop = elements.get('pop')
  layout.pop = pop && bar ? rectIn(pop, bar) : null
  if (!bar) barAt = null
  // What else stands in the middle at the bottom stands over these: the toasts, and More in a window with no room beside them.
  const over = height - layout.floor + GAP + (docked ? layout.bar.height + GAP : 0)
  hud.style.setProperty('--above-bar', `${over}px`)
  // More ends under the storeys, however many there are; the open card of one stands beside them.
  const stack = elements.get('levels')
  if (stack) hud.style.setProperty('--under-levels', `${stack.offsetTop + ((stack.firstElementChild as HTMLElement | null)?.offsetHeight ?? 0) + GAP}px`)
  // Where the bar does not fit in one row beside More it goes on in a second (bar.css).
  hud.style.setProperty('--bar-room', `${layout.right - layout.left - 2 * SIDE_GAP}px`)
  placeMessages(hud)
}

/** There are other messages than before. */
export const messagesChanged = (): void => measure()

/** The ref of one of the parts: from then on its size, and that it is there, count. */
export const measured = (part: Part) => (element: HTMLElement | null) => {
  if (!element) return
  observer ??= new ResizeObserver(measure)
  elements.set(part, element)
  // The messages are given their width here: watched, each time would call the next. Toasts says when there are others.
  if (part !== 'messages') observer.observe(element)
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

/** v57: where the bar stands, by its tracker; null while it is out of sight. */
export const setBarAt = (at: { x: number; y: number } | null): void => void (barAt = at)

/** v57 (SPEC v57 rule 15): what of the page the numbers in the scene keep clear of, the bar where it stands now. */
export function inTheWay(): ScreenRect[] {
  if (!barAt) return layout.panels
  const { x, y } = barAt
  const { bar, pop } = layout
  const rects = [...layout.panels, { left: x, top: y, right: x + bar.width, bottom: y + bar.height }]
  if (pop) rects.push({ left: x + pop.left, top: y + pop.top, right: x + pop.right, bottom: y + pop.bottom })
  return rects
}

/** Whether the bar stands over the row of tools, where the toasts have to clear it. */
export function setDocked(next: boolean): void {
  if (next === docked) return
  docked = next
  measure()
}
