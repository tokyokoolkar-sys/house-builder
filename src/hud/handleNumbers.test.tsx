// SPEC v57 rules 14 and 26: the numbers as they stand on the page: a click makes one a field, and what the keys then do.
import { page, pressKey, typeText, useStyles, type PageElement } from './testPage'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { addNumber, endTyping, NumberEntry, useNumbers, type NumberProps } from '../scene/handleNumbers'
import { sizeText, thinText } from '../scene/typedSize'
import { HandleNumbers } from './HandleNumbers'

let root: Root
let sizes: Record<string, number>
let given: [string, number][]
let away: (() => void)[]

/** A number at a handle; `shown` as NumberTracker marks it. */
async function number(name: string, size: number, more: Partial<NumberProps> = {}, shown = true): Promise<void> {
  sizes[name] = size
  const entry = new NumberEntry({
    name,
    word: name,
    at: () => ({ x: 0, y: 0, z: 0 }),
    out: { x: 1, y: 0, z: 0 },
    value: () => sizes[name],
    format: sizeText,
    onType: (value) => {
      sizes[name] = value
      given.push([name, value])
    },
    ...more,
  })
  await act(async () => void away.push(addNumber(entry)))
  if (shown) label(name).toggleAttribute('data-shown', true)
}
const label = (name: string): PageElement => page.body.find((one) => one.attributes['data-handle'] === name)[0]
const click = (element: PageElement) => act(async () => void element.send('click', { button: 0 }))
const key = (name: string, more?: object) => act(async () => pressKey(name, more))
const type = (text: string) => act(async () => typeText(text))
const open = () => useNumbers.getState().open?.props.name ?? null

beforeEach(async () => {
  useStyles('src/hud/handleNumbers.css')
  sizes = {}
  given = []
  away = []
  const place = page.createElement('div')
  page.body.appendChild(place)
  root = createRoot(place as unknown as HTMLElement)
  await act(async () => root.render(<HandleNumbers />))
})
afterEach(async () => {
  await act(async () => away.forEach((out) => out()))
  await act(async () => root.unmount())
  page.body.textContent = ''
  page.activeElement = page.body
  vi.restoreAllMocks()
})

it('Enter takes the size and closes the field, and the same press does not open it again', async () => {
  await number('width', 1.2)
  await click(label('width').querySelector('button')!)
  expect([open(), page.activeElement?.nodeName, page.activeElement?.selected]).toEqual(['width', 'INPUT', true])
  await type('2.1')
  await key('Enter')
  expect(given).toEqual([['width', 2.1]])
  expect([open(), page.activeElement?.nodeName]).toEqual([null, 'BUTTON'])
  // The next press on the number, which has the focus, does.
  await key('Enter')
  expect(open()).toBe('width')
})

it('a size picked under the field is taken, and the field closes', async () => {
  await number('thickness', 0.15, { picks: [0.1, 0.2] })
  await click(label('thickness').querySelector('button')!)
  const [, , second] = label('thickness').find((one) => one.nodeName === 'BUTTON')
  await click(second)
  expect(given).toEqual([['thickness', 0.2]])
  expect(open()).toBeNull()
})

it('the sizes under the field read as the number does, and the one it has now is marked', async () => {
  await number('thickness', 0.15, { picks: [0.1, 0.15, 0.2, 0.3], format: thinText })
  await click(label('thickness').querySelector('button')!)
  const under = label('thickness').find((one) => one.nodeName === 'BUTTON' && one.attributes['aria-pressed'] !== undefined)
  expect(under.map((one) => [one.textContent, one.attributes['aria-pressed']])).toEqual([
    ['10 cm', 'false'],
    ['15 cm', 'true'],
    ['20 cm', 'false'],
    ['30 cm', 'false'],
  ])
})

it('Tab keeps what was typed and goes to the next, one that is out of sight too, which has the focus at once', async () => {
  await number('width', 1.2)
  await number('height', 1, {}, false)
  await click(label('width').querySelector('button')!)
  await type('1.4')
  await key('Tab')
  expect([given, open()]).toEqual([[['width', 1.4]], 'height'])
  expect(page.activeElement).toBe(label('height').querySelector('input'))
  await key('Tab', { shiftKey: true })
  expect(page.activeElement).toBe(label('width').querySelector('input'))
  await key('Escape')
  expect([given.length, open()]).toEqual([1, null])
})

it('of several Enter gives them all what stands there, typed or not; left untouched it gives nothing', async () => {
  await number('width', 1.234, { several: true })
  const field = async () => click(label('width').querySelector('button')!)
  await field()
  await act(async () => page.activeElement!.blur())
  expect(given).toEqual([])
  await field()
  await key('Enter')
  expect(given).toEqual([['width', 1.234]])
  // The size this one has, typed: the others may have another.
  await field()
  await type('1')
  await type('1.234')
  await act(async () => page.activeElement!.blur())
  expect(given).toHaveLength(2)
})

it('of one alone what was not changed is no change', async () => {
  await number('width', 1.234)
  await click(label('width').querySelector('button')!)
  await key('Enter')
  expect([given, open()]).toEqual([[], null])
})

it('a press on the house is to end the typing, and what was typed is kept', async () => {
  await number('width', 1.2)
  const canvas = page.createElement('canvas')
  page.body.appendChild(canvas)
  await click(label('width').querySelector('button')!)
  await type('2')
  await act(async () => endTyping())
  expect(given).toEqual([])
  await act(async () => void canvas.send('pointerdown', { button: 0 }))
  await act(async () => endTyping())
  expect([given, open()]).toEqual([[['width', 2]], null])
})
