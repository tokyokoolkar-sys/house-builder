// v57: what the kinds to come say of themselves and none of today's does: controls of a part's own in the head (rule 12), pictures that
// come and go and are drawn (rule 8, Saved), a colour of the side one sees (rule 19), and what is held and not selected (rules 18 and
// 22). Each on a made-up kind.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { create } from 'zustand'
import type { FinishPart } from '../../../core/finishEdit'
import { DEFAULT_FINISH } from '../../../core/finishes'
import { handleKeyDown } from '../../../core/keyboard'
import { useHouse } from '../../../core/store'
import { useUI } from '../../../core/ui'
import { pressEscape, setMenu, setMore, takePart, toggleChange, useBar, watchHeld } from '../barStore'
import { barThing } from '../barThing'
import { coloursOf } from '../colours'
import { removeNew } from '../looks'
import { More } from '../More'
import type { Picture } from '../pictures'
import { SelectionBar } from '../SelectionBar'
import { seeSides } from '../sides'
import { Strip } from '../Strip'
import { barHouse, markup, names, open } from '../testBar'
import { KINDS } from '.'
import type { KindFile, ThingRecord } from './record'

const added: KindFile[] = []
/** Goes before the list's own, for the part it takes the place of may have a record already. */
function add(kind: KindFile): void {
  added.push(kind)
  KINDS.unshift(kind)
}
afterEach(() => added.splice(0).forEach((kind) => void KINDS.splice(KINDS.indexOf(kind), 1)))

const key = (pressed: string) => handleKeyDown({ key: pressed, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, repeat: false, target: null, preventDefault: () => {} })
const house = () => useHouse.getState()

describe('controls of a part’s own, chosen before placing', () => {
  const useSide = create<{ side: string }>()(() => ({ side: 'Middle' }))
  function Before() {
    const { side } = useSide.getState()
    return <button type="button">{side}</button>
  }
  const pictures = [{ look: 'box', name: 'Box', file: 'shape-box' }]
  beforeEach(() => {
    open(barHouse())
    add({ parts: [{ id: 'shape', places: ['shape'], strip: { noun: 'shape', how: 'Click to place it.', pictures, useLook: () => 'box', pick: () => {}, Before } }] })
  })

  it('stand in the head while the part is in the hand, and not once it is put down', () => {
    takePart('shape')
    expect(names(markup(<Strip />))).toContain('Middle')
    useBar.setState({ part: null })
    expect(markup(<Strip />)).toContain('<h2>New shape</h2>')
    expect(names(markup(<Strip />))).not.toContain('Middle')
  })

  it('keep what was used last when the part is taken anew', () => {
    takePart('shape')
    useSide.setState({ side: 'Left' })
    useUI.getState().setTool('select')
    takePart('shape')
    expect(names(markup(<Strip />))).toContain('Left')
  })
})

describe('pictures that come and go', () => {
  const useKept = create<{ list: readonly Picture<string>[]; look: string | null }>()(() => ({ list: [], look: null }))
  const kept = (...looks: string[]) => looks.map((look) => ({ look, name: `Part ${look}`, file: null }))
  beforeEach(() => {
    open(barHouse())
    useKept.setState({ list: kept('a', 'b'), look: 'a' })
    add({
      parts: [
        {
          id: 'furniture',
          places: [],
          strip: {
            noun: 'saved part',
            how: 'Click to place it.',
            none: 'Save something in its More, and it stands here.',
            pictures: { now: () => useKept.getState().list, subscribe: useKept.subscribe },
            Drawn: ({ look }) => <i>{`drawn ${look}`}</i>,
            useLook: () => useKept((s) => s.look),
            pick: (look) => useKept.setState({ look }),
            remove: (gone) => useKept.setState(({ list }) => ({ list: list.filter(({ look }) => look !== gone), look: null })),
          },
        },
      ],
    })
    // Its look is read by a hook, which a server render gives the first state.
    Object.assign(useKept.getInitialState(), useKept.getState())
    useBar.setState({ strip: { mode: 'new', kind: 'furniture' }, part: 'furniture' })
  })
  const shown = () => {
    Object.assign(useKept.getInitialState(), useKept.getState())
    return markup(<Strip />)
  }

  it('are drawn from their own data, and one more stands there at once', () => {
    expect(shown()).toContain('<i>drawn b</i>')
    expect(shown()).not.toContain('<img')
    useKept.setState({ list: kept('a', 'b', 'c') })
    expect(shown()).toContain('<i>drawn c</i>')
  })

  it('the framed one can be taken away; then none is framed, and none can be deleted', () => {
    expect(shown()).toMatch(/>Delete (<!-- -->)?Part a</)
    removeNew('furniture', 'a')
    expect(useBar.getState().said.words).toBe('Part a deleted')
    expect(shown()).not.toContain('Part a')
    expect(shown()).not.toContain('Delete')
    expect(shown()).not.toContain('aria-current="true"')
  })

  it('with none left the strip says so in place of a line of nothing', () => {
    useKept.setState({ list: [], look: null })
    expect(shown()).toContain('Save something in its More, and it stands here.')
    expect(shown()).not.toContain('class="side-line"')
  })
})

describe('the colour of the side one sees', () => {
  // Side of the plane z = 0, and by it the one before until the eye is a hand's breadth past.
  const sideOf: ThingRecord['sideOf'] = (_doc, _id, eye, last) => (last !== undefined && Math.abs(eye.z) < 0.1 ? last : eye.z > 0 ? 'left' : 'right')
  const part: FinishPart = { title: 'Column', family: 'steel' as never, kinds: ['steel'], read: () => DEFAULT_FINISH.steel(), write: () => {} }
  let heard = 0
  let off = () => {}
  beforeEach(() => {
    add({ thing: { kind: 'column', nouns: () => ({ one: 'column', many: 'columns' }), sideOf, colours: (_doc, _id, side) => [{ menu: 'side', label: side ?? 'none yet', part }] } })
    open(barHouse(), { kind: 'column', id: 'c' })
    heard = 0
    off = useBar.subscribe(() => void heard++)
  })
  afterEach(() => off())
  const see = (z: number, x = 0) => seeSides(house().doc, barThing(), { x, y: 2, z })
  const label = () => coloursOf(house().doc, barThing()!, useBar.getState().sides)[0].label

  it('a camera that turns tells the bar nothing until it is on the other side', () => {
    see(5)
    expect([heard, label()]).toEqual([1, 'left'])
    for (let i = 0; i < 100; i++) see(5 - i * 0.04, i)
    expect(heard).toBe(1)
    see(-5)
    expect([heard, label()]).toEqual([2, 'right'])
  })

  it('a camera that trembles on the line between them tells it nothing', () => {
    see(5)
    for (let i = 0; i < 20; i++) see(i % 2 ? 0.05 : -0.05)
    expect([heard, label()]).toEqual([1, 'left'])
  })

  it('is kept for what has the bar and no longer', () => {
    see(5)
    useUI.setState({ selection: null, selected: [] })
    heard = 0
    see(5)
    see(5)
    expect([heard, useBar.getState().sides]).toEqual([1, {}])
  })
})

describe('what is held and not selected', () => {
  const useOwn = create<{ id: string | null; removed: string[] }>()(() => ({ id: null, removed: [] }))
  const hold = (id: string | null) => useOwn.setState({ id })
  const held: ThingRecord['held'] = {
    now: () => useOwn.getState().id,
    subscribe: useOwn.subscribe,
    letGo: () => hold(null),
    remove: () => useOwn.setState(({ id, removed }) => ({ id: null, removed: [...removed, id!] })),
  }
  const dormer: ThingRecord = { kind: 'dormer', nouns: () => ({ one: 'dormer', many: 'dormers' }), held, More: () => <p>its window</p> }
  let off = () => {}
  const STAIR = { kind: 'stair', id: 's' } as const
  beforeEach(() => {
    useOwn.setState({ id: null, removed: [] })
    add({ thing: dormer })
    off = watchHeld()
    open(barHouse(), STAIR)
  })
  afterEach(() => off())

  it('has the bar before what is selected, with Delete alone of the icons, and the selection stays', () => {
    expect(names(markup(<SelectionBar />))).toContain('Duplicate')
    hold('roof/d')
    expect(barThing()).toMatchObject({ kind: 'dormer', id: 'roof/d' })
    expect(markup(<SelectionBar />)).toContain('<strong class="bar-name">Dormer</strong>')
    expect(names(markup(<SelectionBar />))).toEqual(['Delete', 'More'])
    setMore(true)
    expect(markup(<More />)).toContain('its window')
    expect(names(markup(<More />))).toEqual(['Close'])
    expect(useUI.getState().selection).toEqual(STAIR)
  })

  it('Delete takes it and not what is selected; one that cannot be deleted keeps the key from that too', () => {
    hold('d')
    key('Delete')
    expect([useOwn.getState().removed, house().doc.stairs.s !== undefined, barThing()?.kind]).toEqual([['d'], true, 'stair'])
    const { remove, ...kept } = held
    expect(remove).toBeDefined()
    added.forEach((kind) => void (kind.thing = { ...dormer, held: kept }))
    hold('d')
    key('Delete')
    expect(house().doc.stairs.s).toBeDefined()
    expect(names(markup(<SelectionBar />))).toEqual(['More'])
    hold(null)
    key('Delete')
    expect(house().doc.stairs.s).toBeUndefined()
  })

  it('Esc closes what is open and then lets it go; what was selected has its bar again', () => {
    hold('d')
    setMore(true)
    expect(pressEscape(false)).toBe(true)
    expect([useBar.getState().more, barThing()?.kind]).toEqual([false, 'dormer'])
    expect(pressEscape(false)).toBe(true)
    expect([barThing()?.kind, useUI.getState().selection]).toEqual(['stair', STAIR])
    expect(pressEscape(false)).toBe(false)
  })

  it('something else selected, a part taken, View mode and another house let it go', () => {
    const ways: [string, () => void][] = [
      ['selected', () => useUI.setState({ selection: { kind: 'railing', id: 'r' }, selected: [{ kind: 'railing', id: 'r' }] })],
      ['a part', () => takePart('stair')],
      ['View mode', () => useUI.setState({ viewing: {} as never })],
      ['another house', () => house().load(barHouse())],
    ]
    for (const [name, way] of ways) {
      open(barHouse(), STAIR)
      hold('d')
      way()
      expect(useOwn.getState().id, name).toBeNull()
    }
  })

  it('taking hold and letting go close what was open for the one before', () => {
    toggleChange('stair')
    hold('d')
    expect(useBar.getState().strip).toBeNull()
    setMore(true)
    setMenu('window')
    hold(null)
    expect(useBar.getState()).toMatchObject({ more: false, menu: null })
  })
})
