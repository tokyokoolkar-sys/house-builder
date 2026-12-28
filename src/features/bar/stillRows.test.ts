// The rows of More under the pointer (SPEC v55 rule 45). Node lays no page out, so the card here is a sum: it stands on its lower
// edge, grows upwards to its limit and scrolls from there on.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { keepRow, pressedRow, showCome } from './stillRows'

const BOTTOM = 640
const LIMIT = 440
/** the card's own, which a browser adds to the `top` of a line that sticks in it */
const PADDING = 16
/** a warning of two lines with the space over it */
const WARNING = 60

/** Lines `over` a row of 44 px and lines `under` it, heights in px. */
function cardOf(over: number, under: number, most: number | ((over: number) => number) = LIMIT) {
  const limitOf = () => (typeof most === 'number' ? most : most(card.over))
  let scrolled = 0
  const card = {
    over,
    under,
    style: { maxHeight: '' },
    get scrollHeight() {
      return Math.max(card.over + 44 + card.under, card.clientHeight)
    },
    get clientHeight() {
      const lowered = /^(.*)px$/.exec(card.style.maxHeight)
      return Math.min(card.over + 44 + card.under, limitOf(), lowered ? Number(lowered[1]) : Infinity)
    },
    get scrollTop() {
      return (scrolled = Math.min(scrolled, card.scrollHeight - card.clientHeight))
    },
    set scrollTop(to: number) {
      scrolled = Math.max(0, to)
    },
    getBoundingClientRect: () => ({ top: BOTTOM - card.clientHeight, bottom: BOTTOM }),
  }
  /** A line of the card, `from` px down from the start of its lines. */
  const lineAt = (from: () => number, high: number) => {
    const line = {
      isConnected: true,
      aside: false,
      style: { top: '' },
      toggleAttribute: (_: string, on: boolean) => (line.aside = on),
      getBoundingClientRect: () => {
        const top = BOTTOM - card.clientHeight + (line.aside ? PADDING + parseFloat(line.style.top) : from() - card.scrollTop)
        return { top, bottom: top + high }
      },
    }
    return line
  }
  const row = lineAt(() => card.over, 44)
  const top = () => row.getBoundingClientRect().top
  const inside = () => top() >= BOTTOM - card.clientHeight && top() + 44 <= BOTTOM
  /** A press on the row that changes the lines over it, or under it. */
  const press = (change: { over?: number; under?: number }) => {
    const held = pressedRow(card, row)
    card.over += change.over ?? 0
    card.under += change.under ?? 0
    keepRow(card, held)
  }
  return { card, row, top, inside, press, lineAt }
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

// Scrolled so far that the row is just in sight: a card lowered then for having no warning would leave it behind.
it('the pressed row stays in the card, whatever the style sheet says of a card without a warning', () => {
  const sheet = readFileSync(new URL('./bar.css', import.meta.url), 'utf8')
  const kept = Number(/\.bar-warnings:empty\)[^}]*- (\d+)px/.exec(sheet)?.[1] ?? 0)
  const { card, top, inside, press } = cardOf(75 + WARNING, 400, (over) => (over < 75 + WARNING ? LIMIT - kept : LIMIT))
  card.scrollTop = 75 + WARNING
  const was = top()
  for (const change of [0, -WARNING, 0, WARNING]) {
    press({ over: change })
    expect(top()).toBe(was)
    expect(inside()).toBe(true)
  }
})

describe('a warning that comes over a full card', () => {
  /** The rows from the head on, a press on the one `over` px down after scrolling by `scrolled`, and a warning that comes under the head. */
  function comes(over: number, scrolled: number, limit = LIMIT, warnings = 1) {
    const { card, row, top, press, lineAt } = cardOf(over, 400, limit)
    card.scrollTop = scrolled
    const was = top()
    press({ over: warnings * WARNING })
    const lines = Array.from({ length: warnings }, (_, i) => lineAt(() => 50 + i * WARNING, 52))
    const back = showCome(card, row, lines)
    expect(top()).toBe(was)
    return { card, row, lines, back, seen: lines.map((line) => line.getBoundingClientRect()) }
  }
  const covers = (line: { top: number; bottom: number }, row: { top: number; bottom: number }) => line.bottom > row.top && line.top < row.bottom

  it.each<[string, number, number, number, boolean]>([
    ['at the top of a card at its top', 75, 0, LIMIT, true],
    ['at its top too in a window 600 px high', 75, 0, 310, true],
    ['over a row with just the room for it', 70, 0, LIMIT, true],
    ['at its bottom, where the pressed row is at the top', 200, 200, LIMIT, false],
  ])('is seen %s, and never lies over the pressed row', (_where, over, scrolled, limit, atTop) => {
    const { row, lines, seen } = comes(over, scrolled, limit)
    expect(lines[0].aside).toBe(true)
    expect(seen[0].top).toBeGreaterThanOrEqual(BOTTOM - limit)
    expect(seen[0].bottom).toBeLessThanOrEqual(BOTTOM)
    expect(covers(seen[0], row.getBoundingClientRect())).toBe(false)
    expect(seen[0].bottom <= row.getBoundingClientRect().top).toBe(atTop)
  })

  it('two at once stand one under the other or at both ends', () => {
    for (const [over, scrolled] of [[200, 0], [150, 70], [200, 200]]) {
      const { row, seen, lines } = comes(over, scrolled, LIMIT, 2)
      // Where the first is in sight by itself it stays in its place.
      if (scrolled) expect(lines.map((line) => line.aside)).toEqual([true, true])
      expect(covers(seen[0], seen[1])).toBe(false)
      for (const line of seen) expect(covers(line, row.getBoundingClientRect())).toBe(false)
    }
  })

  it('stays out of sight where only the pressed row has room, and is asked again', () => {
    const { lines, back } = comes(75, 55, 90)
    expect(lines[0].aside).toBe(false)
    expect(back).toEqual(lines)
  })

  it('goes back to its own place as soon as that is in sight, and is forgotten once it is gone', () => {
    const { card, row, lines } = comes(75, 0)
    card.scrollTop = 0
    expect(showCome(card, row, lines)).toEqual([])
    expect(lines[0].aside).toBe(false)
    card.scrollTop = 200
    lines[0].isConnected = false
    expect(showCome(card, row, lines)).toEqual([])
  })
})

it('a line that comes under the pressed row of a card that is not full stays in sight', () => {
  const { card, press } = cardOf(40, 200)
  press({ under: 74 })
  expect(card.style.maxHeight).toBe('')
  expect(card.clientHeight).toBe(40 + 44 + 274)
})
