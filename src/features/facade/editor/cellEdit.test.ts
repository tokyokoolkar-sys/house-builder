// v36 (SPEC v36 rule 13): the cell editor's edit actions, and that each is one undo step of the house.
import { beforeEach, describe, expect, it } from 'vitest'
import { CELL_PARTS_MAX } from '../../../core/constants'
import { defaultPattern } from '../../../core/facadePattern'
import { useHouse } from '../../../core/store'
import type { CellPart, FacadeCell, Vec2 } from '../../../core/types'
import { useUI, type Viewing } from '../../../core/ui'
import {
  addPart,
  deletePart,
  drawnOutline,
  duplicatePart,
  DUPLICATE_SHIFT,
  editCell,
  editPartColor,
  moveOutlinePoint,
  outlineCloses,
  patternAt,
  pointRefused,
  setCellSize,
  setHoles,
  setMaterialKind,
  setPart,
  shownOutline,
  turnVector,
} from './cellEdit'
import { patternDoc, patternLayer, WALL } from './testCells'


const cell = (): FacadeCell => structuredClone(defaultPattern().cell)
const full = (): FacadeCell => {
  const one = cell()
  one.parts = Array.from({ length: CELL_PARTS_MAX }, () => structuredClone(one.parts[0]))
  return one
}
/** The same numbers every run. */
function seeded(seed: number) {
  return () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff
}
const cellNow = () => patternAt(useHouse.getState().doc, WALL)!.cell
const steps = () => useHouse.getState().past.map((entry) => entry.label)

beforeEach(() => useHouse.getState().load(patternDoc()))

describe('finding the pattern', () => {
  it('reads a wall side or a screen railing, and nothing once the layer is no pattern', () => {
    const doc = patternDoc()
    expect(patternAt(doc, WALL)).toBe(doc.walls.a.facade!.left!.pattern)
    expect(patternAt(doc, { kind: 'wall', wallId: 'a', side: 'right' })).toBeNull()
    expect(patternAt(doc, { kind: 'wall', wallId: 'gone', side: 'left' })).toBeNull()
    doc.walls.a.facade!.left = { ...doc.walls.a.facade!.left!, kind: 'louvreV' }
    expect(patternAt(doc, WALL)).toBeNull()
    doc.railings.r = { id: 'r', levelId: doc.levels[0].id, nodes: [{ x: 0, z: 0 }, { x: 2, z: 0 }], kind: 'screen', height: 2, finish: { kind: 'metal', color: '#1f2226' }, facade: patternLayer() }
    expect(patternAt(doc, { kind: 'railing', railingId: 'r' })?.cell.parts).toHaveLength(1)
    doc.railings.r.kind = 'bars'
    expect(patternAt(doc, { kind: 'railing', railingId: 'r' })).toBeNull()
  })
})

describe('parts', () => {
  it('adds each kind sized to the cell, and refuses a part past the cap', () => {
    for (const kind of ['box', 'wedge', 'cylinder', 'prism', 'panel', 'mesh'] as const) {
      const added = addPart(cell(), kind)!
      expect(added.index).toBe(1)
      const part = added.cell.parts[1]
      expect(part.kind).toBe(kind)
      expect(part.z).toBe(0.05)
      if (kind === 'prism') expect(part.outline).toHaveLength(3)
      if (kind === 'panel') expect(part.holes).toEqual({ shape: 'round', pitch: 0.05, open: 0.3 })
      if (kind === 'panel' || kind === 'mesh') expect(part.material.kind).toBe('aluminium')
      else expect(part.material).toEqual(cell().parts[0].material)
    }
    expect(addPart(full(), 'box')).toBeNull()
  })

  it('refuses the add at the cap with no undo step', () => {
    useHouse.getState().load(patternDoc(full()))
    expect(editCell(WALL, 'Cell: add box', (one) => addPart(one, 'box')?.cell ?? null)).toBe(false)
    expect(useHouse.getState().past).toHaveLength(0)
    expect(cellNow().parts).toHaveLength(CELL_PARTS_MAX)
  })

  it('moves and sizes to the millimetre and turns to the degree, leaving the other fields alone', () => {
    const moved = setPart(cell(), 0, { x: 0.12345, y: -0.0004, z: 0.0516, sx: 0.0001, sy: 0.06549, yaw: 44.6, pitch: 190, roll: -0.4 })!.parts[0]
    expect(moved).toMatchObject({ x: 0.123, y: 0, z: 0.052, sx: 0.005, sy: 0.065, sz: 0.1, yaw: 45, pitch: -170, roll: 0 })
    expect(Object.is(moved.y, -0)).toBe(false)
    expect(setPart(cell(), 3, { x: 1 })).toBeNull()
  })

  it('deletes and duplicates, the copy just after its original and shifted along so both show', () => {
    const two = addPart(cell(), 'wedge')!.cell
    expect(deletePart(two, 0)!.parts.map((p) => p.kind)).toEqual(['wedge'])
    expect(deletePart(two, 5)).toBeNull()
    const copy = duplicatePart(two, 0)!
    expect(copy.index).toBe(1)
    expect(copy.cell.parts.map((p) => p.kind)).toEqual(['box', 'box', 'wedge'])
    expect(copy.cell.parts[1].x).toBe(two.parts[0].x + DUPLICATE_SHIFT)
    expect(copy.cell.parts[1].material).not.toBe(two.parts[0].material)
    expect(duplicatePart(full(), 0)).toBeNull()
  })

  it('changes the material kind (its own colour follows, a chosen one stays), the colour and the holes', () => {
    const brick = setMaterialKind(cell(), 0, 'corten')!.parts[0]
    expect(brick.material).toEqual({ kind: 'corten', color: '#8a4a2a' })
    const chosen = setMaterialKind({ ...cell(), parts: [{ ...cell().parts[0], material: { kind: 'brick', color: '#123456' } }] }, 0, 'timber')!
    expect(chosen.parts[0].material).toEqual({ kind: 'timber', color: '#123456' })
    expect(setHoles(cell(), 0, { open: 0.5 })).toBeNull()
    const panel = addPart(cell(), 'panel')!.cell
    expect(setHoles(panel, 1, { shape: 'square', pitch: 0.0234, open: 0.95 })!.parts[1].holes).toEqual({ shape: 'square', pitch: 0.023, open: 0.8 })
  })

  it('resizes the cell without moving a part', () => {
    const sized = setCellSize(cell(), { w: 0.5004, h: 0.001, d: 2 })
    expect([sized.w, sized.h, sized.d]).toEqual([0.5, 0.02, 1])
    expect(sized.parts).toEqual(cell().parts)
  })
})

describe('a prism outline', () => {
  const square = [
    { x: 0, z: 0 },
    { x: 0.1, z: 0 },
    { x: 0.1, z: 0.1 },
  ]

  it('refuses a point whose edge would cross an earlier one, or sits on the last', () => {
    expect(pointRefused([], { x: 0, z: 0 })).toBeNull()
    expect(pointRefused(square, { x: 0, z: 0.1 })).toBeNull()
    // From (0.1, 0.1) down through the first edge.
    expect(pointRefused(square, { x: 0.05, z: -0.05 })).toBe('crossing')
    expect(pointRefused(square, { x: 0.1, z: 0.1 })).toBe('same')
    // Straight back along the last edge.
    expect(pointRefused(square, { x: 0.1, z: 0.05 })).toBe('crossing')
  })

  it('closes only with 3 points or more that do not cross', () => {
    expect(outlineCloses(square.slice(0, 2))).toBe(false)
    expect(outlineCloses(square)).toBe(true)
    const bow = [{ x: 0, z: 0 }, { x: 0.1, z: 0.1 }, { x: 0.1, z: 0 }, { x: 0, z: 0.1 }]
    expect(outlineCloses(bow)).toBe(false)
    const prism = addPart(cell(), 'prism')!.cell
    expect(drawnOutline(prism, 1, square.slice(0, 2))).toBeNull()
    expect(drawnOutline(prism, 1, bow)).toBeNull()
    expect(drawnOutline(prism, 0, square)).toBeNull()
  })

  it('centres and sizes the prism on what was drawn, square to the face', () => {
    const prism = addPart(cell(), 'prism')!.cell
    prism.parts[1].yaw = 30
    const drawn = drawnOutline(prism, 1, [{ x: 0.2, z: 0.1 }, { x: 0.4, z: 0.1 }, { x: 0.3, z: 0.4 }])!.parts[1]
    expect(drawn).toMatchObject({ x: 0.3, y: 0.25, sx: 0.2, sy: 0.3, yaw: 0, z: prism.parts[1].z })
    expect(drawn.outline).toEqual([{ x: -0.1, z: -0.15 }, { x: 0.1, z: -0.15 }, { x: 0, z: 0.15 }])
  })

  it('drags a point: the others stay where they show, and the prism is centred round the new outline', () => {
    const prism = drawnOutline(addPart(cell(), 'prism')!.cell, 1, [{ x: 0, z: 0 }, { x: 0.2, z: 0 }, { x: 0, z: 0.2 }])!
    const before = shownOutline(prism.parts[1]).map((p) => ({ x: p.x + prism.parts[1].x, z: p.z + prism.parts[1].y }))
    const moved = moveOutlinePoint(prism, 1, 1, { x: 0.3, z: -0.1 })!.parts[1]
    const after = shownOutline(moved).map((p) => ({ x: p.x + moved.x, z: p.z + moved.y }))
    expect(after[0]).toEqual(before[0])
    expect(after[2]).toEqual(before[2])
    expect(after[1].x).toBeCloseTo(0.4)
    expect(moved.sx).toBe(0.4)
    const quad = drawnOutline(prism, 1, [{ x: 0, z: 0 }, { x: 0.2, z: 0 }, { x: 0.2, z: 0.2 }, { x: 0, z: 0.2 }])!
    // Point 1 pulled up past the top edge: its edge from point 0 would cross it.
    expect(moveOutlinePoint(quad, 1, 1, { x: -0.05, z: 0.3 })).toBeNull()
  })

  it('stores a drawn outline that still closes once kept to the millimetre', () => {
    const random = seeded(7)
    let tried = 0
    for (let k = 0; k < 4000; k++) {
      const span = 3 + Math.floor(random() * 150)
      const points: Vec2[] = Array.from({ length: 3 + Math.floor(random() * 5) }, () => ({
        x: Math.round(random() * span) / 1000,
        z: Math.round(random() * span) / 1000,
      }))
      if (!outlineCloses(points)) continue
      tried++
      const drawn = drawnOutline(addPart(cell(), 'prism')!.cell, 1, points)
      // Points on the millimetre (as the grid gives them) are never refused, and what is stored closes.
      expect(drawn).not.toBeNull()
      expect(outlineCloses(drawn!.parts[1].outline!)).toBe(true)
      expect(outlineCloses(shownOutline(drawn!.parts[1]))).toBe(true)
    }
    expect(tried).toBeGreaterThan(1000)
  })

  it('keeps a dragged outline closing once kept to the millimetre, as stored and as shown', () => {
    const random = seeded(11)
    const quad = drawnOutline(addPart(cell(), 'prism')!.cell, 1, [
      { x: -0.04, z: -0.03 },
      { x: 0.04, z: -0.03 },
      { x: 0.04, z: 0.03 },
      { x: -0.04, z: 0.03 },
    ])!
    let tried = 0
    for (let k = 0; k < 4000; k++) {
      const to = { x: (random() - 0.5) * 0.12, z: (random() - 0.5) * 0.1 }
      const moved = moveOutlinePoint(quad, 1, Math.floor(random() * 4), to)
      if (!moved) continue
      tried++
      expect(outlineCloses(moved.parts[1].outline!)).toBe(true)
      expect(outlineCloses(shownOutline(moved.parts[1]))).toBe(true)
    }
    expect(tried).toBeGreaterThan(1000)
  })

  it('refuses an outline with a point that is no number', () => {
    const nan = [{ x: Number.NaN, z: 0 }, { x: 0.01, z: 0 }, { x: 0, z: 0.01 }]
    expect(outlineCloses(nan)).toBe(false)
    expect(outlineCloses([{ x: Infinity, z: 0 }, ...nan.slice(1)])).toBe(false)
    const prism = addPart(cell(), 'prism')!.cell
    expect(drawnOutline(prism, 1, nan)).toBeNull()
    expect(moveOutlinePoint(prism, 1, 0, { x: Number.NaN, z: 0 })).toBeNull()
    expect(moveOutlinePoint(prism, 1, 0, { x: 0, z: -Infinity })).toBeNull()
  })

  it('turns vectors in three.js "XYZ" order', () => {
    const v = turnVector({ x: 1, y: 0, z: 0 }, { pitch: 0, yaw: 90, roll: 0 })
    expect(v.x).toBeCloseTo(0)
    expect(v.z).toBeCloseTo(-1)
    const w = turnVector({ x: 1, y: 0, z: 0 }, { pitch: 90, yaw: 0, roll: 90 })
    expect([w.x, w.y, w.z].map((n) => Math.round(n))).toEqual([0, 0, 1])
  })
})

describe('one undo step each', () => {
  it('commits each action once, labelled, with the cell held in its limits', () => {
    const act = (label: string, edit: (one: FacadeCell) => FacadeCell | null) => {
      const before = steps().length
      expect(editCell(WALL, label, edit)).toBe(true)
      expect(steps()).toHaveLength(before + 1)
      expect(steps().at(-1)).toBe(label)
    }
    act('Cell: add prism', (one) => addPart(one, 'prism')?.cell ?? null)
    act('Cell: move part', (one) => setPart(one, 1, { x: 0.05 }))
    act('Cell: size part', (one) => setPart(one, 1, { sx: 9 }))
    expect(cellNow().parts[1].sx).toBe(3)
    act('Cell: turn part', (one) => setPart(one, 1, { yaw: 15 }))
    act('Cell: outline', (one) => drawnOutline(one, 1, [{ x: 0, z: 0 }, { x: 0.1, z: 0 }, { x: 0, z: 0.1 }]))
    act('Cell: duplicate part', (one) => duplicatePart(one, 1)?.cell ?? null)
    act('Cell: delete part', (one) => deletePart(one, 0))
    act('Cell: cell size', (one) => setCellSize(one, { w: 0.3 }))
    expect(cellNow().parts.map((p: CellPart) => p.kind)).toEqual(['prism', 'prism'])
    useHouse.getState().undo()
    expect(cellNow().w).toBe(0.24)
  })

  it('remembers a custom colour in the same step; a palette colour adds none', () => {
    editPartColor(WALL, 0, '#336699')
    expect(steps()).toEqual(['Cell: colour'])
    expect(cellNow().parts[0].material.color).toBe('#336699')
    expect(useHouse.getState().doc.customColors[0]).toBe('#336699')
  })

  it('says no step was made when the house dropped the commit (view mode) or nothing changed', () => {
    expect(editCell(WALL, 'Cell: move part', (one) => setPart(one, 0, { x: 0 }))).toBe(false)
    useUI.setState({ viewing: { slice: 'g', roofs: true } as unknown as Viewing })
    try {
      expect(editCell(WALL, 'Cell: move part', (one) => setPart(one, 0, { x: 0.1 }))).toBe(false)
    } finally {
      useUI.setState({ viewing: null })
    }
    expect(steps()).toEqual([])
    expect(editCell(WALL, 'Cell: move part', (one) => setPart(one, 0, { x: 0.1 }))).toBe(true)
  })

  it('commits nothing once the pattern is gone', () => {
    useHouse.getState().commit('Delete wall', (draft) => {
      delete draft.walls.a
    })
    expect(editCell(WALL, 'Cell: move part', (one) => setPart(one, 0, { x: 0.1 }))).toBe(false)
    expect(steps()).toEqual(['Delete wall'])
  })
})
