// v55 (SPEC v55 rule 45): the row of More that is being pressed stays under the pointer when a line over it comes or goes. The
// card stands on its lower edge, so while it is not full nothing over a row can move it; a full one scrolls, and there it can.
import { useLayoutEffect, type RefObject } from 'react'

/** What of an element is asked here; a page's own has it all. */
interface Placed {
  isConnected: boolean
  getBoundingClientRect: () => { top: number; bottom: number }
}
/** A warning in the card. */
interface Line extends Placed {
  readonly style: { top: string }
  toggleAttribute: (name: string, on: boolean) => unknown
}
interface FullCard {
  scrollTop: number
  readonly scrollHeight: number
  readonly clientHeight: number
  readonly style: { maxHeight: string }
  getBoundingClientRect: () => { top: number; bottom: number }
}

export interface PressedRow {
  row: Placed
  /** how far its top is over the card's lower edge, which stays where it is when the window or the card changes */
  up: number
  /** whether the card scrolled then */
  full: boolean
}

/** the room round a warning that stands aside, and the card's padding, px (hud.css) */
const GAP = 8
const PADDING = 16

const upOf = (card: FullCard, row: Placed) => card.getBoundingClientRect().bottom - row.getBoundingClientRect().top

export const pressedRow = (card: FullCard, row: Placed): PressedRow => ({ row, up: upOf(card, row), full: card.scrollHeight > card.clientHeight })

/** Called when the card's lines have changed and nothing is drawn yet. */
export function keepRow(card: FullCard, { row, up, full }: PressedRow): void {
  // As high as it may be again: a line that came may find its room over the others.
  card.style.maxHeight = ''
  card.scrollTop += up - upOf(card, row)
  // Scrolled to its top it cannot bring the rows down any further: then its upper edge comes down with them, and as all its
  // lines are over the row from there on, the row stays in it.
  const high = upOf(card, row) - up
  const { top, bottom } = card.getBoundingClientRect()
  if (full && high > 0.5) card.style.maxHeight = `${bottom - top - high}px`
}

/**
 * The warnings that came and are scrolled out over the card's top: they stand over its lines at the top, or at the bottom where
 * the pressed row is in the way there. One that has room at neither end stays out of sight: the row goes first. Gives those back
 * that stand aside or would.
 */
export function showCome<L extends Line>(card: FullCard, row: Placed, come: readonly L[]): L[] {
  const there = come.filter((line) => line.isConnected)
  for (const line of there) line.toggleAttribute('data-aside', false)
  const edge = card.getBoundingClientRect()
  const pressed = row.getBoundingClientRect()
  let [over, under] = [GAP, PADDING]
  return there
    .map((line) => ({ line, at: line.getBoundingClientRect() }))
    .filter(({ at }) => at.top < edge.top)
    .map(({ line, at }) => {
      const high = at.bottom - at.top
      const above = over + high + GAP <= pressed.top - edge.top
      const below = under + high + GAP <= edge.bottom - pressed.bottom
      // A line sticks from the card's padding on, so that is taken off.
      if (above) line.style.top = `${over - PADDING}px`
      else if (below) line.style.top = `${card.clientHeight - under - high - PADDING}px`
      if (above) over += high + GAP
      else if (below) under += high + GAP
      line.toggleAttribute('data-aside', above || below)
      return line
    })
}

/** For as long as the card is there. A press is told by whatever makes it: the mouse, a finger, or a key on what has the focus. */
export function useStillRows(ref: RefObject<HTMLElement | null>): void {
  useLayoutEffect(() => {
    const card = ref.current
    if (!card) return
    let held: PressedRow | null = null
    let come: HTMLElement[] = []
    /** where the card was scrolled to here, to tell the user's own scrolling */
    let scrolled = card.scrollTop
    const press = ({ target }: Event) => void (held = target instanceof Element && target !== card ? pressedRow(card, target) : null)
    const again = () => {
      held = held?.row.isConnected ? pressedRow(card, held.row) : null
      scrolled = card.scrollTop
    }
    const scroll = () => {
      if (Math.abs(card.scrollTop - scrolled) < 1) return
      for (const line of come) line.toggleAttribute('data-aside', false)
      come = []
      again()
    }
    // Told after React has changed the page and before the browser draws it.
    const lines = new MutationObserver((changes) => {
      if (held?.row.isConnected) {
        keepRow(card, held)
        for (const { addedNodes } of changes) for (const node of addedNodes) if (node instanceof HTMLElement && node.matches('.bar-problem')) come.push(node)
        come = showCome(card, held.row, come)
      }
      again()
    })
    lines.observe(card, { childList: true, characterData: true, subtree: true })
    // In another window size the card is as high as that lets it be.
    const letGo = () => {
      card.style.maxHeight = ''
      if (held?.row.isConnected) come = showCome(card, held.row, come)
      again()
    }
    // Captured: before the button's own handler changes anything. pointerdown too, for it is what commits a number being typed.
    const presses = ['pointerdown', 'keydown', 'click']
    for (const type of presses) card.addEventListener(type, press, true)
    card.addEventListener('scroll', scroll)
    window.addEventListener('resize', letGo)
    return () => {
      lines.disconnect()
      for (const type of presses) card.removeEventListener(type, press, true)
      card.removeEventListener('scroll', scroll)
      window.removeEventListener('resize', letGo)
    }
  }, [ref])
}
