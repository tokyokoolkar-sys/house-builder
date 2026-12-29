// SPEC v57 rule 36 for several things at once: every setting their card of v56 had can still be reached (settingsKit).
import { describe, it, vi } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { DEFAULT_FINISH } from '../../core/finishes'
import type { HouseDoc, Selection } from '../../core/types'
import { newShape } from '../shapes/shapeRules'
import { docWith } from '../walls/testDocs'
import { allViewsOf, expectLoose, FIRST_ROWS, LISTS } from './settingsKit'
import { open } from './testBar'

vi.mock('react', async (real) => (await import('./settingsHooks')).watchedReact(await real()))
vi.mock('react/jsx-dev-runtime', async (real) => (await import('./settingsHooks')).watchedElements(await real()))

function wallAndColumn(): HouseDoc {
  const house = docWith({ w: [-2, 0, 2, 0] })
  house.columns.c = { id: 'c', levelId: house.levels[0].id, at: { x: 1, z: 2 }, section: 'square', width: 0.2, height: 3, finish: DEFAULT_FINISH.steel() }
  return house
}
function boxes(join?: string): HouseDoc {
  const house = emptyDoc()
  for (const [i, id] of ['a', 'b'].entries()) house.shapes[id] = { ...newShape(id, house.levels[0].id, 'box', 'solid', { x: i, z: 0 }), ...(join ? { join } : {}) }
  return house
}
const BOTH: Selection[] = ['a', 'b'].map((id) => ({ kind: 'shape', id }))

const VIEWS: Record<string, () => void> = {
  'a wall and a column': () => open(wallAndColumn(), { kind: 'wall', id: 'w' }, { kind: 'column', id: 'c' }),
  'two shapes': () => open(boxes(), ...BOTH),
  'joined shapes': () => open(boxes('j'), ...BOTH),
}
const LOOSE = { ...FIRST_ROWS, Join: { place: 'bar' }, 'Break apart': { place: 'bar' } } as const

allViewsOf('several', Object.keys(VIEWS))

describe.each(Object.keys(VIEWS))('%s', (view) => {
  it.each(LISTS[view].card)('%s', (option) => {
    VIEWS[view]()
    expectLoose(option, LOOSE)
  })
})
