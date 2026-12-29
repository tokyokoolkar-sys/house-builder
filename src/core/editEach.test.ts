// v57 (SPEC v57 rules 25 and 26): a change to several things of one kind.
import { beforeEach, describe, expect, it } from 'vitest'
import { barHouse } from '../features/bar/testBar'
import { editEach, given, patched, shared } from './editEach'
import { useHouse } from './store'
import { useUI } from './ui'

const house = () => useHouse.getState()
const toasts = () => useUI.getState().toasts.map(({ message }) => message)

function three() {
  const doc = barHouse()
  const { r } = doc.railings
  doc.railings.q = { ...r, id: 'q', height: 1.1 }
  doc.railings.p = { ...r, id: 'p', height: 0.9 }
  return doc
}

beforeEach(() => {
  house().load(three())
  useUI.setState({ toasts: [] })
})

const heights = () => ['r', 'q', 'p'].map((id) => house().doc.railings[id].height)

describe('editEach', () => {
  it('changes all of them in one step to undo', () => {
    editEach('Height', 'railing', ['r', 'q', 'p'], (own) => ({ ...own, height: own.height + 0.1 }))
    expect(heights().map((height) => Number(height.toFixed(2)))).toEqual([1.1, 1.2, 1])
    expect(house().past.map(({ label }) => label)).toEqual(['Height'])
    house().undo()
    expect(heights()).toEqual([1, 1.1, 0.9])
  })

  it('leaves those it cannot change and says so once, with how many', () => {
    const changed = editEach('Height', 'railing', ['r', 'q', 'p'], (own) => (own.id === 'r' ? { ...own, height: 2 } : 'No room'))
    expect(changed.map(({ id }) => id)).toEqual(['r'])
    expect(heights()).toEqual([2, 1.1, 0.9])
    expect(toasts()).toEqual(['2 of 3 stay as they were: No room'])
  })

  it('of one alone says only why', () => {
    editEach('Height', 'railing', 'r', () => 'No room')
    expect(toasts()).toEqual(['No room'])
    expect(house().past).toHaveLength(0)
  })

  it('commits nothing when nothing changes, nor for one that is gone', () => {
    const { doc } = house()
    expect(editEach('Height', 'railing', ['r', 'gone'], (own) => ({ ...own }))).toEqual([])
    expect(house().doc).toBe(doc)
    expect(toasts()).toEqual([])
  })

  it('asks each of the house as those before it left it', () => {
    const seen: number[] = []
    editEach('Height', 'railing', ['r', 'q'], (own, doc) => {
      seen.push(doc.railings.r.height)
      return { ...own, height: 3 }
    })
    expect(seen).toEqual([1, 3])
  })
})

describe('what several share', () => {
  it('is the last one’s, and mixed where they differ', () => {
    expect(shared([1, 2, 2], (one) => one)).toEqual({ value: 2, mixed: true })
    expect(shared([{ a: 1 }, { a: 1 }], (one) => one)).toEqual({ value: { a: 1 }, mixed: false })
  })

  it('a value is given as it is, or worked out from each one’s own', () => {
    expect([given(3, 1), given((own: number) => own + 1, 1)]).toEqual([3, 2])
  })

  it('a patch leaves out what it takes away', () => {
    expect(Object.keys(patched<{ a: number; b?: number }>({ a: 1, b: 2 }, { b: undefined }))).toEqual(['a'])
  })
})
