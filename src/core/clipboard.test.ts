import { beforeEach, describe, expect, it } from 'vitest'
import { copyText, duplicate, levelMap, parseClip, pasteText, rememberCopy, selectAll } from './clipboard'
import { useHeldGlass } from '../features/openings/heldGlass'
import { placeOpeningAt } from '../features/openings/placeOpening'
import { emptyDoc } from './doc'
import { extractGroup } from './group'
import { cancelPlacing, usePlacing } from './groupActions'
import { useHouse } from './store'
import type { HouseDoc, Opening, Selection, Wall } from './types'
import { useUI } from './ui'

const plaster = { kind: 'plaster', color: 'chalk' } as const
const wall = (id: string, levelId: string, z: number, more: Partial<Wall> = {}): Wall => ({
  id,
  levelId,
  a: { x: 0, z },
  b: { x: 4, z },
  bulge: 0,
  finish: { left: plaster, right: plaster },
  ...more,
})
const door: Opening = {
  id: 'd',
  wallId: 'low',
  offset: 2,
  flip: true,
  width: 0.9,
  height: 2.1,
  sill: 0,
  fill: 'door',
  style: 'classic',
  panes: { across: 1, down: 1 },
  frame: { kind: 'wood', color: 'ink' },
  leaf: { kind: 'painted', color: 'teal' },
}

function house(): HouseDoc {
  const doc = emptyDoc()
  doc.levels.push({ id: 'l1', height: 3 }, { id: 'l2', height: 3 })
  // `low` reaches level 2, which nothing in the group stands on.
  doc.walls.low = wall('low', 'ground', 0, { heightTo: 'l2' })
  doc.walls.up = wall('up', 'l1', 3)
  doc.openings.d = door
  doc.rooms.r = { id: 'r', levelId: 'ground', at: { x: 1, z: 1 }, floor: { kind: 'oak', color: 'sand' }, ceiling: plaster }
  return doc
}

const group: Selection[] = [
  { kind: 'wall', id: 'low' },
  { kind: 'wall', id: 'up' },
]
const messages = () => useUI.getState().toasts.map((t) => t.message)
const placing = () => usePlacing.getState().placing

beforeEach(() => {
  useHouse.getState().load(house())
  cancelPlacing()
  useUI.setState({ tool: 'select', activeLevelId: 'ground', selection: null, selected: [], toasts: [] })
})

describe('the clipboard text', () => {
  it('comes back as the group that was copied', () => {
    const copy = copyText(house(), group)!
    expect(JSON.parse(copy.text)).toMatchObject({ houseBuilderClip: 1, docVersion: 14 })
    expect(parseClip(copy.text)).toEqual({ clip: extractGroup(house(), group).clip })
  })

  it.each([
    ['plain text', 'hello'],
    ['other JSON', '{"a":1}'],
    ['a save file', JSON.stringify(emptyDoc())],
    ['no objects', '{"houseBuilderClip":1,"clip":{}}'],
  ])('refuses %s', (_name, text) => {
    expect(parseClip(text)).toBeNull()
    pasteText(text)
    expect(messages()).toEqual(['Nothing to paste'])
    expect(placing()).toBeNull()
  })

  it('refuses a group a save would not hold', () => {
    const data = JSON.parse(copyText(house(), group)!.text)
    data.clip.walls[0].a.x = 'far'
    expect(parseClip(JSON.stringify(data))).toBeNull()
  })

  it('keeps a wall whose id is "__proto__" a plain wall with a height', () => {
    const data = JSON.parse(copyText(house(), [{ kind: 'wall', id: 'low' }])!.text)
    data.clip.walls[0].id = '__proto__'
    for (const opening of data.clip.openings) opening.wallId = '__proto__'
    const top: number = data.clip.wallTops.low
    data.clip.wallTops = JSON.parse(`{"__proto__": ${top}}`)
    const parsed = parseClip(JSON.stringify(data))
    expect(parsed && 'clip' in parsed && Object.entries(parsed.clip.wallTops)).toEqual([['__proto__', top]])
  })

  it.each([
    ['a negative width', { width: -3 }],
    ['a sill below the floor', { fill: 'window', sill: -50 }],
    ['an absurd height', { fill: 'window', height: 1e308 }],
  ])('refuses a door or window with %s', (_name, change) => {
    const data = JSON.parse(copyText(house(), [{ kind: 'opening', id: 'd' }])!.text)
    Object.assign(data.opening, change)
    expect(parseClip(JSON.stringify(data))).toBeNull()
  })

  it('carries a lone door to the opening tool', () => {
    const { text } = copyText(house(), [{ kind: 'opening', id: 'd' }])!
    expect(JSON.parse(text).opening).toMatchObject({ width: 0.9, flip: true, leaf: { color: 'teal' } })
    useUI.setState({ openingPreset: 'glassWall', openingFlip: false })
    pasteText(text)
    const ui = useUI.getState()
    expect([ui.tool, ui.openingPreset, ui.openingFlip]).toEqual(['opening', 'door', true])
    expect(ui.openingSpec).toMatchObject({ width: 0.9, height: 2.1, fill: 'door' })
    expect(placing()).toBeNull()
  })

  it('carries the depth of a lone window in the wall to the tool, and a new preset drops it (v12)', () => {
    const doc = house()
    doc.openings.d.depth = 'left'
    pasteText(copyText(doc, [{ kind: 'opening', id: 'd' }])!.text)
    expect(useUI.getState().openingDepth).toBe('left')
    useUI.getState().setOpeningPreset('windowSmall')
    expect(useUI.getState().openingDepth).toBeUndefined()
  })
})

describe('levels', () => {
  it("puts the clip's lowest level on the active one and stacks the rest", () => {
    const { clip } = extractGroup(house(), group)
    expect(levelMap(house(), 'l1', clip)).toEqual({ levels: { ground: 'l1', l1: 'l2' } })
    expect(levelMap(house(), 'l2', clip)).toEqual({ missing: 1 })
  })

  it('refuses to start placing without the levels above', () => {
    const { text } = copyText(house(), group)!
    useUI.setState({ activeLevelId: 'l2' })
    pasteText(text)
    expect(messages()).toEqual(['This house needs 1 more level above the active one to paste this'])
    expect(placing()).toBeNull()
  })

  it('keeps a tall wall that moves up at its height when its target level is not in the group', () => {
    const { text } = copyText(house(), group)!
    useUI.setState({ activeLevelId: 'l1' })
    pasteText(text)
    const moved = placing()!.clip.walls.find((w) => w.id === 'low')!
    expect(moved.heightTo).toBeUndefined()
    expect(moved.height).toBe(extractGroup(house(), group).clip.wallTops.low)
  })
})

describe('left out openings', () => {
  const withOther: Selection[] = [
    { kind: 'wall', id: 'up' },
    { kind: 'opening', id: 'd' },
  ]
  const message = "1 door or window left out: its wall wasn't selected"

  it('are named when duplicating', () => {
    useUI.setState({ selected: withOther })
    duplicate()
    expect(placing()?.verb).toBe('Duplicate')
    expect(messages()).toEqual([message])
  })

  it('are named when pasting what was just copied', () => {
    const copy = copyText(house(), withOther)!
    rememberCopy(copy)
    pasteText(copy.text)
    expect(messages()).toEqual([message])
  })
})

describe('placing', () => {
  it('takes the place of the tool in the hand', () => {
    const { text } = copyText(house(), group)!
    useUI.getState().setTool('stair')
    pasteText(text)
    expect(useUI.getState().tool).toBe('select')
    expect(placing()).not.toBeNull()
  })

  it('is cancelled by a tool or level switch', () => {
    useUI.setState({ selected: group })
    duplicate()
    useUI.getState().setTool('wall')
    expect(placing()).toBeNull()
    useUI.setState({ tool: 'select', selected: group })
    duplicate()
    useUI.getState().setActiveLevel('l1')
    expect(placing()).toBeNull()
  })
})

describe('select all', () => {
  it('takes every level and the finished rooms, but not openings', () => {
    selectAll()
    expect(useUI.getState().selected).toEqual([...group, { kind: 'room', id: 'r', levelId: 'ground', at: { x: 1, z: 1 } }])
  })
})

describe("a lone window's glazing (v25)", () => {
  // The door of the house, made a glass window on the lower wall, with the glazing given.
  const windowWith = (glazing?: Opening['glazing']): HouseDoc => {
    const doc = house()
    doc.openings.d = { ...door, fill: 'glass', sill: 0, width: 1, height: 1.5, ...(glazing && { glazing }) }
    return doc
  }
  // Copy the opening, paste it, and place it on the upper wall: the placed opening is returned.
  const pastedOn = (doc: HouseDoc) => {
    useHouse.getState().load(doc)
    pasteText(copyText(doc, [{ kind: 'opening', id: 'd' }])!.text)
    placeOpeningAt('up', 1)
    return Object.values(useHouse.getState().doc.openings).find((o) => o.wallId === 'up')
  }

  it('is carried from the copy to the placed window', () => {
    const { text } = copyText(windowWith('fixed'), [{ kind: 'opening', id: 'd' }])!
    expect(JSON.parse(text).opening.glazing).toBe('fixed')
    expect(pastedOn(windowWith('fixed'))?.glazing).toBe('fixed')
  })

  it('is not written when the copied window has none, and the placed one has none', () => {
    const { text } = copyText(windowWith(), [{ kind: 'opening', id: 'd' }])!
    expect(JSON.parse(text).opening).not.toHaveProperty('glazing')
    expect(pastedOn(windowWith())).not.toHaveProperty('glazing')
  })

  it('is not held for a door', () => {
    useHouse.getState().load(house())
    pasteText(copyText({ ...house(), openings: { d: { ...door, glazing: 'fixed' } } }, [{ kind: 'opening', id: 'd' }])!.text)
    expect(useHeldGlass.getState().glazing).toBeNull()
    expect(pastedOn({ ...house(), openings: { d: { ...door, glazing: 'fixed' } } })).not.toHaveProperty('glazing')
  })

  it('goes when the tool is left', () => {
    pasteText(copyText(windowWith('fixed'), [{ kind: 'opening', id: 'd' }])!.text)
    expect(useHeldGlass.getState().glazing).toBe('fixed')
    useUI.setState({ tool: 'select' })
    expect(useHeldGlass.getState().glazing).toBeNull()
  })

  it('goes with a new copy', () => {
    pasteText(copyText(windowWith('fixed'), [{ kind: 'opening', id: 'd' }])!.text)
    copyText(house(), [{ kind: 'opening', id: 'd' }])
    expect(useHeldGlass.getState().glazing).toBeNull()
  })
})
