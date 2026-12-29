// SPEC v57 rule 36 for railings, which had their bar already: every setting of theirs in v56 can still be reached (settingsKit). A screen's
// pattern stood in More and has the wide panel now (rule 21).
import { describe, expect, it, vi } from 'vitest'
import { patched } from '../../core/editEach'
import { useHouse } from '../../core/store'
import type { CellPartKind, FacadeCell, HouseDoc, Railing } from '../../core/types'
import { FacadeChoices } from '../facade/card/PatternCard'
import { screenHost } from '../facade/card/patternHost'
import { addPart, deletePart, setCellSize } from '../facade/editor/cellEdit'
import { useSavedCells } from '../facade/editor/cellParts'
import { useEditorView } from '../facade/editor/editorView'
import { CellSizeFields } from '../facade/editor/PartFields'
import { AddParts, PartList, SavedCells } from '../facade/editor/PartList'
import { useCellEditor, type CellEditorTarget } from '../facade/editorStore'
import { setScreenPreset } from '../facade/facadeEdit'
import { unlink } from '../follow/followEdit'
import { screenFacade } from '../railings/screen/screenFace'
import { docWith } from '../walls/testDocs'
import { setWide, takePart } from './barStore'
import { SelectionBar } from './SelectionBar'
import { press, shown } from './settingsButtons'
import { madeBy, more } from './settingsFollow'
import { allViewsOf, LISTS, testCards, testNames, typeIn, type Setting } from './settingsKit'
import { Strip } from './Strip'
import { barHouse, followedHouse, markup, names, open } from './testBar'
import { WidePanel } from './WidePanel'

vi.mock('../../hud/controls', async (real) => (await import('./settingsControls')).watched(await real<typeof import('../../hud/controls')>()))
vi.mock('react', async (real) => (await import('./settingsHooks')).watchedReact(await real()))
vi.mock('react/jsx-dev-runtime', async (real) => (await import('./settingsHooks')).watchedElements(await real()))

const mine = (house: HouseDoc) => Object.values(house.railings).at(-1)!
const railing = () => mine(useHouse.getState().doc)
const select = (house: HouseDoc) => open(house, { kind: 'railing', id: mine(house).id })

/** The bar once it follows nothing. */
function unlinked(): string {
  unlink(railing().follower!)
  return markup(<SelectionBar />)
}

/** More's line without a pattern, the wide panel with the pattern as it is, with each other one, with a rule and a band, and the choice of patterns. */
function wide(): string {
  setWide('pattern')
  const { id } = railing()
  useHouse.getState().commit('No pattern', (draft) => void delete draft.railings[id].facade)
  let html = markup(more())
  useHouse.getState().undo()
  html += markup(<WidePanel />) + markup(<FacadeChoices host={screenHost(id)} onPicked={() => {}} />)
  for (const name of ['Sawtooth', 'Wave', 'Hit-and-miss', 'Stack', 'Fins', 'Slats', 'Terracotta rods', 'Perforated', 'Mesh', 'Diamond tiles', 'Sawtooth tiles', 'Glass blocks']) {
    setScreenPreset(id, name)
    html += markup(<WidePanel />)
  }
  setScreenPreset(id, 'Wave')
  useHouse.getState().commit('Count and band', (draft) => void Object.assign(draft.railings[id].facade!.pattern!, { fit: 'count', band: { x0: 0, x1: 1, y0: 0, y1: 1 } }))
  return html + markup(<WidePanel />)
}

/** Lines that are looked at by their names alone: they do what they did, by the same card (PatternCard.test.tsx, screenCard.test.tsx). */
const named: Setting<Railing> = {
  place: 'the wide panel',
  set(option) {
    const before = useHouse.getState().doc
    const name = option.replace(/ <.*>$| ▾$/, '')
    const html = wide()
    useHouse.getState().load(before)
    expect([`aria-label="${name}"`, `>${name}<`, `${name} <`].some((said) => html.includes(said)), name).toBe(true)
  },
  old: (own) => own,
}
/** "Edit cell" in the panel opens the cell editor. */
function editCell(): CellEditorTarget {
  setWide('pattern')
  press(<WidePanel />, 'Edit cell')
  const { target } = useCellEditor.getState()
  expect(target).toEqual({ kind: 'railing', railingId: railing().id })
  return target!
}
/** What is edited there: the cell of its pattern. The editor itself is as it was (DECISIONS v37 Q3). */
const withCell = (own: Railing, change: (cell: FacadeCell) => FacadeCell | null | undefined): Railing => {
  const { pattern } = own.facade!
  return { ...own, facade: { ...own.facade!, pattern: { ...pattern!, cell: change(pattern!.cell)! } } }
}
const cellNow = () => railing().facade!.pattern!.cell
const PLACED: FacadeCell = { w: 0.3, h: 0.2, d: 0.1, parts: [] }
const SIZES = { width: 'w', height: 'h', depth: 'd' } as const
const sizeIn = (option: string) => SIZES[/^Cell (\w+)/.exec(option)![1] as keyof typeof SIZES]

const SETTINGS: Record<string, Setting<Railing>> = {
  Height: {
    place: 'More, Height',
    set() {
      // One that follows has its source's height until it is unlinked (SPEC v48 rules 5 and 19).
      if (railing().follower) unlink(railing().follower!)
      typeIn(more(), 'Height', 1.2)
    },
    old: (own) => ({ ...patched(own, { follower: undefined }), height: 1.2 }),
  },
  'Edit cell': { ...named, set: (option) => (option === 'Edit cell' ? void editCell() : named.set(option)) },
  Cell: {
    place: 'the cell editor, Cell',
    set: (option) => shown(<CellSizeFields target={editCell()} cell={cellNow()} />).type(option.replace(' <text>', ''), '0.26'),
    old: (own, option) => withCell(own, (cell) => setCellSize(cell, { [sizeIn(option)]: 0.26 })),
  },
  'Add a part': {
    place: 'the cell editor, Add a part',
    set: (option) => {
      editCell()
      return press(<AddParts count={cellNow().parts.length} />, option)
    },
    old: (own, option) => withCell(own, (cell) => addPart(cell, option.toLowerCase() as CellPartKind)?.cell),
  },
  'Parts · 1 of 24': {
    place: 'the cell editor, its list of parts',
    set(option) {
      editCell()
      press(<PartList cell={cellNow()} />, option)
      if (option === 'Box 1') expect(useEditorView.getState().selected).toBe(0)
    },
    old: (own, option) => (option === 'Box 1' ? own : withCell(own, (cell) => deletePart(cell, 0))),
  },
  'Saved cells': {
    place: 'the cell editor, Saved cells',
    set(option) {
      const target = editCell()
      useSavedCells.setState({ cells: option === 'Place cell' ? [{ name: 'Mine', cell: PLACED, saved: 1 }] : [] })
      const card = shown(<SavedCells target={target} cell={cellNow()} />)
      card.press(option)
      card.press(option === 'Place cell' ? 'Place Mine' : 'Save')
      if (option === 'Save cell') expect(useSavedCells.getState().cells.map(({ cell }) => cell)).toEqual([cellNow()])
    },
    old: (own, option) => (option === 'Place cell' ? withCell(own, () => PLACED) : own),
  },
}

function floor(): HouseDoc {
  const house = followedHouse()
  delete house.followers
  house.railings = {}
  return house
}
const wall = (bulge = 0) => {
  const house = docWith({ w: [0, 0, 6, 0] })
  house.walls.w.bulge = bulge
  return house
}
const only = (change: Partial<Railing>) => barHouse({ railing: change })

const HOUSES: Record<string, HouseDoc> = {
  railing: only({ kind: 'picket' }),
  screen: only({ kind: 'screen', height: 2.4, facade: screenFacade() }),
  'wall, made by Follow: Facade': madeBy(wall(), 'wall-facade', 'w'),
  'wall, curved, made by Follow: Facade': madeBy(wall(0.4), 'wall-facade', 'w'),
  'drawn floor, made by Follow: Facade': madeBy(floor(), 'floor-facade', 'f'),
}
const IN_THE_HAND = 'in the hand: railing'

allViewsOf('railings', [...Object.keys(HOUSES), IN_THE_HAND])

testCards({ houses: HOUSES, of: mine, now: railing, open: select, settings: SETTINGS, loose: {} })

describe('the names of the bar, the strip, More and the wide panel', () => {
  it.each(Object.keys(HOUSES))('%s', (view) => testNames(view, () => select(structuredClone(HOUSES[view])), view === 'railing' ? {} : { more: wide, ...(view !== 'screen' && { bar: unlinked }) }))

  it('in the hand', () => {
    open(barHouse())
    takePart('railing')
    expect(names(markup(<Strip />))).toEqual(expect.arrayContaining(LISTS[IN_THE_HAND].strip))
  })
})
