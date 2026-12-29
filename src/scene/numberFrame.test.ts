// SPEC v57 rule 15: what the frame makes of the handles: which number shows, where, and what is written to the page.
import { PerspectiveCamera } from 'three'
import { afterEach, describe, expect, it } from 'vitest'
import { addNumber, NumberEntry, openNumber, type NumberProps } from './handleNumbers'
import { numbersStraightOut, placeAll } from './numberFrame'
import { sizeText } from './typedSize'

const SIZE = { width: 1000, height: 800, left: 0, top: 0 }
const outs: (() => void)[] = []
afterEach(() => outs.splice(0).forEach((out) => out()))

/** The page's element, as far as the frame touches it. */
function page() {
  const button = { textContent: '', label: '', setAttribute: (_: string, value: string) => void (button.label = value) }
  const element = { style: { transform: '' }, shown: false, writes: 0, button, querySelector: () => button, toggleAttribute: (_: string, on: boolean) => void (element.shown = on) }
  let transform = ''
  Object.defineProperty(element.style, 'transform', { get: () => transform, set: (next: string) => (element.writes++, (transform = next)) })
  return element
}

function handle(props: Partial<NumberProps> = {}) {
  const entry = new NumberEntry({ name: 'height', word: 'Height', at: () => ({ x: 0, y: 1, z: 0 }), out: { x: 0, y: 1, z: 0 }, value: () => 2.7, format: sizeText, onType: () => {}, ...props })
  const element = page()
  entry.shownBy(element as unknown as HTMLElement)
  entry.sized(70, 30)
  outs.push(addNumber(entry))
  return { entry, element, tell: (next: Partial<NumberProps>) => entry.tell({ ...entry.props, ...next }) }
}

function camera(x: number, y: number, z: number) {
  const made = new PerspectiveCamera(35, SIZE.width / SIZE.height, 0.5, 200)
  made.position.set(x, y, z)
  made.lookAt(0, 1, 0)
  made.updateMatrixWorld()
  return made
}
const FRONT = camera(0, 1, 12)
const ABOVE = camera(0, 14, 0.001)
const frame = (from = FRONT, dragged = false, now = 0) => placeAll(from, SIZE, dragged, [], now)
const topOf = (element: ReturnType<typeof page>) => Number(/, ([-\d.]+)px, 0\)/.exec(element.style.transform)![1])

describe('one frame', () => {
  it('writes the number and stands it over an arrow that points up', () => {
    const { element } = handle()
    frame()
    expect(element.button.textContent).toBe('2.70 m')
    expect(element.button.label).toBe('Height 2.70 m')
    expect(element.shown).toBe(true)
    expect(topOf(element)).toBeLessThan(400 - 28 - 30 + 1)
  })

  it('writes nothing while nothing moves', () => {
    const { element } = handle()
    for (let i = 0; i < 5; i++) frame(FRONT, false, i * 16)
    expect(element.writes).toBe(1)
  })

  it('from straight above it stands beside the handle, with its word before it', () => {
    const { element } = handle()
    frame(ABOVE)
    expect(element.button.textContent).toBe('Height 2.70 m')
    expect(Math.abs(topOf(element) + 15 - 400)).toBeLessThan(20)
    frame(FRONT)
    expect(element.button.textContent).toBe('2.70 m')
  })

  it('shows none for a handle that is not there, one without a size, or one not measured yet', () => {
    const gone = handle({ at: () => null })
    const none = handle({ value: () => null })
    const fresh = handle()
    fresh.entry.sized(0, 0)
    frame()
    expect([gone, none, fresh].map(({ element }) => element.shown)).toEqual([false, false, false])
  })

  it('while its handle is held only that one shows, and counts; while the thing itself is dragged none does', () => {
    let size = 2.7
    const held = handle({ value: () => size })
    const other = handle({ at: () => ({ x: 3, y: 1, z: 0 }) })
    frame()
    expect([held, other].map(({ element }) => element.shown)).toEqual([true, true])
    held.tell({ held: true })
    size = 3.1
    frame(FRONT, true)
    expect(held.element.button.textContent).toBe('3.10 m')
    expect([held, other].map(({ element }) => element.shown)).toEqual([true, false])
    held.tell({ held: false })
    frame(FRONT, true)
    expect([held, other].map(({ element }) => element.shown)).toEqual([false, false])
  })

  it('one that waits to be pointed at stays half a second after, so that the pointer can go over to it', () => {
    const { element, tell, entry } = handle({ quiet: true })
    frame(FRONT, false, 0)
    expect(element.shown).toBe(false)
    tell({ pointed: true })
    frame(FRONT, false, 1000)
    tell({ pointed: false })
    frame(FRONT, false, 1400)
    expect(element.shown).toBe(true)
    entry.pointAt(true)
    frame(FRONT, false, 5000)
    expect(element.shown).toBe(true)
    entry.pointAt(false)
    frame(FRONT, false, 5600)
    expect(element.shown).toBe(false)
  })

  it('one that is typed in shows whatever stands in its way', () => {
    const { entry, element } = handle({ quiet: true })
    openNumber(entry)
    placeAll(FRONT, SIZE, false, [{ left: 0, top: 0, right: 1000, bottom: 800 }], 0)
    expect(element.shown).toBe(true)
  })
})

it('the bar keeps clear of the numbers at rest, not of those that wait to be pointed at', () => {
  handle()
  handle({ quiet: true })
  handle({ value: () => null })
  expect(numbersStraightOut(FRONT, SIZE)).toHaveLength(1)
})

describe('a typed size', () => {
  const asked: number[] = []
  const typed = (size: number, props: Partial<NumberProps> = {}) => {
    asked.length = 0
    handle({ onType: (value) => void asked.push(value), rule: { min: 0.5, max: 6, step: 0.05 }, ...props }).entry.ask(size)
    return asked
  }
  it('is rounded to its step and brought into its range; the size it is asks nothing', () => {
    expect(typed(2.52)).toEqual([2.5])
    expect(typed(40)).toEqual([6])
    expect(typed(0)).toEqual([0.5])
    expect(typed(2.7)).toEqual([])
    expect(typed(2.71)).toEqual([])
  })
})
