// v18 rule 3: the collection reaches every per-kind site the v15 railings reach.
import { beforeEach, describe, expect, it } from 'vitest'
import { isLotEmpty } from '../../core/bulldoze'
import { copyText, parseClip } from '../../core/clipboard'
import { fieldOf, recordsOf } from '../../core/collections'
import { emptyDoc } from '../../core/doc'
import { extractGroup, insertClip, type Placement } from '../../core/group'
import { deleteLevel, levelContents } from '../../core/levels'
import { lockedLot, objectCount } from '../../core/lockFlags'
import { withRiders } from '../../core/standing'
import { useHouse } from '../../core/store'
import type { Furniture, HouseDoc } from '../../core/types'
import { useUI } from '../../core/ui'
import { houseView } from '../../core/view'
import { listFlagged } from '../../core/visibility'
import { assertNoVirtual } from '../../core/virtual'
import { houseBox } from '../../scene/camera/framing'
import { clipCentre } from '../../core/groupActions'
import { breakApart } from '../repeat/actions'
import { furnitureCorners, furnitureFoot } from './furniturePose'

const sofa = (more: Partial<Furniture> = {}): Furniture => ({
  id: 'f',
  levelId: 'ground',
  kind: 'sofa-3',
  at: { x: 1, z: 2 },
  rotationDeg: 30,
  width: 2.1,
  depth: 0.9,
  height: 0.85,
  ...more,
})

function withPiece(piece: Furniture = sofa()): HouseDoc {
  const doc = emptyDoc()
  doc.furniture[piece.id] = piece
  return doc
}

/** The piece after a group change, as a move, turn or mirror makes it. */
function placed(placement: Placement, piece = sofa()): Furniture {
  const doc = withPiece(piece)
  const result = insertClip(doc, extractGroup(doc, [{ kind: 'furniture', id: piece.id }]).clip, placement, { replace: true })
  if ('error' in result) throw new Error(result.error)
  return result.doc.furniture[piece.id]
}

describe('furniture in groups (rule 3)', () => {
  it('a turn turns its centre and adds to its rotation', () => {
    expect(placed({ centre: { x: 0, z: 0 }, angle: Math.PI / 2 })).toMatchObject({ at: { x: -2, z: 1 }, rotationDeg: 120 })
    // Any angle: furniture is not held to quarter turns.
    expect(placed({ centre: { x: 1, z: 2 }, angle: Math.PI / 12 }).rotationDeg).toBe(45)
  })

  it('a mirror flips mirrored and mirrors its centre and turn', () => {
    const across = placed({ centre: { x: 0, z: 0 }, mirror: 'x' })
    expect(across).toMatchObject({ at: { x: -1, z: 2 }, rotationDeg: 330, mirrored: true })
    expect(placed({ centre: { x: 0, z: 0 }, mirror: 'z' })).toMatchObject({ at: { x: 1, z: -2 }, rotationDeg: 150, mirrored: true })
    expect(placed({ centre: { x: 0, z: 0 }, mirror: 'x' }, across).mirrored).toBeUndefined()
  })

  it('a mirror leaves the body where a mirrored drawing of it would be', () => {
    const piece = sofa({ width: 2, depth: 1, rotationDeg: 30 })
    const mirrored = placed({ centre: { x: 0, z: 0 }, mirror: 'x' }, piece)
    const want = furnitureCorners(piece).map((p) => ({ x: -p.x, z: p.z }))
    const got = furnitureCorners(mirrored)
    for (const corner of want) expect(got.some((p) => Math.hypot(p.x - corner.x, p.z - corner.z) < 1e-6)).toBe(true)
  })

  it('a move keeps everything but its place', () => {
    expect(placed({ centre: { x: 0, z: 0 }, offset: { x: 3, z: 0 } })).toEqual(sofa({ at: { x: 4, z: 2 } }))
  })

  it('refuses a piece moved off the lot', () => {
    const doc = withPiece()
    const result = insertClip(doc, extractGroup(doc, [{ kind: 'furniture', id: 'f' }]).clip, { centre: { x: 0, z: 0 }, offset: { x: 20, z: 0 } }, { replace: true })
    expect('error' in result).toBe(true)
  })
})

describe('furniture on the clipboard (rule 3)', () => {
  it('copies a piece and pastes it with a fresh id, the rest the same', () => {
    const doc = withPiece(sofa({ mirrored: true, finish: { kind: 'painted', color: 'teal' }, base: 0.1 }))
    const copy = copyText(doc, [{ kind: 'furniture', id: 'f' }])!
    const parsed = parseClip(copy.text)
    if (!parsed || !('clip' in parsed)) throw new Error('no clip')
    expect(parsed.clip.furniture).toEqual([doc.furniture.f])
    const result = insertClip(doc, parsed.clip, { centre: { x: 0, z: 0 }, offset: { x: 1, z: 0 } }, { freshIds: true })
    if ('error' in result) throw new Error(result.error)
    const pasted = Object.values(result.doc.furniture).filter((one) => one.id !== 'f')
    expect(pasted).toHaveLength(1)
    expect(pasted[0]).toEqual({ ...doc.furniture.f, id: pasted[0].id, at: { x: 2, z: 2 } })
    expect(result.selected).toEqual([{ kind: 'furniture', id: pasted[0].id }])
  })

  it('reads a clip from before v18 as having none', () => {
    const doc = emptyDoc()
    doc.columns.c = { id: 'c', levelId: 'ground', at: { x: 0, z: 0 }, section: 'round', width: 0.2, height: 3, finish: { kind: 'metal', color: 'ink' } }
    const copy = JSON.parse(copyText(doc, [{ kind: 'column', id: 'c' }])!.text)
    delete copy.clip.furniture
    copy.docVersion = 13
    const parsed = parseClip(JSON.stringify(copy))
    expect(parsed && 'clip' in parsed ? parsed.clip.furniture : null).toEqual([])
  })
})

describe('repeated furniture (rule 3)', () => {
  it('copies a piece with each step, lifted by the step up', () => {
    const doc = withPiece(sofa({ base: 0.1 }))
    doc.repeats.p = { id: 'p', members: [{ kind: 'furniture', id: 'f' }], along: { x: 2, y: 0.5, z: 0 }, count: 3 }
    const view = houseView(doc)
    const copies = Object.values(view.furniture).filter((one) => one.id !== 'f').sort((a, b) => a.at.x - b.at.x)
    expect(copies.map((one) => [one.at.x, one.base])).toEqual([
      [3, 0.6],
      [5, 1.1],
    ])
    // The copies live only in the view.
    expect(Object.keys(doc.furniture)).toEqual(['f'])
    expect(() => assertNoVirtual(doc)).not.toThrow()
    expect(() => assertNoVirtual(view)).toThrow()
  })
})

describe('a repeat of furniture broken apart', () => {
  it('leaves each copy as a stored piece of its own', () => {
    const doc = withPiece()
    doc.repeats.p = { id: 'p', members: [{ kind: 'furniture', id: 'f' }], along: { x: 3, y: 0, z: 0 }, count: 3 }
    useHouse.getState().load(doc)
    expect(breakApart('p')).toBe(true)
    const after = useHouse.getState().doc
    expect(after.repeats).toEqual({})
    expect(Object.values(after.furniture).map((one) => one.at.x).sort((a, b) => a - b)).toEqual([1, 4, 7])
  })
})

describe('furniture and levels (rule 3)', () => {
  beforeEach(() => {
    const doc = emptyDoc()
    doc.levels.push({ id: 'l1', height: 3 })
    doc.furniture.up = sofa({ id: 'up', levelId: 'l1' })
    doc.furniture.down = sofa({ id: 'down' })
    useHouse.getState().load(doc)
    useUI.setState({ activeLevelId: 'l1', toasts: [] })
  })

  it('counts the pieces on a level', () => {
    expect(levelContents(useHouse.getState().doc, 'l1')).toBe(1)
  })

  it('a deleted level takes its furniture with it, in the same undo step', () => {
    expect(deleteLevel('l1')).toBe(true)
    expect(Object.keys(useHouse.getState().doc.furniture)).toEqual(['down'])
    useHouse.getState().undo()
    expect(Object.keys(useHouse.getState().doc.furniture).sort()).toEqual(['down', 'up'])
  })
})

describe('the other per-kind sites (rule 3)', () => {
  it('finds the collection by its kind', () => {
    const doc = withPiece()
    expect(fieldOf('furniture')).toBe('furniture')
    expect(fieldOf('railing')).toBe('railings')
    expect(recordsOf(doc, 'furniture')).toBe(doc.furniture)
  })

  it('a lot with a piece is not empty, and counts it', () => {
    expect(isLotEmpty(emptyDoc())).toBe(true)
    expect(isLotEmpty(withPiece())).toBe(false)
    expect(objectCount(withPiece())).toBe(objectCount(emptyDoc()) + 1)
  })

  it('lists a hidden piece, and keeps a locked one through Clear the lot', () => {
    expect(listFlagged(withPiece(sofa({ hidden: true }))).map((row) => row.label)).toEqual(['Furniture · Ground'])
    expect(lockedLot(withPiece(sofa({ locked: true })), emptyDoc())?.furniture.f).toEqual(sofa({ locked: true }))
  })

  it('rides a platform it stands on, and stands on it', () => {
    const doc = withPiece()
    doc.floors.p = {
      id: 'p',
      levelId: 'ground',
      nodes: [{ x: -2, z: 0 }, { x: 4, z: 0 }, { x: 4, z: 4 }, { x: -2, z: 4 }],
      finish: { kind: 'oak', color: 'sand' },
      height: 0.6,
      sideFinish: { kind: 'plaster', color: 'chalk' },
    }
    expect(withRiders(doc, [{ kind: 'floor', id: 'p' }])).toContainEqual({ kind: 'furniture', id: 'f' })
    expect(furnitureFoot(doc, doc.furniture.f)).toBeCloseTo(0.6, 9)
    expect(furnitureFoot(doc, { ...doc.furniture.f, base: 0.2 })).toBeCloseTo(0.8, 9)
  })

  it("centres a group on a piece's body", () => {
    const doc = withPiece(sofa({ at: { x: 2, z: 1 }, rotationDeg: 0 }))
    expect(clipCentre(extractGroup(doc, [{ kind: 'furniture', id: 'f' }]).clip)).toEqual({ x: 2, z: 1 })
  })

  it('frames the house round a piece', () => {
    const box = houseBox(withPiece(sofa({ at: { x: 8, z: 0 }, rotationDeg: 0, base: 1.45, height: 0.75 })))
    expect(box.max.x).toBeCloseTo(9.05, 9)
    expect(box.top).toBeCloseTo(2.2, 9)
  })
})
