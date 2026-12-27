// The rows of More under the pointer (SPEC v55 rule 45). Node lays no page out, so the card here is a sum: it stands on its lower
// edge, grows upwards to its limit and scrolls from there on.
import { describe, expect, it } from 'vitest'
import { keepRow, pressedRow } from './stillRows'

const BOTTOM = 640
const LIMIT = 440
/** a warning of two lines with the space over it */
const WARNING = 60

/** Lines `over` a row of 44 px and lines `under` it, heights in px. */
function cardOf(over: number, under: number, limit = LIMIT) {
  let scrolled = 0
  const card = {
    over,
    under,
    style: { maxHeight: '' },
    get scrollHeight() {
      return Math.max(card.over + 44 + card.under, card.clientHeight)
    },
    get clientHeight() {
      const lowered = /^min\((.*)px, var\(--tall\)\)$/.exec(card.style.maxHeight)
      return Math.min(card.over + 44 + card.under, limit, lowered ? Number(lowered[1]) : Infinity)
    },
    get offsetHeight() {
      return card.clientHeight
    },
    get scrollTop() {
      return (scrolled = Math.min(scrolled, card.scrollHeight - card.clientHeight))
    },
    set scrollTop(to: number) {
      scrolled = Math.max(0, to)
    },
    getBoundingClientRect: () => ({ bottom: BOTTOM }),
  }
  const row = { isConnected: true, getBoundingClientRect: () => ({ top: BOTTOM - card.clientHeight - card.scrollTop + card.over }) }
  const top = () => row.getBoundingClientRect().top
  /** A press on the row that changes the lines over it, or under it. */
  const press = (change: { over?: number; under?: number }) => {
    const held = pressedRow(card, row)
    card.over += change.over ?? 0
    card.under += change.under ?? 0
    keepRow(card, held)
  }
  return { card, top, press }
}

describe('a line over the pressed row', () => {
  it('goes: a full card at its top comes down with its rows, and leaves no gap', () => {
    const { card, top, press } = cardOf(40 + WARNING, 400)
    const was = top()
    press({ over: -WARNING })
    expect(top()).toBe(was)
    expect(card.scrollTop).toBe(0)
    expect(card.clientHeight).toBe(LIMIT - WARNING)
  })

  it('goes: one with less to scroll than the line was high comes down by that much only', () => {
    // 524 px of lines in 440: without the warning 24 px over the limit; another 40 px less and all of it has room.
    for (const under of [380, 340]) {
      const { top, press } = cardOf(40 + WARNING, under)
      const was = top()
      press({ over: -WARNING })
      expect(top()).toBe(was)
    }
  })

  it('goes: a card scrolled further than the line was high scrolls back by it and stays as high as it was', () => {
    const { card, top, press } = cardOf(200, 400)
    card.scrollTop = 150
    const was = top()
    press({ over: -WARNING })
    expect(top()).toBe(was)
    expect(card.scrollTop).toBe(150 - WARNING)
    expect(card.style.maxHeight).toBe('')
  })

  it('goes: a card scrolled less than that does both', () => {
    const { card, top, press } = cardOf(200, 400)
    card.scrollTop = 25
    const was = top()
    press({ over: -WARNING })
    expect(top()).toBe(was)
    expect(card.scrollTop).toBe(0)
    expect(card.clientHeight).toBe(LIMIT - WARNING + 25)
  })

  it('comes: the card scrolls on by it, and one that had come down goes up again first', () => {
    const full = cardOf(100, 400)
    const was = full.top()
    full.press({ over: WARNING })
    expect(full.top()).toBe(was)
    const { card, top, press } = cardOf(40 + WARNING, 400)
    const before = top()
    for (const change of [-WARNING, WARNING, -WARNING, WARNING]) {
      press({ over: change })
      expect(top()).toBe(before)
    }
    // Nothing of it is out of sight in the end.
    expect(card.scrollTop).toBe(0)
    expect(card.clientHeight).toBe(LIMIT)
  })

  it('comes or goes in a card that is not full: nothing of the card is touched', () => {
    const { card, top, press } = cardOf(40, 200, 1200)
    const was = top()
    for (const change of [WARNING, -WARNING]) {
      press({ over: change })
      expect(top()).toBe(was)
      expect([card.scrollTop, card.style.maxHeight]).toEqual([0, ''])
      expect(card.clientHeight).toBe(card.over + 44 + card.under)
    }
  })
})

it('a line that comes under the pressed row of a card that is not full stays in sight', () => {
  const { card, press } = cardOf(40, 200)
  press({ under: 74 })
  expect(card.style.maxHeight).toBe('')
  expect(card.clientHeight).toBe(40 + 44 + 274)
})
