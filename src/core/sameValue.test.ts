import { expect, it } from 'vitest'
import { sameValue } from './sameValue'

const A = { id: 'a', a: { x: 0, z: 1 }, list: [1, [2, 3], { k: null }], flag: true, none: undefined }

it('tells two values apart by all that is in them', () => {
  expect(sameValue(A, structuredClone(A))).toBe(true)
  const changes: ((v: typeof A & Record<string, unknown>) => void)[] = [
    (v) => (v.id = 'b'),
    (v) => (v.a.x = 1e-12),
    (v) => (v.a = { x: 0, z: 1, y: 2 } as never),
    (v) => void delete (v.a as { z?: number }).z,
    (v) => v.list.push(4),
    (v) => ((v.list[1] as number[])[1] = 4),
    (v) => ((v.list[2] as { k: unknown }).k = 0),
    (v) => (v.flag = false),
    (v) => (v.more = 1),
  ]
  for (const change of changes) {
    const other = structuredClone(A) as typeof A & Record<string, unknown>
    change(other)
    expect(sameValue(A, other), change.toString()).toBe(false)
    expect(sameValue(other, A), change.toString()).toBe(false)
  }
})

it('takes neither a list for an object, nor nothing for something', () => {
  for (const [one, other] of [[[], {}], [null, {}], [undefined, null], [0, null], ['1', 1], [[undefined], []], [{ a: undefined }, { b: undefined }]] as const) {
    expect(sameValue(one, other)).toBe(false)
    expect(sameValue(other, one)).toBe(false)
  }
  // What holds its values elsewhere than under its keys is the same only as itself.
  const map = new Map([['a', 1]])
  expect(sameValue(map, new Map([['a', 1]])) || sameValue(new Set([1]), new Set([2])) || sameValue({ at: map }, { at: new Map() })).toBe(false)
  expect(sameValue({ at: map }, { at: map })).toBe(true)
  expect(sameValue(-0, 0) && sameValue(NaN, NaN)).toBe(true)
})
