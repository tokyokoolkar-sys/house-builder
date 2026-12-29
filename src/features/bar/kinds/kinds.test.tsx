// v57 (SPEC v57 rules 24 to 26, and the table of kinds): the bar, the strip and More know no kind by its name; one more is a line in the
// list; and several of one kind have them together.
import { readdirSync, readFileSync } from 'node:fs'
import { afterEach, describe, expect, it } from 'vitest'
import { DEFAULT_FINISH } from '../../../core/finishes'
import { useHouse } from '../../../core/store'
import type { HouseDoc, Selection } from '../../../core/types'
import { useUI } from '../../../core/ui'
import { OptionsCard } from '../../../hud/OptionsCard'
import { screenFacade } from '../../railings/screen/screenFace'
import { setMore, toggleChange } from '../barStore'
import { barThing } from '../barThing'
import { coloursOf } from '../colours'
import { pickChange, STAYS_SCREEN } from '../looks'
import { More } from '../More'
import { SelectionBar } from '../SelectionBar'
import { Strip } from '../Strip'
import { barHouse, followedHouse, markup, names, open } from '../testBar'
import { KINDS } from '.'
import type { KindFile } from './record'

const house = () => useHouse.getState()
const toasts = () => useUI.getState().toasts.map(({ message }) => message)
const at = (x: number, z: number) => ({ x, z })

/** The bar's house with three of each kind, far from one another. */
function many(): HouseDoc {
  const doc = barHouse()
  const { s } = doc.stairs
  const { r } = doc.railings
  const { v } = doc.voids
  doc.stairs.s2 = { ...s, id: 's2', at: at(-7, -4), width: 1.2 }
  doc.stairs.s3 = { ...s, id: 's3', at: at(-1, -4) }
  doc.railings.r2 = { ...r, id: 'r2', nodes: [at(-4, 6), at(0, 6)], height: 1.1 }
  doc.railings.r3 = { ...r, id: 'r3', nodes: [at(-4, 8), at(0, 8)] }
  doc.voids.v2 = { ...v, id: 'v2', nodes: v.nodes.map(({ x, z }) => at(x + 4, z)) }
  return doc
}
const all = (kind: 'stair' | 'railing' | 'void' | 'column', ...ids: string[]) => ids.map((id): Selection => ({ kind, id }))
const STAIRS = all('stair', 's', 's2', 's3')
const RAILINGS = all('railing', 'r', 'r2', 'r3')

describe('the table of kinds', () => {
  it('no file of the bar itself names a kind', () => {
    const own = ['barState', 'barStore', 'barThing', 'BarTracker', 'colours', 'enterBar', 'held', 'LooksAhead', 'looks', 'More', 'Popover', 'scenePress', 'SelectionBar', 'sides', 'Strip', 'Swatches']
    const files = readdirSync('src/features/bar').filter((name) => own.includes(name.replace(/\.tsx?$/, '')))
    expect(files).toHaveLength(own.length)
    const kind = /'(stair|railing|void|opening|wall|roof|floor|room|column|furniture|shape|plant|slab|door|window|dormer|street)'/
    for (const name of files) {
      const lines = readFileSync(`src/features/bar/${name}`, 'utf8').split('\n')
      expect(lines.filter((line) => kind.test(line)), name).toEqual([])
    }
  })

  describe('one more kind', () => {
    const picked: [readonly string[], string][] = []
    const looks = [
      { look: 'steel', name: 'Steel', file: null },
      { look: 'timber', name: 'Timber', file: null },
    ]
    const column: KindFile = {
      thing: {
        kind: 'column',
        nouns: () => ({ one: 'column', many: 'columns' }),
        pictures: { all: () => looks, of: (_doc, id) => (id === 'c' ? 'steel' : 'timber'), pick: (ids, look) => void picked.push([ids, look]), refused: (_doc, id) => ({ looks: id === 'c3' ? ['steel', 'timber'] : id === 'c2' ? ['timber'] : ['steel'], says: `Not ${id}` }) },
        More: ({ id, ids }) => <p>{`more of ${ids?.join(' ') ?? id}`}</p>,
        problem: (_doc, id) => (id === 'c2' ? 'It stands in a wall' : null),
      },
    }
    afterEach(() => void KINDS.splice(KINDS.indexOf(column), 1))

    it('has its bar, its strip and its More from its line in the list, and no card', () => {
      KINDS.push(column)
      open(barHouse(), { kind: 'column', id: 'c' })
      expect(names(markup(<SelectionBar />))).toEqual(expect.arrayContaining(['Steel. Change this column', 'Turn left', 'Delete', 'More']))
      expect(markup(<OptionsCard />)).toBe('')
      toggleChange('column')
      expect(markup(<Strip />)).toContain('<h2>Change this column</h2>')
      pickChange(barThing()!, 'timber')
      expect(picked.pop()).toEqual([['c'], 'timber'])
      setMore(true)
      expect(markup(<More />)).toContain('more of c<')
    })

    it('and several of it have them together', () => {
      KINDS.push(column)
      open(barHouse(), ...all('column', 'c', 'c2'))
      const html = markup(<SelectionBar />)
      expect(html).toContain('2 columns')
      expect(names(html)[0]).toBe('Mixed. Change these 2 columns')
      expect(html).toContain('It stands in a wall')
      setMore(true)
      expect(markup(<More />)).toContain('more of c c2<')
    })

    it('and a picture is grey only when none of them can take it', () => {
      KINDS.push(column)
      const grey = (...ids: string[]) => {
        open(barHouse(), ...all('column', ...ids))
        toggleChange('column')
        return [...markup(<Strip />).matchAll(/data-look="(\w+)"[^>]*aria-disabled="true"/g)].map(([, look]) => look)
      }
      expect(grey('c', 'c3')).toEqual(['steel'])
      expect(markup(<Strip />)).toContain('Not c<')
      expect(grey('c', 'c2')).toEqual([])
      expect(markup(<Strip />)).not.toContain('Not c')
    })

    it('without its line it has its card', () => {
      KINDS.push(column)
      KINDS.pop()
      open(barHouse(), { kind: 'column', id: 'c' })
      expect(barThing()).toBeNull()
      KINDS.push(column)
    })
  })
})

describe('several of one kind', () => {
  it('have a bar that says how many, with what the group’s card had', () => {
    open(many(), ...STAIRS)
    expect(barThing()).toEqual({ kind: 'stair', id: 's3', count: 3, ids: ['s', 's2', 's3'] })
    const html = markup(<SelectionBar />)
    expect(html).toContain('<strong class="bar-name">3 stairs</strong>')
    expect(names(html)).toEqual(['Plain. Change these 3 stairs', 'Turn left', 'Turn right', 'Mirror left to right', 'Mirror front to back', 'Duplicate', 'Delete', 'Hide', 'Lock', 'Handrail: None', 'Colour: Stair', 'More'])
    expect(markup(<OptionsCard />)).toBe('')
  })

  it('one alone has no mirror, as before', () => {
    open(many(), STAIRS[0])
    expect(names(markup(<SelectionBar />)).join()).not.toContain('Mirror')
  })

  it('of different kinds keep the group’s card', () => {
    open(many(), STAIRS[0], RAILINGS[0])
    expect(barThing()).toBeNull()
    expect(markup(<OptionsCard />)).toContain('<h2>2 selected</h2>')
  })

  it('take a picture together: one step, "Mixed" and nothing framed until then', () => {
    const doc = many()
    doc.railings.r2.kind = 'glass'
    open(doc, ...RAILINGS)
    toggleChange('railing')
    expect(names(markup(<SelectionBar />))[0]).toBe('Mixed. Change these 3 railings')
    expect(markup(<Strip />)).not.toContain('aria-current="true"')
    pickChange(barThing()!, 'classic')
    expect(RAILINGS.map(({ id }) => house().doc.railings[id].style)).toEqual(['classic', 'classic', 'classic'])
    expect(house().past).toHaveLength(1)
    expect(names(markup(<SelectionBar />))[0]).toBe('White classic. Change these 3 railings')
    expect(markup(<Strip />)).toMatch(/data-look="classic"[^>]*aria-current="true"/)
  })

  it('an opening’s railing goes and comes for all of them', () => {
    open(many(), ...all('void', 'v', 'v2'))
    pickChange(barThing()!, 'none')
    expect([house().doc.voids.v.railing, house().doc.voids.v2.railing, house().past.length]).toEqual([false, false, 1])
  })

  it('one that follows another part stays, and one message says how many', () => {
    open(followedHouse(), { kind: 'railing', id: 'r' }, ...all('railing', 'x', 'y', 'z'))
    pickChange(barThing()!, 'classic')
    expect(house().doc.railings.r.style).toBe('classic')
    expect(house().doc.railings.x).toMatchObject({ kind: 'screen', follower: 'F' })
    expect(house().doc.railings.x.style).toBeUndefined()
    expect(toasts()).toEqual([`3 of 4 stay as they were: ${STAYS_SCREEN}`])
  })

  it('a colour is picked for all, and only what each has', () => {
    const doc = many()
    doc.railings.r2.finish = { kind: 'steel', color: 'black' } as never
    doc.railings.r3 = { ...doc.railings.r3, kind: 'screen', facade: screenFacade() }
    open(doc, ...RAILINGS)
    const [colour] = coloursOf(house().doc, barThing()!, {})
    expect(colour.part.mixed?.(house().doc)).toBe(true)
    expect(names(markup(<SelectionBar />))).toContain('Colour: Railing, mixed')
    const screen = house().doc.railings.r3
    house().commit('Colour', (draft) => colour.part.write(draft, { ...DEFAULT_FINISH.steel(), color: 'terracotta' }))
    expect(['r', 'r2'].map((id) => house().doc.railings[id].finish.color)).toEqual(['terracotta', 'terracotta'])
    expect(house().doc.railings.r3).toEqual(screen)
    expect(names(markup(<SelectionBar />))).toContain('Colour: Railing')
  })

  it('More says "Mixed" where they differ and has what they share', () => {
    open(many(), ...STAIRS)
    setMore(true)
    const html = markup(<More />)
    expect(html).toContain('aria-label="More of these 3 stairs"')
    expect(html).toMatch(/aria-label="Width"[^>]*value="Mixed"/)
    expect(html).toMatch(/aria-label="Climb"[^>]*value="3.20 m"/)
  })
})
