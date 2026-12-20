// v16: corner windows (SPEC v16 rules 9-11).
import { beforeEach, describe, expect, it } from 'vitest'
import { OPENING_PRESETS, WALL_THICKNESS } from '../../core/constants'
import { emptyDoc } from '../../core/doc'
import { useHouse } from '../../core/store'
import type { HouseDoc, Opening, Vec2, Wall } from '../../core/types'
import { useUI } from '../../core/ui'
import { rotateGroup } from '../../core/groupActions'
import { referenceHouses } from '../../dev/referenceHouses'
import { arcLength, leftNormalAt, tangentAt } from '../walls/arc'
import { wallPrisms, type Prism } from '../walls/footprint'
import { wallJoins } from '../walls/joins'
import { moveJunction } from '../walls/junction'
import { insertWalls } from '../walls/graph'
import { OPENING_END_MARGIN } from '../../core/constants'
import { cornerCuts, cornerPairs, openCornerEnds, spanEndsAt } from './corner'
import { sizedAlong } from './cornerSnap'
import { editOpening, placedOf, resizeOpening } from './edit'
import { openingParts, openingSite } from './openingModel'
import { specProblem } from './placement'
import { resized } from './resize'

const P = { x: 4, z: 0 }
const wall = (id: string, a: Vec2, b: Vec2, patch: Partial<Wall> = {}): Wall => ({
  id,
  levelId: 'ground',
  a,
  b,
  bulge: 0,
  finish: { left: { kind: 'plaster', color: 'chalk' }, right: { kind: 'plaster', color: 'chalk' } },
  ...patch,
})
const window = (id: string, wallId: string, offset: number, patch: Partial<Opening> = {}): Opening => ({
  id,
  wallId,
  offset,
  flip: false,
  frame: { kind: 'painted', color: '#ffffff' },
  leaf: { kind: 'wood', color: '#b98a5e' },
  ...structuredClone(OPENING_PRESETS.windowSmall),
  width: 1.2,
  height: 1.2,
  sill: 1,
  ...patch,
})

/** An L of two 4 m walls meeting at P with this inside angle, h along +x into P and v out of P; a window on each ending at P. */
function corner(angle = 90, patch: { h?: Partial<Opening>; v?: Partial<Opening>; wall?: Partial<Wall> } = {}): HouseDoc {
  const doc = emptyDoc()
  const turn = ((180 - angle) * Math.PI) / 180
  const far = { x: P.x + 4 * Math.cos(turn), z: P.z + 4 * Math.sin(turn) }
  doc.walls.h = wall('h', { x: 0, z: 0 }, P)
  doc.walls.v = wall('v', P, far, patch.wall)
  doc.openings.x = window('x', 'h', 4 - 0.6, patch.h)
  doc.openings.y = window('y', 'v', 0.6, patch.v)
  return doc
}

describe('cornerPairs', () => {
  it('finds the two windows ending at the corner of an L', () => {
    const pairs = cornerPairs(corner())
    expect(pairs).toHaveLength(1)
    expect(pairs[0].members.map((m) => m.opening.id).sort()).toEqual(['x', 'y'])
  })

  it('finds none when the sills differ by 1 cm', () => {
    expect(cornerPairs(corner(90, { v: { sill: 1.01 } }))).toEqual([])
  })

  it('finds none where a third wall meets the corner', () => {
    const doc = corner()
    doc.walls.t = wall('t', P, { x: 4, z: -3 })
    expect(cornerPairs(doc)).toEqual([])
  })

  // v44 (SPEC v44 F6): curved walls join too, from 60° to just under straight.
  it('finds one beside a curved wall', () => {
    expect(cornerPairs(corner(90, { wall: { bulge: 0.5 } }))).toHaveLength(1)
  })

  it.each([160, 178.9])('finds one at %d°', (angle) => {
    expect(cornerPairs(corner(angle))).toHaveLength(1)
  })

  it.each([45, 179])('finds none at %d°', (angle) => {
    expect(cornerPairs(corner(angle))).toEqual([])
  })

  it('matches world heights: a wall on a 0.5 m base with its sill 0.5 m lower', () => {
    expect(cornerPairs(corner(90, { wall: { base: 0.5 }, v: { sill: 0.5 } }))).toHaveLength(1)
    expect(cornerPairs(corner(90, { wall: { base: 0.5 } }))).toEqual([])
  })

  it('finds none in the houses older than v16, so they draw as before', () => {
    // The v16 and v44 reference houses hold corner windows on purpose.
    for (const [name, doc] of Object.entries(referenceHouses())) {
      if (name === 'v16' || name === 'v44') continue
      expect(cornerPairs(doc)).toEqual([])
      expect(openCornerEnds(doc).size).toBe(0)
    }
  })
})

describe('the end margin at a corner end', () => {
  it('lets a window end at a corner end, and not at a plain wall end', () => {
    const doc = corner()
    expect(specProblem(doc, 'h', doc.openings.x, doc.openings.x.offset, 'x')).toBeNull()
    expect(specProblem(doc, 'h', doc.openings.x, 0.6, 'x')).toBe('Too close to the wall end')
  })

  it('still keeps a door off the corner end', () => {
    const doc = corner()
    const door = { ...doc.openings.x, ...structuredClone(OPENING_PRESETS.door), width: 1.2 }
    expect(specProblem(doc, 'h', door, 3.4, 'x')).toBe('Too close to the wall end')
  })
})

describe('dragging the corner', () => {
  it('keeps both windows ending at the corner', () => {
    const result = moveJunction(corner(), 'ground', P, { x: 5, z: -1 })
    expect('doc' in result).toBe(true)
    const doc = (result as { doc: HouseDoc }).doc
    for (const id of ['x', 'y']) {
      const opening = doc.openings[id]
      expect([0, 1].some((end) => spanEndsAt(doc.walls[opening.wallId], opening, end as 0 | 1))).toBe(true)
    }
    expect(cornerPairs(doc)).toHaveLength(1)
  })
})

/** How far inside a convex, counter-clockwise outline p is; negative outside. */
function depth(corners: readonly Vec2[], p: Vec2): number {
  return Math.min(
    ...corners.flatMap((a, i) => {
      const b = corners[(i + 1) % corners.length]
      const length = Math.hypot(b.x - a.x, b.z - a.z)
      return length < 1e-9 ? [] : [((b.x - a.x) * (p.z - a.z) - (b.z - a.z) * (p.x - a.x)) / length]
    }),
  )
}
/** Whether p at height y is inside a prism; `slack` lets in a point on a seam between two (which is wall). */
const inPrism = (prisms: readonly Prism[], p: Vec2, y: number, slack = -1e-6) =>
  prisms.some((prism) => depth(prism.corners, p) > slack && y > prism.bottom && y < prism.top)

/** Both walls' prisms, with the corner open as the walls layer draws it. */
function prismsOf(doc: HouseDoc): Prism[] {
  const walls = Object.values(doc.walls)
  const ends = wallJoins(walls)
  const open = openCornerEnds(doc)
  return walls.flatMap((w) => wallPrisms(w, Object.values(doc.openings).filter((o) => o.wallId === w.id), 3, ends.get(w.id)!, 0, null, open.get(w.id) ?? []))
}

/** Points from the corner towards its outer and its inner corner of the two walls' faces. */
function cornerPoints(angle: number): Vec2[] {
  const half = ((angle / 2) * Math.PI) / 180
  const into = (180 - angle) * (Math.PI / 180)
  const bisector = { x: -1 + Math.cos(into), z: Math.sin(into) }
  const size = Math.hypot(bisector.x, bisector.z)
  const reach = WALL_THICKNESS / 2 / Math.sin(half)
  return [0.2, 0.4, 0.6, 0.8].flatMap((f) =>
    [1, -1].map((sign) => ({ x: P.x + (sign * bisector.x * reach * f) / size, z: P.z + (sign * bisector.z * reach * f) / size })),
  )
}

describe('a corner window as drawn', () => {
  for (const angle of [90, 120]) {
    it(`leaves no wall in the corner between sill and head at ${angle}°`, () => {
      const prisms = prismsOf(corner(angle))
      for (const p of [P, ...cornerPoints(angle)]) for (const y of [1.05, 1.6, 2.15]) expect(inPrism(prisms, p, y)).toBe(false)
      // Below the sill and above the head the corner is wall, as before.
      for (const p of cornerPoints(angle)) for (const y of [0.5, 2.6]) expect(inPrism(prisms, p, y)).toBe(true)
    })

    it(`mitres the two panes so their meeting edges coincide at ${angle}°`, () => {
      const doc = corner(angle)
      const cuts = cornerCuts(doc)
      const edges = (['x', 'y'] as const).map((id) => {
        const opening = doc.openings[id]
        const w = doc.walls[opening.wallId]
        const [cut] = cuts.get(id)!
        const glass = openingParts(opening, false, openingSite(w, opening), [cut]).find((part) => part.material === 'glass')!
        const t = tangentAt(w, opening.offset)
        const n = leftNormalAt(w, opening.offset)
        const centre = { x: w.a.x + t.x * opening.offset, z: w.a.z + t.z * opening.offset }
        const slant = glass.slant![cut.at === 1 ? 1 : 0]
        return [-1, 1].map((side) => {
          const z = (side * glass.size[2]) / 2
          const x = glass.position[0] + (cut.at * glass.size[0]) / 2 + slant * z
          const across = glass.position[2] + z
          return { x: centre.x + t.x * x - n.x * across, z: centre.z + t.z * x - n.z * across }
        })
      })
      const [mine, theirs] = edges
      for (const p of mine) expect(Math.min(...theirs.map((q) => Math.hypot(p.x - q.x, p.z - q.z)))).toBeLessThan(0.001)
    })
  }

  it('has no upright frame member at the corner, and one at the far end', () => {
    const doc = corner()
    const opening = doc.openings.x
    const parts = openingParts(opening, false, openingSite(doc.walls.h, opening), cornerCuts(doc).get('x'))
    const uprights = parts.filter((part) => part.material === 'frame' && part.size[1] === opening.height)
    expect(uprights).toHaveLength(1)
    expect(uprights[0].position[0]).toBeLessThan(0)
  })

  it('keeps the corner block for a window at a corner end with no twin', () => {
    const doc = corner()
    delete doc.openings.y
    const prisms = prismsOf(doc)
    expect(openCornerEnds(doc).size).toBe(0)
    // The outer half of the corner, beyond both walls' ends, is wall at every height.
    const outer = cornerPoints(90).filter((_, i) => i % 2 === 1)
    for (const p of outer) for (const y of [0.5, 1.6, 2.6]) expect(inPrism(prisms, p, y)).toBe(true)
  })
})

describe('a corner window made by its ends (SPEC v44 E3, E4: no Corner button)', () => {
  const labels = () => useHouse.getState().past.map((entry) => entry.label)
  const toasts = () => useUI.getState().toasts.map((toast) => toast.message)
  beforeEach(() => useUI.setState({ toasts: [] }))

  /** The L with its window on v, and one on h from 2 to 3 m, a metre short of the corner, set 10 cm lower. */
  function lone(): HouseDoc {
    const doc = corner()
    doc.openings.x = window('x', 'h', 2.5, { width: 1, sill: 0.9 })
    return doc
  }

  it('sizes the window\'s end onto the corner and joins the one there, its sill and head taken, in one undo step', () => {
    const doc = lone()
    useHouse.getState().load(doc)
    resizeOpening('x', sizedAlong(doc, doc.openings.x, 'end', 3.85))
    const after = useHouse.getState().doc
    expect(after.openings.x).toMatchObject({ offset: 3, width: 2, sill: 1, height: 1.2 })
    expect(cornerPairs(after)).toHaveLength(1)
    expect(labels()).toEqual(['Resize window'])
    useHouse.getState().undo()
    expect(useHouse.getState().doc.openings).toEqual(doc.openings)
  })

  it('refuses with a toast when the joined window would not stand, and changes nothing', () => {
    const doc = lone()
    // h is 2.15 m tall: the window on it reaches 2.1 m, the one on v 2.2 m.
    doc.walls.h = { ...doc.walls.h, low: 2.15 }
    useHouse.getState().load(doc)
    resizeOpening('x', sizedAlong(doc, doc.openings.x, 'end', 3.85))
    expect(toasts()).toHaveLength(1)
    expect(labels()).toEqual([])
  })

  it('is never made of a door', () => {
    const doc = lone()
    Object.assign(doc.openings.x, structuredClone(OPENING_PRESETS.door), { width: 1, offset: 2.5 })
    // Its end lands on the size step, 10 cm short of the corner, and its sill and head stay.
    expect(sizedAlong(doc, doc.openings.x, 'end', 3.85)).toEqual({ offset: 2.95, spec: expect.objectContaining({ width: 1.9, sill: 0 }) })
  })
})

describe('editing a corner window', () => {
  it('moves both sills when one is raised', () => {
    const doc = corner()
    useHouse.getState().load(doc)
    const spec = placedOf(doc.openings.x).spec
    editOpening('x', { ...spec, sill: 1.1, height: 1.1 })
    const after = useHouse.getState().doc
    expect(after.openings.x).toMatchObject({ sill: 1.1, height: 1.1 })
    expect(after.openings.y).toMatchObject({ sill: 1.1, height: 1.1 })
    expect(useHouse.getState().past).toHaveLength(1)
    expect(cornerPairs(after)).toHaveLength(1)
  })
})

describe('resizing up to a corner end', () => {
  it('lands a side edge near the wall end on the end itself', () => {
    const doc = corner()
    const placed = { spec: placedOf(doc.openings.x).spec, offset: 2.5 }
    const next = resized({ ...placed, spec: { ...placed.spec, width: 1 } }, 'end', 3.97, 4)
    expect(next.offset + next.spec.width / 2).toBe(4)
  })
})

describe('the corner end', () => {
  it('is the 1 mm end of the span', () => {
    const doc = corner()
    expect(spanEndsAt(doc.walls.h, doc.openings.x, 1)).toBe(true)
    expect(spanEndsAt(doc.walls.v, doc.openings.y, 0)).toBe(true)
    expect(arcLength(doc.walls.v)).toBeCloseTo(4)
  })
})

/** Points on the corner's bisector, out to both face corners, for any L whose two walls share an end. */
function jointPoints(doc: HouseDoc): Vec2[] {
  const [h, v] = Object.values(doc.walls)
  const shared = [h.a, h.b].find((p) => [v.a, v.b].some((q) => Math.hypot(p.x - q.x, p.z - q.z) < 1e-3))!
  const into = (w: Wall) => {
    const far = Math.hypot(w.a.x - shared.x, w.a.z - shared.z) < 1e-3 ? w.b : w.a
    const d = Math.hypot(far.x - shared.x, far.z - shared.z)
    return { x: (far.x - shared.x) / d, z: (far.z - shared.z) / d }
  }
  const [u, w] = [into(h), into(v)]
  const half = Math.acos(u.x * w.x + u.z * w.z) / 2
  const size = Math.hypot(u.x + w.x, u.z + w.z)
  const reach = WALL_THICKNESS / 2 / Math.sin(half)
  return [0.2, 0.5, 0.8].flatMap((f) => [1, -1].map((s) => ({ x: shared.x + (s * (u.x + w.x) * reach * f) / size, z: shared.z + (s * (u.z + w.z) * reach * f) / size })))
}
const openCorner = (doc: HouseDoc) => jointPoints(doc).every((p) => [1.05, 1.6, 2.15].every((y) => !inPrism(prismsOf(doc), p, y)))

describe('a corner window turned or a hair short (SPEC v16 rule 9: 1 mm)', () => {
  beforeEach(() => useUI.setState({ toasts: [], selection: null, selected: [] }))

  for (const angle of [Math.PI / 6, Math.PI / 7, 0.3]) {
    it(`survives a turn by ${angle.toFixed(3)} rad: still a pair, ending at the corner, the corner open`, () => {
      useHouse.getState().load(corner())
      useUI.setState({ selected: ['h', 'v'].map((id) => ({ kind: 'wall' as const, id })) })
      expect(rotateGroup(angle)).toBe(true)
      const doc = useHouse.getState().doc
      expect(cornerPairs(doc)).toHaveLength(1)
      for (const o of Object.values(doc.openings)) {
        const w = doc.walls[o.wallId]
        const gap = Math.min(Math.abs(o.offset - o.width / 2), Math.abs(o.offset + o.width / 2 - arcLength(w)))
        expect(gap).toBeLessThan(1e-9)
      }
      expect(openCorner(doc)).toBe(true)
    })
  }

  it('opens the corner for a window 0.5 mm short of it, with no sliver of wall', () => {
    const doc = corner()
    doc.openings.x.offset -= 0.0005
    expect(cornerPairs(doc)).toHaveLength(1)
    expect(openCorner(doc)).toBe(true)
  })
})

describe('a corner end that stops being one', () => {
  beforeEach(() => useUI.setState({ toasts: [], selection: null, selected: [] }))
  const span = (o: Opening) => [o.offset - o.width / 2, o.offset + o.width / 2].map((v) => Math.round(v * 1e6) / 1e6)

  it('pulls the window back to the end margin when the neighbour is deleted, in the same step', () => {
    const doc = corner()
    useHouse.getState().load(doc)
    useHouse.getState().deleteWall('v')
    const after = useHouse.getState().doc
    expect(span(after.openings.x)).toEqual([2.8, 4 - OPENING_END_MARGIN])
    expect(specProblem(after, 'h', after.openings.x, after.openings.x.offset, 'x')).toBeNull()
    expect(useHouse.getState().past).toHaveLength(1)
    useHouse.getState().undo()
    expect(useHouse.getState().doc).toEqual(doc)
  })

  it('pulls both windows back when a third wall is drawn into the corner', () => {
    const result = insertWalls(corner(), [[P, { x: 4, z: -3 }]])
    expect('doc' in result).toBe(true)
    const doc = (result as { doc: HouseDoc }).doc
    for (const o of Object.values(doc.openings)) {
      expect(spanEndsAt(doc.walls[o.wallId], o, 0) || spanEndsAt(doc.walls[o.wallId], o, 1)).toBe(false)
      expect(specProblem(doc, o.wallId, o, o.offset, o.id)).toBeNull()
    }
  })

  it('moves a window along, its width kept, when shrinking it would take it under the minimum', () => {
    const doc = corner(90, { h: { width: 0.35, offset: 4 - 0.175 } })
    useHouse.getState().load(doc)
    useHouse.getState().deleteWall('v')
    expect(span(useHouse.getState().doc.openings.x)).toEqual([3.55, 3.9])
  })
})
