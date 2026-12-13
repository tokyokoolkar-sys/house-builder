// v21 rule U2b: an opening's or a railing's glass survives the edits that keep the object (SPEC v21 21d).
import { beforeEach, describe, expect, it } from 'vitest'
import { OPENING_PRESETS } from '../../core/constants'
import { copyText, duplicate, parseClip, pasteText } from '../../core/clipboard'
import { emptyDoc } from '../../core/doc'
import { extractGroup, insertClip } from '../../core/group'
import { cancelPlacing, usePlacing } from '../../core/groupActions'
import { useHouse } from '../../core/store'
import type { Glass, HouseDoc } from '../../core/types'
import { useUI } from '../../core/ui'
import { editOpening, placedOf, resizeOpening } from '../openings/edit'
import { placeOpeningAt } from '../openings/placeOpening'
import { useHeldGlass } from '../openings/heldGlass'
import { expandRepeats } from '../repeat/expand'
import { editRailing } from '../railings/railingEdit'
import { railingOf } from '../railings/railingPlace'

const glass: Glass = { pattern: 'blocks', size: 0.19, tint: 'green', roughness: 0.2 }
const opening = () => useHouse.getState().doc.openings.x
const railing = () => useHouse.getState().doc.railings.r

function house(): HouseDoc {
  const doc = emptyDoc()
  doc.walls.w = {
    id: 'w',
    levelId: 'ground',
    a: { x: 0, z: 0 },
    b: { x: 6, z: 0 },
    bulge: 0,
    finish: { left: { kind: 'plaster', color: 'chalk' }, right: { kind: 'plaster', color: 'chalk' } },
  }
  doc.openings.x = {
    id: 'x',
    wallId: 'w',
    offset: 3,
    flip: false,
    frame: { kind: 'painted', color: '#f6f1e7' },
    leaf: { kind: 'wood', color: '#b98a5e' },
    ...structuredClone(OPENING_PRESETS.windowSmall),
    glass,
  }
  doc.railings.r = { ...railingOf('r', 'ground', [{ x: 0, z: 0 }, { x: 2, z: 0 }], 'glass', 0), glass }
  return doc
}

beforeEach(() => {
  cancelPlacing()
  useHeldGlass.setState({ glass: null })
  useHouse.getState().load(house())
  useUI.setState({ tool: 'select', activeLevelId: 'ground', selection: null, selected: [], toasts: [] })
})

describe('an opening keeps its glass', () => {
  it('through a preset change', () => {
    editOpening('x', structuredClone(OPENING_PRESETS.windowTall))
    expect(opening()).toMatchObject({ height: 1.6, glass })
  })

  it('through a fill change away from glass and back', () => {
    editOpening('x', { ...placedOf(opening()).spec, fill: 'none' })
    editOpening('x', { ...placedOf(opening()).spec, fill: 'glass' })
    expect(opening().glass).toEqual(glass)
  })

  it('through a resize', () => {
    const { spec, offset } = placedOf(opening())
    resizeOpening('x', { spec: { ...spec, width: 1.2 }, offset })
    expect(opening()).toMatchObject({ width: 1.2, glass })
  })

  it('through copy and paste: the pasted window is placed with it', () => {
    const copy = copyText(useHouse.getState().doc, [{ kind: 'opening', id: 'x' }])!
    expect(parseClip(copy.text)).toEqual({ opening: expect.objectContaining({ glass }) })
    pasteText(copy.text)
    placeOpeningAt('w', 5)
    const placed = Object.values(useHouse.getState().doc.openings).find((o) => o.id !== 'x')!
    expect(placed.glass).toEqual(glass)
  })

  it('through duplicate', () => {
    useUI.setState({ selection: { kind: 'opening', id: 'x' }, selected: [{ kind: 'opening', id: 'x' }] })
    duplicate()
    expect(useHeldGlass.getState().glass).toEqual(glass)
  })

  it('through mirror', () => {
    const doc = useHouse.getState().doc
    const { clip } = extractGroup(doc, [{ kind: 'wall', id: 'w' }])
    const result = insertClip(doc, clip, { centre: { x: 3, z: 0 }, mirror: 'z' }, { replace: true })
    if ('error' in result) throw new Error(result.error)
    const openings = Object.values(result.doc.openings)
    expect(openings).toHaveLength(1)
    expect(openings[0].glass).toEqual(glass)
  })

  it('through repeat', () => {
    const doc = house()
    doc.repeats.r = { id: 'r', members: [{ kind: 'wall', id: 'w' }], along: { x: 0, y: 0, z: 2 }, count: 3 }
    const copies = Object.values(expandRepeats(doc).openings).filter((o) => o.id !== 'x')
    expect(copies.length).toBeGreaterThan(0)
    for (const copy of copies) expect(copy.glass).toEqual(glass)
  })
})

describe('a railing keeps its glass', () => {
  it('through a kind change away and back', () => {
    editRailing('r', { kind: 'bars' })
    editRailing('r', { kind: 'glass' })
    expect(railing().glass).toEqual(glass)
  })

  it('through copy and paste', () => {
    const copy = copyText(useHouse.getState().doc, [{ kind: 'railing', id: 'r' }])!
    pasteText(copy.text)
    const pasted = usePlacing.getState().placing!.clip.railings!
    expect(pasted).toHaveLength(1)
    expect(pasted[0].glass).toEqual(glass)
  })

  it('through duplicate', () => {
    useUI.setState({ selection: { kind: 'railing', id: 'r' }, selected: [{ kind: 'railing', id: 'r' }] })
    duplicate()
    expect(usePlacing.getState().placing!.clip.railings![0].glass).toEqual(glass)
  })

  it('through mirror', () => {
    const doc = useHouse.getState().doc
    const { clip } = extractGroup(doc, [{ kind: 'railing', id: 'r' }])
    const result = insertClip(doc, clip, { centre: { x: 0, z: 0 }, mirror: 'x' }, { replace: true })
    if ('error' in result) throw new Error(result.error)
    expect(Object.values(result.doc.railings)[0].glass).toEqual(glass)
  })
})
