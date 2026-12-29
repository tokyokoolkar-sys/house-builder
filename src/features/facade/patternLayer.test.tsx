// v36 (SPEC v36 rules 7 and 8): a wall side's pattern layer in the house: drawn on its face, hit, walked and painted
// as the rules say, and the old kinds drawn exactly as before.
import { InstancedMesh, Mesh, Raycaster, Vector3 } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { WALL_CUT_HEIGHT } from '../../core/constants'
import { pickOf, partOf } from '../../core/pick'
import { useHouse } from '../../core/store'
import type { Facade, HouseDoc } from '../../core/types'
import { useUI } from '../../core/ui'
import { meetings } from '../../scene/walk/meets'
import { paintStroke, partLabel, targetAt, type Brush } from '../paint/brush'
import { useBrush } from '../paint/brushStore'
import { pickUp } from '../paint/stroke'
import { addOpening, docWith } from '../walls/testDocs'
import { mountScene, type Rig } from '../walls/testRig'
import { FacadeLayer } from './FacadeLayer'
import { facadeMembers, facadeWalkerBoxes, patternFaceOf } from './facadeGeometry'
import { drawnCopies } from './pattern/patternDraw'
import { part, pattern } from './pattern/patternTestKit'
import { placeCopies } from './pattern/placeCopies'

vi.mock('@react-three/drei', () => ({ Html: () => null }))

const finish = { kind: 'painted' as const, color: 'chalk' as const }
const layer = (over: Partial<Facade> = {}): Facade => ({
  kind: 'pattern',
  gap: 0.05,
  depth: 0.1,
  size: 0.05,
  spacing: 0.15,
  finish,
  pattern: pattern({
    cell: { w: 0.25, h: 0.25, d: 0.1, parts: [part({ material: { kind: 'brick', color: '#b5603c' } }), part({ kind: 'cylinder', sx: 0.05, sy: 0.25, sz: 0.05, z: 0.02, material: { kind: 'timber', color: '#9a6b3f' } })] },
  }),
  ...over,
})
const louvre = { kind: 'louvreV' as const, gap: 0.05, depth: 0.1, size: 0.05, spacing: 0.15, finish }

/** A 4 m wall (a → b along +x) with a window, a pattern on its left face, and a second wall with old layers. */
function house(): HouseDoc {
  const doc = docWith({ w: [0, 0, 4, 0], v: [0, 3, 4, 3] })
  addOpening(doc, 'o', 'w', 2, 'windowSmall')
  doc.walls.w.facade = { left: layer() }
  doc.walls.v.facade = { left: louvre, right: { ...louvre, kind: 'boards', size: 0.1, spacing: 0.15 } }
  return doc
}

const brush: Brush = { family: 'trim', kind: 'metal', color: 'ink', colourOnly: false }

beforeEach(() => useUI.setState({ tool: 'select', activeLevelId: 'ground', cutaway: 'up', cameraMode: 'orbit' }))
afterEach(() => useUI.setState({ cutaway: 'up' }))

async function drawn(doc: HouseDoc): Promise<Rig> {
  useHouse.getState().load(doc)
  return mountScene(<FacadeLayer />)
}
const patternMeshes = (rig: Rig) => rig.find((o): o is Mesh => o instanceof Mesh && o.name.startsWith('facade:'))
/** Every mesh but the rig's ground catcher, as (type, instances, geometry, material) in scene order. */
const census = (rig: Rig) =>
  rig
    .find((o): o is Mesh => o instanceof Mesh && pickOf(o) !== null)
    .map((m) => [m.type, (m as InstancedMesh).count ?? 1, m.geometry.type, (m.material as { type: string }).type, m.position.toArray().map((v) => +v.toFixed(6))].join(' '))

describe('a wall’s pattern layer, drawn (SPEC v36 rule 7)', () => {
  it('draws each part’s whole copies on the face, picked as that side’s facade', async () => {
    const doc = house()
    const face = patternFaceOf(doc, doc.walls.w, 'left', 0.05)
    const whole = placeCopies(doc.walls.w.facade!.left!.pattern!, face).filter((c) => !c.clipped).length
    const rig = await drawn(doc)
    const meshes = patternMeshes(rig).filter((m): m is InstancedMesh => m instanceof InstancedMesh)
    expect(meshes.map((m) => m.name).sort()).toEqual(['facade:w:left:part0', 'facade:w:left:part1'])
    expect(meshes.every((m) => m.count === whole)).toBe(true)
    expect(pickOf(meshes[0])).toMatchObject({ selection: { kind: 'wall', id: 'w' } })
    expect(partOf({ object: meshes[0], face: null })).toBe('facadeA')
    await rig.unmount()
  })

  it('stands on its own face: the left face, out of the wall, from the wall’s start', async () => {
    const rig = await drawn(house())
    const brick = patternMeshes(rig).find((m) => m.name === 'facade:w:left:part0') as InstancedMesh
    brick.computeBoundingBox()
    const box = brick.boundingBox!.clone().applyMatrix4(brick.matrixWorld)
    // The left of a → b (+x) is −z; the wall is 0.15 thick, the layer 0.05 off it and 0.1 deep.
    expect(box.max.z).toBeCloseTo(-0.075 - 0.05, 6)
    expect(box.min.z).toBeCloseTo(-0.075 - 0.15, 6)
    expect(box.min.x).toBeGreaterThanOrEqual(-1e-6)
    expect(box.max.x).toBeLessThanOrEqual(4 + 1e-6)
    await rig.unmount()
  })

  it('rays meet its outer box (Measure, picking and the brush), from in front of the face', async () => {
    const rig = await drawn(house())
    const ray = new Raycaster(new Vector3(0.5, 1, -5), new Vector3(0, 0, 1))
    const hit = ray.intersectObjects(patternMeshes(rig), false)[0]
    expect(hit.point.z).toBeCloseTo(-0.075 - 0.15, 6)
    await rig.unmount()
  })

  it('a click on it selects its wall; a drag released on it (a handle dragged across a wrap’s corner) does not', async () => {
    const rig = await drawn(house())
    const brick = patternMeshes(rig).find((m) => m.name === 'facade:w:left:part0') as InstancedMesh
    brick.computeBoundingBox()
    const top = brick.boundingBox!.clone().applyMatrix4(brick.matrixWorld).max.y
    useUI.getState().setSelection(null)
    await rig.send('Down', [0.5, top, -0.175], 1)
    await rig.send('Up', [3.5, top, -0.175])
    await rig.send('Click', [3.5, top, -0.175])
    expect(useUI.getState().selection).toBeNull()
    await rig.click([3.5, top, -0.175])
    expect(useUI.getState().selection).toEqual({ kind: 'wall', id: 'w' })
    await rig.unmount()
  })

  it('a house without pattern facades makes the same meshes as before; a pattern on one face leaves the old layers as they were', async () => {
    const old = house()
    delete old.walls.w.facade
    const before = await drawn(old)
    const meshes = census(before)
    expect(patternMeshes(before)).toHaveLength(0)
    // As v16 draws them: one instanced mesh of every member per side.
    const louvres = facadeMembers(old, old.walls.v, 'left').length
    const boards = facadeMembers(old, old.walls.v, 'right').length
    expect(meshes.map((m) => m.split(' ').slice(0, 2).join(' '))).toEqual([`Mesh ${louvres}`, `Mesh ${boards}`])
    expect(before.find((o): o is InstancedMesh => o instanceof InstancedMesh)).toHaveLength(2)
    await before.unmount()
    const after = await drawn(house())
    const oldLayers = after.find((o): o is Mesh => o instanceof Mesh && pickOf(o) !== null && !o.name.startsWith('facade:'))
    expect(oldLayers.length + patternMeshes(after).length).toBe(census(after).length)
    expect(oldLayers.map((m) => [m.type, (m as InstancedMesh).count, m.geometry.type, (m.material as { type: string }).type, m.position.toArray().map((v) => +v.toFixed(6))].join(' '))).toEqual(meshes)
    await after.unmount()
  })

  it('v38 (SPEC v38 rule 9): draws on a curved wall too; nothing on a hidden one', async () => {
    const curved = house()
    curved.walls.w.bulge = 0.5
    const a = await drawn(curved)
    expect(patternMeshes(a).length).toBeGreaterThan(0)
    await a.unmount()
    const hidden = house()
    hidden.walls.w.hidden = true
    const b = await drawn(hidden)
    expect(patternMeshes(b)).toHaveLength(0)
    await b.unmount()
  })

  it('a cut-away wall keeps only the copies under its stub', async () => {
    useUI.setState({ cutaway: 'down' })
    const doc = house()
    const p = doc.walls.w.facade!.left!.pattern!
    const face = patternFaceOf(doc, doc.walls.w, 'left', 0.05)
    const under = drawnCopies(p, face, placeCopies(p, face), WALL_CUT_HEIGHT).filter((c) => !c.clipped).length
    const rig = await drawn(doc)
    const brick = patternMeshes(rig).find((m) => m.name === 'facade:w:left:part0') as InstancedMesh
    expect(brick.count).toBe(under)
    expect(under).toBeGreaterThan(0)
    await rig.unmount()
  })
})

describe('the walker meets a pattern layer (SPEC v36 rule 8)', () => {
  it('as one box per run, gap + cell depth + the most push deep, broken at the window', () => {
    const doc = house()
    doc.walls.w.facade!.left!.pattern!.rules = [{ property: 'push', driver: { kind: 'constant', value: 1 }, min: 0, max: 0.1, ease: 'linear' }]
    const boxes = facadeWalkerBoxes(doc, doc.walls.w, 'left')
    expect(boxes).toHaveLength(2)
    const window = doc.openings.o
    expect(boxes[0].corners[1].x).toBeCloseTo(2 - window.width / 2 - 0.05, 9)
    // Left of +x is −z: from the face at −0.075 out to −0.075 − (0.05 + 0.1 + 0.1).
    expect(boxes[0].corners[0].z).toBeCloseTo(-0.075, 9)
    expect(boxes[0].corners[3].z).toBeCloseTo(-0.325, 9)
    expect([boxes[0].y0, boxes[0].y1]).toEqual([0, patternFaceOf(doc, doc.walls.w, 'left', 0.05).height])
    expect(meetings(doc).blockers.length - meetings((() => {
      const bare = house()
      delete bare.walls.w.facade
      return bare
    })()).blockers.length).toBe(2)
  })

  it('a band’s boxes run from its bottom to its top; v38 (rule 9): a curved wall’s are broken along the curve', () => {
    const doc = house()
    doc.walls.w.facade!.left!.pattern!.band = { x0: 0, x1: 4, y0: 1.8, y1: 2.4 }
    const boxes = facadeWalkerBoxes(doc, doc.walls.w, 'left')
    expect(boxes.length).toBeGreaterThan(0)
    expect(boxes.every((b) => b.y0 === 1.8 && b.y1 === 2.4)).toBe(true)
    doc.walls.w = { ...doc.walls.w, bulge: 0.4 }
    const curved = facadeWalkerBoxes(doc, doc.walls.w, 'left')
    expect(curved.length).toBeGreaterThan(10)
    expect(curved.every((b) => b.y0 === 1.8 && b.y1 === 2.4)).toBe(true)
  })
})

describe('the brush on a pattern layer (SPEC v36 rule 8)', () => {
  beforeEach(() => useHouse.getState().load(house()))

  it('paints every part’s colour at once, each keeping its kind, in one undo step', () => {
    const doc = useHouse.getState().doc
    const target = targetAt(doc, { selection: { kind: 'wall', id: 'w' } }, 'facadeA', { x: 1, z: 0 })!
    expect(partLabel(doc, target)).toBe('Pattern · Side A')
    const steps = useHouse.getState().past.length
    paintStroke([target], brush)
    const after = useHouse.getState()
    expect(after.past.length).toBe(steps + 1)
    expect(after.doc.walls.w.facade!.left!.pattern!.cell.parts.map((p) => p.material)).toEqual([
      { kind: 'brick', color: 'ink' },
      { kind: 'timber', color: 'ink' },
    ])
    // The layer's finish, which a pattern does not draw, is left as it was.
    expect(after.doc.walls.w.facade!.left!.finish).toEqual(finish)
  })

  it('parts of one colour already are no change; parts of several are', () => {
    const doc = useHouse.getState().doc
    const target = targetAt(doc, { selection: { kind: 'wall', id: 'w' } }, 'facadeA', { x: 1, z: 0 })!
    const steps = useHouse.getState().past.length
    paintStroke([target], { ...brush, color: '#b5603c' })
    expect(useHouse.getState().past.length).toBe(steps + 1)
    paintStroke([target], { ...brush, color: '#b5603c' })
    expect(useHouse.getState().past.length).toBe(steps + 1)
  })

  it('picked up, gives its first part’s colour and keeps the brush’s kind', () => {
    useBrush.setState({ family: 'wall', kind: 'brick', color: 'sage', colourOnly: false, stroke: [] })
    const target = targetAt(useHouse.getState().doc, { selection: { kind: 'wall', id: 'w' } }, 'facadeA', { x: 1, z: 0 })!
    pickUp(target)
    expect(useBrush.getState()).toMatchObject({ family: 'wall', kind: 'brick', color: '#b5603c' })
    expect(useHouse.getState().past).toHaveLength(0)
  })

  it('a layer with no parts has nothing to paint', () => {
    const doc = house()
    doc.walls.w.facade!.left!.pattern!.cell.parts = []
    expect(targetAt(doc, { selection: { kind: 'wall', id: 'w' } }, 'facadeA', { x: 1, z: 0 })).toBeNull()
  })
})
