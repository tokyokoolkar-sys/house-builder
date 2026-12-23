// v51 phase 5 (SPEC v51 rules 15, 16): a cone roof is cut at the face of a taller straight wall that meets it. A round
// low room of radius 2.5 (its eave out to 2.875) stands beside a block whose west wall is on x = 0, from z = 0 to 6: its
// eave only reaches the wall, or the room stands part in the block, its tip clear of the wall, in it or past it.
import { describe, expect, it } from 'vitest'
import '../../core/pick'
import { levelTop } from '../../core/levels'
import type { HouseDoc, RoofShape, Vec2 } from '../../core/types'
import { hostTops, showsAt, type ShownSurface } from '../shapes/knife/surfaces'
import { docWith, wall } from '../walls/testDocs'
import { BACK, FACE, turned, type Ends } from './lowerRoofSweep.cases'
import { columnsOf, openEdges } from './meshChecks'
import { roofFacesOf } from './roofEdges'
import { roofCutPieces, roofGeometry } from './roofGeometry'
import { newRoof } from './room'
import { roofCreases, roofSurfaces } from './surface'
import { toolChoices } from './toolChoices'

const RADIUS = 2.5
const EAVE = RADIUS + 0.075 + 0.3
const BLOCK: Ends[] = [[0, 0, 0, 6], [0, 6, 5, 6], [5, 6, 5, 0], [5, 0, 0, 0]]

function coneHouse(at: Vec2, lines: readonly Ends[], { own = false, angle = 0, patch = {} }: { own?: boolean; angle?: number; patch?: Partial<RoofShape> } = {}): HouseDoc {
  const doc = docWith({})
  doc.levels = [{ id: 'ground', height: 3 }, { id: 'l1', height: 2.8 }]
  lines.forEach(([ax, az, bx, bz], i) => {
    const [a, b] = [turned({ x: ax, z: az }, angle), turned({ x: bx, z: bz }, angle)]
    doc.walls[`t${i}`] = { ...wall(`t${i}`, [a.x, a.z, b.x, b.z]), ...(own ? { levelId: 'ground', heightTo: 'l1' } : { levelId: 'l1' }) }
  })
  const nodes = [turned({ x: at.x - RADIUS, z: at.z }, angle), turned({ x: at.x + RADIUS, z: at.z }, angle)]
  doc.roofs.r = { ...newRoof('r', { nodes, bulges: [RADIUS, RADIUS] }, { ...toolChoices(), levelId: 'ground', style: 'cone' }), overhangs: [0.3, 0.3], pitchDeg: 30, ...patch }
  return doc
}

const bareOf = (doc: HouseDoc): HouseDoc => ({ ...doc, walls: {} })
const meshOf = (doc: HouseDoc) => roofGeometry(doc.roofs.r, levelTop(doc, 'ground'), false, undefined, [], [], roofFacesOf(doc, doc.roofs.r))
const positions = (doc: HouseDoc) => Array.from(meshOf(doc).getAttribute('position').array)

/** Where, off by a hair from the lines it is cut along, the roof is over the plan and was before; each as the mesh is drawn. */
function readings(doc: HouseDoc, at: Vec2, angle: number) {
  const [surface, before, column] = [roofSurfaces(doc, doc.roofs.r), roofSurfaces(bareOf(doc), doc.roofs.r), columnsOf(meshOf(doc))]
  const wrong: unknown[] = []
  const gone: Vec2[] = []
  const stays: Vec2[] = []
  for (let i = 0; i < 60; i++)
    for (let k = 0; k < 60; k++) {
      const local = { x: at.x - 3.0131 + i * 0.1013, z: at.z - 3.0077 + k * 0.1019 }
      // The eave is drawn in straight pieces between the circle's points.
      if (Math.abs(Math.hypot(local.x - at.x, local.z - at.z) - EAVE) < 0.02) continue
      const p = turned(local, angle)
      const [now, was, drawn] = [surface(p), before(p), column(p)]
      if ((now === null) !== (drawn === null)) wrong.push([local, now, drawn])
      else if (now && drawn && (Math.abs(now.top - drawn.top) > 0.012 || Math.abs(now.under - drawn.under) > 1e-4)) wrong.push([local, now, drawn])
      else if (now && was && (now.top !== was.top || now.under !== was.under)) wrong.push([local, now, was])
      if (was) (now ? stays : gone).push(local)
    }
  return { wrong, gone, stays }
}

const PLACES: [string, Vec2][] = [
  ['only its eave reaching the wall', { x: -2.7, z: 3.1 }],
  ['its room part in the block', { x: -1.3, z: 3.1 }],
  ['its tip in the wall', { x: 0, z: 3.1 }],
  ['its tip past the wall', { x: 1, z: 3.1 }],
  ["over the block's corner", { x: -1.1, z: -0.6 }],
]
const VARIANTS = PLACES.flatMap(([name, at]) => [false, true].flatMap((own) => [0, 0.297].map((angle) => [`${name}${own ? ', the walls its own level\'s' : ''}${angle ? ', turned' : ''}`, at, own, angle] as const)))

describe('a cone roof at a taller wall (rule 15)', () => {
  it.each(VARIANTS)('ends at the face, %s', (_, at, own, angle) => {
    const doc = coneHouse(at, BLOCK, { own, angle })
    const { wrong, gone, stays } = readings(doc, at, angle)
    expect(wrong).toEqual([])
    // Gone in the block, its walls with it, and nowhere else.
    const inBlock = (p: Vec2) => p.x > FACE && p.x < 5 + BACK && p.z > FACE && p.z < 6 + BACK
    expect(gone.filter((p) => !inBlock(p))).toEqual([])
    expect(stays.filter(inBlock)).toEqual([])
    expect(gone.length).toBeGreaterThan(5)
    expect(stays.length).toBeGreaterThan(400)
    // One closed solid, for a cut.
    const mesh = meshOf(doc)
    const pieces = roofCutPieces(doc.roofs.r, mesh, levelTop(doc, 'ground'), [], [], roofFacesOf(doc, doc.roofs.r))
    expect([pieces.length, openEdges(pieces[0].solid)]).toEqual([1, 0])
    // Its cut is plumb: nothing of the mesh in the room behind the wall.
    const inside: Vec2[] = []
    const position = mesh.getAttribute('position').array
    for (let k = 0; k < position.length; k += 3) {
      const p = turned({ x: position[k], z: position[k + 2] }, -angle)
      if (p.x > FACE + 1e-4 && p.x < 5 && p.z > FACE + 1e-4 && p.z < 6) inside.push(p)
    }
    expect(inside).toEqual([])
  })

  it('lies as it did where it is not cut, its slope, its shingles and its edge', () => {
    const at = { x: -1.3, z: 3.1 }
    const [doc, bare] = [coneHouse(at, BLOCK), bareOf(coneHouse(at, BLOCK))]
    const faces = (d: HouseDoc) => {
      const mesh = meshOf(d)
      const [position, uv] = [mesh.getAttribute('position').array, mesh.getAttribute('uv').array]
      const out = new Set<string>()
      for (let v = 0; v < position.length / 3; v += 3) {
        const corners = [0, 1, 2].map((k) => [...position.slice((v + k) * 3, (v + k) * 3 + 3), ...uv.slice((v + k) * 2, (v + k) * 2 + 2)].map((n) => n.toFixed(4)).join())
        // Its slope alone: the level underside is laid out anew.
        if (corners.some((corner) => !corner.split(',')[1].startsWith('3.0000')) && [0, 1, 2].filter((k) => position[(v + k) * 3] < -1.4).length > 1) out.add(corners.sort().join('|'))
      }
      return out
    }
    const [now, was] = [faces(doc), faces(bare)]
    expect(now.size).toBeGreaterThan(10)
    expect([...now].filter((face) => !was.has(face))).toEqual([])
  })

  it('loses the eave past a wall standing alone as far as the wall runs, and keeps the room under it covered', () => {
    // The wall stands near the edge of the round room: only a strip of eave and of room is past it.
    const at = { x: -2.2, z: 3 }
    const { wrong, gone, stays } = readings(coneHouse(at, [[0, 2, 0, 4]]), at, 0)
    expect(wrong).toEqual([])
    const [inWall, past] = [(p: Vec2) => p.x > FACE && p.x < BACK && p.z > 2 && p.z < 4, (p: Vec2) => p.x > FACE && p.z > 2 && p.z < 4]
    const covered = (p: Vec2) => Math.hypot(p.x - at.x, p.z - at.z) < RADIUS - 0.01
    expect(gone.filter((p) => !past(p))).toEqual([])
    expect(stays.filter(inWall)).toEqual([])
    expect(gone.filter((p) => covered(p) && !inWall(p))).toEqual([])
    expect(stays.filter((p) => past(p) && Math.hypot(p.x - at.x, p.z - at.z) > RADIUS + 0.01)).toEqual([])
  })

  // What cuts it, the cone moved off round numbers and on: a wall by itself, two in an L, one that stops on the line through
  // the tip, one standing wholly in the cone toward the tip, and a block with a wall running off it.
  const CUTTERS: [string, Vec2, Ends[]][] = [
    ['a wall by itself', { x: -2.2, z: 3 }, [[0, 0, 0, 6]]],
    ['a wall by itself, off round numbers', { x: -2.1873, z: 3.0419 }, [[0, 0, 0, 6]]],
    ['a wall ending level with the tip', { x: -2.2, z: 3 }, [[0, 3, 0, 6]]],
    ['a short wall', { x: -2.2, z: 3 }, [[0, 2, 0, 4]]],
    ['two walls in an L', { x: -2.2, z: 3 }, [[0, 0, 0, 6], [0, 6, 5, 6]]],
    ['a wall inside it, toward the tip', { x: -2.2, z: 3 }, [[-3.6, 3.2, -2.9, 3.2]]],
    ['a wall through the tip', { x: -2.2, z: 3 }, [[-2.2, 0, -2.2, 6]]],
    ['a block and a wall off it', { x: -1.3, z: 3 }, [...BLOCK, [0, 2, -2, 2]]],
  ]
  it.each(CUTTERS.flatMap(([name, at, lines]) => [0, 0.297, Math.PI / 4].map((angle) => [`${name}, turned ${angle.toFixed(3)}`, at, lines, angle] as const)))('is one closed solid a cut can go through: %s', (_, at, lines, angle) => {
    const doc = coneHouse(at, lines, { angle })
    expect(roofFacesOf(doc, doc.roofs.r)![0].cuts).toBeDefined()
    const [piece] = roofCutPieces(doc.roofs.r, meshOf(doc), levelTop(doc, 'ground'), [], [], roofFacesOf(doc, doc.roofs.r))
    expect(openEdges(piece.solid)).toBe(0)
    const { wrong } = readings(doc, at, angle)
    expect(wrong).toEqual([])
  })

  it('stays whole where no straight taller wall meets it, under a round one, and in a room that covers all of it', () => {
    const at = { x: -3.2, z: 3 }
    const same = (doc: HouseDoc) => expect(positions(doc)).toEqual(positions(bareOf(doc)))
    same(coneHouse(at, BLOCK))
    // The tower goes on up: its round walls stand on the cone's own circle.
    const round = coneHouse({ x: 0, z: 0 }, [])
    round.walls.a = { ...wall('a', [-2.5, 0, 2.5, 0]), bulge: 2.5, levelId: 'l1' }
    round.walls.b = { ...wall('b', [2.5, 0, -2.5, 0]), bulge: 2.5, levelId: 'l1' }
    same(round)
    same(coneHouse({ x: 2.5, z: 3 }, [[0, 0, 0, 6], [0, 6, 5, 6], [5, 6, 5, 0], [5, 0, 0, 0]]))
    // A wall of its own level no taller than the level is.
    const low = coneHouse({ x: -1.3, z: 3 }, BLOCK, { own: true })
    for (const id of Object.keys(low.walls)) delete low.walls[id].heightTo
    same(low)
  })

  it('is cut by a wall of its own level only where the wall rises past it', () => {
    // At 50 degrees the cone stands 2.4 m over its base where the wall comes nearest its tip; at 30 degrees 1.2 m.
    const own = (pitchDeg: number, height: number) => {
      const doc = coneHouse({ x: -0.9, z: 3 }, BLOCK, { own: true, patch: { pitchDeg } })
      for (const id of Object.keys(doc.walls)) doc.walls[id] = { ...doc.walls[id], heightTo: undefined, height }
      return roofFacesOf(doc, doc.roofs.r)![0].cuts !== undefined
    }
    expect([own(30, 4), own(30, 5), own(50, 5), own(50, 5.8)]).toEqual([false, true, false, true])
  })

  it('tells the walls "up to roof" where it ends, and the knife where it is', () => {
    const at = { x: -1.3, z: 3.1 }
    const doc = coneHouse(at, BLOCK)
    const [a, b] = [{ x: -4, z: 3.1 }, { x: 1, z: 3.1 }]
    const creases = roofCreases(doc, doc.roofs.r, a, b).map((t) => +(a.x + (b.x - a.x) * t).toFixed(6))
    expect(creases).toContain(FACE)
    const [top] = hostTops(doc, { kind: 'roof', id: 'r' })
    const shown: ShownSurface = { ...top, gaps: [] }
    expect([{ x: -2.5, z: 3.1 }, { x: -0.2, z: 3.1 }, { x: 0.3, z: 3.1 }].map((p) => showsAt(shown, p))).toEqual([true, true, false])
  })
})
