// v56 (save v36, SPEC v56 rules 2, 3 and 5): the paint of one slab's edge and of one hole's rim in the file, and through everything
// that carries its part about: copy, paste, mirror, turn, saved parts and repeats.
import { describe, expect, it } from 'vitest'
import { expandRepeats } from '../features/repeat/expand'
import { savePart } from '../features/repeat/parts'
import { copyText, parseClip } from './clipboard'
import { emptyDoc } from './doc'
import { DEFAULT_FINISH } from './finishes'
import { extractGroup, insertClip, type Placement } from './group'
import { docText, parseDoc } from './save'
import type { FloorShape, FreeShape, HouseDoc, RoomFinish, Selection, Stair, Void, WallFinish } from './types'

type Raw = Record<string, unknown>
const read = (value: unknown): HouseDoc => {
  const doc = parseDoc(JSON.stringify(value))
  if (doc instanceof Error) throw doc
  return doc
}
const why = (value: unknown): string => {
  const doc = parseDoc(JSON.stringify(value))
  return doc instanceof Error ? doc.message : ''
}

const EDGE: WallFinish = { kind: 'brick', color: 'sage' }
const RIM: WallFinish = { kind: 'wood', color: 'rose', texture: { id: 'oak_veneer_01', scale: 1.5, turn: 1 } }
const at = (x: number, z: number) => ({ x, z })

const floor: FloorShape = { id: 'f', levelId: 'l1', nodes: [at(0, 0), at(2, 0), at(2, 2)], finish: DEFAULT_FINISH.floor(), height: 0, sideFinish: DEFAULT_FINISH.wall(), edge: EDGE }
const hole: Void = { id: 'v', levelId: 'l1', nodes: [at(-5, 5), at(-3, 5), at(-3, 7)], railing: false, railingFinish: DEFAULT_FINISH.steel(), rim: RIM }
const stair: Stair = { id: 's', levelId: 'ground', at: at(-3, -3), dir: 0, width: 1, finish: DEFAULT_FINISH.stair(), rim: RIM }
const room: RoomFinish = { id: 'r', levelId: 'l1', at: at(5, 5), floor: DEFAULT_FINISH.floor(), ceiling: DEFAULT_FINISH.wall(), edge: EDGE }
const cut: FreeShape = { id: 'c', levelId: 'ground', kind: 'box', mode: 'cut', at: at(4, -4), lift: 2, size: { x: 1, y: 2, z: 1 }, rotation: { yaw: 0, pitch: 0, roll: 0 } as FreeShape['rotation'], finish: DEFAULT_FINISH.wall(), rims: { '0': EDGE, '1': RIM } }

function house(): HouseDoc {
  const doc = emptyDoc()
  doc.levels.push({ id: 'l1', height: 2.8 })
  Object.assign(doc, { floors: { f: floor }, voids: { v: hole }, stairs: { s: stair }, rooms: { r: room }, shapes: { c: cut } })
  return structuredClone(doc)
}
const raw = (): Raw & Record<'floors' | 'voids' | 'stairs' | 'rooms' | 'shapes', Record<string, Raw>> => JSON.parse(docText(house())) as never

describe('save v36', () => {
  it('a new house is v36, and every paint reads back as written', () => {
    expect(emptyDoc().version).toBe(36)
    expect(read(raw())).toEqual(house())
  })

  it('a house without them has none', () => {
    const plain = raw()
    for (const [kind, id, field] of [['floors', 'f', 'edge'], ['voids', 'v', 'rim'], ['stairs', 's', 'rim'], ['rooms', 'r', 'edge'], ['shapes', 'c', 'rims']] as const) delete plain[kind][id][field]
    const doc = read(plain)
    for (const one of [doc.floors.f, doc.voids.v, doc.stairs.s, doc.rooms.r, doc.shapes.c]) for (const field of ['edge', 'rim', 'rims']) expect(Object.hasOwn(one, field)).toBe(false)
  })

  it('an older file reads none of them', () => {
    const doc = read({ ...raw(), version: 35 })
    expect([doc.floors.f.edge, doc.voids.v.rim, doc.stairs.s.rim, doc.rooms.r.edge, doc.shapes.c.rims]).toEqual([undefined, undefined, undefined, undefined, undefined])
  })

  it.each([['floors', 'f', 'edge'], ['voids', 'v', 'rim'], ['stairs', 's', 'rim'], ['rooms', 'r', 'edge']] as const)('a wrong paint in %s is refused by name, as every finish is', (kind, id, field) => {
    const wrong = raw()
    wrong[kind][id][field] = { kind: 'lava', color: 'sage' }
    expect(why(wrong)).toContain(`${kind}.${id}.${field}.kind`)
    wrong[kind][id][field] = 'sage'
    expect(why(wrong)).toContain(`${kind}.${id}.${field}`)
  })

  it("a cut's rims: one that names no level is dropped, a wrong paint is refused, a solid has none", () => {
    const odd = raw()
    odd.shapes.c.rims = { '-1': EDGE, '01': EDGE, '1.5': EDGE, up: EDGE, '99': EDGE }
    expect(read(odd).shapes.c.rims).toEqual({ '-1': EDGE })
    odd.shapes.c.rims = { up: EDGE }
    expect(Object.hasOwn(read(odd).shapes.c, 'rims')).toBe(false)
    odd.shapes.c.rims = { '0': { kind: 'lava', color: 'sage' } }
    expect(why(odd)).toContain('shapes.c.rims.0.kind')
    odd.shapes.c.rims = [EDGE]
    expect(why(odd)).toContain('shapes.c.rims')
    const solid = raw()
    solid.shapes.c.mode = 'solid'
    expect(Object.hasOwn(read(solid).shapes.c, 'rims')).toBe(false)
  })
})

describe('the paint of an edge or a rim goes with its part (rule 5)', () => {
  const everything: Selection[] = [
    { kind: 'floor', id: 'f' },
    { kind: 'void', id: 'v' },
    { kind: 'stair', id: 's' },
    { kind: 'shape', id: 'c' },
    { kind: 'room', id: 'r', levelId: 'l1', at: at(5, 5) },
  ]
  const worn = (doc: Pick<HouseDoc, 'floors' | 'voids' | 'stairs' | 'shapes' | 'rooms'>) => ({
    floors: Object.values(doc.floors).map((one) => one.edge),
    voids: Object.values(doc.voids).map((one) => one.rim),
    stairs: Object.values(doc.stairs).map((one) => one.rim),
    rooms: Object.values(doc.rooms).map((one) => one.edge),
    shapes: Object.values(doc.shapes).map((one) => one.rims),
  })
  const one = worn(house())
  const twice = Object.fromEntries(Object.entries(one).map(([kind, paints]) => [kind, [...paints, ...paints]]))

  it('copied and pasted, on its own level or another', () => {
    const doc = house()
    const text = copyText(doc, everything)!.text
    const parsed = parseClip(text)
    if (!parsed || !('clip' in parsed)) throw new Error('no clip')
    const pasted = insertClip(doc, parsed.clip, { centre: at(0, 0), offset: at(1, 1) }, { freshIds: true })
    if ('error' in pasted) throw new Error(pasted.error)
    expect(worn(pasted.doc)).toEqual(twice)
    doc.levels.push({ id: 'l2', height: 2.8 })
    const higher = insertClip(doc, parsed.clip, { centre: at(0, 0) }, { freshIds: true, levels: { ground: 'l1', l1: 'l2' } })
    if ('error' in higher) throw new Error(higher.error)
    expect(worn(higher.doc)).toEqual(twice)
    expect(savePart('all', text).text).toBe(text)
  })

  it.each<[string, Placement]>([
    ['moved', { centre: at(0, 0), offset: at(1, 0) }],
    ['turned', { centre: at(0, 0), angle: Math.PI / 2 }],
    ['mirrored', { centre: at(0, 0), mirror: 'x' }],
  ])('%s', (_, placement) => {
    const doc = house()
    const placed = insertClip(doc, extractGroup(doc, everything).clip, placement, { replace: true })
    if ('error' in placed) throw new Error(placed.error)
    expect(worn(placed.doc)).toEqual(one)
  })

  it('repeated (a cut and a room never are)', () => {
    const doc = house()
    const members = everything.filter((s) => s.kind !== 'room' && s.kind !== 'shape').map(({ kind, id }) => ({ kind, id })) as HouseDoc['repeats'][string]['members']
    const shown = expandRepeats({ ...doc, repeats: { q: { id: 'q', members, along: { x: 0, y: 0, z: 1 }, count: 2 } } })
    expect(worn(shown)).toEqual({ ...twice, rooms: one.rooms, shapes: one.shapes })
  })
})
