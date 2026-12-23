// v42 (save v26, SPEC v42 R6): a railing placed on an edge with one click is saved linked to it; a file before v26 links
// nothing, and a link to an edge the file does not have is dropped as it is read, never refused.
import { describe, expect, it } from 'vitest'
import { SLAB_THICKNESS } from './constants'
import { DEFAULT_FINISH } from './finishes'
import { emptyDoc } from './doc'
import { docText, parseDoc } from './save'
import { extractGroup, insertClip } from './group'
import { useHouse } from './store'
import type { FloorShape, HouseDoc, Railing, RailingAlong, RoofShape, Vec2, Wall } from './types'
import { alongEdge, followEdges } from '../features/railings/railingFollow'
import { healJoints, reversedWall } from '../features/walls/place'
import { splitWall } from '../features/walls/graph'

type Raw = Record<string, unknown>
const raw = (doc: HouseDoc): Raw => JSON.parse(docText(doc)) as Raw
const read = (value: unknown): HouseDoc => {
  const doc = parseDoc(JSON.stringify(value))
  if (doc instanceof Error) throw doc
  return doc
}

const at = (x: number, z: number): Vec2 => ({ x, z })
const square = () => [at(0, 0), at(4, 0), at(4, 3), at(0, 3)]
const floor = (): FloorShape => ({ id: 'f', levelId: 'ground', nodes: square(), finish: { kind: 'oak', color: '#b98a5e' }, height: 0, sideFinish: { kind: 'plaster', color: 'chalk' } }) as FloorShape
const flatRoof = (): RoofShape => ({
  id: 't',
  levelId: 'ground',
  nodes: square(),
  bulges: [0, 0, 0, 0],
  style: 'flat',
  pitchDeg: 35,
  pitchDegB: 35,
  ridgeAlongFirstEdge: true,
  overhangs: [0, 0, 0, 0],
  baseOffset: 0,
  slabThickness: SLAB_THICKNESS,
  slopes: { kind: 'membrane', color: '#b9ab97' },
  ends: { kind: 'plaster', color: '#a0927f' },
})
const linked = (along: RailingAlong, nodes = [at(4, 0), at(4, 3)]): Railing => ({ id: 'r', levelId: 'ground', nodes, kind: 'bars', height: 1, finish: DEFAULT_FINISH.steel(), along })

/** A house with floor f, flat roof t and railing r on floor f's edge 1. */
function house(along: RailingAlong = { kind: 'floor', id: 'f', edge: 1 }): HouseDoc {
  const doc = emptyDoc()
  doc.floors.f = floor()
  doc.roofs.t = flatRoof()
  doc.railings.r = linked(along)
  return doc
}

describe('save v26: a railing linked to an edge (SPEC v42 R6)', () => {
  it('round-trips its link', () => {
    const value = raw(house())
    expect(value.version).toBe(33)
    expect(((value.railings as Raw).r as Raw).along).toEqual({ kind: 'floor', id: 'f', edge: 1 })
    expect(raw(read(value))).toEqual(value)
  })

  it('a file before v26 links nothing, even with a link in it', () => {
    const back = read({ ...raw(house()), version: 25 })
    expect(back.version).toBe(33)
    expect(back.railings.r).not.toHaveProperty('along')
    expect(back.railings.r.nodes).toEqual([at(4, 0), at(4, 3)])
  })

  const stale: [string, (d: HouseDoc) => void, Raw | undefined][] = [
    ['its floor gone', (d) => void delete d.floors.f, undefined],
    ['its edge past the outline’s last', (d) => void (d.railings.r.along!.edge = 4), undefined],
    ['on another level', (d) => void d.levels.push({ id: 'l1', height: 3 }), { levelId: 'l1' }],
    ['a roof that is not flat', (d) => void (d.roofs.t.style = 'hip'), { along: { kind: 'roof', id: 't', edge: 0 } }],
  ]
  it.each(stale)('a link with %s is dropped, the railing kept as it is', (_, change, patch) => {
    const doc = house()
    change(doc)
    const value = raw(doc)
    if (patch) Object.assign((value.railings as Record<string, Raw>).r, patch)
    const back = read(value)
    expect(back.railings.r).not.toHaveProperty('along')
    expect(back.railings.r.nodes).toEqual([at(4, 0), at(4, 3)])
  })

  it.each([
    ['a negative edge', { kind: 'floor', id: 'f', edge: -1 }],
    ['a fractional edge', { kind: 'floor', id: 'f', edge: 1.5 }],
    ['a wall', { kind: 'wall', id: 'f', edge: 1 }],
    ['no id', { kind: 'floor', edge: 1 }],
    ['not an object', 'floor f'],
  ])('a link that is not well formed (%s) is dropped, and the file still opens', (_, along) => {
    const value = raw(house())
    ;((value.railings as Record<string, Raw>).r as Raw).along = along
    expect(read(value).railings.r).not.toHaveProperty('along')
  })
})

describe('links through a paste, a move and a mirror (SPEC v42 R6)', () => {
  const inserted = (doc: HouseDoc, picked: Parameters<typeof extractGroup>[1], placement: Parameters<typeof insertClip>[2], options: Parameters<typeof insertClip>[3]) => {
    const res = insertClip(doc, extractGroup(doc, picked).clip, placement, options) as { doc?: HouseDoc; error?: string }
    if (!res.doc) throw new Error(res.error ?? 'refused')
    // As the commit settles it.
    followEdges(doc, res.doc)
    return res.doc
  }
  const both = [{ kind: 'floor', id: 'f' }, { kind: 'railing', id: 'r' }] as const

  it('pasted with its floor: linked to the pasted floor', () => {
    const doc = house()
    const next = inserted(doc, [...both], { centre: at(2, 1.5), offset: at(6, 0) }, { freshIds: true })
    const pasted = Object.values(next.railings).find((r) => r.id !== 'r')!
    const pastedFloor = Object.values(next.floors).find((f) => f.id !== 'f')!
    expect(pasted.along).toEqual({ kind: 'floor', id: pastedFloor.id, edge: 1 })
    expect(next.railings.r.along).toEqual({ kind: 'floor', id: 'f', edge: 1 })
  })

  it('pasted without its floor: a free railing', () => {
    const next = inserted(house(), [{ kind: 'railing', id: 'r' }], { centre: at(4, 1.5), offset: at(6, 0) }, { freshIds: true })
    const pasted = Object.values(next.railings).find((r) => r.id !== 'r')!
    expect(pasted).not.toHaveProperty('along')
  })

  it('a curved edge or an overhung roof’s edge moved, pasted or mirrored with its railing: still linked, on it exactly (review)', () => {
    // A paste rounds every point to 0.1 mm, the arc's samples and the overhang's corners each on their own.
    const curved = house()
    curved.floors.f.bulges = [0, 0.8, 0, 0]
    curved.railings.r.nodes = alongEdge(curved, { kind: 'floor', id: 'f', edge: 1 })!.nodes
    const roofed = house({ kind: 'roof', id: 't', edge: 1 })
    roofed.roofs.t = { ...roofed.roofs.t, nodes: [at(0, 0), at(4, 0), at(5, 3), at(0, 3)], overhangs: [0.3, 0.3, 0.3, 0.3] }
    roofed.railings.r = { ...roofed.railings.r, nodes: alongEdge(roofed, { kind: 'roof', id: 't', edge: 1 })!.nodes, base: 3.2 }
    const cases: [HouseDoc, 'floor' | 'roof', string][] = [[curved, 'floor', 'f'], [roofed, 'roof', 't']]
    for (const [doc, kind, id] of cases) {
      const picked = [{ kind, id }, { kind: 'railing', id: 'r' }] as Parameters<typeof extractGroup>[1]
      for (const [placement, options] of [
        [{ centre: at(0, 0), offset: at(0.37, 0.11) }, { replace: true }],
        [{ centre: at(2, 1.5), mirror: 'x' }, { replace: true }],
      ] as const) {
        const next = inserted(doc, picked, placement, options)
        expect(next.railings.r.along?.id).toBe(id)
        // On its edge exactly, in its own direction.
        const edge = alongEdge(next, next.railings.r.along!)!.nodes
        expect([edge, [...edge].reverse()]).toContainEqual(next.railings.r.nodes)
      }
      const pasted = inserted(doc, picked, { centre: at(0, 0), offset: at(6.37, 0.11) }, { freshIds: true })
      expect(Object.values(pasted.railings).find((r) => r.id !== 'r')?.along).toBeDefined()
    }
  })

  it('its floor mirrored in place without it: the railing goes with its edge', () => {
    const next = inserted(house(), [{ kind: 'floor', id: 'f' }], { centre: at(2, 1.5), mirror: 'x' }, { replace: true })
    expect(next.railings.r.along).toEqual({ kind: 'floor', id: 'f', edge: 3 })
    expect(next.railings.r.nodes.map((p) => at(p.x + 0, p.z + 0))).toEqual([at(0, 0), at(0, 3)])
  })

  it('mirrored in place with its floor: still linked, on the mirrored edge', () => {
    const next = inserted(house(), [...both], { centre: at(2, 1.5), mirror: 'x' }, { replace: true })
    expect(next.railings.r.along).toEqual({ kind: 'floor', id: 'f', edge: 3 })
    expect(next.railings.r.nodes.map((p) => at(p.x + 0, p.z + 0))).toEqual([at(0, 0), at(0, 3)])
  })
})

describe('the store settles links in each commit (SPEC v42 R6)', () => {
  it('a node of its edge dragged: the railing follows in the same undo step, and undo puts both back', () => {
    useHouse.getState().load(house())
    useHouse.getState().commit('Move floor point', (d) => void (d.floors.f.nodes[2] = at(5, 3)))
    expect(useHouse.getState().doc.railings.r.nodes).toEqual([at(4, 0), at(5, 3)])
    useHouse.getState().undo()
    expect(useHouse.getState().doc.floors.f.nodes[2]).toEqual(at(4, 3))
    expect(useHouse.getState().doc.railings.r.nodes).toEqual([at(4, 0), at(4, 3)])
  })

  it('a doc opened with a railing off its edge: the link lets go and nothing moves', () => {
    const doc = house()
    doc.railings.r.nodes = [at(4.2, 0), at(4.2, 3)]
    useHouse.getState().load(doc)
    expect(useHouse.getState().doc.railings.r).toMatchObject({ nodes: [at(4.2, 0), at(4.2, 3)] })
    expect(useHouse.getState().doc.railings.r).not.toHaveProperty('along')
  })
})

// v42 phase 4 (save v26, SPEC v42 P1, P4): a wall's ends and top, painted, are saved on the wall; a file before v26
// paints none, whatever it holds.
describe('save v26: a wall’s painted ends and top (SPEC v42 P1)', () => {
  const oak = { kind: 'wood', color: '#8a6a4a' } as const
  const brick = { kind: 'brick', color: '#9a5a44', texture: { id: 'red_brick_03', scale: 1, turn: 0 } } as const
  const walled = (fields: Partial<Wall> = {}): HouseDoc => {
    const doc = emptyDoc()
    doc.walls.w = { id: 'w', levelId: 'ground', a: at(0, 0), b: at(4, 0), bulge: 0, finish: { left: DEFAULT_FINISH.wall(), right: DEFAULT_FINISH.wall('sage') }, ...fields } as Wall
    return doc
  }

  it('round-trips them, a texture included', () => {
    const value = raw(walled({ ends: oak, top: brick }))
    expect((value.walls as Raw).w).toMatchObject({ ends: oak, top: brick })
    expect(raw(read(value))).toEqual(value)
  })

  it('a wall painting neither saves neither', () => {
    expect((raw(walled()).walls as Raw).w).not.toHaveProperty('ends')
    expect((raw(walled()).walls as Raw).w).not.toHaveProperty('top')
  })

  it('a file before v26 paints none, even with them in it', () => {
    const back = read({ ...raw(walled({ ends: oak, top: brick })), version: 25 })
    expect(back.walls.w).not.toHaveProperty('ends')
    expect(back.walls.w).not.toHaveProperty('top')
  })

  it('a malformed one is refused as any finish is', () => {
    expect(parseDoc(JSON.stringify({ ...raw(walled()), walls: { w: { ...((raw(walled()).walls as Raw).w as Raw), ends: { kind: 3 } } } }))).toBeInstanceOf(Error)
  })

  it('copied and pasted, moved or mirrored, the wall keeps them (P4)', () => {
    const doc = walled({ ends: oak, top: brick })
    for (const [placement, options] of [
      [{ centre: at(2, 0), offset: at(0, 6) }, { freshIds: true }],
      [{ centre: at(2, 0), mirror: 'x' }, { replace: true }],
    ] as const) {
      const res = insertClip(doc, extractGroup(doc, [{ kind: 'wall', id: 'w' }]).clip, placement, options) as { doc?: HouseDoc; error?: string }
      expect(res.error).toBeUndefined()
      for (const wall of Object.values(res.doc!.walls)) expect(wall).toMatchObject({ ends: oak, top: brick })
    }
  })

  it('split, both pieces keep them (P4)', () => {
    const doc = walled({ ends: oak, top: brick })
    expect(splitWall(doc, doc.walls.w, [at(2, 0)])).toHaveLength(2)
    expect(Object.values(doc.walls)).toEqual([expect.objectContaining({ ends: oak, top: brick }), expect.objectContaining({ ends: oak, top: brick })])
  })

  it('turned round, the wall keeps them; walls painted differently stay two where they meet, alike they join (P4)', () => {
    expect(reversedWall(walled({ ends: oak, top: brick }).walls.w, []).wall).toMatchObject({ ends: oak, top: brick })
    const pair = (second: Partial<Wall>) => {
      const doc = walled({ b: at(2, 0), ends: oak })
      doc.walls.v = { ...doc.walls.w, id: 'v', a: at(2, 0), b: at(4, 0), ...second }
      healJoints(doc, [at(2, 0)])
      return Object.values(doc.walls)
    }
    expect(pair({ ends: brick })).toHaveLength(2)
    expect(pair({ ends: undefined })).toHaveLength(2)
    expect(pair({})).toEqual([expect.objectContaining({ a: at(0, 0), b: at(4, 0), ends: oak })])
  })
})
