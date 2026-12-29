// Repeats (SPEC v12 rules 1–4): the copies they make, picking, deleting, Break apart, and the clipboard.
import { BoxGeometry, InstancedMesh, Matrix4, MeshBasicMaterial, Object3D } from 'three'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { parseClip, copyText } from '../../core/clipboard'
import { insertClip } from '../../core/group'
import { rotateGroup } from '../../core/groupActions'
import { pickData, pickOf, sameSelection } from '../../core/pick'
import { useHouse } from '../../core/store'
import type { Column, HouseDoc, Repeat, Selection } from '../../core/types'
import { useUI } from '../../core/ui'
import { houseView } from '../../core/view'
import { virtualId } from '../../core/virtual'
import { partGeometry, selectionOf } from '../../scene/highlight/pickMeshes'
import { addOpening, docWith } from '../walls/testDocs'
import { breakApart, editOriginal, editRepeat, makeRepeat, repeatProblem, STACKED_COPIES } from './actions'
import { countLimit, HOUSE_CAP_TEXT, HOUSE_COPY_MAX } from './caps'
import { expandRepeats, instancedCopies, missedCopies } from './expand'

const column = (id: string, x: number, z = 0): Column => ({
  id,
  levelId: 'ground',
  at: { x, z },
  section: 'square',
  width: 0.1,
  height: 3,
  finish: { kind: 'metal', color: 'charcoal' },
})

const repeatOf = (members: Repeat['members'], patch: Partial<Repeat> = {}): Repeat => ({
  id: 'r',
  members,
  along: { x: 5, y: 0, z: 0 },
  count: 3,
  ...patch,
})

function withRepeat(doc: HouseDoc, repeat: Repeat): HouseDoc {
  doc.repeats[repeat.id] = repeat
  return doc
}

const house = () => useHouse.getState()
const ui = () => useUI.getState()

beforeEach(() => {
  house().load(docWith({}))
  useUI.setState({ tool: 'select', editing: false, activeLevelId: 'ground', toasts: [], selection: null, selected: [] })
})
afterEach(() => useUI.setState({ selection: null, selected: [] }))

describe('expandRepeats', () => {
  it('gives back the very same doc when there are no repeats', () => {
    const doc = docWith({ a: [0, 0, 4, 0] })
    expect(expandRepeats(doc)).toBe(doc)
    expect(houseView(doc)).toBe(doc)
  })

  it('adds a row of wall copies under virtual ids, each with its openings, and stores none of them', () => {
    const doc = withRepeat(addOpening(docWith({ a: [0, 0, 4, 0] }), 'd', 'a', 2), repeatOf([{ kind: 'wall', id: 'a' }]))
    const view = expandRepeats(doc)
    const one = virtualId('r', 1, 0, 'a')
    const two = virtualId('r', 2, 0, 'a')
    expect(Object.keys(view.walls).sort()).toEqual(['a', one, two].sort())
    expect(view.walls[two]).toMatchObject({ a: { x: 10, z: 0 }, b: { x: 14, z: 0 }, levelId: 'ground' })
    expect(view.openings[virtualId('r', 1, 0, 'd')]).toMatchObject({ wallId: one, offset: 2 })
    expect(view.openings[virtualId('r', 2, 0, 'd')]).toMatchObject({ wallId: two, offset: 2 })
    // The stored doc is left as it was.
    expect(Object.keys(doc.walls)).toEqual(['a'])
    expect(view.repeats).toBe(doc.repeats)
  })

  it('makes a grid: copy (i, j) is moved by i·along + j·across', () => {
    const doc = docWith({})
    doc.floors.f = { id: 'f', levelId: 'ground', nodes: [{ x: 0, z: 0 }, { x: 1, z: 0 }, { x: 1, z: 1 }], finish: { kind: 'oak', color: 'sand' }, height: 0, sideFinish: { kind: 'plaster', color: 'chalk' } }
    withRepeat(doc, repeatOf([{ kind: 'floor', id: 'f' }], { along: { x: 2, y: 0, z: 0 }, count: 2, across: { x: 0, y: 0, z: 3 }, acrossCount: 2 }))
    const view = expandRepeats(doc)
    expect(Object.keys(view.floors)).toHaveLength(4)
    expect(view.floors[virtualId('r', 1, 1, 'f')].nodes[0]).toEqual({ x: 2, z: 3 })
    expect(view.floors[virtualId('r', 0, 1, 'f')].nodes[2]).toEqual({ x: 1, z: 4 })
  })

  it('leaves columns and solid shapes out of the view: they are drawn instanced', () => {
    const doc = docWith({})
    doc.columns.c = column('c', 0)
    withRepeat(doc, repeatOf([{ kind: 'column', id: 'c' }], { along: { x: 0.5, y: 0, z: 0 }, count: 4, across: { x: 0, y: 0, z: 1 }, acrossCount: 2 }))
    expect(Object.keys(expandRepeats(doc).columns)).toEqual(['c'])
    const copies = instancedCopies(doc, doc.repeats.r)
    expect(copies.columns.map((c) => c.id)).toEqual(['c'])
    expect(copies.steps).toHaveLength(7)
    expect(copies.steps.at(-1)).toEqual({ x: 1.5, y: 0, z: 1 })
  })

  it('steps a lone opening along its wall, leaving out the copies that leave it or overlap another opening', () => {
    // A 4 m wall: a door (0.9 m) at 0.6 and another at 2.6; copies 1 m apart.
    const doc = addOpening(addOpening(docWith({ a: [0, 0, 4, 0] }), 'd', 'a', 0.6), 'e', 'a', 2.6)
    withRepeat(doc, repeatOf([{ kind: 'opening', id: 'd' }], { along: { x: 1, y: 0, z: 0 }, count: 5 }))
    const view = expandRepeats(doc)
    const copies = Object.values(view.openings).filter((o) => o.id.startsWith('r~'))
    // 1.6 fits; 2.6 overlaps the other door; 3.6 and 4.6 run off the wall's end.
    expect(copies.map((o) => o.offset)).toEqual([1.6])
    expect(copies[0].wallId).toBe('a')
    expect(missedCopies(view, 'r')).toBe(3)
  })

  it('leaves out a copy on the part of a window that runs on onto its wall from the next (SPEC v44 F2)', () => {
    // a carries b straight on; a 2 m window anchored on a's start runs its first metre on b, from 3 m to 4 m.
    const doc = addOpening(addOpening(docWith({ b: [0, 0, 4, 0], a: [4, 0, 8, 0] }), 'w', 'a', 0, 'windowSmall'), 'd', 'b', 0.6)
    Object.assign(doc.openings.w, { width: 2 })
    withRepeat(doc, repeatOf([{ kind: 'opening', id: 'd' }], { along: { x: 1, y: 0, z: 0 }, count: 3 }))
    const copies = Object.values(expandRepeats(doc).openings).filter((o) => o.id.startsWith('r~'))
    // 1.6 fits; 2.6 (2.15 to 3.05 m) would overlap the window's metre on b; 3.6 runs off b's end.
    expect(copies.map((o) => o.offset)).toEqual([1.6])
  })

  it(`draws at most ${HOUSE_COPY_MAX} copies of walls and the like in a house`, () => {
    const doc = withRepeat(docWith({ a: [0, 0, 0.5, 0] }), repeatOf([{ kind: 'wall', id: 'a' }], { along: { x: 0, y: 0, z: 0.05 }, count: 1000 }))
    expect(Object.keys(expandRepeats(doc).walls)).toHaveLength(HOUSE_COPY_MAX + 1)
    expect(countLimit(doc, doc.repeats.r, 'count').max).toBe(HOUSE_COPY_MAX + 1)
  })
})

describe('making and editing a repeat', () => {
  it('turns one 0.1 m column into 30 columns 0.5 m apart, one object to select, and Break apart stores them', () => {
    const doc = docWith({})
    doc.columns.c = column('c', -7)
    house().load(doc)
    ui().setSelected([{ kind: 'column', id: 'c' }])
    expect(makeRepeat()).toBe(true)
    const [id] = Object.keys(house().doc.repeats)
    expect(house().doc.repeats[id]).toMatchObject({ members: [{ kind: 'column', id: 'c' }], along: { x: 0.5, y: 0, z: 0 }, count: 3 })
    expect(ui().selection).toEqual({ kind: 'repeat', id })
    editRepeat(id, { count: 30 })
    expect(house().past.map((e) => e.label)).toEqual(['Repeat', 'Repeat count'])
    expect(instancedCopies(house().doc, house().doc.repeats[id]).steps).toHaveLength(29)
    // The view adds no stored columns.
    expect(Object.keys(house().doc.columns)).toEqual(['c'])

    expect(breakApart(id)).toBe(true)
    const columns = Object.values(house().doc.columns)
    expect(columns).toHaveLength(30)
    expect(new Set(columns.map((c) => c.id)).size).toBe(30)
    expect(columns.map((c) => c.at.x).sort((p, q) => p - q).at(-1)).toBe(7.5)
    expect(house().doc.repeats).toEqual({})
    expect(house().past.at(-1)!.label).toBe('Break apart')
    house().undo()
    expect(Object.keys(house().doc.columns)).toEqual(['c'])
    expect(house().doc.repeats[id].count).toBe(30)
  })

  it('refuses a room, a cut shape and anything already in a repeat, saying why', () => {
    const doc = withRepeat(docWith({ a: [0, 0, 4, 0], b: [0, 2, 4, 2] }), repeatOf([{ kind: 'wall', id: 'a' }]))
    expect(repeatProblem(doc, [{ kind: 'room', id: 'x', levelId: 'ground', at: { x: 0, z: 0 } }])).toMatch(/room/)
    expect(repeatProblem(doc, [{ kind: 'wall', id: 'a' }])).toBe('Already in a repeat')
    expect(repeatProblem(doc, [{ kind: 'repeat', id: 'r' }])).toBe('Already in a repeat')
    expect(repeatProblem(doc, [{ kind: 'wall', id: 'b' }])).toBeNull()
  })

  it('holds the count to the house cap, with a toast', () => {
    house().load(withRepeat(docWith({ a: [0, 0, 0.5, 0] }), repeatOf([{ kind: 'wall', id: 'a' }], { along: { x: 0, y: 0, z: 0.05 } })))
    editRepeat('r', { count: 500 })
    expect(house().doc.repeats.r.count).toBe(HOUSE_COPY_MAX + 1)
    expect(ui().toasts.map((t) => t.message)).toContain(HOUSE_CAP_TEXT)
  })

  // v57 (SPEC v57 rule 26): of several each is asked when the others have what they get.
  describe('of several', () => {
    const two = (a: number, b: number) => {
      const doc = withRepeat(docWith({ a: [0, 0, 0.5, 0], b: [0, 5, 0.5, 5] }), repeatOf([{ kind: 'wall', id: 'a' }], { along: { x: 0, y: 0, z: 0.05 }, count: a }))
      house().load(withRepeat(doc, repeatOf([{ kind: 'wall', id: 'b' }], { id: 'q', along: { x: 0, y: 0, z: 0.05 }, count: b })))
    }
    const counts = () => [house().doc.repeats.r.count, house().doc.repeats.q.count]

    it.each([['r', 'q'], ['q', 'r']])('10 and 150 become 90 and 90 at once, asked in the order %s, %s', (...ids) => {
      two(10, 150)
      editRepeat(ids, { count: 90 })
      expect(counts()).toEqual([90, 90])
      expect(ui().toasts).toEqual([])
      expect(house().past.map(({ label }) => label)).toEqual(['Repeat count'])
    })

    it('one that finds no room stays as it was, and it is said of how many and why', () => {
      two(10, 150)
      editRepeat(['r', 'q'], { count: 120 })
      expect(counts()).toEqual([10, 120])
      expect(ui().toasts.map(({ message }) => message)).toEqual([`1 of 2 stays as it was: ${HOUSE_CAP_TEXT}`])
    })
  })

  it('switches the grid on and off, one commit each', () => {
    const doc = docWith({})
    doc.columns.c = column('c', 0)
    house().load(withRepeat(doc, repeatOf([{ kind: 'column', id: 'c' }])))
    editRepeat('r', { across: { x: 0, y: 0, z: 1 } })
    expect(house().doc.repeats.r).toMatchObject({ across: { x: 0, y: 0, z: 1 }, acrossCount: 2 })
    editRepeat('r', { across: null })
    expect(house().doc.repeats.r.across).toBeUndefined()
    expect(house().doc.repeats.r.acrossCount).toBeUndefined()
    expect(house().past).toHaveLength(2)
  })
})

describe('picking', () => {
  beforeEach(() => {
    const doc = withRepeat(addOpening(docWith({ a: [0, 0, 4, 0], b: [0, 3, 4, 3] }), 'd', 'a', 2), repeatOf([{ kind: 'wall', id: 'a' }]))
    doc.columns.c = column('c', 0, 6)
    withRepeat(doc, { id: 'q', members: [{ kind: 'column', id: 'c' }], along: { x: 1, y: 0, z: 0 }, count: 3 })
    house().load(doc)
  })

  it("reads a copy's tag as its member, so the brush paints the member", () => {
    const mesh = new Object3D()
    mesh.userData = pickData({ selection: { kind: 'wall', id: virtualId('r', 2, 0, 'a') }, part: 'sideA' })
    expect(pickOf(mesh)).toEqual({ selection: { kind: 'wall', id: 'a' }, part: 'sideA' })
    const instanced = new Object3D()
    instanced.userData = pickData({ selection: { kind: 'column', id: virtualId('q', 1, 0, 'c') }, part: 'body' })
    expect(pickOf(instanced)).toEqual({ selection: { kind: 'column', id: 'c' }, part: 'body' })
  })

  it('selects the repeat for a click on any copy, member, or a member wall\'s opening', () => {
    ui().setSelection({ kind: 'wall', id: virtualId('r', 1, 0, 'a') })
    expect(ui().selection).toEqual({ kind: 'repeat', id: 'r' })
    ui().setSelection({ kind: 'column', id: 'c' })
    expect(ui().selection).toEqual({ kind: 'repeat', id: 'q' })
    ui().setSelection({ kind: 'opening', id: 'd' })
    expect(ui().selection).toEqual({ kind: 'repeat', id: 'r' })
    // A box over a member and a copy takes the repeat once, and what is in no repeat as it is.
    ui().setSelected([{ kind: 'wall', id: 'a' }, { kind: 'wall', id: virtualId('r', 2, 0, 'a') }, { kind: 'wall', id: 'b' }])
    expect(ui().selected).toEqual([{ kind: 'repeat', id: 'r' }, { kind: 'wall', id: 'b' }])
  })

  it('hovers the repeat, and outlines every member and copy with it', () => {
    const doc = house().doc
    expect(selectionOf(doc, { selection: { kind: 'wall', id: 'a' } }, { x: 0, z: 0 })).toEqual({ kind: 'repeat', id: 'r' })
    const repeat: Selection = { kind: 'repeat', id: 'r' }
    expect(sameSelection(doc, repeat, { kind: 'wall', id: virtualId('r', 1, 0, 'a') })).toBe(true)
    expect(sameSelection(doc, repeat, { kind: 'wall', id: 'a' })).toBe(true)
    expect(sameSelection(doc, repeat, { kind: 'wall', id: 'b' })).toBe(false)
  })

  it("lays a part's faces out at every copy of an instanced mesh, for the brush's fill", () => {
    const mesh = new InstancedMesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial(), 2)
    mesh.userData = pickData({ selection: { kind: 'column', id: virtualId('q', 1, 0, 'c') }, part: 'body' })
    mesh.setMatrixAt(0, new Matrix4().makeTranslation(10, 0, 0))
    mesh.setMatrixAt(1, new Matrix4().makeTranslation(20, 0, 0))
    const geometry = partGeometry(mesh, 'body')!
    geometry.computeBoundingBox()
    expect(geometry.getAttribute('position').count).toBe(72)
    expect(geometry.boundingBox!.min.x).toBeCloseTo(9.5)
    expect(geometry.boundingBox!.max.x).toBeCloseTo(20.5)
  })

  it('selects the members themselves after Edit original, until something else is picked', () => {
    editOriginal('r')
    expect(ui().selection).toEqual({ kind: 'wall', id: 'a' })
    ui().setSelection({ kind: 'wall', id: 'a' })
    expect(ui().selection).toEqual({ kind: 'wall', id: 'a' })
    ui().setSelection({ kind: 'wall', id: virtualId('r', 1, 0, 'a') })
    expect(ui().selection).toEqual({ kind: 'repeat', id: 'r' })
  })
})

describe('deleting', () => {
  beforeEach(() => {
    const doc = withRepeat(addOpening(docWith({ a: [0, 0, 4, 0], b: [0, 3, 4, 3] }), 'd', 'a', 2), repeatOf([{ kind: 'wall', id: 'a' }, { kind: 'wall', id: 'b' }]))
    house().load(doc)
  })

  it('removes a repeat with its members (walls with their openings) in one commit', () => {
    ui().setSelection({ kind: 'repeat', id: 'r' })
    house().deleteSelection()
    expect(house().doc.repeats).toEqual({})
    expect(house().doc.walls).toEqual({})
    expect(house().doc.openings).toEqual({})
    expect(house().past.map((e) => e.label)).toEqual(['Delete repeat'])
    house().undo()
    expect(house().doc.repeats.r.members).toHaveLength(2)
  })

  it('takes a deleted member out of its repeat, and drops a repeat left with none', () => {
    editOriginal('r')
    ui().setSelected([{ kind: 'wall', id: 'a' }])
    house().deleteSelection()
    expect(house().doc.repeats.r.members).toEqual([{ kind: 'wall', id: 'b' }])
    house().deleteWall('b')
    expect(house().doc.repeats).toEqual({})
  })
})

describe('the clipboard and groups', () => {
  it('refuses a paste that would take the house past its copy cap', () => {
    const doc = docWith({ w: [0, 0, 1, 0] })
    withRepeat(doc, repeatOf([{ kind: 'wall', id: 'w' }], { along: { x: 0, y: 0, z: 0.3 }, count: 150 }))
    const parsed = parseClip(copyText(doc, [{ kind: 'repeat', id: 'r' }])!.text)
    if (!parsed || !('clip' in parsed)) throw new Error('no clip')
    expect(insertClip(doc, parsed.clip, { centre: { x: 0, z: 0 }, offset: { x: 3, z: 0 } }, { freshIds: true })).toEqual({ error: HOUSE_CAP_TEXT })
  })

  it('carries a selected repeat through copy and paste, renamed with its members', () => {
    const doc = docWith({})
    doc.columns.c = column('c', 0)
    withRepeat(doc, repeatOf([{ kind: 'column', id: 'c' }], { along: { x: 0.5, y: 0, z: 0 }, count: 7 }))
    const copy = copyText(doc, [{ kind: 'repeat', id: 'r' }])!
    const parsed = parseClip(copy.text)
    if (!parsed || !('clip' in parsed)) throw new Error('no clip')
    expect(parsed.clip.repeats).toEqual([doc.repeats.r])
    const result = insertClip(doc, parsed.clip, { centre: { x: 0, z: 0 }, offset: { x: 0, z: 3 } }, { freshIds: true })
    if ('error' in result) throw new Error(result.error)
    const repeats = Object.values(result.doc.repeats)
    expect(repeats).toHaveLength(2)
    const pasted = repeats.find((r) => r.id !== 'r')!
    expect(pasted.count).toBe(7)
    expect(pasted.members).toHaveLength(1)
    expect(pasted.members[0].id).not.toBe('c')
    expect(result.doc.columns[pasted.members[0].id].at).toEqual({ x: 0, z: 3 })
  })

  it("turns a repeat's steps with the group", () => {
    const doc = docWith({})
    doc.columns.c = column('c', 0)
    house().load(withRepeat(doc, repeatOf([{ kind: 'column', id: 'c' }], { along: { x: 0.5, y: 0, z: 0 } })))
    ui().setSelection({ kind: 'repeat', id: 'r' })
    expect(rotateGroup(Math.PI / 2)).toBe(true)
    expect(house().doc.repeats.r.along).toEqual({ x: 0, y: 0, z: 0.5 })
    expect(ui().selection).toEqual({ kind: 'repeat', id: 'r' })
  })
})

describe('locked members and the Break apart message (SPEC v14 rules 2, 4, 20)', () => {
  it('Edit original selects nothing when the member is locked', () => {
    const doc = withRepeat(docWith({ a: [0, 0, 4, 0] }), repeatOf([{ kind: 'wall', id: 'a' }]))
    doc.walls.a.locked = true
    house().load(doc)
    editOriginal('r')
    expect(ui().selected).toEqual([])
    expect(ui().selection).toBeNull()
  })

  it('Break apart of a wall whose copies stand straight above it says why it stays refused', () => {
    // A copy raised 1 m keeps the member's top, so it overlaps the member.
    house().load(withRepeat(docWith({ a: [0, 0, 4, 0] }), repeatOf([{ kind: 'wall', id: 'a' }], { along: { x: 0, y: 1, z: 0 }, count: 2 })))
    expect(breakApart('r')).toBe(false)
    expect(ui().toasts.map((toast) => toast.message)).toEqual([STACKED_COPIES])
    expect(house().doc.repeats.r).toBeDefined()
  })

  it('Break apart of a wall repeat that steps sideways still breaks apart', () => {
    // Copies 3 m along x from a 2 m wall: clear of it, and on the lot.
    house().load(withRepeat(docWith({ a: [-8, 0, -6, 0] }), repeatOf([{ kind: 'wall', id: 'a' }], { along: { x: 3, y: 0, z: 0 }, count: 2 })))
    expect(breakApart('r')).toBe(true)
    expect(house().doc.repeats).toEqual({})
  })
})
