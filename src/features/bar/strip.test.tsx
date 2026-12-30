// v55 (SPEC v55 rules 38 to 42, 50 and 51): when the strip opens and closes, and what its pictures do.
import { beforeEach, describe, expect, it } from 'vitest'
import { DEFAULT_FINISH } from '../../core/finishes'
import { railingRailPart, railingToolRailPart, setPartColor, stairFramePart } from '../../core/finishEdit'
import { useHouse } from '../../core/store'
import type { Selection } from '../../core/types'
import { useUI } from '../../core/ui'
import { OptionsCard } from '../../hud/OptionsCard'
import { addPoint, clearPoints } from '../railings/railingDraft'
import { RAILING_LOOKS } from '../railings/railingLook'
import { useRailingSettings } from '../railings/railingSettings'
import { STAIR_THROUGH_WALL } from '../stairs/stairRules'
import { FIRST_STAIR, useStairSettings } from '../stairs/stairSettings'
import { closeStrip, pressEscape, setMenu, toggleChange, useBar } from './barStore'
import { barThing } from './barThing'
import { coloursOf } from './colours'
import { pickChange, pickNew, STAYS_SCREEN } from './looks'
import { STAIR_PICTURES } from './pictures'
import { Strip } from './Strip'
import { barHouse, followedHouse, FOLLOWING, markup, names, open } from './testBar'

const strip = () => useBar.getState().strip
const shown = () => markup(<Strip />)
const ui = () => useUI.getState()
const house = () => useHouse.getState()
const stair: Selection = { kind: 'stair', id: 's' }
const railing: Selection = { kind: 'railing', id: 'r' }
const framed = (html: string) => /data-look="([^"]+)"[^>]*aria-current="true"/.exec(html)?.[1]

/** As the Stair tool does: it places one, empties the hand and selects it. */
function placeStair(id: string, keep = false): void {
  house().commit('Place stair', (draft) => void (draft.stairs[id] = { ...draft.stairs.s, id, at: { x: 4, z: -4 } }))
  if (keep) return
  ui().setTool('select')
  ui().setSelected([{ kind: 'stair', id }])
}

beforeEach(() => {
  open(barHouse())
  clearPoints()
  useStairSettings.setState(FIRST_STAIR, true)
  useRailingSettings.setState({ look: 'classic', height: 1 })
})

describe('what opens and closes the strip', () => {
  it('a tool opens it, one without pictures closes it', () => {
    expect(shown()).toBe('')
    ui().setTool('stair')
    expect(strip()).toEqual({ mode: 'new', kind: 'stair' })
    expect(shown()).toContain('New stair')
    ui().setTool('railing')
    expect(shown()).toContain('New railing')
    ui().setTool('measure')
    expect(strip()).toBeNull()
  })

  it('with the hand empty there is no card, neither while it is open nor once it is closed (SPEC v57 rule 5)', () => {
    ui().setTool('stair')
    ui().setTool('select')
    expect(strip()).not.toBeNull()
    expect(markup(<OptionsCard />)).toBe('')
    closeStrip()
    expect(markup(<OptionsCard />)).toBe('')
  })

  it('stays for what was just placed, and goes for anything else selected', () => {
    ui().setTool('stair')
    placeStair('n')
    expect(strip()).toEqual({ mode: 'new', kind: 'stair' })
    ui().setSelection(stair)
    expect(strip()).toBeNull()
  })

  it('the small picture opens it for the thing, over "New stair" too, and pressed again closes it', () => {
    ui().setTool('stair')
    placeStair('n')
    toggleChange('stair')
    expect(strip()).toEqual({ mode: 'change', kind: 'stair' })
    expect(shown()).toContain('Change this stair')
    toggleChange('stair')
    expect(strip()).toBeNull()
  })

  it('stays while the thing is turned or moved, and goes with its selection', () => {
    ui().setSelection(stair)
    toggleChange('stair')
    ui().setSelected([{ ...stair }])
    expect(strip()).not.toBeNull()
    ui().setSelection(railing)
    expect(strip()).toBeNull()
  })
})

describe('Esc, one thing at a time', () => {
  it('list, strip, selection', () => {
    ui().setSelection(stair)
    toggleChange('stair')
    setMenu('handrail')
    expect([pressEscape(false), strip() !== null]).toEqual([true, true])
    expect([pressEscape(false), strip()]).toEqual([true, null])
    expect(pressEscape(false)).toBe(false)
  })

  it('with a tool in the hand it empties the hand first, and leaves what is begun to the tool', () => {
    ui().setTool('railing')
    addPoint({ x: 0, z: 0 })
    expect([pressEscape(false), ui().tool]).toEqual([false, 'railing'])
    clearPoints()
    expect([pressEscape(false), ui().tool, strip() !== null]).toEqual([true, 'select', true])
    expect([pressEscape(false), strip()]).toEqual([true, null])
  })

  it('is not the strip’s while the scene is pressed', () => {
    ui().setTool('stair')
    expect([pressEscape(true), ui().tool]).toEqual([false, 'stair'])
  })
})

describe('the pictures', () => {
  it('of a tool: how to place in a sentence, the one used last framed, and the keys a finger has not', () => {
    ui().setTool('stair')
    expect(names(shown())).toEqual(['Turn', 'Close', ...STAIR_PICTURES.map(({ name }) => name), '', ''])
    expect(framed(shown())).toBe('classic')
    expect(shown()).toContain('Press where it starts')
    ui().setTool('railing')
    expect(names(shown())).not.toContain('Done')
    addPoint({ x: 0, z: 0 })
    expect(names(shown()).slice(0, 6)).toEqual(['One edge', 'All round', 'By corners', 'Done', 'Back', 'Cancel'])
  })

  it('of the Railing tool end with Screen, after the fences (SPEC v36 rule 14)', () => {
    ui().setTool('railing')
    expect([...shown().matchAll(/data-look="([^"]+)"/g)].map(([, look]) => look)).toEqual(RAILING_LOOKS)
    expect(names(shown()).slice(-7, -2)).toEqual(['Picket', 'Slatted', 'Panel', 'Wire', 'Screen'])
  })

  it('under "New": in the hand from then on, and what was just placed stays as it is', () => {
    ui().setTool('stair')
    placeStair('n')
    const placed = house().doc
    pickNew('stair', 'plaster')
    expect(ui().tool).toBe('stair')
    expect(framed(shown())).toBe('plaster')
    expect(house().doc).toBe(placed)
    pickNew('railing', 'plain-screen')
    expect(useRailingSettings.getState()).toEqual({ look: 'plain-screen', height: 2.4 })
    expect(ui().tool).toBe('railing')
  })

  it('a new spiral keeps the landings for the next picture', () => {
    const bends = [{ steps: 6, turn: 'right' as const }]
    useStairSettings.setState({ style: 'glass', width: 1, bends }, true)
    pickNew('stair', 'spiral')
    expect(useStairSettings.getState()).toMatchObject({ kind: 'spiral', turn: 'right', bends })
    pickNew('stair', 'steelWood')
    expect(useStairSettings.getState()).toEqual({ style: 'steelWood', width: 1, bends })
  })

  it('under "Change": one step to undo each, none for the framed one, the strip still open', () => {
    ui().setSelection(stair)
    toggleChange('stair')
    const before = house().doc.stairs.s
    for (const look of ['glass', 'glass', 'classic'] as const) pickChange(barThing()!, look)
    expect(house().past.map(({ label }) => label)).toEqual(['Style', 'Style'])
    expect(strip()).not.toBeNull()
    expect(framed(shown())).toBe('classic')
    house().undo()
    house().undo()
    expect(house().doc.stairs.s).toEqual(before)
  })
})

describe('the spiral (rule 41)', () => {
  const plaster = { kind: 'plaster' as const, color: 'chalk' as const }

  it('is one step, and any other picture brings the flights and landings back', () => {
    const bends = [{ steps: 6, turn: 'right' as const }]
    open(barHouse({ stair: { style: 'glass', bends, at: { x: 0, z: 0 } } }), stair)
    const before = house().doc.stairs.s
    pickChange(barThing()!, 'spiral')
    expect(house().doc.stairs.s).toMatchObject({ kind: 'spiral', bends })
    expect(house().past).toHaveLength(1)
    pickChange(barThing()!, 'glass')
    expect(house().doc.stairs.s).toMatchObject({ at: before.at, dir: before.dir, bends, style: 'glass' })
    expect(house().doc.stairs.s).not.toHaveProperty('kind')
    expect(house().past).toHaveLength(2)
  })

  it('brings back an L from before v55 with its landing', () => {
    open(barHouse({ stair: { kind: 'l', turn: 'right', split: 5, at: { x: 0, z: 0 } } }), stair)
    pickChange(barThing()!, 'spiral')
    pickChange(barThing()!, 'plain')
    expect(house().doc.stairs.s.bends).toEqual([{ steps: 5, turn: 'right' }])
  })

  it('is grey with the reason where it cannot stand, and then changes nothing', () => {
    open(barHouse({ stair: { style: 'classic' } }), stair)
    // A wall just beside the foot of the flight: a spiral, whose post stands there, would go through it.
    house().commit('Wall', (draft) => {
      draft.walls.w = { id: 'w', levelId: draft.levels[0].id, a: { x: -5.5, z: -3.35 }, b: { x: 2.5, z: -3.35 }, bulge: 0, finish: { left: plaster, right: plaster } }
    })
    toggleChange('stair')
    const html = shown()
    expect(html).toContain(`As a spiral: ${STAIR_THROUGH_WALL}`)
    expect(html).toMatch(/data-look="spiral"[^>]*aria-disabled="true"/)
    expect(html.match(/aria-disabled="true"/g)).toHaveLength(1)
    const { doc } = house()
    pickChange(barThing()!, 'spiral')
    expect(house().doc).toBe(doc)
    expect(ui().toasts.at(-1)?.message).toBe(STAIR_THROUGH_WALL)
    // A change of style alone asks for no room.
    pickChange(barThing()!, 'plaster')
    expect(house().doc.stairs.s.style).toBe('plaster')
  })
})

describe('landings a storey is too low for', () => {
  const bends = [{ steps: 8, turn: 'right' as const }, { steps: 6, turn: 'right' as const }]
  const height = (metres: number) => house().commit('Height', (draft) => void (draft.levels[0].height = metres))

  it('are kept as they were through the spiral, for when it is higher again', () => {
    const doc = barHouse({ stair: { bends, at: { x: 0, z: 0 } } })
    doc.voids = {}
    doc.railings = {}
    open(doc, stair)
    height(2.4)
    pickChange(barThing()!, 'spiral')
    expect(house().doc.stairs.s).toMatchObject({ kind: 'spiral', turn: 'right', bends })
    height(3)
    pickChange(barThing()!, 'plain')
    expect(house().doc.stairs.s.bends).toEqual(bends)
  })

  it('and in the hand', () => {
    height(2.4)
    useStairSettings.setState({ style: 'glass', width: 1, bends }, true)
    pickNew('stair', 'spiral')
    pickNew('stair', 'glass')
    expect(useStairSettings.getState().bends).toEqual(bends)
  })
})

describe('a colour picked by hand (rule 15)', () => {
  const red = { kind: 'painted' as const, color: '#ff0000' as const }

  it('is there again after Plain and after a spiral', () => {
    open(barHouse({ stair: { at: { x: 0, z: 0 } } }), stair)
    pickChange(barThing()!, 'classic')
    setPartColor(stairFramePart('s'), red.color)
    for (const look of ['plain', 'classic', 'spiral', 'glass'] as const) pickChange(barThing()!, look)
    expect(house().doc.stairs.s.frame).toEqual(red)
    pickChange(barThing()!, 'plain')
    expect(coloursOf(house().doc, barThing()!, {})).toHaveLength(1)
  })

  it('so is a handrail’s, of a railing through every Plain kind and of an opening', () => {
    open(barHouse(), railing)
    pickChange(barThing()!, 'classic')
    setPartColor(railingToolRailPart('r'), red.color)
    for (const look of ['plain-bars', 'plain-screen', 'plain-picket', 'glass'] as const) pickChange(barThing()!, look)
    expect(house().doc.railings.r.rail?.color).toBe(red.color)
    open(barHouse(), { kind: 'void', id: 'v' })
    pickChange(barThing()!, 'classic')
    setPartColor(railingRailPart('v'), red.color)
    for (const look of ['none', 'plain', 'plaster'] as const) pickChange(barThing()!, look)
    expect(house().doc.voids.v.railingRail?.color).toBe(red.color)
  })
})

describe('a screen that comes to follow another part while its pictures are open', () => {
  it('has them grey, says why, and no pick changes it', () => {
    open(followedHouse(), FOLLOWING[0])
    useBar.setState({ strip: { mode: 'change', kind: 'railing' } })
    const html = shown()
    expect(html).toContain(STAYS_SCREEN)
    expect(html.match(/aria-disabled="true"/g)).toHaveLength(RAILING_LOOKS.length)
    const { doc } = house()
    pickChange(barThing()!, 'glass')
    expect(house().doc).toBe(doc)
    expect(useBar.getState().said.words).not.toContain('Glass')
  })
})

describe('an opening’s pictures (moved from voids.test: the card’s railing switch)', () => {
  it('None and a picture take its railing off and put it on, one step each, none when nothing changes', () => {
    open(barHouse(), { kind: 'void', id: 'v' })
    useBar.setState({ strip: { mode: 'change', kind: 'void' } })
    expect(framed(shown())).toBe('plain')
    pickChange(barThing()!, 'none')
    pickChange(barThing()!, 'none')
    expect([house().doc.voids.v.railing, house().past.length]).toEqual([false, 1])
    pickChange(barThing()!, 'plain')
    expect(house().doc.voids.v).toMatchObject({ railing: true, railingFinish: DEFAULT_FINISH.steel() })
    pickChange(barThing()!, 'classic')
    expect([house().doc.voids.v.railingStyle, house().past.length]).toEqual(['classic', 3])
  })

  it('are there only for a selected opening', () => {
    open(barHouse(), { kind: 'void', id: 'v' })
    toggleChange('void')
    ui().setSelection(null)
    expect(strip()).toBeNull()
    expect(shown()).toBe('')
  })
})

it('Close closes it', () => {
  ui().setTool('stair')
  closeStrip()
  expect(shown()).toBe('')
})
