// Openings on tall walls and under later floors: what is drawn, in what colour, and what an edit may do.
import { Color, MeshStandardMaterial, type Mesh } from 'three'
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { COLOR_INVALID, OPENING_PRESETS } from '../../core/constants'
import { emptyDoc } from '../../core/doc'
import { addLevel } from '../../core/levels'
import { useHouse } from '../../core/store'
import type { HouseDoc } from '../../core/types'
import { useUI } from '../../core/ui'
import { bendWall, insertWalls, type InsertResult } from '../walls/graph'
import { isMesh, mountScene, type Rig } from '../walls/testRig'
import { releaseOffset } from './drag'
import { editOpening, editPlacingSpec, placedOf, resizeOpening } from './edit'
import { overLimitText } from './stand'
import { OpeningMeshes } from './OpeningMeshes'
import { placeOpeningAt } from './placeOpening'
import { hiddenByCut } from './placement'

const CORNERS = [
  { x: -2, z: -2 },
  { x: 2, z: -2 },
  { x: 2, z: 2 },
  { x: -2, z: 2 },
]

/** A 4 m room on the ground; window `x` in the middle of its first wall, top at 3 m, flush. */
function house(): HouseDoc {
  const doc = emptyDoc()
  CORNERS.forEach((a, i) => {
    doc.walls[`g${i}`] = {
      id: `g${i}`,
      levelId: 'ground',
      a,
      b: CORNERS[(i + 1) % 4],
      bulge: 0,
      finish: {
        left: { kind: 'plaster', color: 'chalk' },
        right: { kind: 'plaster', color: 'chalk' },
      },
    }
  })
  doc.openings.x = {
    id: 'x',
    wallId: 'g0',
    offset: 2,
    flip: false,
    frame: { kind: 'painted', color: '#f6f1e7' },
    leaf: { kind: 'wood', color: '#b98a5e' },
    ...structuredClone(OPENING_PRESETS.windowSmall),
    sill: 1.2,
    height: 1.8,
  }
  return doc
}

const opening = () => useHouse.getState().doc.openings.x
const warning = () => overLimitText(useHouse.getState().doc, opening())
const toasts = () => useUI.getState().toasts.map((toast) => toast.message)

let rig: Rig | undefined

async function draw() {
  rig = await mountScene(<OpeningMeshes />)
}

const parts = () => rig!.find(isMesh).filter((m): m is Mesh => m.material instanceof MeshStandardMaterial)
const colours = () => new Set(parts().map((m) => (m.material as MeshStandardMaterial).color.getHex()))
const shown = () => parts().every((m) => m.parent!.visible)
const red = new Color(COLOR_INVALID).getHex()
const select = () => act(async () => useUI.getState().setSelection({ kind: 'opening', id: 'x' }))

beforeEach(() => {
  useHouse.getState().load(house())
  useUI.getState().setTool('select')
  useUI.setState({
    selection: null,
    cutaway: 'up',
    toasts: [],
    activeLevelId: 'ground',
  })
})
afterEach(async () => {
  await rig?.unmount()
  rig = undefined
})

describe('an opening flush with the wall top', () => {
  it('is drawn, even when its sill and height add up a float above the wall', () => {
    expect(hiddenByCut({ sill: 0.6, height: 2.4000000000000004 }, 3)).toBe(false)
    expect(hiddenByCut({ sill: 1.2, height: 1.9 }, 3)).toBe(true)
  })

  it('shows in the scene', async () => {
    await draw()
    expect(parts().length).toBeGreaterThan(0)
    expect(shown()).toBe(true)
  })
})

describe('a window as tall as a tall wall', () => {
  it('is drawn whole', async () => {
    const doc = house()
    doc.levels.push({ id: 'l1', height: 3 })
    doc.walls.g0.heightTo = 'l1'
    Object.assign(doc.openings.x, { sill: 0.5, height: 5 })
    useHouse.getState().load(doc)
    await draw()
    expect(shown()).toBe(true)
    expect(warning()).toBeNull()
  })
})

describe('an opening a lowered wall has left behind', () => {
  /** The ground's walls come down to 2.7 m under the flush window (an edit that bypasses the level card's refusal). */
  const buildOver = () => act(async () => useHouse.getState().commit('Lower walls', (draft) => void (draft.levels[0].height = 2.7)))

  // v44 (SPEC v44 rule 4): red whether selected or not.
  it('is not refused, and is red, selected or not', async () => {
    await draw()
    await buildOver()
    expect(opening()).toMatchObject({ sill: 1.2, height: 1.8 })
    expect(colours()).toEqual(new Set([red]))
    await select()
    expect(colours()).toEqual(new Set([red]))
    expect(warning()).toBe('Too tall here: lower it to 2.7 m')
  })

  it('is not red under a new level: its slab rests on the wall tops, so it never covers an opening', async () => {
    await draw()
    await act(async () => void addLevel())
    await act(async () => useUI.getState().setActiveLevel('ground'))
    await select()
    expect(colours().has(red)).toBe(false)
    expect(warning()).toBeNull()
  })

  it('is not red when it still fits', async () => {
    await draw()
    await select()
    expect(colours().has(red)).toBe(false)
    expect(warning()).toBeNull()
  })

  it('does not stand in the way of edits to anything else', async () => {
    await buildOver()
    useUI.getState().setOpeningPreset('windowSmall')
    const apply = (result: InsertResult) => {
      if (!('doc' in result)) throw new Error(JSON.stringify(result))
      useHouse.getState().commit('edit walls', (draft) => {
        draft.walls = result.doc.walls
        draft.openings = result.doc.openings
      })
    }
    const before = Object.keys(useHouse.getState().doc.openings).length
    // Another opening on the same wall, a wall that tees into it, and a bend elsewhere.
    placeOpeningAt('g0', 0.5)
    expect(Object.keys(useHouse.getState().doc.openings)).toHaveLength(before + 1)
    apply(
      insertWalls(
        useHouse.getState().doc,
        [
          [
            { x: 1, z: -2 },
            { x: 1, z: -4 },
          ],
        ],
        'ground',
      ),
    )
    apply(bendWall(useHouse.getState().doc, 'g2', 0.5))
    expect(opening()).toMatchObject({ sill: 1.2, height: 1.8 })
  })

  it('may come down step by step or change in place, but never rise or move while too tall', async () => {
    await buildOver()
    useUI.setState({ toasts: [], activeLevelId: 'ground' })
    editOpening('x', { ...placedOf(opening()).spec, width: 0.9 })
    expect(opening().width).toBe(0.9)
    resizeOpening('x', {
      spec: { ...placedOf(opening()).spec, height: 1.6 },
      offset: 2,
    })
    expect(opening()).toMatchObject({ height: 1.6 })
    expect(warning()).not.toBeNull()
    editOpening('x', { ...placedOf(opening()).spec, height: 1.7 })
    expect(opening().height).toBe(1.6)
    expect(toasts()).toEqual(['Too tall: the top may reach 2.7 m here'])
    expect(releaseOffset(useHouse.getState().doc, { wallId: 'g0', offset: 1.5, movingId: 'x' }, 'x')).toBeNull()
    editOpening('x', { ...placedOf(opening()).spec, height: 1.5 })
    expect(opening().height).toBe(1.5)
    expect(warning()).toBeNull()
  })
})

describe('the opening tool card, before any wall', () => {
  it("allows up to the active level's wall height", () => {
    editPlacingSpec({ ...OPENING_PRESETS.windowSmall, sill: 1.2, height: 1.8 })
    expect(useUI.getState().openingSpec.height).toBe(1.8)
    editPlacingSpec({ ...OPENING_PRESETS.windowSmall, sill: 1.2, height: 1.9 })
    expect(useUI.getState().openingSpec.height).toBe(1.8)
    expect(toasts()).toEqual(['Too tall: the top may reach 3 m here'])
  })
})
