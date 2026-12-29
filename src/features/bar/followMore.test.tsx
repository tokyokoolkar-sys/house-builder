// SPEC v57 rule 20: what a thing follows and what follows it stands in More, the same for every kind.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_FINISH } from '../../core/finishes'
import { useHouse } from '../../core/store'
import type { HouseDoc, Railing } from '../../core/types'
import { useUI } from '../../core/ui'
import { Followers } from './FollowMore'
import { setMore } from './barStore'
import { More } from './More'
import { pressIn } from './settingsPress'
import { barHouse, followedHouse, markup, names, open } from './testBar'

vi.mock('../../hud/controls', async (real) => (await import('./settingsControls')).watched(await real<typeof import('../../hud/controls')>()))

const doc = () => useHouse.getState().doc
const labels = (html: string) => [...html.matchAll(/<legend>([^<]*)<\/legend>/g)].map(([, label]) => label)
const steps = () => useHouse.getState().past.map(({ label }) => label)

/** The house with the floor alone, which nothing follows yet. */
function floorHouse(size = 2): HouseDoc {
  const house = followedHouse()
  delete house.followers
  for (const id of ['x', 'y', 'z']) delete house.railings[id]
  house.floors.f.nodes = [{ x: -size, z: -1 }, { x: size, z: -1 }, { x: size, z: 1 }, { x: -size, z: 1 }]
  return house
}
const floor = { kind: 'floor', id: 'f' } as const
const ofFloor = <Followers thing={{ ...floor, count: 1 } as never} />

describe('a thing others can follow', () => {
  beforeEach(() => open(floorHouse(), floor))

  it('has a button for each that can be made along it; a press makes it with its first numbers and selects its parts', () => {
    expect(labels(markup(ofFloor))).toEqual(['Add along it'])
    expect(names(markup(ofFloor))).toEqual(['Floor above', 'Roof', 'Columns', 'Pattern'])
    pressIn(ofFloor, 'Add along it', 'Columns')
    expect(steps()).toEqual(['Follow: Columns'])
    expect(Object.values(doc().followers ?? {})).toMatchObject([{ pair: 'floor-columns', source: 'f', spacing: 3 }])
    expect(useUI.getState().selected.map(({ kind }) => kind)).toEqual(Object.keys(doc().columns).map(() => 'column'))
  })

  it('greys one that would draw nothing and says why', () => {
    const top = floorHouse()
    top.levels.pop()
    delete top.voids.v
    open(top, floor)
    expect(pressIn(ofFloor, 'Add along it', 'Floor above')).toBe(false)
    expect(steps()).toEqual([])
  })

  it('lists what follows it, each a press away', () => {
    pressIn(ofFloor, 'Add along it', 'Columns')
    const parts = useUI.getState().selected
    useUI.getState().setSelection(floor)
    expect(labels(markup(ofFloor))).toEqual(['Add along it', 'Followed by'])
    pressIn(ofFloor, 'Followed by', 'Columns')
    expect(useUI.getState().selected).toEqual(parts)
  })

  it('one that has no part now says why and can be removed', () => {
    pressIn(ofFloor, 'Add along it', 'Floor above')
    useHouse.getState().commit('Storey gone', (draft) => {
      draft.levels.pop()
      draft.voids = {}
    })
    useUI.getState().setSelection(floor)
    expect(markup(ofFloor)).toMatch(/follow-note">Floor above: \S/)
    pressIn(ofFloor, 'Followed by', 'Remove')
    expect(doc().followers).toBeUndefined()
    expect(steps().at(-1)).toBe('Remove follower')
  })

  it('of several at once there is none of it', () => expect(markup(<Followers thing={{ ...floor, count: 2, ids: ['f', 'f'] } as never} />)).toBe(''))
})

describe('a part that follows', () => {
  const more = () => {
    setMore(true)
    return markup(<More />)
  }

  it('says once what it follows, over all else', () => {
    open(followedHouse(), { kind: 'railing', id: 'x' })
    const all = labels(more())
    expect(all[0]).toBe('Follows: Floor')
    expect(all.filter((label) => label.startsWith('Follows'))).toHaveLength(1)
  })

  it('several that were picked by hand, one of them free, say nothing of it', () => {
    const house = followedHouse()
    house.railings.free = { id: 'free', levelId: house.levels[0].id, nodes: [{ x: -3, z: 3 }, { x: -1, z: 3 }], kind: 'bars', height: 1, finish: DEFAULT_FINISH.steel() } as Railing
    open(house, { kind: 'railing', id: 'x' }, { kind: 'railing', id: 'free' })
    expect(labels(more()).filter((label) => label.startsWith('Follows'))).toEqual([])
  })

  it('a thing that neither follows nor can be followed has none of it', () => {
    open(barHouse(), { kind: 'stair', id: 's' })
    expect(labels(more()).filter((label) => /ollow|along/.test(label))).toEqual([])
  })
})
