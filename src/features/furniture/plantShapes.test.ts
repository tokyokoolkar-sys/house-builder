// v52: which plant a piece is: its shape and its seed, through placing, copying, repeating, editing and saving.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { copyText, parseClip } from '../../core/clipboard'
import { emptyDoc } from '../../core/doc'
import { insertClip, type Clip } from '../../core/group'
import { docText, parseDoc } from '../../core/save'
import { useHouse } from '../../core/store'
import type { Furniture, FurnitureKind, HouseDoc, Repeat } from '../../core/types'
import { houseView } from '../../core/view'
import { regrowPlant, setPlantShape } from './furnitureEdit'
import { furnitureGeometry, geometryKey } from './furnitureGeometry'
import { newFurniture } from './furnitureKinds'
import { firstShape, plantForm, plantSeed, plantShapes, SHAPE_LABELS } from './plantShapes'

const piece = (kind: FurnitureKind, id: string, at = { x: 0, z: 0 }): Furniture => newFurniture(kind, at, 'ground', 0, id)
const house = (...pieces: Furniture[]): HouseDoc => ({ ...emptyDoc(), furniture: Object.fromEntries(pieces.map((p) => [p.id, p])) })
const now = () => useHouse.getState().doc

describe('the plant a piece is (SPEC v52 rules 2, 7)', () => {
  it('every kind of plant but the hedge has its shapes, its own first among them, each with a name', () => {
    for (const kind of ['tree', 'small-tree', 'shrub', 'planter']) {
      expect(plantShapes(kind)).toContain(firstShape(kind))
      for (const shape of plantShapes(kind)) expect(SHAPE_LABELS[shape]).toBeTruthy()
    }
    expect(plantShapes('hedge')).toEqual([])
    expect(plantShapes('sofa-3')).toEqual([])
  })

  it('a shape that is not its kind\'s is as if not said', () => {
    expect(plantForm({ kind: 'tree', shape: 'grass' })).toBe('broad')
    expect(plantForm({ kind: 'small-tree' })).toBe('stems')
    expect(plantForm({ kind: 'hedge', shape: 'palm' })).toBe('hedge')
  })

  it('two trees are two trees, and one tree is the same one every time', () => {
    const [a, b] = [piece('tree', 'a'), piece('tree', 'b')]
    expect(furnitureGeometry(a)).not.toBe(furnitureGeometry(b))
    const moved: Furniture = { ...a, at: { x: 5, z: 5 }, rotationDeg: 40 }
    expect(furnitureGeometry(a)).toBe(furnitureGeometry(moved))
    expect(plantSeed(a)).toBe(plantSeed(structuredClone(a)))
  })

  it('a sofa is the same geometry whatever its id', () => {
    expect(geometryKey(piece('sofa-3', 'a'))).toBe(geometryKey(piece('sofa-3', 'b')))
  })
})

describe('a garden of more plants than the memo keeps', () => {
  it('is grown once: what is still in use is found again', () => {
    const garden = Array.from({ length: 120 }, (_, i) => piece('planter', `p${i}`))
    const drawn = garden.map(furnitureGeometry)
    const freed = drawn.map((geometry) => vi.spyOn(geometry, 'dispose'))
    expect(garden.map(furnitureGeometry).every((geometry, i) => geometry === drawn[i])).toBe(true)
    // Nor is any of it taken off the graphics card for having been looked up.
    for (const dispose of freed) expect(dispose).not.toHaveBeenCalled()
  })

  it('a long resize leaves no body behind on the graphics card but the last few', () => {
    let freed = 0
    const steps = Array.from({ length: 80 }, (_, i) => furnitureGeometry({ ...piece('shrub', 'long'), width: 0.5 + i / 100 }))
    for (const step of steps) step.addEventListener('dispose', () => freed++)
    for (let i = 0; i < 80; i++) furnitureGeometry({ ...piece('shrub', 'longer'), width: 0.5 + i / 100 })
    // The first loop's own first steps went before anyone listened: all that were left of it are freed now.
    expect(freed).toBe(48)
  })
})

describe('copies (SPEC v52 rule 7)', () => {
  const clipOf = (doc: HouseDoc): Clip => ({ levels: doc.levels, walls: [], openings: [], floors: [], roofs: [], columns: [], stairs: [], voids: [], rooms: [], shapes: [], furniture: Object.values(doc.furniture), wallTops: {}, customColors: [] }) as unknown as Clip
  const pasted = (doc: HouseDoc, clip: Clip, freshIds = true, at = { x: 2, z: 2 }) => {
    const result = insertClip(doc, clip, { centre: { x: 0, z: 0 }, offset: at }, freshIds ? { freshIds } : { replace: true })
    if ('error' in result) throw new Error(result.error)
    return { doc: result.doc, made: Object.values(result.doc.furniture).filter((f) => !doc.furniture[f.id]) }
  }

  it('a pasted or duplicated tree is a tree of its own, in the same shape and size', () => {
    const doc = house({ ...piece('tree', 'a'), shape: 'palm', seed: 5, height: 7 })
    const { made } = pasted(doc, clipOf(doc))
    expect(made).toHaveLength(1)
    expect(made[0]).toMatchObject({ shape: 'palm', height: 7 })
    expect('seed' in made[0]).toBe(false)
    expect(plantSeed(made[0])).not.toBe(5)
  })

  it('a tree cut and pasted is the tree it was; pasted again, another', () => {
    const before = house(piece('tree', 'a'))
    const clip = clipOf(before)
    const first = pasted(house(), clip)
    expect(plantSeed(first.made[0])).toBe(plantSeed(before.furniture.a))
    const second = pasted(first.doc, clip, true, { x: -2, z: 2 })
    expect(plantSeed(second.made[0])).not.toBe(plantSeed(before.furniture.a))
  })

  it('a row of like trees cut and pasted together stays the row it was', () => {
    const row = house(...['a', 'b', 'c'].map((id, i) => ({ ...piece('tree', id, { x: i, z: 0 }), seed: i === 1 ? 6 : 5 })))
    const { made } = pasted(house(), clipOf(row))
    expect(made.map(plantSeed).sort()).toEqual([5, 5, 6])
  })

  it('one tree of a row, whose like still stands, cut and pasted is the tree it was; pasted again or copied, another', () => {
    const row = house(...['a', 'b'].map((id, i) => ({ ...piece('tree', id, { x: i, z: 0 }), seed: 5 })))
    // As the keys do it: through the clipboard's text.
    const taken = parseClip(copyText(row, [{ kind: 'furniture', id: 'a' }])!.text) as { clip: Clip }
    const cut = pasted(house(row.furniture.b), taken.clip)
    expect(cut.made.map(plantSeed)).toEqual([5])
    const again = pasted(cut.doc, taken.clip, true, { x: -2, z: 2 })
    expect(again.made.map(plantSeed)).not.toEqual([5])
    const copied = pasted(row, taken.clip)
    expect(copied.made.map(plantSeed)).not.toEqual([5])
  })

  it('a clipboard with a bad count of like plants is read as if it had none', () => {
    const { text } = copyText(house({ ...piece('tree', 'a'), seed: 5 }, { ...piece('tree', 'b'), seed: 5 }), [{ kind: 'furniture', id: 'a' }])!
    for (const bad of ['"two"', 'null', '1.5', '{}']) {
      const { clip } = parseClip(text.replace('"plantsLike":{"a":2}', `"plantsLike":{"a":${bad}}`)) as { clip: Clip }
      expect(clip.furniture).toHaveLength(1)
      expect(clip.plantsLike).toBeUndefined()
    }
    expect((parseClip(text) as { clip: Clip }).clip.plantsLike).toEqual({ a: 2 })
  })

  it('a moved, turned or mirrored tree is the tree it was', () => {
    const doc = house(piece('tree', 'a'))
    const { doc: after } = pasted(doc, clipOf(doc), false)
    expect(after.furniture.a.at).toEqual({ x: 2, z: 2 })
    expect(plantSeed(after.furniture.a)).toBe(plantSeed(doc.furniture.a))
    expect('seed' in after.furniture.a).toBe(false)
  })

  it('a repeat\'s copies take turns through eight shapes, so a long row costs no more to grow', () => {
    const doc = house(piece('shrub', 'a'))
    doc.repeats.r = { id: 'r', members: [{ kind: 'furniture', id: 'a' }], along: { x: 0.5, y: 0, z: 0 }, count: 20 } as Repeat
    const seeds = Object.values(houseView(doc).furniture).map(plantSeed)
    expect(seeds).toHaveLength(20)
    expect(new Set(seeds).size).toBe(8)
    expect(new Set(seeds.slice(0, 8)).size).toBe(8)
  })
})

describe('the card\'s edits (SPEC v52 rule 8)', () => {
  beforeEach(() => useHouse.getState().load(house(piece('tree', 'a'), piece('planter', 'p'), piece('hedge', 'h'), piece('sofa-3', 's'))))

  it('another shape takes its own width and depth at the height there is, as one step back', () => {
    setPlantShape('a', 'column')
    expect(now().furniture.a).toMatchObject({ shape: 'column', height: 6 })
    expect(now().furniture.a.width).toBeCloseTo((1.7 / 7) * 6, 2)
    expect(now().furniture.a.depth).toBe(now().furniture.a.width)
    useHouse.getState().undo()
    expect(now().furniture.a).toEqual(piece('tree', 'a'))
  })

  it('the kind\'s first shape is not written down, and a wide one stays within what the card allows', () => {
    setPlantShape('a', 'palm')
    setPlantShape('a', 'broad')
    expect('shape' in now().furniture.a).toBe(false)
    setPlantShape('a', 'spreading')
    expect(now().furniture.a.width).toBe(6)
  })

  it('a planter keeps its box, and a shape that is not its kind\'s changes nothing', () => {
    setPlantShape('p', 'grass')
    expect(now().furniture.p).toEqual({ ...piece('planter', 'p'), shape: 'grass' })
    const before = now()
    setPlantShape('a', 'grass')
    setPlantShape('h', 'palm')
    setPlantShape('s', 'broad')
    setPlantShape('a', 'broad')
    expect(now()).toBe(before)
  })

  it('Grow another is another plant of the same shape and size, each of several its own; a sofa stays', () => {
    const was = plantSeed(now().furniture.a)
    regrowPlant('a')
    expect(plantSeed(now().furniture.a)).not.toBe(was)
    expect({ ...now().furniture.a, seed: undefined }).toEqual({ ...piece('tree', 'a'), seed: undefined })
    const before = now()
    regrowPlant('s')
    expect(now()).toBe(before)
    const steps = useHouse.getState().past.length
    regrowPlant(['a', 'h', 's'])
    expect(useHouse.getState().past).toHaveLength(steps + 1)
    expect(plantSeed(now().furniture.a)).not.toBe(plantSeed(now().furniture.h))
    expect(now().furniture.s).toEqual(before.furniture.s)
  })
})

describe('save v33 (SPEC v52 rule 11)', () => {
  const read = (over: object, version = 33) => {
    const raw = JSON.parse(docText(house(piece('tree', 'a'), piece('hedge', 'h'))))
    raw.version = version
    Object.assign(raw.furniture.a, over)
    const doc = parseDoc(JSON.stringify(raw))
    if (doc instanceof Error) throw doc
    return doc.furniture.a
  }

  it('keeps a shape and a seed', () => {
    expect(read({ shape: 'palm', seed: 4294967295 })).toEqual({ ...piece('tree', 'a'), shape: 'palm', seed: 4294967295 })
    expect(read({ seed: 0 }).seed).toBe(0)
  })

  it('reads a shape or a seed it does not know as none', () => {
    for (const shape of ['oak', 'grass', 'broad', 7, null, {}]) expect('shape' in read({ shape }), String(shape)).toBe(false)
    for (const seed of ['5', -1, 1.5, 2 ** 32, null, Infinity]) expect('seed' in read({ seed }), String(seed)).toBe(false)
  })

  it('an older house has its plants where they were, with nothing new written for them', () => {
    expect(read({}, 32)).toEqual(piece('tree', 'a'))
    expect(read({ shape: 'palm', seed: 5 }, 32)).toEqual(piece('tree', 'a'))
  })
})
