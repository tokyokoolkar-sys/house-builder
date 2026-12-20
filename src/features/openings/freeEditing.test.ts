// v44 (SPEC v44 E1-E3): placing, moving and sizing openings along their runs, and ends snapping onto corners.
import { beforeEach, describe, expect, it } from 'vitest'
import { OPENING_PRESETS, SLAB_THICKNESS, WALL_HEIGHT } from '../../core/constants'
import { emptyDoc } from '../../core/doc'
import { useHouse } from '../../core/store'
import type { HouseDoc, Opening, OpeningSpec, Vec2, Wall } from '../../core/types'
import { useUI } from '../../core/ui'
import { alongRunAt, runOf, snapAlongRun, wallAt } from './alongRun'
import { cornerPairs } from './corner'
import { cornerSnapped, sizedAlong } from './cornerSnap'
import { movedTo, releasePlace } from './drag'
import { resizedOpening, resizeOpening } from './edit'
import { openingToPlace, placeOpeningAt, takesOpenings, type PlacingChoice } from './placeOpening'
import { specProblem } from './placement'
import { reachOf, standingProblem } from './stand'

const FINISH: Wall['finish'] = { left: { kind: 'plaster', color: 'chalk' }, right: { kind: 'plaster', color: 'chalk' } }
const P = (x: number, z: number): Vec2 => ({ x, z })
function wall(doc: HouseDoc, id: string, a: Vec2, b: Vec2, patch: Partial<Wall> = {}): void {
  doc.walls[id] = { id, levelId: 'ground', a, b, bulge: 0, finish: FINISH, ...patch }
}
function opening(doc: HouseDoc, id: string, wallId: string, offset: number, spec: Partial<Opening> = {}): Opening {
  doc.openings[id] = { id, wallId, offset, flip: false, frame: { kind: 'painted', color: '#ffffff' }, leaf: { kind: 'wood', color: '#b98a5e' }, ...structuredClone(OPENING_PRESETS.windowSmall), ...spec }
  return doc.openings[id]
}
/** Two 4 m walls on one line (w2 drawn back from its far end when `reversed`), a 1 m window on w1 centred at 2 m. */
function line(reversed = false): HouseDoc {
  const doc = emptyDoc()
  wall(doc, 'w1', P(0, 0), P(4, 0))
  if (reversed) wall(doc, 'w2', P(8, 0), P(4, 0))
  else wall(doc, 'w2', P(4, 0), P(8, 0))
  opening(doc, 'o', 'w1', 2, { width: 1 })
  return doc
}
/** A 6 x 4 m room: s (0,0)-(6,0), e (6,0)-(6,4), n (6,4)-(0,4), w (0,4)-(0,0). */
function room(): HouseDoc {
  const doc = emptyDoc()
  wall(doc, 's', P(0, 0), P(6, 0))
  wall(doc, 'e', P(6, 0), P(6, 4))
  wall(doc, 'n', P(6, 4), P(0, 4))
  wall(doc, 'w', P(0, 4), P(0, 0))
  return doc
}
const glass = (patch: Partial<OpeningSpec> = {}): PlacingChoice => ({
  openingSpec: { ...structuredClone(OPENING_PRESETS.windowSmall), ...patch },
  openingPreset: 'windowSmall',
  openingFlip: false,
  openingDepth: undefined,
})

beforeEach(() => {
  useHouse.setState({ doc: emptyDoc(), past: [], future: [] })
  useUI.setState({ selection: null, selected: [], toasts: [] })
})

describe('the pointer along a run (SPEC v44 E2)', () => {
  it('is read along every wall of the run, in its first wall\'s frame, and held to the run\'s ends', () => {
    const doc = line()
    const run = runOf(doc, doc.openings.o)
    expect(run.map((seg) => seg.wall.id)).toEqual(['w1', 'w2'])
    expect(alongRunAt(run, P(5.3, 0.2))).toBeCloseTo(5.3)
    expect(snapAlongRun(run, alongRunAt(run, P(5.3, 0.2)))).toBe(5.25)
    expect(snapAlongRun(run, alongRunAt(run, P(20, 0)))).toBe(8)
    expect(wallAt(run, 5.25)).toEqual({ wallId: 'w2', along: 1.25 })
  })

  it('stays on its own wall for an arch, which crosses no joint (rule 3b)', () => {
    const doc = line()
    opening(doc, 'a', 'w1', 2, { width: 1, shape: 'arch', rise: 0.3 })
    expect(runOf(doc, doc.openings.a).map((seg) => seg.wall.id)).toEqual(['w1'])
  })
})

describe('moving an opening along its run (SPEC v44 E2)', () => {
  it('carries it across a joint onto the next wall, the ghost and the commit one opening', () => {
    const doc = line()
    const moved = movedTo(doc, 'o', 5)!
    expect(moved).toMatchObject({ wallId: 'w2', offset: 1, flip: false })
    expect(releasePlace(doc, { wallId: 'w1', offset: 5, movingId: 'o' }, 'o')).toEqual(moved)
    // Across the joint itself it stays on its wall, its span running on.
    expect(movedTo(doc, 'o', 4)).toMatchObject({ wallId: 'w1', offset: 4 })
    expect(specProblem(doc, 'w1', doc.openings.o, 4, 'o')).toBeNull()
  })

  it('onto a wall drawn the other way, turned so that it stands where it was dragged', () => {
    const doc = line(true)
    opening(doc, 'o', 'w1', 2, { width: 1, depth: 'left' })
    expect(movedTo(doc, 'o', 5)).toMatchObject({ wallId: 'w2', offset: 3, flip: true, depth: 'right' })
  })

  it('commits nothing on a spot that does not change it', () => {
    const doc = line()
    expect(releasePlace(doc, { wallId: 'w1', offset: 2, movingId: 'o' }, 'o')).toBeNull()
  })
})

describe('sizing an opening along its run (SPEC v44 E2)', () => {
  it('runs a side past its wall\'s end onto the next wall, and lands on the wall under its centre', () => {
    useHouse.getState().load(line())
    const doc = useHouse.getState().doc
    const placed = sizedAlong(doc, doc.openings.o, 'end', 6.5)
    // 1.5 m to 6.5 m: 5 m wide, centred at 4 (the joint: the earlier wall).
    expect(placed).toEqual({ spec: expect.objectContaining({ width: 5 }), offset: 4 })
    const further = sizedAlong(doc, doc.openings.o, 'end', 7.5)
    expect(resizedOpening(doc, doc.openings.o, further)).toMatchObject({ wallId: 'w2', offset: 0.5, width: 6 })
    resizeOpening('o', further)
    expect(useHouse.getState().doc.openings.o).toMatchObject({ wallId: 'w2', offset: 0.5, width: 6 })
    expect(standingProblem(useHouse.getState().doc, useHouse.getState().doc.openings.o)).toBeNull()
  })

  it('raises a head up through the floor as far as the walls above go, a door no further than its own storey', () => {
    const doc = emptyDoc()
    doc.levels.push({ id: 'l1', height: WALL_HEIGHT })
    wall(doc, 'g', P(0, 0), P(6, 0))
    wall(doc, 'u', P(0, 0), P(6, 0), { levelId: 'l1' })
    opening(doc, 'o', 'g', 3, { width: 2, sill: 1, height: 1 })
    opening(doc, 'd', 'g', 0.8, { ...structuredClone(OPENING_PRESETS.door) })
    expect(reachOf(doc, doc.openings.o)).toBeCloseTo(WALL_HEIGHT + SLAB_THICKNESS + WALL_HEIGHT)
    expect(reachOf(doc, doc.openings.d)).toBeCloseTo(WALL_HEIGHT)
  })
})

describe('an end near a corner (SPEC v44 E3)', () => {
  it('snaps onto it within 20 cm, moving the whole window when moved and that side alone when sized', () => {
    const doc = room()
    const o = opening(doc, 'o', 's', 5.2, { width: 1.2 })
    // Its end at 5.8, 20 cm from the corner.
    expect(cornerSnapped(doc, o)).toMatchObject({ offset: 5.4, width: 1.2 })
    expect(cornerSnapped(doc, o, 'end')).toMatchObject({ offset: 5.3, width: 1.4 })
    // Its start is far from the other corner: sizing that side snaps nothing.
    expect(cornerSnapped(doc, o, 'start')).toBe(o)
    expect(cornerSnapped(doc, { ...o, offset: 5.1 })).toEqual({ ...o, offset: 5.1 })
    // A door never ends at a corner.
    const d = opening(doc, 'd', 's', 5.4, { ...structuredClone(OPENING_PRESETS.door) })
    expect(cornerSnapped(doc, d)).toBe(d)
  })

  it('joins a window already ending there, taking its sill, height and depth side', () => {
    const doc = room()
    // On e from the corner (6, 0), recessed to its left face (+x, outside the room, as the left of s is).
    opening(doc, 't', 'e', 0.6, { width: 1.2, sill: 0.5, height: 1.8, depth: 'left' })
    const o = opening(doc, 'o', 's', 5.0, { width: 1.2 })
    const moved = movedTo(doc, 'o', 5.3)!
    expect(moved).toMatchObject({ wallId: 's', offset: 5.4, sill: 0.5, height: 1.8, depth: 'left' })
    const after = { ...doc, openings: { ...doc.openings, o: moved } }
    expect(cornerPairs(after).map((pair) => pair.members.map((m) => m.opening.id).sort())).toEqual([['o', 't']])
    expect(o.sill).not.toBe(0.5)
  })

  it('commits a side sized onto the corner it already reaches when the join changes only its depth side', () => {
    const doc = room()
    opening(doc, 't', 'e', 0.5, { width: 1 })
    opening(doc, 'o', 's', 5.5, { width: 1, depth: 'left' })
    expect(cornerPairs(doc)).toEqual([])
    useHouse.getState().load(doc)
    const placed = sizedAlong(doc, doc.openings.o, 'end', 5.9)
    expect(placed).toMatchObject({ offset: 5.5, depth: 'middle' })
    resizeOpening('o', placed)
    const after = useHouse.getState().doc
    expect(after.openings.o.depth).toBeUndefined()
    expect(cornerPairs(after)).toHaveLength(1)
  })

  it('wraps a room in windows by placing and sizing alone, every corner joined', () => {
    useHouse.getState().load(room())
    const choice = glass({ width: 1.2 })
    for (const [id, length] of [['s', 6], ['e', 4], ['n', 6], ['w', 4]] as const) {
      // Placed near the wall's start, it snaps onto that corner; then its far side is dragged to the far corner.
      const placed = openingToPlace(useHouse.getState().doc, id, 0.75, choice)!
      expect(placed.offset).toBeCloseTo(0.6)
      useUI.setState({ openingSpec: choice.openingSpec, openingPreset: 'windowSmall', openingFlip: false, openingDepth: undefined })
      placeOpeningAt(id, 0.75)
      const doc = useHouse.getState().doc
      const [own] = Object.values(doc.openings).filter((o) => o.wallId === id)
      resizeOpening(own.id, sizedAlong(doc, own, 'end', length - 0.1))
      expect(useHouse.getState().doc.openings[own.id]).toMatchObject({ offset: length / 2, width: length })
    }
    expect(cornerPairs(useHouse.getState().doc)).toHaveLength(4)
  })
})

describe('which walls take the opening tool (SPEC v44 E1)', () => {
  it('any drawn wall, but not a hidden or locked one', () => {
    const doc = room()
    doc.walls.e = { ...doc.walls.e, locked: true }
    doc.walls.n = { ...doc.walls.n, hidden: true }
    expect(['s', 'e', 'n', 'x'].map((id) => takesOpenings(doc, id))).toEqual([true, false, false, false])
    useHouse.getState().load(doc)
    useUI.setState(glass())
    placeOpeningAt('e', 2)
    expect(Object.keys(useHouse.getState().doc.openings)).toEqual([])
    placeOpeningAt('s', 3)
    expect(Object.values(useHouse.getState().doc.openings)).toEqual([expect.objectContaining({ wallId: 's', offset: 3 })])
  })
})
