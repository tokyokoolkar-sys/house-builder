// v36 (SPEC v36 rule 5): a pattern facade travels with its wall, and a screen railing as railings do.
import { describe, expect, it } from 'vitest'
import { copyText, parseClip } from '../../core/clipboard'
import { defaultPattern, shiftPattern } from '../../core/facadePattern'
import { extractGroup, insertClip } from '../../core/group'
import type { Facade, FacadePattern, HouseDoc, Railing } from '../../core/types'
import { houseView } from '../../core/view'
import { splitWall } from './graph'
import { healJoints, reversedWall } from './place'
import { at, docWith } from './testDocs'

const finish = { kind: 'painted' as const, color: 'chalk' as const }
const boards: Facade = { kind: 'boards', gap: 0.05, depth: 0.04, size: 0.15, spacing: 0.2, finish }
const layer = (pattern: FacadePattern): Facade => ({ kind: 'pattern', gap: 0.05, depth: 0.1, size: 0.05, spacing: 0.15, finish, pattern })
/** A pattern banded over 1..5 m with a point at 3 m and a curve from 0.5 m to 4 m. */
const placed = (): FacadePattern => ({
  ...defaultPattern(),
  band: { x0: 1, x1: 5, y0: 0.2, y1: 2.5 },
  rules: [
    { property: 'push', driver: { kind: 'point', x: 3, y: 1, radius: 1 }, min: 0, max: 0.05, ease: 'linear' },
    { property: 'turn', driver: { kind: 'curve', points: [{ x: 0.5, z: 0 }, { x: 4, z: 2 }], radius: 0.5 }, min: 0, max: 20, ease: 'out' },
  ],
})
const pointX = (layerOf: Facade | undefined) => (layerOf?.pattern?.rules[0].driver as { x: number }).x
const curveXs = (layerOf: Facade | undefined) => (layerOf?.pattern?.rules[1].driver as { points: { x: number }[] }).points.map((p) => p.x)

/** A 6 m wall, the placed pattern on its left face and boards on its right. */
function house(): HouseDoc {
  const doc = docWith({ w: [0, 0, 6, 0] })
  doc.walls.w.facade = { left: layer(placed()), right: boards }
  return doc
}

describe('a split wall’s pattern (SPEC v36 rule 5)', () => {
  it('each piece keeps the pattern, its band, point and curve measured from the piece’s start', () => {
    const doc = house()
    const ids = splitWall(doc, doc.walls.w, [at(2, 0)])!
    const [first, second] = ids.map((id) => doc.walls[id].facade?.left)
    expect(first?.pattern?.band).toEqual({ x0: 1, x1: 5, y0: 0.2, y1: 2.5 })
    expect(pointX(first)).toBe(3)
    expect(second?.pattern?.band).toEqual({ x0: -1, x1: 3, y0: 0.2, y1: 2.5 })
    expect(pointX(second)).toBe(1)
    expect(curveXs(second)).toEqual([-1.5, 2])
    expect(second?.pattern?.cell).toEqual(defaultPattern().cell)
  })

  it('drops the layer on a piece its band lies wholly off; the other side’s layer stays', () => {
    const doc = house()
    const ids = splitWall(doc, doc.walls.w, [at(2, 0), at(5.5, 0)])!
    expect(ids).toHaveLength(3)
    const last = doc.walls[ids[2]]
    expect(last.facade).toEqual({ right: boards })
    expect(doc.walls[ids[1]].facade?.left?.pattern?.band).toEqual({ x0: -1, x1: 3, y0: 0.2, y1: 2.5 })
  })

  it('a piece with no layer left on either side has no facade', () => {
    const doc = house()
    doc.walls.w.facade = { left: layer(placed()) }
    const ids = splitWall(doc, doc.walls.w, [at(5.5, 0)])!
    expect(doc.walls[ids[1]]).not.toHaveProperty('facade')
  })

  it('a point or curve wholly off a piece keeps its rule', () => {
    const doc = house()
    doc.walls.w.facade!.left = layer({ ...placed(), band: undefined })
    const ids = splitWall(doc, doc.walls.w, [at(4.5, 0)])!
    const second = doc.walls[ids[1]].facade?.left
    expect(pointX(second)).toBe(-1.5)
    expect(curveXs(second)).toEqual([-4, -0.5])
  })
})

describe('healing pieces with patterns (SPEC v36 rule 5)', () => {
  it('a split wall heals back into one, which takes the first piece’s layers', () => {
    const doc = house()
    const original = structuredClone(doc.walls.w.facade)
    splitWall(doc, doc.walls.w, [at(2, 0)])
    healJoints(doc, [at(2, 0)])
    expect(Object.keys(doc.walls)).toEqual(['w'])
    expect(doc.walls.w.facade).toEqual(original)
  })

  it('two walls whose patterns do not carry on across the joint stay two', () => {
    const doc = docWith({ a: [0, 0, 2, 0], b: [2, 0, 4, 0] })
    // The same numbers on both: measured from each wall's own start, the bands lie in other places.
    doc.walls.a.facade = { left: layer(placed()) }
    doc.walls.b.facade = { left: layer(placed()) }
    healJoints(doc, [at(2, 0)])
    expect(Object.keys(doc.walls).sort()).toEqual(['a', 'b'])
  })

  it('two walls carrying one pattern heal, the joined wall keeping the first’s layer', () => {
    const doc = docWith({ a: [0, 0, 2, 0], b: [2, 0, 4, 0] })
    doc.walls.a.facade = { left: layer(placed()) }
    doc.walls.b.facade = { left: layer(shiftPattern(placed(), -2)) }
    healJoints(doc, [at(2, 0)])
    expect(Object.keys(doc.walls)).toEqual(['a'])
    expect(doc.walls.a.facade).toEqual({ left: layer(placed()) })
  })

  it('a pattern beside no pattern stays two walls', () => {
    const doc = docWith({ a: [0, 0, 2, 0], b: [2, 0, 4, 0] })
    doc.walls.a.facade = { left: layer(defaultPattern()) }
    healJoints(doc, [at(2, 0)])
    expect(Object.keys(doc.walls).sort()).toEqual(['a', 'b'])
  })
})

describe('reversing, mirroring, copying and repeating a wall with a pattern', () => {
  it('a reversed wall swaps its sides, the pattern’s numbers unchanged', () => {
    const wall = house().walls.w
    const { wall: reversed } = reversedWall(wall, [])
    expect(reversed.facade).toEqual({ left: boards, right: layer(placed()) })
  })

  it('a mirrored wall keeps each layer with the finish of its face, the numbers unchanged', () => {
    const doc = house()
    doc.walls.w.finish = { left: { kind: 'brick', color: 'clay' }, right: { kind: 'plaster', color: 'chalk' } }
    const clip = extractGroup(doc, [{ kind: 'wall', id: 'w' }]).clip
    const res = insertClip(doc, clip, { centre: { x: 3, z: 0 }, mirror: 'x' }, { replace: true }) as { doc?: HouseDoc; problem?: string }
    const [wall] = Object.values(res.doc!.walls)
    const sideOf = (kind: string) => (wall.finish.left.kind === kind ? 'left' : 'right')
    expect(wall.facade?.[sideOf('brick')]).toEqual(layer(placed()))
    expect(wall.facade?.[sideOf('plaster')]).toEqual(boards)
  })

  it('copy and paste carry the whole pattern', () => {
    const doc = house()
    const parsed = parseClip(copyText(doc, [{ kind: 'wall', id: 'w' }])!.text)
    expect(parsed && 'clip' in parsed && parsed.clip.walls[0].facade).toEqual(doc.walls.w.facade)
  })

  it('each copy of a repeated wall carries the pattern', () => {
    const doc = house()
    doc.repeats.r = { id: 'r', members: [{ kind: 'wall', id: 'w' }], along: { x: 0, y: 0, z: 3 }, count: 3 }
    const copies = Object.values(houseView(doc).walls)
    expect(copies).toHaveLength(3)
    for (const copy of copies) expect(copy.facade).toEqual(doc.walls.w.facade)
  })
})

describe('a screen railing travels as railings do (SPEC v36 rule 14)', () => {
  const screen = (): Railing => ({
    id: 'r',
    levelId: 'ground',
    nodes: [{ x: 0, z: 0 }, { x: 3, z: 0 }, { x: 3, z: 2 }],
    kind: 'screen',
    height: 4,
    finish: { kind: 'metal', color: 'ink' },
    facade: layer(placed()),
  })

  it('copies with its layer', () => {
    const doc = docWith({})
    doc.railings.r = screen()
    const parsed = parseClip(copyText(doc, [{ kind: 'railing', id: 'r' }])!.text)
    expect(parsed && 'clip' in parsed && parsed.clip.railings).toEqual([screen()])
  })

  it('mirrors with its layer, its points in order', () => {
    const doc = docWith({})
    doc.railings.r = screen()
    const res = insertClip(doc, extractGroup(doc, [{ kind: 'railing', id: 'r' }]).clip, { centre: { x: 0, z: 0 }, mirror: 'x' }, { replace: true }) as { doc?: HouseDoc }
    const mirrored = res.doc!.railings.r
    expect(mirrored.kind).toBe('screen')
    expect(mirrored.facade).toEqual(screen().facade)
    expect(mirrored.nodes.map((p) => ({ x: p.x + 0, z: p.z + 0 }))).toEqual([{ x: 0, z: 0 }, { x: -3, z: 0 }, { x: -3, z: 2 }])
  })

  it('each copy of a repeated screen carries its layer', () => {
    const doc = docWith({})
    doc.railings.r = screen()
    doc.repeats.p = { id: 'p', members: [{ kind: 'railing', id: 'r' }], along: { x: 0, y: 0, z: 4 }, count: 2 }
    const copies = Object.values(houseView(doc).railings)
    expect(copies).toHaveLength(2)
    for (const copy of copies) expect(copy.facade).toEqual(screen().facade)
  })
})
