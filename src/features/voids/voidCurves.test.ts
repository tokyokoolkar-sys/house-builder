// v39 (SPEC v39 rules 1–7): curved and round voids in the model: the save, the slab hole (along a curved wall below
// too), points, groups, copies, repeats, snapping and the selection box.
import { beforeEach, describe, expect, it } from 'vitest'
import { WALL_THICKNESS } from '../../core/constants'
import { emptyDoc } from '../../core/doc'
import { DEFAULT_FINISH } from '../../core/finishes'
import { signedArea } from '../../core/geometry'
import { extractGroup, insertClip } from '../../core/group'
import { docText, parseDoc } from '../../core/save'
import { useHouse } from '../../core/store'
import type { HouseDoc, Vec2, Void } from '../../core/types'
import { boxSelection } from '../../scene/group/boxSelect'
import { addShapePoint } from '../../scene/placing/addPoint'
import { floorOutline, moveOutlineNode } from '../floors/floorOutline'
import { SLAB_PROUD, slabHoles } from '../floors/slab'
import { expandRepeats } from '../repeat/expand'
import { circleOf } from '../roofs/outline'
import { snapTargets } from '../snapping/objectSnap'
import { addWall, at, house, rect } from './testDocs'

const voidOf = (id: string, nodes: Vec2[], bulges?: number[]): Void => ({
  id,
  levelId: 'l1',
  nodes: nodes.map((p) => ({ ...p })),
  ...(bulges ? { bulges: [...bulges] } : {}),
  railing: true,
  railingFinish: DEFAULT_FINISH.steel(),
})
/** A round void: two points, two half circles. */
const round = (id: string, centre: Vec2, radius: number): Void =>
  voidOf(id, [at(centre.x - radius, centre.z), at(centre.x + radius, centre.z)], [radius, radius])

/** One bowed edge (edge 0 out by 0.4 m past z = -1.5) in the room's west half. */
const BOWED = () => voidOf('v', rect(-2.5, -1.5, -0.5, 0.5), [0.4, 0, 0, 0])

function withVoids(...voids: Void[]): HouseDoc {
  const doc = house()
  for (const v of voids) doc.voids[v.id] = v
  return doc
}

const area = (ring: readonly Vec2[]) => Math.abs(signedArea(ring))
/** The points as a sorted list, so two rings that start at different points compare. */
const sorted = (points: readonly Vec2[]) =>
  points.map((p) => [Math.round(p.x * 1e6) / 1e6 + 0, Math.round(p.z * 1e6) / 1e6 + 0]).sort((p, q) => p[0] - q[0] || p[1] - q[1])

describe('the save (rule 1)', () => {
  it('a curved void and a round void round-trip through save v24', () => {
    const doc = withVoids(BOWED(), round('o', at(1.5, 0), 0.6))
    const read = parseDoc(docText(doc)) as HouseDoc
    expect(read).not.toBeInstanceOf(Error)
    expect(read.version).toBe(24)
    expect(read.voids).toEqual(doc.voids)
  })

  it('a straight void saves no bulges, as before', () => {
    const doc = withVoids(voidOf('v', rect(-2, -1, -1, 1)))
    expect(JSON.parse(docText(doc)).voids.v).not.toHaveProperty('bulges')
  })

  it('reads a void’s bulges only from v24; before it a void still needs 3 points', () => {
    const saved = JSON.parse(docText(withVoids(BOWED())))
    saved.version = 23
    expect((parseDoc(JSON.stringify(saved)) as HouseDoc).voids.v).not.toHaveProperty('bulges')
    const roundOld = JSON.parse(docText(withVoids(round('o', at(1.5, 0), 0.6))))
    roundOld.version = 23
    expect(parseDoc(JSON.stringify(roundOld))).toBeInstanceOf(Error)
  })

  it('refuses a 2-point void whose edges are not both curved', () => {
    const saved = JSON.parse(docText(withVoids(round('o', at(1.5, 0), 0.6))))
    saved.voids.o.bulges = [0.6, 0]
    expect(parseDoc(JSON.stringify(saved))).toBeInstanceOf(Error)
  })
})

describe('the slab hole (rules 2 and 7)', () => {
  it('is the curved outline; a straight void’s is its points as before', () => {
    const bowed = BOWED()
    const straight = voidOf('s', rect(0.5, -1, 1.5, 1))
    const holes = slabHoles(withVoids(bowed, straight), 'l1')
    expect(holes.map(area)).toContainEqual(expect.closeTo(area(floorOutline(bowed)), 9))
    expect(area(floorOutline(bowed))).toBeGreaterThan(area(bowed.nodes) + 0.4)
    expect(holes).toContainEqual(straight.nodes)
  })

  it('a round void is a disc', () => {
    const holes = slabHoles(withVoids(round('o', at(1.5, 0), 0.6)), 'l1')
    expect(holes).toHaveLength(1)
    expect(area(holes[0])).toBeCloseTo(Math.PI * 0.36, 2)
  })

  it('over a round room below, it reaches the curved walls’ far face, judged at every point of the half circles', () => {
    const doc = emptyDoc()
    doc.levels = [
      { id: 'ground', height: 3 },
      { id: 'l1', height: 3 },
    ]
    // A ring of two half-circle walls of radius 2.5 below, and a round void on the same circle above.
    addWall(doc, 'n', 'ground', at(-2.5, 0), at(2.5, 0)).walls.n.bulge = 2.5
    addWall(doc, 's', 'ground', at(2.5, 0), at(-2.5, 0)).walls.s.bulge = 2.5
    doc.voids.o = round('o', at(0, 0), 2.5)
    const radii = (house: HouseDoc) => slabHoles(house, 'l1')[0].map((p) => Math.hypot(p.x, p.z))
    const far = 2.5 + WALL_THICKNESS / 2
    expect(Math.min(...radii(doc))).toBeGreaterThan(far - 0.002)
    expect(Math.max(...radii(doc))).toBeLessThan(far + SLAB_PROUD + 0.01)
    // Walls set off their line: the faces 0.125 and 0.025 from it. The far one is the same face all round, so every
    // point of the hole stands as far out, even by the ends of each half circle, where its chord runs across them.
    for (const id of ['n', 's']) doc.walls[id].offset = 0.05
    const offset = radii(doc)
    expect(Math.max(...offset) - Math.min(...offset)).toBeLessThan(0.005)
    expect(Math.min(...offset)).toBeGreaterThan(2.5 + 0.02)
  })
})

describe('points on a curved void (rule 4)', () => {
  beforeEach(() => {
    const doc = withVoids(voidOf('v', rect(-2, -1, 2, 1), [0.5, 0, -0.25, 0]), round('o', at(0, 0), 0.5))
    doc.floors.f = {
      id: 'f',
      levelId: 'l1',
      nodes: rect(-2, -1, 2, 1),
      bulges: [0.5, 0, -0.25, 0],
      finish: DEFAULT_FINISH.floor('oak'),
      height: 0,
      sideFinish: DEFAULT_FINISH.wall(),
    }
    useHouse.getState().load(doc)
  })

  it('a point added on a curved edge splits it into two arcs of the same circle, as a floor’s', () => {
    expect(addShapePoint('void', 'v', { x: 1, z: -1.4 })).toBe(true)
    expect(addShapePoint('floor', 'f', { x: 1, z: -1.4 })).toBe(true)
    const { voids, floors } = useHouse.getState().doc
    expect(voids.v.nodes).toEqual(floors.f.nodes)
    expect(voids.v.bulges).toEqual(floors.f.bulges)
    expect(voids.v.bulges).toHaveLength(5)
  })

  it('a point deleted joins its two edges into one straight edge, as a floor’s', () => {
    expect(useHouse.getState().deleteShapeNode('void', 'v', 1)).toBe(true)
    expect(useHouse.getState().deleteShapeNode('floor', 'f', 1)).toBe(true)
    const { voids, floors } = useHouse.getState().doc
    expect(voids.v.nodes).toEqual(floors.f.nodes)
    expect(voids.v.bulges).toEqual(floors.f.bulges)
  })

  it('a round void can’t lose a point, and stays round when one is dragged', () => {
    expect(useHouse.getState().deleteShapeNode('void', 'o', 0)).toBe(false)
    const o = useHouse.getState().doc.voids.o
    const moved = moveOutlineNode(o, 1, at(1, 0.5), useHouse.getState().doc)
    expect(circleOf(moved.nodes, moved.bulges ?? [])).not.toBeNull()
  })
})

describe('a curved void with a group, the clipboard and repeats (rule 6)', () => {
  const doc = withVoids(voidOf('v', rect(-2, -1, 0, 1), [0.5, 0.1, -0.25, 0]))
  const clip = extractGroup(doc, [{ kind: 'void', id: 'v' }]).clip
  const place = (placement: Parameters<typeof insertClip>[2], from = doc) => {
    const result = insertClip(from, clip, placement, { replace: true })
    if ('error' in result) throw new Error(result.error)
    return result.doc
  }

  it('keeps its bulges when moved and turned', () => {
    expect(place({ centre: { x: 0, z: 0 }, offset: { x: 1, z: 0.5 } }).voids.v.bulges).toEqual([0.5, 0.1, -0.25, 0])
    expect(place({ centre: { x: 0, z: 0 }, angle: Math.PI / 2 }).voids.v.bulges).toEqual([0.5, 0.1, -0.25, 0])
  })

  it('draws the mirror image of its curve when mirrored, and is itself again mirrored twice', () => {
    for (const mirror of ['x', 'z'] as const) {
      const once = place({ centre: { x: -1, z: 0 }, mirror })
      const flip = (p: Vec2) => (mirror === 'x' ? { x: -2 - p.x, z: p.z } : { x: p.x, z: -p.z })
      expect(sorted(floorOutline(once.voids.v))).toEqual(sorted(floorOutline(doc.voids.v).map(flip)))
      const again = insertClip(once, extractGroup(once, [{ kind: 'void', id: 'v' }]).clip, { centre: { x: -1, z: 0 }, mirror }, { replace: true })
      if ('error' in again) throw new Error(again.error)
      expect(again.doc.voids.v).toEqual(doc.voids.v)
    }
  })

  it('pastes with its bulges', () => {
    const pasted = insertClip(doc, clip, { centre: { x: 0, z: 0 }, offset: { x: 2.5, z: 0 } }, { freshIds: true })
    if ('error' in pasted) throw new Error(pasted.error)
    const copies = Object.values(pasted.doc.voids).filter((v) => v.id !== 'v')
    expect(copies).toHaveLength(1)
    expect(copies[0].bulges).toEqual([0.5, 0.1, -0.25, 0])
  })

  it('gives every repeat copy its bulges', () => {
    const repeated = structuredClone(doc)
    repeated.repeats.r = { id: 'r', members: [{ kind: 'void', id: 'v' }], along: { x: 2.2, y: 0, z: 0 }, count: 2 }
    const copies = Object.values(expandRepeats(repeated).voids).filter((v) => v.id !== 'v')
    expect(copies).toHaveLength(1)
    expect(copies[0].bulges).toEqual([0.5, 0.1, -0.25, 0])
  })
})

describe('snapping and the selection box (rule 2)', () => {
  it('offers a curved void edge’s middle to the snap, its corners still at its points', () => {
    const targets = snapTargets(withVoids(BOWED()), 'l1').filter((t) => t.kind === 'point' && t.owner === 'v')
    const mids = targets.filter((t) => t.kind === 'point' && t.mark === 'mid')
    expect(mids).toHaveLength(1)
    expect(mids[0].kind === 'point' && mids[0].at.z).toBeCloseTo(-1.9, 9)
    expect(targets.filter((t) => t.kind === 'point' && t.mark === 'corner')).toHaveLength(4)
  })

  it('takes a curved void only when its curve lies inside the box', () => {
    const doc = withVoids(BOWED())
    // Straight down onto the plan: a point's screen spot is its x and z.
    const project = ({ x, z }: { x: number; z: number }) => ({ x, y: z })
    const box = (top: number) => ({ left: -3, top, right: 0, bottom: 1 })
    expect(boxSelection(doc, 'l1', box(-1.6), project)).toEqual([])
    expect(boxSelection(doc, 'l1', box(-2), project)).toEqual([{ kind: 'void', id: 'v' }])
  })
})
