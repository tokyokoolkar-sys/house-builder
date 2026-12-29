import { describe, expect, it } from 'vitest'
import { gableFrame } from '../features/roofs/geometry'
import { newRoof } from '../features/roofs/room'
import { arcLength } from '../features/walls/arc'
import { ALREADY } from '../features/walls/place'
import { addOpening, docWith } from '../features/walls/testDocs'
import { signedArea } from './geometry'
import { extractGroup, insertClip, placePoint, QUARTER_ONLY, type Placement } from './group'
import type { HouseDoc, Selection, Vec2, Wall } from './types'

const walls = (ids: string[]): Selection[] => ids.map((id) => ({ kind: 'wall', id }))
const ok = (result: ReturnType<typeof insertClip>) => {
  if ('error' in result) throw new Error(result.error)
  return result
}
const segments = (doc: HouseDoc) =>
  Object.values(doc.walls)
    .map((w) => [w.a, w.b].map((p) => `${p.x},${p.z}`).sort().join(' '))
    .sort()

/** A 4 × 3 room with a door in its front wall (offset 1 from that wall's a end). */
function room(): HouseDoc {
  const doc = docWith({ n: [0, 0, 4, 0], e: [4, 0, 4, 3], s: [4, 3, 0, 3], w: [0, 3, 0, 0] })
  return addOpening(doc, 'door', 'n', 1)
}
const move = (dx: number, dz: number): Placement => ({ centre: { x: 0, z: 0 }, offset: { x: dx, z: dz } })

describe('moving a group', () => {
  it('moves walls with their doors and keeps every field', () => {
    const doc = room()
    const { clip } = extractGroup(doc, walls(['n', 'e', 's', 'w']))
    const { doc: moved, selected } = ok(insertClip(doc, clip, move(2, 1), { replace: true }))
    expect(segments(moved)).toEqual(segments(docWith({ n: [2, 1, 6, 1], e: [6, 1, 6, 4], s: [6, 4, 2, 4], w: [2, 4, 2, 1] })))
    expect(moved.openings.door).toMatchObject({ wallId: 'n', offset: 1 })
    expect(moved.walls.n.finish).toEqual(doc.walls.n.finish)
    expect(selected).toHaveLength(4)
    // The given doc is untouched.
    expect(doc.walls.n.a).toEqual({ x: 0, z: 0 })
  })

  it('joins the walls it lands on and heals the joint it leaves', () => {
    // A long wall with a short wall standing on it at x = 2; the short wall moves to x = 5.
    const doc = docWith({ long: [0, 0, 8, 0], stub: [2, 0, 2, 2] })
    const placed = ok(insertClip(docWith({ left: [0, 0, 2, 0], right: [2, 0, 8, 0], stub: [2, 0, 2, 2] }), extractGroup(doc, walls(['stub'])).clip, move(3, 0), { replace: true }))
    expect(segments(placed.doc)).toEqual(['0,0 5,0', '5,0 5,2', '5,0 8,0'])
  })

  it('leaves walls drawn end to end apart unless a moved wall ended there', () => {
    const doc = docWith({ left: [0, 0, 2, 0], right: [2, 0, 4, 0], other: [6, 0, 6, 2] })
    const placed = ok(insertClip(doc, extractGroup(doc, walls(['other'])).clip, move(1, 0), { replace: true }))
    expect(placed.doc.walls.left).toBeDefined()
    expect(placed.doc.walls.right).toBeDefined()
  })

  it('is refused where a wall already stands, or across a door', () => {
    const doc = room()
    doc.walls.extra = { ...doc.walls.n, id: 'extra', a: { x: 0, z: 6 }, b: { x: 4, z: 6 } }
    const clip = extractGroup(doc, walls(['extra'])).clip
    expect(insertClip(doc, clip, move(0, -6), { replace: true })).toEqual({ error: ALREADY })
    // Standing across the door in the front wall.
    const stub = docWith({ stub: [1, -1, 1, 1] }).walls.stub
    doc.walls.stub = stub
    delete doc.walls.extra
    expect(insertClip(doc, extractGroup(doc, walls(['stub'])).clip, move(0, 0.5), { replace: true })).toEqual({ error: "Walls can't cross a door or window" })
  })

  it('is refused off the lot', () => {
    const doc = room()
    expect(insertClip(doc, extractGroup(doc, walls(['n'])).clip, move(20, 0), { replace: true })).toEqual({ error: 'Walls must stay on the lot' })
  })
})

describe('moving a stair with a group', () => {
  it('says why it cannot stand there, in words for the player', () => {
    const doc = room()
    doc.stairs.s = { id: 's', levelId: 'ground', at: { x: 1, z: 6 }, dir: 0, width: 1, finish: { kind: 'wood', color: '#be9060' } }
    const { clip } = extractGroup(doc, [{ kind: 'stair', id: 's' }])
    expect(insertClip(doc, clip, move(0, -3), { replace: true })).toEqual({ error: 'A stair cannot stand there. It would go through a wall' })
    expect(insertClip(doc, clip, move(8, 0), { replace: true })).toEqual({ error: 'A stair cannot stand there. It would leave the lot' })
  })
})

describe('turning and mirroring', () => {
  it('turns +x toward +z, and a stair with it', () => {
    expect(placePoint({ x: 1, z: 0 }, { centre: { x: 0, z: 0 }, angle: Math.PI / 2 })).toEqual({ x: 0, z: 1 })
    const doc = docWith({})
    doc.stairs.s = { id: 's', levelId: 'ground', at: { x: 1, z: 0 }, dir: 0, width: 1, finish: { kind: 'wood', color: '#be9060' } }
    const turned = ok(insertClip(doc, extractGroup(doc, [{ kind: 'stair', id: 's' }]).clip, { centre: { x: 0, z: 0 }, angle: Math.PI / 2 }, { replace: true }))
    expect(turned.doc.stairs.s).toMatchObject({ at: { x: 0, z: 1 }, dir: 1 })
  })

  it('mirrors an L stair into one turning the other way (v12)', () => {
    const doc = docWith({})
    doc.stairs.s = { id: 's', levelId: 'ground', at: { x: 1, z: 0 }, dir: 0, width: 1, kind: 'l', turn: 'left', finish: { kind: 'wood', color: '#be9060' } }
    const mirrored = ok(insertClip(doc, extractGroup(doc, [{ kind: 'stair', id: 's' }]).clip, { centre: { x: 0, z: 0 }, mirror: 'z' }, { replace: true }))
    expect(mirrored.doc.stairs.s).toMatchObject({ dir: 0, turn: 'right' })
  })

  it('turns a stair only in quarter turns', () => {
    const doc = docWith({})
    doc.stairs.s = { id: 's', levelId: 'ground', at: { x: 1, z: 0 }, dir: 0, width: 1, finish: { kind: 'wood', color: '#be9060' } }
    const clip = extractGroup(doc, [{ kind: 'stair', id: 's' }]).clip
    expect(insertClip(doc, clip, { centre: { x: 0, z: 0 }, angle: Math.PI / 12 }, { replace: true })).toEqual({ error: QUARTER_ONLY })
  })

  it('mirrors a wall so each face keeps its finish and the door keeps its face', () => {
    const doc = room()
    doc.walls.n.finish.left = { kind: 'brick', color: 'clay' }
    const mirrored = ok(insertClip(doc, extractGroup(doc, walls(['n', 'e', 's', 'w'])).clip, { centre: { x: 2, z: 1.5 }, mirror: 'z' }, { replace: true })).doc
    const wall = mirrored.walls.n
    // The front wall now runs along z = 3; its left face still faces the room (+z before, -z now).
    expect(wall.a.z).toBe(3)
    const leftNormal = (w: Wall) => ({ x: w.b.z - w.a.z, z: -(w.b.x - w.a.x) })
    expect(Math.sign(leftNormal(doc.walls.n).z)).toBe(-Math.sign(leftNormal(wall).z))
    expect(wall.finish.left).toEqual({ kind: 'brick', color: 'clay' })
    const door = mirrored.openings.door
    expect(door.flip).toBe(false)
    // At x = 1 before; a mirror across z leaves x alone.
    const along = door.offset / arcLength(wall)
    expect(wall.a.x + (wall.b.x - wall.a.x) * along).toBeCloseTo(1)
  })

  it('mirrors twice back to the same house', () => {
    const doc = room()
    const centre = { x: 2, z: 1.5 }
    const once = ok(insertClip(doc, extractGroup(doc, walls(['n', 'e', 's', 'w'])).clip, { centre, mirror: 'x' }, { replace: true })).doc
    const twice = ok(insertClip(once, extractGroup(once, walls(['n', 'e', 's', 'w'])).clip, { centre, mirror: 'x' }, { replace: true })).doc
    expect(twice).toEqual(doc)
  })

  it('keeps a void wound the same way, so its railings stay outside', () => {
    const doc = docWith({})
    const nodes: Vec2[] = [{ x: 0, z: 0 }, { x: 3, z: 0 }, { x: 3, z: 2 }, { x: 0, z: 2 }]
    doc.levels.push({ id: 'up', height: 3 })
    doc.voids.v = { id: 'v', levelId: 'up', nodes, railing: true, railingFinish: { kind: 'metal', color: '#6e757d' } }
    const mirrored = ok(insertClip(doc, extractGroup(doc, [{ kind: 'void', id: 'v' }]).clip, { centre: { x: 1, z: 1 }, mirror: 'x' }, { replace: true })).doc
    expect(Math.sign(signedArea(mirrored.voids.v.nodes))).toBe(Math.sign(signedArea(nodes)))
  })

  for (const ridgeAlongFirstEdge of [true, false]) {
    it(`keeps each gable slope's pitch on its mirrored side (ridge along first edge: ${ridgeAlongFirstEdge})`, () => {
      const doc = docWith({})
      const nodes: Vec2[] = [{ x: 0, z: 0 }, { x: 4, z: 0 }, { x: 4, z: 3 }, { x: 0, z: 3 }]
      doc.roofs.r = {
        ...newRoof('r', { nodes, bulges: [0, 0, 0, 0] }, { levelId: 'ground', style: 'gable', pitchDeg: 30, pitchDegB: 50, ridgeAlongFirstEdge, overhang: 0.3, baseOffset: 0, slabThickness: 0.2 }),
        overhangs: [0.1, 0.2, 0.3, 0.4],
      }
      const slopeA = (r: HouseDoc['roofs'][string]) => {
        const f = gableFrame(r.nodes, r.pitchDeg, r.ridgeAlongFirstEdge, 0)
        return { x: Math.sign(-f.across.x) + 0, z: Math.sign(-f.across.z) + 0 }
      }
      const pitchFacing = (r: HouseDoc['roofs'][string], side: Vec2) => {
        const a = slopeA(r)
        return a.x === side.x && a.z === side.z ? r.pitchDeg : r.pitchDegB
      }
      for (const mirror of ['x', 'z'] as const) {
        const mirrored = ok(insertClip(doc, extractGroup(doc, [{ kind: 'roof', id: 'r' }]).clip, { centre: { x: 2, z: 1.5 }, mirror }, { replace: true })).doc.roofs.r
        const before = slopeA(doc.roofs.r)
        const side = mirror === 'x' ? { x: -before.x + 0, z: before.z } : { x: before.x, z: -before.z + 0 }
        expect(pitchFacing(mirrored, side)).toBe(30)
        // Each edge keeps its own overhang: the mirror of the edge at z = 0 (overhang 0.1) is at z = 3 or stays at z = 0.
        const edgeAt = (r: HouseDoc['roofs'][string], z: number) =>
          r.overhangs[r.nodes.findIndex((p, i) => p.z === z && r.nodes[(i + 1) % 4].z === z)]
        expect(edgeAt(mirrored, mirror === 'z' ? 3 : 0)).toBe(0.1)
      }
    })
  }
})

describe('turning and mirroring v15 roofs', () => {
  const nodes: Vec2[] = [{ x: 0, z: 0 }, { x: 4, z: 0 }, { x: 4, z: 3 }, { x: 0, z: 3 }]
  const roofDoc = (style: 'shed' | 'butterfly', patch: Partial<HouseDoc['roofs'][string]> = {}) => {
    const doc = docWith({})
    doc.roofs.r = {
      ...newRoof('r', { nodes, bulges: [0, 0, 0, 0] }, { levelId: 'ground', style, pitchDeg: 20, pitchDegB: 40, ridgeAlongFirstEdge: true, overhang: 0.3, baseOffset: 0, slabThickness: 0.2 }),
      ...patch,
    }
    return doc
  }
  const place = (doc: HouseDoc, placement: Placement) =>
    ok(insertClip(doc, extractGroup(doc, [{ kind: 'roof', id: 'r' }]).clip, placement, { replace: true })).doc.roofs.r
  /** The middle of a shed's high edge. */
  const highMiddle = (r: HouseDoc['roofs'][string]) => {
    const i = r.highEdge ?? 0
    const [a, b] = [r.nodes[i], r.nodes[(i + 1) % r.nodes.length]]
    return { x: (a.x + b.x) / 2 + 0, z: (a.z + b.z) / 2 + 0 }
  }

  it("moves a shed's high side to the mirrored edge", () => {
    // The high side is edge 1, along x = 4.
    const doc = roofDoc('shed', { highEdge: 1 })
    expect(highMiddle(doc.roofs.r)).toEqual({ x: 4, z: 1.5 })
    // Mirrored across x about x = 2, it is the edge along x = 0; across z it stays along x = 4.
    expect(highMiddle(place(doc, { centre: { x: 2, z: 1.5 }, mirror: 'x' }))).toEqual({ x: 0, z: 1.5 })
    expect(highMiddle(place(doc, { centre: { x: 2, z: 1.5 }, mirror: 'z' }))).toEqual({ x: 4, z: 1.5 })
    // High side on edge 0 (left out), mirrored across z: the edge at z = 3.
    expect(highMiddle(place(roofDoc('shed'), { centre: { x: 2, z: 1.5 }, mirror: 'z' }))).toEqual({ x: 2, z: 3 })
  })

  it("keeps a shed's high side on the same edge when turned", () => {
    const turned = place(roofDoc('shed', { highEdge: 1 }), { centre: { x: 2, z: 1.5 }, angle: Math.PI / 2 })
    expect(turned.highEdge).toBe(1)
    const p = placePoint({ x: 4, z: 1.5 }, { centre: { x: 2, z: 1.5 }, angle: Math.PI / 2 })
    expect(highMiddle(turned).x).toBeCloseTo(p.x, 9)
    expect(highMiddle(turned).z).toBeCloseTo(p.z, 9)
  })

  it("keeps each butterfly slope's pitch on its mirrored side, as a gable's", () => {
    const doc = roofDoc('butterfly')
    const slopeA = (r: HouseDoc['roofs'][string]) => {
      const f = gableFrame(r.nodes, r.pitchDeg, r.ridgeAlongFirstEdge, 0)
      return { x: Math.sign(-f.across.x) + 0, z: Math.sign(-f.across.z) + 0 }
    }
    const pitchFacing = (r: HouseDoc['roofs'][string], side: Vec2) => {
      const a = slopeA(r)
      return a.x === side.x && a.z === side.z ? r.pitchDeg : r.pitchDegB
    }
    const before = slopeA(doc.roofs.r)
    // Mirrored across z, slope A's side (20°) is the mirror of where it was.
    const mirrored = place(doc, { centre: { x: 2, z: 1.5 }, mirror: 'z' })
    expect(pitchFacing(mirrored, { x: before.x, z: -before.z + 0 })).toBe(20)
    expect([mirrored.pitchDeg, mirrored.pitchDegB].sort()).toEqual([20, 40])
  })
})

describe('pasting', () => {
  it('gives every object a new id and leaves the original', () => {
    const doc = room()
    const { clip } = extractGroup(doc, walls(['n', 'e', 's', 'w']))
    const pasted = ok(insertClip(doc, clip, move(0, 5), { freshIds: true })).doc
    expect(Object.keys(pasted.walls)).toHaveLength(8)
    expect(Object.keys(pasted.openings)).toHaveLength(2)
    expect(pasted.walls.n.a).toEqual({ x: 0, z: 0 })
  })

  it('is refused where a level it goes on is no longer there', () => {
    const doc = docWith({ t: [0, 0, 2, 0] })
    doc.levels.push({ id: 'up', height: 3 })
    doc.walls.t.levelId = 'up'
    const { clip } = extractGroup(doc, walls(['t']))
    expect(insertClip(doc, clip, move(0, 4), { freshIds: true })).not.toHaveProperty('error')
    expect(insertClip(docWith({}), clip, move(0, 4), { freshIds: true })).toEqual({ error: 'The storey this goes on is no longer there' })
    expect(insertClip(docWith({}), clip, move(0, 4), { freshIds: true, levels: { up: 'ground' } })).not.toHaveProperty('error')
  })

  it('leaves out an opening without its wall, and counts it', () => {
    const doc = room()
    expect(extractGroup(doc, [{ kind: 'opening', id: 'door' }]).leftOut).toBe(1)
  })

  it('keeps a tall wall in metres where the level it reached is missing', () => {
    const doc = docWith({ t: [0, 0, 2, 0] })
    doc.levels.push({ id: 'up', height: 3 })
    doc.walls.t.heightTo = 'up'
    const { clip } = extractGroup(doc, walls(['t']))
    const target = docWith({})
    const pasted = ok(insertClip(target, clip, move(0, 0), { freshIds: true })).doc
    const wall = Object.values(pasted.walls)[0]
    expect(wall.heightTo).toBeUndefined()
    expect(wall.height).toBeCloseTo(6.2)
  })
})
