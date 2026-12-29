// SPEC v57 rule 36 for repeats: every setting their card of v56 had can still be reached (settingsKit).
import { vi } from 'vitest'
import { useHouse } from '../../core/store'
import type { HouseDoc, Repeat } from '../../core/types'
import { stepLength } from '../repeat/caps'
import { DIRECTIONS, directionOf, stepOf } from '../repeat/directions'
import { docWith } from '../walls/testDocs'
import { more } from './settingsFollow'
import { allViewsOf, FIRST_ROWS, pressIn, testCards, typeIn, type Setting } from './settingsKit'
import { open } from './testBar'

vi.mock('../../hud/controls', async (real) => (await import('./settingsControls')).watched(await real<typeof import('../../hud/controls')>()))
vi.mock('react', async (real) => (await import('./settingsHooks')).watchedReact(await real()))
vi.mock('react/jsx-dev-runtime', async (real) => (await import('./settingsHooks')).watchedElements(await real()))

function house(): HouseDoc {
  const made = docWith({ a: [-7, 0, -3, 0] })
  made.repeats.r = { id: 'r', members: [{ kind: 'wall', id: 'a' }], along: { x: 5, y: 0, z: 0 }, count: 3 }
  return made
}
/** The second direction is there once the grid is on. */
const ON: Partial<Repeat> = { across: { x: 0, y: 0, z: 2 }, acrossCount: 2 }

type StepName = 'along' | 'across'
const way = (group: string, which: StepName, ready?: Partial<Repeat>): Setting<Repeat> => ({
  place: `More, ${group}`,
  ready,
  set: (option) => pressIn(more(), group, option),
  old: (own, option) => ({ ...own, [which]: stepOf(DIRECTIONS.find(({ label }) => label === option)!.id, stepLength(own[which]!)) }),
})
const spacing = (label: string, which: StepName, ready?: Partial<Repeat>): Setting<Repeat> => ({
  place: `More, ${label}`,
  ready,
  set: () => typeIn(more(), label, 6.5),
  old: (own) => ({ ...own, [which]: stepOf(directionOf(own[which]!, false), 6.5) }),
})
const count = (label: string, key: 'count' | 'acrossCount', ready?: Partial<Repeat>): Setting<Repeat> => ({
  place: `More, ${label}${key === 'count' ? '; its handle' : ''}`,
  ready,
  set: () => typeIn(more(), label, 7),
  old: (own) => ({ ...own, [key]: 7 }),
})

allViewsOf('repeats', ['repeat'])
testCards<Repeat>({
  houses: { repeat: house() },
  of: (made) => made.repeats.r,
  now: () => useHouse.getState().doc.repeats.r,
  open: (made) => open(made, { kind: 'repeat', id: 'r' }),
  settings: {
    Direction: way('Direction', 'along'),
    Spacing: spacing('Spacing', 'along'),
    Count: count('Count', 'count'),
    'Second direction': way('Second direction', 'across', ON),
    'Second spacing': spacing('Second spacing', 'across', ON),
    'Second count': count('Second count', 'acrossCount', ON),
  },
  loose: { ...FIRST_ROWS, 'Grid <checkbox>': { place: 'more', name: 'On' }, 'Edit original': { place: 'more' }, 'Break apart': { place: 'more' } },
})
