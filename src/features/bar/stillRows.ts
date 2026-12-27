// v55 (SPEC v55 rule 45): the row of More that is being pressed stays under the pointer when a line over it comes or goes. The
// card stands on its lower edge, so while it is not full nothing over a row can move it; a full one scrolls, and there it can.
import { useLayoutEffect, type RefObject } from 'react'

/** What of an element is asked here; a page's own has it all. */
interface Row {
  isConnected: boolean
  getBoundingClientRect: () => { top: number }
}
interface FullCard {
  scrollTop: number
  readonly scrollHeight: number
  readonly clientHeight: number
  readonly offsetHeight: number
  readonly style: { maxHeight: string }
  getBoundingClientRect: () => { bottom: number }
}

export interface PressedRow {
  row: Row
  /** how far its top is over the card's lower edge, which stays where it is when the window or the card changes */
  up: number
  /** whether the card scrolled then */
  full: boolean
}

const upOf = (card: FullCard, row: Row) => card.getBoundingClientRect().bottom - row.getBoundingClientRect().top

export const pressedRow = (card: FullCard, row: Row): PressedRow => ({ row, up: upOf(card, row), full: card.scrollHeight > card.clientHeight })

/** Called when the card's lines have changed and nothing is drawn yet. */
export function keepRow(card: FullCard, { row, up, full }: PressedRow): void {
  // As high as it may be again: a line that came may find its room over the others.
  card.style.maxHeight = ''
  card.scrollTop += up - upOf(card, row)
  // Scrolled to its top it cannot bring the rows down any further: then its upper edge comes down with them.
  const high = upOf(card, row) - up
  if (full && high > 0.5) card.style.maxHeight = `min(${card.offsetHeight - high}px, var(--tall))`
}

/** For as long as the card is there. A press is told by whatever makes it: the mouse, a finger, or a key on what has the focus. */
export function useStillRows(ref: RefObject<HTMLElement | null>): void {
  useLayoutEffect(() => {
    const card = ref.current
    if (!card) return
    let held: PressedRow | null = null
    const press = ({ target }: Event) => void (held = target instanceof Element && target !== card ? pressedRow(card, target) : null)
    // Scrolled by the user, the row is where they brought it.
    const again = () => void (held = held?.row.isConnected ? pressedRow(card, held.row) : null)
    // Told after React has changed the page and before the browser draws it.
    const lines = new MutationObserver(() => {
      if (held?.row.isConnected) keepRow(card, held)
      again()
    })
    lines.observe(card, { childList: true, characterData: true, subtree: true })
    // Captured: before the button's own handler changes anything. pointerdown too, for it is what commits a number being typed.
    const presses = ['pointerdown', 'keydown', 'click']
    for (const type of presses) card.addEventListener(type, press, true)
    card.addEventListener('scroll', again)
    return () => {
      lines.disconnect()
      for (const type of presses) card.removeEventListener(type, press, true)
      card.removeEventListener('scroll', again)
    }
  }, [ref])
}
