// v57 (SPEC v57 rule 24): Join and Break apart in the bar of several shapes, with the reasons of SPEC v16 rules 16 and 18.
import { describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import type { FreeShape, HouseDoc } from '../../core/types'
import { newShape } from '../shapes/shapeRules'
import { SelectionBar } from './SelectionBar'
import { markup, names, open } from './testBar'

const box = (id: string, own: Partial<FreeShape> = {}): FreeShape => ({ ...newShape(id, 'ground', 'box', 'solid', { x: id.charCodeAt(0) - 97, z: 0 }), ...own })
/** The bar's buttons with all the shapes selected, and what a greyed Join says. */
function barOf(...shapes: FreeShape[]) {
  const house: HouseDoc = emptyDoc()
  for (const one of shapes) house.shapes[one.id] = { ...one, levelId: house.levels[0].id }
  open(house, ...shapes.map(({ id }) => ({ kind: 'shape' as const, id })))
  const html = markup(<SelectionBar />)
  return { has: names(html).filter((name) => /Join|Break/.test(name)), greyed: /<button[^>]*disabled=""[^>]*title="([^"]*)"[^>]*>\s*Join|<button[^>]*title="([^"]*)"[^>]*disabled=""[^>]*>\s*Join/.exec(html)?.slice(1).find(Boolean) }
}

describe('several shapes', () => {
  it('are offered to be joined', () => {
    expect(barOf(box('a'), box('b'))).toEqual({ has: ['Join'], greyed: undefined })
  })

  it('that are one join are offered to be broken apart', () => {
    expect(barOf(box('a', { join: 'j' }), box('b', { join: 'j' })).has).toEqual(['Join', 'Break apart'])
  })

  it('with a cut among them keep Join greyed, with the reason', () => {
    const { has, greyed } = barOf(box('a'), box('b', { mode: 'cut' }))
    expect(has).toEqual(['Join'])
    expect(greyed).toMatch(/cut/i)
  })
})
