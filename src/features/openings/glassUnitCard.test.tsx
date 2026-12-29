// v34 (SPEC v34 rules 8, 9, 10): the Thickness group on a glass opening's card, its commit, and the unit new openings take.
import type { ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it } from 'vitest'
import { OPENING_PRESETS } from '../../core/constants'
import { copyText, pasteText } from '../../core/clipboard'
import { emptyDoc } from '../../core/doc'
import { cancelPlacing } from '../../core/groupActions'
import { useHouse } from '../../core/store'
import type { GlassUnit, HouseDoc, Opening, Vec2, Wall } from '../../core/types'
import { useUI } from '../../core/ui'
import { OpeningMore } from '../bar/OpeningMore'
import { RailingMore } from '../bar/RailingMore'
import { railingOf } from '../railings/railingPlace'
import { editOpeningUnit } from './edit'
import { holdGlass, useHeldGlass } from './heldGlass'
import { FIRST_UNIT, rememberUnit, useLastUnit } from './lastUnit'
import { slidesIn } from './openingLook'
import { openingSite } from './openingModel'
import { placeOpeningAt } from './placeOpening'
import { drawnParts } from './slidingDoor'

const wall = (id: string, a: Vec2, b: Vec2): Wall => ({
  id,
  levelId: 'ground',
  a,
  b,
  bulge: 0,
  finish: { left: { kind: 'plaster', color: 'chalk' }, right: { kind: 'plaster', color: 'chalk' } },
})
const opening = (id: string, wallId: string, offset: number, patch: Partial<Opening> = {}): Opening => ({
  id,
  wallId,
  offset,
  flip: false,
  frame: { kind: 'painted', color: '#f6f1e7' },
  leaf: { kind: 'wood', color: '#b98a5e' },
  ...structuredClone(OPENING_PRESETS.windowSmall),
  ...patch,
})

/** A 10 m wall with one window at 2 m, from the window preset with the patch on top. */
function house(patch: Partial<Opening> = {}): HouseDoc {
  const doc = emptyDoc()
  doc.walls.w = wall('w', { x: 0, z: 0 }, { x: 10, z: 0 })
  doc.openings.x = opening('x', 'w', 2, patch)
  return doc
}

/** A server render reads each store's first state, so the current one is poured into it for the render. */
function html(component: ReactElement): string {
  const restore = [useUI, useHouse].map((store) => {
    const first = store.getInitialState() as object
    const saved = { ...first }
    Object.assign(first, store.getState())
    return () => Object.assign(first, saved)
  })
  const markup = renderToStaticMarkup(component)
  restore.forEach((undo) => undo())
  return markup
}

const pressed = (markup: string, label: string) => new RegExp(`aria-pressed="true"[^>]*>${label}</button>`).test(markup)
const labels = () => useHouse.getState().past.map((entry) => entry.label)
const unitOf = (id = 'x') => useHouse.getState().doc.openings[id].unit

function open(doc: HouseDoc) {
  useHouse.getState().load(doc)
  useUI.getState().setSelection({ kind: 'opening', id: 'x' })
}

/** The opening the tool places at `at` metres along the wall. */
function placed(at: number): Opening {
  const before = new Set(Object.keys(useHouse.getState().doc.openings))
  placeOpeningAt('w', at)
  return Object.values(useHouse.getState().doc.openings).find((o) => !before.has(o.id))!
}

beforeEach(() => {
  cancelPlacing()
  useHeldGlass.setState({ glass: null, glazing: null, unit: null, unitFor: null })
  useLastUnit.setState({ unit: FIRST_UNIT })
  useUI.setState({ tool: 'select', editing: true, viewing: null, activeLevelId: 'ground', selection: null, selected: [], toasts: [] })
  useUI.getState().setOpeningPreset('windowSmall')
})

describe('the Thickness group (SPEC v34 rule 8)', () => {
  it('shows the seven choices on a glass opening, Thin pressed for one with no unit, and its layers', () => {
    open(house())
    const markup = html(<OpeningMore id="x" />)
    expect(markup).toContain('>Thickness<')
    for (const label of ['Thin', 'Single', 'Laminated', 'Double', 'Triple', 'Block', 'Custom']) expect(markup).toContain(`>${label}</button>`)
    expect(pressed(markup, 'Thin')).toBe(true)
    expect(markup).toContain('10 mm: 10 glass')
  })

  it('presses the unit the opening has and gives its layers', () => {
    open(house({ unit: { kind: 'double' } }))
    const markup = html(<OpeningMore id="x" />)
    expect(pressed(markup, 'Double')).toBe(true)
    expect(pressed(markup, 'Thin')).toBe(false)
    expect(markup).toContain('24 mm: 4 glass, 16 air, 4 glass')
  })

  it('shows a millimetre field for Custom only', () => {
    open(house({ unit: { kind: 'double' } }))
    expect(html(<OpeningMore id="x" />)).not.toContain('Smaller custom')
    open(house({ unit: { kind: 'custom', mm: 57 } }))
    const markup = html(<OpeningMore id="x" />)
    expect(markup).toContain('Smaller custom')
    expect(markup).toContain('57 mm')
    expect(markup).toContain('57 mm: 57 glass')
  })

  it('says when the frame makes the unit draw thinner, and only then', () => {
    open(house({ unit: { kind: 'block' }, depth: 'left' }))
    expect(html(<OpeningMore id="x" />)).toContain('Drawn 70 mm to fit the frame')
    open(house({ unit: { kind: 'triple' }, depth: 'left' }))
    expect(html(<OpeningMore id="x" />)).not.toContain('to fit the frame')
    open(house({ unit: { kind: 'block' } }))
    expect(html(<OpeningMore id="x" />)).not.toContain('to fit the frame')
  })

  it('on a sliding door it is what its panel holds, as drawn, and not what the whole frame would (v57)', () => {
    const size = { width: 1.8, height: 2.1, sill: 0, panes: { across: 2, down: 1 } }
    for (const kind of ['double', 'triple', 'block'] as const) {
      for (const depth of [undefined, 'left'] as const) {
        const doc = house({ ...size, unit: { kind }, depth })
        open(doc)
        const { w } = doc.walls
        const panes = drawnParts(doc.openings.x, false, slidesIn(doc, w, doc.openings.x), openingSite(w, doc.openings.x), [], { kind }).filter((part) => part.unit)
        const drawn = Math.round(panes[0].unit!.depth * 1000)
        const note = `Drawn ${drawn} mm to fit the frame`
        if (drawn < { double: 24, triple: 44, block: 80 }[kind]) expect(html(<OpeningMore id="x" />), `${kind} ${depth}`).toContain(note)
        else expect(html(<OpeningMore id="x" />), `${kind} ${depth}`).not.toContain('to fit the frame')
      }
    }
  })

  it('is not on an opening bent along a curved wall: nothing is drawn there (rule 1)', () => {
    const doc = house({ unit: { kind: 'double' } })
    doc.walls.w.bulge = 1
    open(doc)
    const markup = html(<OpeningMore id="x" />)
    expect(markup).toContain('>Frosted<')
    expect(markup).not.toContain('>Thickness<')
    // The same opening on the straight wall has it.
    open(house({ unit: { kind: 'double' } }))
    expect(html(<OpeningMore id="x" />)).toContain('>Thickness<')
  })

  it("on a corner window, says what both halves draw: fitted to the shallower frame (rules 4, 10)", () => {
    const doc = emptyDoc()
    doc.walls.h = { ...wall('h', { x: 0, z: 0 }, { x: 4, z: 0 }), thickness: 0.05 }
    doc.walls.v = { ...wall('v', { x: 4, z: 0 }, { x: 4, z: 4 }), thickness: 0.3 }
    const size = { width: 1.2, height: 1.2, sill: 1, unit: { kind: 'custom', mm: 100 } as GlassUnit }
    doc.openings.y = opening('y', 'h', 4 - 0.6, size)
    doc.openings.x = opening('x', 'v', 0.6, size)
    // x stands in the 34 cm frame, which alone would hold 100 mm; its twin's 9 cm frame holds 80.
    open(doc)
    expect(html(<OpeningMore id="x" />)).toContain('Drawn 80 mm to fit the frame')
  })

  it('is not on a door, a bare hole, nor in More of a glass railing', () => {
    open(house({ ...OPENING_PRESETS.door, unit: { kind: 'double' } }))
    expect(html(<OpeningMore id="x" />)).not.toContain('>Thickness<')
    open(house({ fill: 'none' }))
    expect(html(<OpeningMore id="x" />)).not.toContain('>Thickness<')
    const doc = emptyDoc()
    doc.railings.r = railingOf('r', 'ground', [{ x: 0, z: 0 }, { x: 2, z: 0 }], 'glass', 0)
    useHouse.getState().load(doc)
    useUI.getState().setSelection({ kind: 'railing', id: 'r' })
    const railing = html(<RailingMore id="r" />)
    expect(railing).toContain('>Frosted<')
    expect(railing).not.toContain('>Thickness<')
  })
})

describe('editOpeningUnit (SPEC v34 rule 8)', () => {
  it('makes one commit, "Glass thickness", per pick', () => {
    open(house())
    editOpeningUnit('x', { kind: 'triple' })
    expect(unitOf()).toEqual({ kind: 'triple' })
    expect(labels()).toEqual(['Glass thickness'])
    editOpeningUnit('x', { kind: 'custom', mm: 30 })
    expect(unitOf()).toEqual({ kind: 'custom', mm: 30 })
    expect(labels()).toEqual(['Glass thickness', 'Glass thickness'])
  })

  it('commits nothing when the pick is the unit the opening has', () => {
    open(house({ unit: { kind: 'double' } }))
    editOpeningUnit('x', { kind: 'double' })
    open(house())
    editOpeningUnit('x', { kind: 'thin' })
    expect(labels()).toEqual([])
  })

  it('leaves the field out for Thin, as an old save has it, and is one undo step', () => {
    open(house({ unit: { kind: 'block' } }))
    editOpeningUnit('x', { kind: 'thin' })
    expect('unit' in useHouse.getState().doc.openings.x).toBe(false)
    useHouse.getState().undo()
    expect(unitOf()).toEqual({ kind: 'block' })
  })

  it("gives a corner window's twin the same unit in the same commit, so their layers meet (rule 10)", () => {
    const doc = emptyDoc()
    doc.walls.h = wall('h', { x: 0, z: 0 }, { x: 4, z: 0 })
    doc.walls.v = wall('v', { x: 4, z: 0 }, { x: 4, z: 4 })
    const size = { width: 1.2, height: 1.2, sill: 1 }
    doc.openings.x = opening('x', 'h', 4 - 0.6, size)
    doc.openings.y = opening('y', 'v', 0.6, size)
    open(doc)
    editOpeningUnit('x', { kind: 'double' })
    expect(unitOf('y')).toEqual({ kind: 'double' })
    expect(labels()).toEqual(['Glass thickness'])
  })
})

describe('the unit a new opening takes (SPEC v34 rule 9)', () => {
  it('is Double first in a page, whatever the fill', () => {
    useHouse.getState().load(house())
    expect(placed(5).unit).toEqual({ kind: 'double' })
    useUI.getState().setOpeningPreset('door')
    expect(placed(8).unit).toEqual({ kind: 'double' })
  })

  it('is the last one picked on a card; Thin places no field', () => {
    open(house())
    editOpeningUnit('x', { kind: 'triple' })
    expect(placed(5).unit).toEqual({ kind: 'triple' })
    editOpeningUnit('x', { kind: 'thin' })
    expect('unit' in placed(8)).toBe(false)
  })

  it('counts a pick that changes nothing as the last pick', () => {
    open(house({ unit: { kind: 'block' } }))
    editOpeningUnit('x', { kind: 'block' })
    expect(placed(5).unit).toEqual({ kind: 'block' })
  })

  it("is a pasted lone window's own unit while its glass is held, over the last pick", () => {
    useHouse.getState().load(house({ unit: { kind: 'custom', mm: 40 } }))
    rememberUnit({ kind: 'triple' })
    const copy = copyText(useHouse.getState().doc, [{ kind: 'opening', id: 'x' }])!
    pasteText(copy.text)
    expect(useHeldGlass.getState().unit).toEqual({ kind: 'custom', mm: 40 })
    expect(placed(5).unit).toEqual({ kind: 'custom', mm: 40 })
    // Leaving the tool lets it go with the glass: the last pick again.
    useUI.getState().setTool('select')
    expect(useHeldGlass.getState().unit).toBeNull()
    useUI.getState().setTool('opening')
    expect(placed(8).unit).toEqual({ kind: 'triple' })
  })

  it('holds Thin for a pasted window with no unit, so it places as Thin', () => {
    useHouse.getState().load(house())
    const copy = copyText(useHouse.getState().doc, [{ kind: 'opening', id: 'x' }])!
    pasteText(copy.text)
    expect(useHeldGlass.getState().unit).toEqual({ kind: 'thin' })
    expect('unit' in placed(5)).toBe(false)
  })

  it("gives a door placed while a pasted window's glass is held the last pick, not the window's unit (rule 9)", () => {
    useHouse.getState().load(house({ unit: { kind: 'custom', mm: 40 } }))
    rememberUnit({ kind: 'triple' })
    pasteText(copyText(useHouse.getState().doc, [{ kind: 'opening', id: 'x' }])!.text)
    expect(useHeldGlass.getState().unit).toEqual({ kind: 'custom', mm: 40 })
    // The fill turned to a door while the glass is still held.
    useUI.getState().setOpeningPreset('door')
    expect(useHeldGlass.getState().unit).toEqual({ kind: 'custom', mm: 40 })
    const door = placed(5)
    expect(door.fill).toBe('door')
    expect(door.unit).toEqual({ kind: 'triple' })
    expect(door).not.toHaveProperty('glass')
    // Back to glass, the held unit is the window's again.
    useUI.getState().setOpeningPreset('windowSmall')
    expect(placed(8).unit).toEqual({ kind: 'custom', mm: 40 })
  })

  it('keeps a pasted lone door\'s own unit, whatever the last pick (rule 9)', () => {
    useHouse.getState().load(house({ ...OPENING_PRESETS.door, unit: { kind: 'block' } }))
    rememberUnit({ kind: 'triple' })
    pasteText(copyText(useHouse.getState().doc, [{ kind: 'opening', id: 'x' }])!.text)
    expect(useUI.getState().openingSpec.fill).toBe('door')
    const door = placed(5)
    expect(door.fill).toBe('door')
    expect(door.unit).toEqual({ kind: 'block' })
    // Its unit is held for that door only: a window placed now takes the last pick.
    useUI.getState().setOpeningPreset('windowSmall')
    expect(placed(8).unit).toEqual({ kind: 'triple' })
  })

  it('keeps a pasted lone door with no unit Thin, whatever the last pick', () => {
    useHouse.getState().load(house({ ...OPENING_PRESETS.door }))
    rememberUnit({ kind: 'triple' })
    pasteText(copyText(useHouse.getState().doc, [{ kind: 'opening', id: 'x' }])!.text)
    expect('unit' in placed(5)).toBe(false)
  })

  it('lets go of the held unit with the glass, as a picked preset does (holdGlass(null))', () => {
    useHouse.getState().load(house({ unit: { kind: 'block' } }))
    pasteText(copyText(useHouse.getState().doc, [{ kind: 'opening', id: 'x' }])!.text)
    expect(useHeldGlass.getState().unit).toEqual({ kind: 'block' })
    holdGlass(null)
    expect(useHeldGlass.getState().unit).toBeNull()
    expect(placed(5).unit).toEqual({ kind: 'double' })
  })

  it('keeps a copied group\'s own units when pasted as a group', () => {
    const units: GlassUnit[] = [{ kind: 'triple' }, { kind: 'custom', mm: 12 }]
    const doc = house({ unit: units[0] })
    doc.openings.z = opening('z', 'w', 6, { unit: units[1] })
    useHouse.getState().load(doc)
    const copy = copyText(useHouse.getState().doc, [{ kind: 'wall', id: 'w' }])!
    expect(copy.text).toContain('"unit":{"kind":"triple"}')
    expect(copy.text).toContain('"unit":{"kind":"custom","mm":12}')
  })
})
