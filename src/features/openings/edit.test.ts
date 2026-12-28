import { beforeEach, describe, expect, it } from 'vitest'
import { DOOR_MAX_HEIGHT, OPENING_PRESETS } from '../../core/constants'
import { emptyDoc } from '../../core/doc'
import { DEFAULT_FINISH } from '../../core/finishes'
import { parseDoc } from '../../core/save'
import { useHouse } from '../../core/store'
import type { OpeningSpec } from '../../core/types'
import { useUI } from '../../core/ui'
import { editOpening, editPlacingSpec, placedOf, resizeOpening } from './edit'
import { placeOpeningAt } from './placeOpening'
import { patchSpec } from './spec'

const spec = (id = 'x') => placedOf(useHouse.getState().doc.openings[id]).spec
const labels = () => useHouse.getState().past.map((entry) => entry.label)
const toasts = () => useUI.getState().toasts.map((toast) => toast.message)

// A 6 m wall with a small window at 1.5 (spanning [1.1, 1.9]) and a door at 4 (spanning [3.55, 4.45]).
beforeEach(() => {
  const doc = emptyDoc()
  doc.walls.w = {
    id: 'w',
    levelId: 'ground',
    a: { x: 0, z: 0 },
    b: { x: 6, z: 0 },
    bulge: 0,
    finish: {
      left: { kind: 'plaster', color: 'chalk' },
      right: { kind: 'plaster', color: 'chalk' },
    },
  }
  doc.openings.x = {
    id: 'x',
    wallId: 'w',
    offset: 1.5,
    flip: false,
    frame: { kind: 'painted', color: '#f6f1e7' },
    leaf: { kind: 'wood', color: '#b98a5e' },
    ...structuredClone(OPENING_PRESETS.windowSmall),
  }
  doc.openings.d = {
    id: 'd',
    wallId: 'w',
    offset: 4,
    flip: true,
    frame: { kind: 'painted', color: '#f6f1e7' },
    leaf: { kind: 'wood', color: '#b98a5e' },
    ...structuredClone(OPENING_PRESETS.door),
  }
  useHouse.getState().load(doc)
  useUI.getState().setOpeningPreset('door')
  useUI.setState({ toasts: [] })
})

describe('editing the selected opening', () => {
  it('makes one commit per change and keeps the centre and flip', () => {
    editOpening('d', { ...spec('d'), height: 2.4 })
    expect(useHouse.getState().doc.openings.d).toMatchObject({
      height: 2.4,
      offset: 4,
      flip: true,
      frame: { kind: 'painted', color: '#f6f1e7' },
      leaf: { kind: 'wood', color: '#b98a5e' },
    })
    expect(labels()).toEqual(['Edit door'])
  })

  it('commits nothing when nothing changes', () => {
    editOpening('x', patchSpec(spec(), { fill: 'glass' }))
    expect(labels()).toEqual([])
    expect(toasts()).toEqual([])
  })

  it('refuses a change that breaks a size rule, and says why', () => {
    editOpening('d', { ...spec('d'), height: DOOR_MAX_HEIGHT + 0.1 })
    expect(spec('d').height).toBe(2.1)
    expect(labels()).toEqual([])
    expect(toasts()).toEqual([`Doors are 1.9 to ${DOOR_MAX_HEIGHT} m tall`])
  })

  it('lets an opening already past its limit come down step by step, but never rise', () => {
    // The wall is lowered under the window: the limit drops to 2.7, under the window's 2.8 top.
    const doc = structuredClone(useHouse.getState().doc)
    doc.levels[0].height = 2.7
    doc.openings.x = { ...doc.openings.x, sill: 0.4, height: 2.4 }
    useHouse.getState().load(doc)
    editOpening('x', { ...spec(), height: 2.35 })
    expect(spec().height).toBe(2.35)
    editOpening('x', { ...spec(), width: 0.7 })
    expect(spec().width).toBe(0.7)
    editOpening('x', { ...spec(), height: 2.45 })
    expect(spec().height).toBe(2.35)
    expect(toasts()).toEqual(['Too tall: the top may reach 2.7 m here'])
    expect(labels()).toEqual(['Edit window', 'Edit window'])
    // From a side handle: wider by 0.2 m to the right, the centre moving 0.1 m. Moving it is not.
    resizeOpening('x', { spec: { ...spec(), width: 0.9 }, offset: 1.6 })
    expect(useHouse.getState().doc.openings.x).toMatchObject({
      width: 0.9,
      offset: 1.6,
    })
    resizeOpening('x', { spec: spec(), offset: 1.8 })
    expect(useHouse.getState().doc.openings.x.offset).toBe(1.6)
  })

  it('swaps the default frame with the style, in the same commit, and keeps a frame the user chose', () => {
    const frame = () => useHouse.getState().doc.openings.x.frame
    editOpening('x', { ...spec(), style: 'modern' })
    expect(frame()).toEqual(DEFAULT_FINISH.frame('modern'))
    expect(labels()).toEqual(['Edit window'])
    editOpening('x', { ...spec(), style: 'classic' })
    expect(frame()).toEqual(DEFAULT_FINISH.frame('classic'))
    // A chosen frame stays through a style change.
    useHouse.getState().commit('Frame colour', (draft) => void (draft.openings.x.frame = { kind: 'wood', color: 'olive' }))
    editOpening('x', { ...spec(), style: 'modern' })
    expect(frame()).toEqual({ kind: 'wood', color: 'olive' })
    expect(spec().style).toBe('modern')
    // Undo takes the style and the frame back together.
    editOpening('x', { ...spec(), style: 'classic' })
    useHouse.getState().undo()
    expect(spec().style).toBe('modern')
  })

  it('leaves the frame alone when only the panes change', () => {
    editOpening('x', { ...spec(), style: 'modern' })
    useHouse.getState().commit('Frame colour', (draft) => void (draft.openings.x.frame = { kind: 'wood', color: 'olive' }))
    editOpening('x', { ...spec(), panes: { across: 3, down: 1 } })
    expect(useHouse.getState().doc.openings.x.frame).toEqual({ kind: 'wood', color: 'olive' })
  })

  it('refuses a change that would run into a neighbour or the wall end', () => {
    editOpening('x', { ...spec(), width: 3.4 })
    editOpening('x', { ...spec(), width: 3 })
    expect(labels()).toEqual([])
    // 3.4 wide starts before the wall does; 3 wide fits the wall's margin and still stops short of the door.
    expect(toasts()[0]).toBe('Too close to the wall end')
  })

  it('turns a window into a modern 4 x 2 one, then a hole, and undo and redo restore each', () => {
    editOpening('x', { ...spec(), style: 'modern' })
    editOpening('x', { ...spec(), panes: { across: 4, down: 2 } })
    editOpening('x', patchSpec(spec(), { fill: 'none' }))
    expect(labels()).toEqual(['Edit window', 'Edit window', 'Edit hole'])
    useHouse.getState().undo()
    expect(spec()).toMatchObject({
      fill: 'glass',
      style: 'modern',
      panes: { across: 4, down: 2 },
    })
    useHouse.getState().redo()
    expect(spec().fill).toBe('none')
  })

  it('survives a reload', () => {
    editOpening('x', {
      ...spec(),
      style: 'modern',
      panes: { across: 4, down: 2 },
    })
    resizeOpening('x', {
      spec: { ...spec(), width: 1.35, height: 1.5, sill: 0.4 },
      offset: 1.775,
    })
    const reloaded = parseDoc(JSON.stringify(useHouse.getState().doc))
    expect(reloaded).toEqual(useHouse.getState().doc)
  })
})

describe('the opening tool card', () => {
  it('keeps a change that is a legal size, and the next click places it', () => {
    editPlacingSpec(patchSpec(useUI.getState().openingSpec, { fill: 'none' }))
    editPlacingSpec({ ...useUI.getState().openingSpec, height: 2.9 })
    placeOpeningAt('w', 2.75)
    const placed = Object.values(useHouse.getState().doc.openings).find((o) => o.offset === 2.75)
    expect(placed).toMatchObject({
      fill: 'none',
      width: 0.9,
      height: 2.9,
      sill: 0,
    })
    expect(labels()).toEqual(['Place hole'])
  })

  it('refuses a size no wall could take', () => {
    const before: OpeningSpec = useUI.getState().openingSpec
    editPlacingSpec({ ...before, height: DOOR_MAX_HEIGHT + 0.1 })
    expect(useUI.getState().openingSpec).toEqual(before)
    expect(toasts()).toEqual([`Doors are 1.9 to ${DOOR_MAX_HEIGHT} m tall`])
  })
})
