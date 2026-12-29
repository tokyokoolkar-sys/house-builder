// v57 (SPEC v57 rules 24 to 26, and the table of kinds): the bar, the strip and More know no kind by its name; one more is a line in the
// list; and several of one kind have them together.
import { readdirSync, readFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { removePartTexture, setPartColor, setPartKind, setPartTexture, setPartTextureScale } from '../../../core/finishEdit'
import type { Finish } from '../../../core/types'
import { useHouse } from '../../../core/store'
import type { HouseDoc, Selection } from '../../../core/types'
import { virtualId } from '../../../core/virtual'
import { setStairHandrail } from '../../stairs/stairEdit'
import { TOO_SHORT } from '../../railings/railingEdit'
import { useUI } from '../../../core/ui'
import { OptionsCard } from '../../../hud/OptionsCard'
import { screenFacade } from '../../railings/screen/screenFace'
import { setMore, toggleChange, useBar } from '../barStore'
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
    const own = ['barState', 'barStore', 'barThing', 'BarTracker', 'colours', 'enterBar', 'held', 'LooksAhead', 'looks', 'More', 'Popover', 'scenePress', 'SelectionBar', 'sides', 'Strip', 'Swatches', 'WidePanel']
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
      KINDS.unshift(column)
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
      KINDS.unshift(column)
      open(barHouse(), ...all('column', 'c', 'c2'))
      const html = markup(<SelectionBar />)
      expect(html).toContain('2 columns')
      expect(names(html)[0]).toBe('Mixed. Change these 2 columns')
      expect(html).toContain('It stands in a wall')
      setMore(true)
      expect(markup(<More />)).toContain('more of c c2<')
    })

    it('and a picture is grey only when none of them can take it', () => {
      KINDS.unshift(column)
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
      const at = KINDS.findIndex(({ thing }) => thing?.kind === 'column')
      const [own] = KINDS.splice(at, 1)
      open(barHouse(), { kind: 'column', id: 'c' })
      expect(barThing()).toBeNull()
      KINDS.splice(at, 0, own)
      KINDS.unshift(column)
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

  it('of different kinds have it too, with all that goes for any of them', () => {
    open(many(), STAIRS[0], RAILINGS[0])
    expect(barThing()).toMatchObject({ kind: 'several', count: 2 })
    const html = markup(<SelectionBar />)
    expect(html).toContain('<strong class="bar-name">2 things</strong>')
    expect(names(html)).toEqual(['Turn left', 'Turn right', 'Mirror left to right', 'Mirror front to back', 'Duplicate', 'Delete', 'Hide', 'Lock', 'More'])
    expect(markup(<OptionsCard />)).toBe('')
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
    doc.railings.r2.finish = { ...doc.railings.r2.finish, color: '#101010' }
    doc.railings.r3 = { ...doc.railings.r3, kind: 'screen', facade: screenFacade() }
    open(doc, ...RAILINGS)
    const [colour] = coloursOf(house().doc, barThing()!, {})
    expect(colour.part.mixed?.(house().doc)).toBe(true)
    expect(names(markup(<SelectionBar />))).toContain('Colour: Railing, mixed')
    const screen = house().doc.railings.r3
    setPartColor(colour.part, 'terracotta')
    expect(['r', 'r2'].map((id) => house().doc.railings[id].finish.color)).toEqual(['terracotta', 'terracotta'])
    expect(house().doc.railings.r3).toEqual(screen)
    expect(names(markup(<SelectionBar />))).toContain('Colour: Railing')
  })

  // As if each alone were selected (the review of 66ffa44).
  describe('a pick changes in each what was picked and nothing else', () => {
    const texture = { id: 'oak_veneer_01', scale: 2, turn: 1 } as const
    const finishes = { s: { kind: 'wood', color: 'walnut', texture }, s2: { kind: 'concrete', color: 'chalk' }, s3: { kind: 'wood', color: 'oak' } }
    const now = () => ['s', 's2', 's3'].map((id) => house().doc.stairs[id].finish as Finish<string>)
    const colour = () => coloursOf(house().doc, barThing()!, {})[0].part
    beforeEach(() => {
      const doc = many()
      for (const [id, finish] of Object.entries(finishes)) doc.stairs[id].finish = finish as never
      open(doc, ...STAIRS)
    })

    it('a colour leaves each its finish and its texture, in one step to undo', () => {
      setPartColor(colour(), 'sage')
      expect(now()).toEqual([{ ...finishes.s, color: 'sage' }, { ...finishes.s2, color: 'sage' }, { ...finishes.s3, color: 'sage' }])
      expect([house().past.length, colour().mixed?.(house().doc)]).toEqual([1, true])
    })

    it('a finish leaves each its texture, and a colour that was not the old finish’s own', () => {
      setPartKind(colour(), 'concrete')
      expect(now().map(({ kind }) => kind)).toEqual(['concrete', 'concrete', 'concrete'])
      expect([now()[0].texture, now()[0].color, now()[1]]).toEqual([texture, 'walnut', finishes.s2])
    })

    it('a texture leaves each its finish; its scale and Remove are for those that have one', () => {
      setPartTextureScale(colour(), 3)
      expect(now()).toEqual([{ ...finishes.s, texture: { ...texture, scale: 3 } }, finishes.s2, finishes.s3])
      removePartTexture(colour())
      expect(now()).toEqual([{ kind: 'wood', color: 'walnut' }, finishes.s2, finishes.s3])
      setPartTexture(colour(), 'oak_veneer_01', [0.2, 0.2, 0.2])
      expect(now().map(({ kind, texture }) => [kind, texture?.id])).toEqual([['wood', 'oak_veneer_01'], ['concrete', 'oak_veneer_01'], ['wood', 'oak_veneer_01']])
      expect(house().past.length).toBe(3)
    })

    it('one that has no such finish stays, and one message says how many', () => {
      const part = colour()
      const [first, ...rest] = part.each!
      setPartKind({ ...part, each: [{ ...first, kinds: ['wood'] }, ...rest] }, 'concrete')
      expect(now().map(({ kind }) => kind)).toEqual(['wood', 'concrete', 'concrete'])
      expect(toasts()).toEqual(['1 of 3 stays as it was: that finish is not for it'])
    })

    it('of two that have no such finish the message speaks of both', () => {
      const part = colour()
      const [first, second, third] = part.each!
      setPartKind({ ...part, each: [{ ...first, kinds: ['wood'] }, second, { ...third, kinds: ['wood'] }] }, 'concrete')
      expect(toasts()).toEqual(['2 of 3 stay as they were: that finish is not for them'])
    })

    it('one that wears a stand-in takes its kind and colour and not its texture, whatever the others wear', () => {
      const part = colour()
      const [first, ...rest] = part.each!
      setPartColor({ ...part, each: [{ ...first, unset: () => true }, ...rest] }, 'sage')
      expect(now()[0]).toEqual({ kind: 'wood', color: 'sage' })
      open({ ...house().doc, stairs: { ...house().doc.stairs, s: { ...house().doc.stairs.s, finish: finishes.s as never } } }, ...STAIRS)
      const again = colour()
      setPartColor({ ...again, each: [again.each![0], { ...again.each![1], unset: () => true }, again.each![2]] }, 'clay')
      expect(now()[0]).toEqual({ ...finishes.s, color: 'clay' })
    })
  })

  it('a handrail goes to all that differ, in one step', () => {
    const doc = many()
    doc.stairs.s2.handrail = 'left'
    doc.stairs.s3.handrail = 'both'
    open(doc, ...STAIRS)
    expect(names(markup(<SelectionBar />))).toContain('Handrail: Mixed')
    setStairHandrail(['s', 's2', 's3'], 'right')
    expect(['s', 's2', 's3'].map((id) => house().doc.stairs[id].handrail)).toEqual(['right', 'right', 'right'])
    expect([house().past.length, names(markup(<SelectionBar />)).includes('Handrail: Right')]).toEqual([1, true])
  })

  it('a copy inside a repeat has no record: what is picked goes to the others, and none is made for it', () => {
    const copy = virtualId('R', 1, 0, 's')
    const doc = many()
    doc.repeats.R = { id: 'R', members: [{ kind: 'stair', id: 's' }], along: { x: 0, y: 0, z: 9 }, count: 2 }
    open(doc, ...all('stair', copy, 's2'))
    pickChange(barThing()!, 'glass')
    setPartColor(coloursOf(house().doc, barThing()!, {})[0].part, 'sage')
    setStairHandrail([copy, 's2'], 'both')
    expect(Object.keys(house().doc.stairs)).toEqual(['s', 's2', 's3'])
    expect(house().doc.stairs.s2).toMatchObject({ style: 'glass', handrail: 'both', finish: { color: 'sage' } })
    // The house as saved has no copy, so a change drops it from what is selected.
    expect(useUI.getState().selected).toEqual([{ kind: 'stair', id: 's2' }])
    // Alone it has a bar with what can be done with it, and no pictures or colours.
    open(doc, { kind: 'stair', id: copy })
    expect(names(markup(<SelectionBar />))).not.toContain('Handrail: None')
    expect(names(markup(<SelectionBar />))).toContain('Delete')
  })

  it('a railing too short to be a Screen stays and says why, alone and among others', () => {
    const doc = many()
    doc.railings.r2.nodes = [at(-4, 6), at(-4, 6)]
    open(doc, ...all('railing', 'r', 'r2'))
    pickChange(barThing()!, 'plain-screen')
    expect([house().doc.railings.r.kind, house().doc.railings.r2.kind]).toEqual(['screen', 'bars'])
    expect(toasts()).toEqual([`1 of 2 stays as it was: ${TOO_SHORT}`])
    open(doc, { kind: 'railing', id: 'r2' })
    useBar.setState({ said: { words: '', count: 0 } })
    pickChange(barThing()!, 'plain-screen')
    expect([toasts(), useBar.getState().said.words]).toEqual([[TOO_SHORT], ''])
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
