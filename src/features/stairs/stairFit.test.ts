// v55 (SPEC v55 rules 7 and 8): what a stair's own shape allows, and how many shapes that leaves.
import { describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { DEFAULT_FINISH } from '../../core/finishes'
import { stairPlan } from '../../core/stairs'
import type { Side, Stair, StairBend } from '../../core/types'
import { ownProblem, STAIR_FOOT_BLOCKED, STAIR_HEAD_BLOCKED, STAIR_NO_HEADROOM, STAIR_TOO_FEW } from './stairFit'
import { stairProblem } from './stairRules'

const problem = (bends: StairBend[], climb = 3.2, width = 1) => ownProblem(stairPlan({ width, going: undefined, bends }, climb))

/** Every order of quarter and half turns whose first is to the right. */
type Turn = [Side, boolean]
const orders = (count: number): Turn[][] =>
  count === 1
    ? [[['right', false]], [['right', true]]]
    : orders(count - 1).flatMap((order) => (['right', 'left'] as const).flatMap((side) => [false, true].map((half): Turn[] => [...order, [side, half]])))
/** Every way to share the steps over so many flights, 2 at least in each. */
const shares = (steps: number, flights: number): number[][] =>
  flights === 1 ? [[steps]] : Array.from({ length: Math.max(0, steps - 2 * flights + 1) }, (_, i) => i + 2).flatMap((first) => shares(steps - first, flights - 1).map((rest) => [first, ...rest]))

function count(landings: number) {
  const found = { orders: 0, ordersThatFit: 0, shapes: 0, shapesThatFit: 0 }
  for (const order of orders(landings)) {
    const fits = shares(18, landings + 1).map((steps) => problem(order.map(([turn, half], i) => ({ steps: steps[i], turn, ...(half ? { half: true as const } : {}) }))) === null)
    found.orders++
    found.shapes += fits.length
    found.shapesThatFit += fits.filter(Boolean).length
    if (fits.some(Boolean)) found.ordersThatFit++
  }
  return found
}

describe('the shapes that can be built, 1 m wide over 3.2 m (rule 8)', () => {
  it('one landing: all', () => expect(count(1)).toEqual({ orders: 2, ordersThatFit: 2, shapes: 30, shapesThatFit: 30 }))
  it('two landings', () => expect(count(2)).toEqual({ orders: 8, ordersThatFit: 8, shapes: 728, shapesThatFit: 540 }))
  it('three landings', () => expect(count(3)).toEqual({ orders: 32, ordersThatFit: 28, shapes: 9152, shapesThatFit: 4316 }))
  it('four landings', () => expect(count(4)).toMatchObject({ orders: 128, ordersThatFit: 88, shapes: 63360 }))
})

describe('why one cannot (rule 7)', () => {
  const right = (steps: number): StairBend => ({ steps, turn: 'right' })
  const left = (steps: number): StairBend => ({ steps, turn: 'left' })

  it('says which rule, the first that holds', () => {
    expect(STAIR_TOO_FEW).toBe('Too few steps for its landings')
    expect(STAIR_NO_HEADROOM).toBe('No room to walk under it')
    expect(STAIR_HEAD_BLOCKED).toBe('It ends against itself')
    expect(STAIR_FOOT_BLOCKED).toBe('It blocks its own first step')
    // Too few steps, with one landing or many.
    expect(problem([right(17)])).toBe(STAIR_TOO_FEW)
    expect(problem([right(9), left(8)])).toBe(STAIR_TOO_FEW)
    // Four short flights round: the last comes over the first, a storey is not high enough for it.
    expect(problem([right(2), right(2), right(2), right(2)])).toBe(STAIR_NO_HEADROOM)
  })

  it('finds a head and a foot that are blocked, and neither with one landing', () => {
    const answers = new Set(orders(2).flatMap((order) => shares(18, 3).map((steps) => problem(order.map(([turn, half], i) => ({ steps: steps[i], turn, ...(half ? { half: true as const } : {}) }))))))
    expect(answers).toContain(STAIR_HEAD_BLOCKED)
    expect(answers).toContain(STAIR_FOOT_BLOCKED)
    for (const steps of shares(18, 2)) expect(problem([{ ...right(steps[0]), half: true }], 3.2, 0.6)).toBeNull()
  })

  it('is refused where one steps off it into its own hole, not where that only touches', () => {
    const half = (bend: StairBend): StairBend => ({ ...bend, half: true })
    // Round to the right until the last flight ends over floor its flights close in: hole, upstairs, the full 0.6 m deep.
    expect(problem([right(5), right(6), half(right(5))])).toBe(STAIR_HEAD_BLOCKED)
    // The strip beside its head reaches 0.02 m in front of it.
    expect(problem([half(right(6)), left(2), half(right(3))])).toBeNull()
  })

  it('is asked before the walls, and only of a stair with bends', () => {
    const stair = (patch: Partial<Stair>): Stair => ({ id: 's', levelId: 'ground', at: { x: 0, z: 0 }, dir: 0, width: 1, finish: DEFAULT_FINISH.stair(), ...patch })
    const doc = emptyDoc()
    expect(stairProblem(doc, stair({ bends: [right(17)] }))).toBe(STAIR_TOO_FEW)
    expect(stairProblem(doc, stair({ bends: [right(17)], at: { x: 11.9, z: 0 } }))).toBe(STAIR_TOO_FEW)
    expect(stairProblem(doc, stair({ bends: [right(6), left(5)] }))).toBeNull()
    expect(stairProblem(doc, stair({ kind: 'l', split: 99 }))).toBeNull()
    expect(stairProblem(doc, stair({ kind: 'spiral', bends: [right(17)] }))).toBeNull()
  })
})
