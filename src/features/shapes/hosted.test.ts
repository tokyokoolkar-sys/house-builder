// Shapes the knife made on a drawn floor or a roof go with it (SPEC v50 rules 7, 8, 14): moved, turned, mirrored, copied,
// repeated and deleted with it, at its height, and gone or let go of when it no longer has a place for them.
import { Ray, Vector3 } from 'three'
import { beforeEach, describe, expect, it } from 'vitest'
import { AUTO_FLOOR_Y, WALL_HEIGHT } from '../../core/constants'
import { copyText, parseClip } from '../../core/clipboard'
import { extractGroup, insertClip, type Placement } from '../../core/group'
import { moveGroup } from '../../core/groupActions'
import { emptyDoc } from '../../core/doc'
import { isHidden, isLocked, lockedLot } from '../../core/lockFlags'
import { docText, parseDoc } from '../../core/save'
import { useHouse } from '../../core/store'
import type { FreeShape, HouseDoc, Selection, ShapeHost, Vec2 } from '../../core/types'
import { useUI } from '../../core/ui'
import { breakApart, membersOf } from '../repeat/actions'
import { instancedCopies } from '../repeat/expand'
import { repeatOf } from '../repeat/members'
import { docWith } from '../walls/testDocs'
import { detachShape } from './attach'
import { laidMiddle, planOutline } from './flat'
import { removedCutsMessage, rigidMove } from './hosted'
import { FLOOR_NOT_JOINABLE, joinBlock } from './join/joins'
import { faceHit, faceOf } from './knife/face'
import { fitsOn } from './knife/seat'
import { hostSurface } from './knife/surfaces'
import { flatRoof, floor, HOOK, knifed, lot, on, p, PLATE, rooms, round4, turned } from './knife/testFloors'
import { pushed } from './push'
import { newShape } from './shapeRules'
import { ringAxes, turnedShape } from './rings'

const F: ShapeHost = { kind: 'floor', id: 'f' }
const R: ShapeHost = { kind: 'roof', id: 'r' }
const TURN = 0.41

const doc = () => useHouse.getState().doc
const toasts = () => JSON.stringify(useUI.getState().toasts)
const commit = (change: (draft: HouseDoc) => void) => useHouse.getState().commit('Test', change)
/** The outline on the plan as text, whatever corner it starts at and way it runs. */
const plan = (points: readonly Vec2[]) => points.map((q) => `${round4(Math.round(q.x * 1e3) / 1e3)},${round4(Math.round(q.z * 1e3) / 1e3)}`).sort().join(' ')
const drawn = (id = 'k') => plan(planOutline(doc().shapes[id]))

/** A floor and a flat roof over it, turned, with a lopsided cut through each and a solid on the floor. */
function house(turn = TURN, height = 0): HouseDoc {
  const made = lot([floor('f', turned(PLATE, turn), { height })], [flatRoof('r', turned(PLATE, turn))])
  made.shapes.k = knifed(made, on(F), HOOK, pushed(-5, 'height' in made.floors.f && height > 0 ? height : AUTO_FLOOR_Y)!)
  made.shapes.top = knifed(made, on(R, 1), HOOK, pushed(-5, 0.2)!, 'top')
  made.shapes.post = knifed(made, on(F, 2), [p(1, 1), p(1.5, 1), p(1.5, 1.5)], { mode: 'solid', depth: 0.7 }, 'post')
  return made
}

beforeEach(() => {
  useUI.setState({ viewing: null, selection: null, selected: [], toasts: [], activeLevelId: 'ground' })
  useHouse.getState().load(house())
})

describe('rigidMove', () => {
  const moves: [string, Placement][] = [
    ['a move', { centre: p(0, 0), offset: p(1.37, -0.4) }],
    ['a turn', { centre: p(1, 2), angle: 1.1 }],
    ['a mirror', { centre: p(0.5, 0), mirror: 'x' }],
    ['a mirror, a turn and a move', { centre: p(0.5, 1), mirror: 'z', angle: -0.7, offset: p(2, 2) }],
  ]
  it.each(moves)('finds %s of a lopsided outline', (_name, placement) => {
    const made = lot([floor('f', [p(0, 0), p(3, 0), p(3, 1), p(1, 1), p(1, 2.5), p(0, 2.5)])])
    const { clip } = extractGroup(made, [{ kind: 'floor', id: 'f' }])
    const result = insertClip(made, clip, placement, { replace: true })
    if ('error' in result) throw new Error(result.error)
    const [from, to] = [made.floors.f.nodes, result.doc.floors.f.nodes]
    const found = rigidMove(from, to)!
    expect(found).not.toBeNull()
    // The same place for a point the outline does not have.
    const other = { ...made.shapes, x: { ...knifed(made, on(F), HOOK, { mode: 'solid', depth: 1 }) } }.x
    const [got, want] = [found, placement].map((by) => planOutline(insertedShape(made, other, by)))
    got.forEach((q, i) => expect(Math.hypot(q.x - want[i].x, q.z - want[i].z)).toBeLessThan(5e-4))
  })
  const insertedShape = (made: HouseDoc, shape: FreeShape, placement: Placement): FreeShape => {
    const free = structuredClone(shape)
    delete free.host
    const result = insertClip({ ...made, shapes: { k: free } }, { ...extractGroup({ ...made, shapes: { k: free } }, [{ kind: 'shape', id: 'k' }]).clip }, placement, { replace: true })
    if ('error' in result) throw new Error(result.error)
    return result.doc.shapes.k
  }

  it('is none for an outline reshaped, or with another point', () => {
    expect(rigidMove(PLATE, [p(-3, -2), p(3, -2), p(3.5, 2), p(-3, 2)])).toBeNull()
    expect(rigidMove(PLATE, PLATE.slice(1))).toBeNull()
  })
})

describe('goes with its floor or roof (rule 7)', () => {
  const place = (selected: Selection[], placement: Placement, options = {}) => {
    const { clip } = extractGroup(doc(), selected)
    const result = insertClip(doc(), clip, placement, { replace: true, ...options })
    if ('error' in result) throw new Error(result.error)
    commit((draft) => void Object.assign(draft, result.doc))
    return result.selected
  }

  it.each([
    ['moved', { centre: p(0, 0), offset: p(1.5, -1) }],
    ['turned', { centre: p(0, 0), angle: Math.PI / 3 }],
    ['mirrored', { centre: p(0, 0), mirror: 'x' }],
    ['mirrored front to back', { centre: p(1, 1), mirror: 'z' }],
  ] as [string, Placement][])('%s as a group, though not selected itself', (_name, placement) => {
    // Upright, the floor and the roof are the same outline mirrored: only the shapes tell.
    useHouse.getState().load(house(0))
    const before = structuredClone(doc())
    const selected = place([{ kind: 'floor', id: 'f' }, { kind: 'roof', id: 'r' }], placement)
    expect(selected.map((one) => one.kind).sort()).toEqual(['floor', 'roof'])
    const [c, s] = [Math.cos(placement.angle ?? 0), Math.sin(placement.angle ?? 0)]
    const there = (q: Vec2) => {
      const [x, z] = [(q.x - placement.centre.x) * (placement.mirror === 'x' ? -1 : 1), (q.z - placement.centre.z) * (placement.mirror === 'z' ? -1 : 1)]
      return p(placement.centre.x + x * c - z * s + (placement.offset?.x ?? 0), placement.centre.z + x * s + z * c + (placement.offset?.z ?? 0))
    }
    for (const id of ['k', 'top', 'post']) {
      const want = planOutline(before.shapes[id]).map(there)
      const got = planOutline(doc().shapes[id])
      for (const q of want) expect(Math.min(...got.map((g) => Math.hypot(g.x - q.x, g.z - q.z)))).toBeLessThan(1e-3)
    }
    expect(doc().shapes.k.host).toEqual(F)
  })

  it('moved by its points alone, as a drag of one floor writes it', () => {
    const was = drawn()
    commit((draft) => void (draft.floors.f.nodes = draft.floors.f.nodes.map((q) => p(q.x + 1, q.z))))
    expect(drawn()).not.toBe(was)
    expect(laidMiddle(doc().shapes.k).x - laidMiddle(house().shapes.k).x).toBeCloseTo(1, 3)
    commit((draft) => void (draft.floors.f.nodes = draft.floors.f.nodes.map((q) => p(q.x - 1, q.z))))
    expect(drawn()).toBe(was)
  })

  it('at its height, a cut right through staying right through', () => {
    commit((draft) => void (draft.floors.f.height = 0.6))
    expect([doc().shapes.k.lift, doc().shapes.k.size.z, doc().shapes.post.lift]).toEqual([0.6, 0.62, 0.6])
    commit((draft) => void (draft.roofs.r.slabThickness = 0.35))
    expect(doc().shapes.top.lift).toBeCloseTo(WALL_HEIGHT + 0.35, 9)
    expect(doc().shapes.top.size.z).toBeCloseTo(0.37, 9)
  })

  it('a dent stays as deep as it is while there is that much to cut', () => {
    useHouse.getState().load(house(TURN, 0.6))
    commit((draft) => {
      draft.shapes.k.size.z = 0.3
      delete draft.shapes.k.through
    })
    commit((draft) => void (draft.floors.f.height = 0.8))
    expect(doc().shapes.k.size.z).toBe(0.3)
    commit((draft) => void (draft.floors.f.height = 0.2))
    expect(doc().shapes.k.size.z).toBeCloseTo(0.22, 9)
  })

  it('deleted with it, and undo brings all back', () => {
    useUI.setState({ selected: [{ kind: 'floor', id: 'f' }] })
    commit((draft) => void delete draft.floors.f)
    expect(Object.keys(doc().shapes)).toEqual(['top'])
    expect(toasts()).not.toContain('Removed')
    useHouse.getState().undo()
    expect(Object.keys(doc().shapes).sort()).toEqual(['k', 'post', 'top'])
  })

  it('hidden and locked with it, and kept with its floor when the lot is cleared', () => {
    commit((draft) => void Object.assign(draft.floors.f, { hidden: true }))
    commit((draft) => void Object.assign(draft.roofs.r, { locked: true }))
    expect([isHidden(doc(), 'shape', doc().shapes.k), isHidden(doc(), 'shape', doc().shapes.top)]).toEqual([true, false])
    expect([isLocked(doc(), 'shape', doc().shapes.k), isLocked(doc(), 'shape', doc().shapes.top)]).toEqual([false, true])
    const kept = lockedLot(doc(), emptyDoc())!
    expect([Object.keys(kept.shapes), Object.keys(kept.roofs), Object.keys(kept.floors)]).toEqual([['top'], ['r'], []])
  })
})

describe('copies', () => {
  const paste = (selected: Selection[], offset: Vec2, levels?: Record<string, string>) => {
    const { text } = copyText(doc(), selected)!
    const { clip } = parseClip(text) as { clip: Parameters<typeof insertClip>[1] }
    const result = insertClip(doc(), clip, { centre: p(0, 0), offset }, { freshIds: true, levels })
    if ('error' in result) throw new Error(result.error)
    const known = new Set(Object.keys(doc().shapes))
    commit((draft) => void Object.assign(draft, result.doc))
    return Object.values(doc().shapes).filter((shape) => !known.has(shape.id))
  }

  it('of a floor bring its shapes, on the copy', () => {
    const made = paste([{ kind: 'floor', id: 'f' }], p(0, 6))
    expect(made.map((one) => one.mode).sort()).toEqual(['cut', 'solid'])
    const copy = Object.keys(doc().floors).find((id) => id !== 'f')!
    expect(made.every((one) => one.host?.id === copy)).toBe(true)
    const cut = made.find((one) => one.mode === 'cut')!
    expect(laidMiddle(cut).z - laidMiddle(doc().shapes.k).z).toBeCloseTo(6, 3)
  })

  it('of a floor put on another level go right through its slab', () => {
    const made = paste([{ kind: 'floor', id: 'f' }], p(0, 0), { ground: 'up' })
    const cut = made.find((one) => one.mode === 'cut')!
    expect(cut.levelId).toBe('up')
    expect(cut.size.z).toBeCloseTo(AUTO_FLOOR_Y + 0.2 + 0.02, 9)
  })

  it('of a cut alone stay on the floor they land on, or on nothing', () => {
    const [near] = paste([{ kind: 'shape', id: 'post' }], p(-0.2, 0))
    expect(near.host).toEqual(F)
    const [far] = paste([{ kind: 'shape', id: 'post' }], p(0, 7))
    expect('host' in far).toBe(false)
    expect(far.lift).toBeCloseTo(AUTO_FLOOR_Y, 9)
  })

  it('of a cut right through that land on nothing stay as deep as they were', () => {
    useHouse.getState().load(house(TURN, 0.6))
    const [on, off] = [paste([{ kind: 'shape', id: 'k' }], p(0.1, 0))[0], paste([{ kind: 'shape', id: 'k' }], p(0, 7))[0]]
    expect([on.size.z, on.through, on.host]).toEqual([0.62, 'slab', F])
    expect([off.size.z, 'through' in off, 'host' in off]).toEqual([0.62, false, false])
  })

  it('and moves of shapes alone stay on the lot, their floor’s or not', () => {
    useUI.setState({ selected: [{ kind: 'shape', id: 'post' }, { kind: 'shape', id: 'k' }] })
    const before = doc()
    expect(moveGroup(p(60, 0))).toBe(false)
    expect(doc()).toBe(before)
    expect(moveGroup(p(-0.1, 0))).toBe(true)
  })
})

describe('moved off, or its floor reshaped (rule 14)', () => {
  it('stands on the floor it is moved to, or on the room’s floor there', () => {
    const made = rooms()
    made.floors.f = floor('f', [p(-2.5, -1.5), p(0, -1.5), p(0, 1.5), p(-2.5, 1.5)], { height: 0.3 })
    made.floors.g = floor('g', [p(1, -1.5), p(2.5, -1.5), p(2.5, 1.5), p(1, 1.5)], { height: 0.7 })
    made.shapes.k = knifed(made, on(F), [p(0.5, 0.5), p(1, 0.5), p(1, 1), p(0.5, 1)], pushed(-5, 0.3)!)
    useHouse.getState().load(made)
    const to = (x: number) => commit((draft) => void (draft.shapes.k.at = p(x, 0)))
    to(1.75)
    expect(doc().shapes.k).toMatchObject({ host: { kind: 'floor', id: 'g' }, lift: 0.7, size: { z: 0.72 } })
    to(0.5)
    expect(doc().shapes.k).toMatchObject({ lift: AUTO_FLOOR_Y, size: { z: 0.05 } })
    expect('host' in doc().shapes.k).toBe(false)
  })

  it('a cut its floor no longer holds goes with a message, a solid stands on; undo brings both back', () => {
    const before = structuredClone(doc().shapes)
    commit((draft) => {
      draft.floors.f.nodes = turned([p(-3, -2), p(-2.8, -2), p(-2.8, 2), p(-3, 2)], TURN)
    })
    expect(Object.keys(doc().shapes).sort()).toEqual(['post', 'top'])
    expect('host' in doc().shapes.post).toBe(false)
    expect(doc().shapes.post.at).toEqual(before.post.at)
    expect(toasts()).toContain(removedCutsMessage(1))
    useHouse.getState().undo()
    expect(doc().shapes).toEqual(before)
  })

  it('a cut in a roof made a cone is wrapped round it, or goes with a message where its tip is', () => {
    const cone = { style: 'cone', nodes: [p(-3, 0), p(3, 0)], bulges: [3, 3], overhangs: [0, 0] } as const
    const { x, z } = laidMiddle(doc().shapes.top)
    commit((draft) => void Object.assign(draft.roofs.r, structuredClone(cone)))
    expect(doc().shapes.top).toMatchObject({ host: { kind: 'roof', id: 'r' }, tip: expect.closeTo(Math.hypot(x, z) / Math.cos((doc().roofs.r.pitchDeg * Math.PI) / 180), 6) })
    useHouse.getState().undo()
    commit((draft) => void Object.assign(draft.roofs.r, structuredClone(cone), { nodes: [p(x - 3, z), p(x + 3, z)] }))
    expect([doc().shapes.top, toasts().includes(removedCutsMessage(1))]).toEqual([undefined, true])
  })

  it('a cut goes when a curve or an overhang it stands on is taken away, though no point moved; a solid is let go of', () => {
    const made = lot([floor('f', PLATE, { height: 0.4, bulges: [1, 0, 0, 0] })], [flatRoof('r', PLATE, { overhangs: [1, 1, 1, 1] })])
    const out = [p(-0.5, 0.1), p(0.5, 0.1), p(0.5, 0.5), p(-0.5, 0.5)]
    const outside = (ref: ReturnType<typeof on>, over: number) => {
      const face = faceOf(made, ref)!
      return out.map(({ x, z }) => faceHit(face, new Ray(new Vector3(x, 9, -2 - over + z), new Vector3(0, -1, 0)))!)
    }
    made.shapes.k = knifed(made, on(F), outside(on(F), 0.8), pushed(-5, 0.4)!)
    made.shapes.post = knifed(made, on(F), outside(on(F), 0.8), { mode: 'solid', depth: 0.7 }, 'post')
    made.shapes.top = knifed(made, on({ kind: 'roof', id: 'r' }), outside(on({ kind: 'roof', id: 'r' }), 0.9), pushed(-5, 0.2)!, 'top')
    useHouse.getState().load(made)
    expect(Object.values(doc().shapes).every((one) => one.host && fitsOn(hostSurface(doc(), one.host)!, one))).toBe(true)
    commit((draft) => void (draft.floors.f.bulges = [0, 0, 0, 0]))
    expect(Object.keys(doc().shapes).sort()).toEqual(['post', 'top'])
    expect('host' in doc().shapes.post).toBe(false)
    commit((draft) => void (draft.roofs.r.overhangs = [0, 0, 0, 0]))
    expect(Object.keys(doc().shapes)).toEqual(['post'])
    expect(toasts()).toContain(removedCutsMessage(1))
  })

  it('a cut in a floor sunk into the ground goes too', () => {
    commit((draft) => void (draft.floors.f.height = -0.4))
    expect(Object.keys(doc().shapes).sort()).toEqual(['post', 'top'])
    expect(doc().shapes.post.lift).toBeCloseTo(-0.4, 9)
  })

  it('an edit elsewhere changes nothing of them', () => {
    const before = JSON.stringify(doc().shapes)
    commit((draft) => void (draft.floors.far = floor('far', [p(5, 5), p(6, 5), p(6, 6)])))
    expect(JSON.stringify(doc().shapes)).toBe(before)
  })

  it('Detach leaves it where it is, belonging to nothing', () => {
    const was = drawn('post')
    detachShape('post')
    expect(['host' in doc().shapes.post, drawn('post')]).toEqual([false, was])
    commit((draft) => void delete draft.floors.f)
    expect(Object.keys(doc().shapes).sort()).toEqual(['post', 'top'])
  })
})

describe('turning, joining and repeating them', () => {
  it('turns about its own middle only', () => {
    const { k } = doc().shapes
    expect(ringAxes(k)).toEqual(['yaw'])
    const [was, now] = [laidMiddle(k), laidMiddle(turnedShape(k, 'yaw', 1))]
    expect(Math.hypot(was.x - now.x, was.z - now.z)).toBeLessThan(1e-9)
  })

  it('takes no part in a join while on a floor', () => {
    const { post, k } = doc().shapes
    expect(joinBlock(doc(), [post, { ...post, id: 'other' }])).toBe(FLOOR_NOT_JOINABLE)
    expect(k.join).toBeUndefined()
  })

  it('a repeated floor repeats its solids and not its cuts, and Break apart puts them on the copies', () => {
    expect(membersOf(doc(), [{ kind: 'floor', id: 'f' }, { kind: 'shape', id: 'post' }])).toEqual([{ kind: 'floor', id: 'f' }])
    commit((draft) => {
      delete draft.shapes.top
      delete draft.roofs.r
      draft.repeats.q = { id: 'q', members: [{ kind: 'floor', id: 'f' }], along: { x: 5, y: 0, z: 0 }, count: 2 }
    })
    const repeat = parsedRepeat()
    expect(repeatOf(doc(), { kind: 'shape', id: 'post' })).toBe('q')
    expect(instancedCopies(doc(), repeat).shapes.map((one) => one.id)).toEqual(['post'])
    expect(breakApart('q')).toBe(true)
    const solids = Object.values(doc().shapes).filter((one) => one.mode === 'solid')
    expect(solids).toHaveLength(2)
    expect(new Set(solids.map((one) => one.host?.id)).size).toBe(2)
    expect(solids.every((one) => one.host && doc().floors[one.host.id])).toBe(true)
  })
  const parsedRepeat = () => doc().repeats.q
})

describe('save v32', () => {
  const read = (value: unknown): HouseDoc => {
    const result = parseDoc(JSON.stringify(value))
    if (result instanceof Error) throw result
    return result
  }
  const raw = () => JSON.parse(docText(doc())) as HouseDoc

  it('reads back what was saved, and loading it moves nothing', () => {
    const before = structuredClone(doc())
    const back = read(raw())
    expect(back).toEqual(before)
    useHouse.getState().load(back)
    expect(doc()).toEqual(before)
  })

  it('lets go of a host that is gone or on another level; the shape stays where it is, one on a cone with it', () => {
    const file = raw()
    file.shapes.k.host = { kind: 'floor', id: 'gone' }
    file.shapes.post.levelId = 'up'
    Object.assign(file.roofs.r, { style: 'cone', nodes: [p(-3, 0), p(3, 0)], bulges: [3, 3], overhangs: [0, 0] })
    const back = read(file)
    for (const id of ['k', 'post']) expect('host' in back.shapes[id]).toBe(false)
    expect(back.shapes.top.host).toEqual({ kind: 'roof', id: 'r' })
    expect(back.shapes.top.lift).toBeCloseTo(doc().shapes.top.lift, 9)
    expect(back.shapes.k.at).toEqual(doc().shapes.k.at)
  })

  it('refuses a host that makes no sense, and reads none from a file before v32', () => {
    const file = raw() as unknown as { version: number; shapes: Record<string, { host: unknown }> }
    file.shapes.k.host = { kind: 'wall', id: 'f' }
    expect(parseDoc(JSON.stringify(file))).toBeInstanceOf(Error)
    file.version = 31
    expect('host' in read(file).shapes.k).toBe(false)
  })

  it('reads the cuts and solids of an older file as they were', () => {
    const made = docWith({ w: [-3, 0, 3, 0] })
    const wall = { wallId: 'w', side: 'right' } as const
    made.shapes.hole = knifed(made, wall, HOOK.map((q) => p(q.x + 1, q.z)), pushed(-5, 0.15)!, 'hole')
    made.shapes.niche = knifed(made, wall, HOOK.map((q) => p(q.x + 3, q.z)), { mode: 'cut', depth: 0.06 }, 'niche')
    made.shapes.box = { ...newShape('box', 'ground', 'box', 'cut', p(2, 3)), lift: 1.1 }
    made.shapes.tilted = { ...structuredClone(made.shapes.niche), id: 'tilted', at: p(-1, 3), rotation: { yaw: 0.4, pitch: -0.9, roll: 0.3 } }
    delete made.shapes.tilted.attach
    useHouse.getState().load(made)
    const before = structuredClone(doc().shapes)
    const old = read({ ...raw(), version: 31 })
    expect(old.shapes).toEqual(before)
    useHouse.getState().load(old)
    expect(doc().shapes).toEqual(before)
  })

  it('keeps a shape let go of on a flat roof or in a sunken floor where it is', () => {
    detachShape('top')
    commit((draft) => void (draft.floors.f.height = -0.4))
    detachShape('post')
    const back = read(raw())
    expect([back.shapes.top.lift, back.shapes.post.lift]).toEqual([doc().shapes.top.lift, doc().shapes.post.lift])
  })
})
