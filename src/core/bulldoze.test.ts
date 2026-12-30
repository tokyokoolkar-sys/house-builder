import { renderToStaticMarkup } from 'react-dom/server'
import { createElement } from 'react'
import { beforeEach, describe, expect, it } from 'vitest'
import { ProjectsPanel } from '../hud/ProjectsPanel'
import { isLotEmpty } from './bulldoze'
import { OPENING_PRESETS, WALL_HEIGHT } from './constants'
import { emptyDoc } from './doc'
import { useHouse } from './store'
import type { HouseDoc } from './types'
import { useUI } from './ui'

/** Two levels with a wall, a window in it, and a custom colour. */
function built(): HouseDoc {
  const doc = emptyDoc()
  doc.levels.push({ id: 'l1', height: 2.6 })
  doc.walls.w = {
    id: 'w',
    levelId: 'l1',
    a: { x: 0, z: 0 },
    b: { x: 4, z: 0 },
    bulge: 0,
    finish: { left: { kind: 'plaster', color: 'chalk' }, right: { kind: 'plaster', color: 'chalk' } },
  }
  doc.openings.o = {
    id: 'o',
    wallId: 'w',
    offset: 2,
    flip: false,
    frame: { kind: 'painted', color: '#f6f1e7' },
    leaf: { kind: 'wood', color: '#b98a5e' },
    ...structuredClone(OPENING_PRESETS.windowSmall),
  }
  doc.rooms.r = {
    id: 'r',
    levelId: 'l1',
    at: { x: 1, z: 1 },
    floor: { kind: 'oak', color: '#c9a37a' },
    ceiling: { kind: 'plaster', color: 'chalk' },
  }
  doc.customColors = ['#123456']
  return doc
}

const house = () => useHouse.getState()
const clearLot = () => house().clearLot()
const panel = () => renderToStaticMarkup(createElement(ProjectsPanel, { onClose: () => {} }))
const button = () => panel().match(/<button[^>]*>Clear the lot</)?.[0]

beforeEach(() => {
  house().load(emptyDoc())
  useUI.setState({ activeLevelId: 'ground', selection: null })
})

describe('isLotEmpty', () => {
  it('is true for a fresh doc and false once anything stands, a taller ground or a second level', () => {
    expect(isLotEmpty(emptyDoc())).toBe(true)
    expect(isLotEmpty(built())).toBe(false)
    const taller = emptyDoc()
    taller.levels[0].height = 3.4
    expect(isLotEmpty(taller)).toBe(false)
    const levels = emptyDoc()
    levels.levels.push({ id: 'l1', height: WALL_HEIGHT })
    expect(isLotEmpty(levels)).toBe(false)
  })

  it('ignores the custom colours', () => {
    const doc = emptyDoc()
    doc.customColors = ['#123456']
    expect(isLotEmpty(doc)).toBe(true)
  })
})

describe('clearLot', () => {
  it('leaves an empty ground at 3 m in one commit, keeping the custom colours', () => {
    house().load(built())
    useUI.setState({ activeLevelId: 'l1', selection: { kind: 'wall', id: 'w' } })
    expect(clearLot()).toBe(true)
    const doc = house().doc
    expect(doc).toEqual({ ...emptyDoc(), customColors: ['#123456'] })
    expect(house().past.map((entry) => entry.label)).toEqual(['Clear the lot'])
    expect(useUI.getState().activeLevelId).toBe('ground')
    expect(useUI.getState().selection).toBeNull()
  })

  it('does nothing on an empty lot: no empty undo step', () => {
    expect(clearLot()).toBe(false)
    expect(house().past).toEqual([])
  })

  it('undo brings everything back, redo clears it again', () => {
    const before = built()
    house().load(before)
    clearLot()
    house().undo()
    expect(house().doc).toEqual(before)
    house().redo()
    expect(isLotEmpty(house().doc)).toBe(true)
    expect(house().doc.customColors).toEqual(['#123456'])
  })
})

describe('the Clear the lot button', () => {
  // Server rendering reads the store's initial (empty) doc, so only the disabled state is visible here;
  // the enabled state follows isLotEmpty (above) and is checked in the browser.
  it('is in Projects, named, and disabled on an empty lot, which it says', () => {
    expect(button()).toMatch(/disabled/)
    // Under the button: a tooltip does not open on a grey one (v57).
    expect(panel()).toContain('<p class="top-why">The lot is empty</p>')
  })
})
