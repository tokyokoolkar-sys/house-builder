// Free shapes in what every object shares (SPEC v10 Q21): turn, mirror, move, clipboard, duplicate,
// select all, box select, the group ring and the brush.
import { Matrix4, Vector3 } from 'three'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { copyText, duplicate, parseClip, pasteText, selectAll } from '../../core/clipboard'
import { emptyDoc } from '../../core/doc'
import { extractGroup, insertClip, type Placement } from '../../core/group'
import { cancelPlacing, mirrorGroup, rotateGroup, usePlacing } from '../../core/groupActions'
import { OFF_LOT } from '../../core/pullEdge'
import { useHouse } from '../../core/store'
import type { FreeShape, HouseDoc, Selection } from '../../core/types'
import { useUI } from '../../core/ui'
import { boxSelection, type Project } from '../../scene/group/boxSelect'
import { ringOf } from '../../scene/group/math'
import { partLabel, targetAt } from '../paint/brush'
import { useBrush } from '../paint/brushStore'
import { addToStroke, endStroke, pickUp } from '../paint/stroke'
import { docWith } from '../walls/testDocs'
import { shapePose, shapeWorldGeometry } from './geometry'
import { newShape } from './shapeRules'

const shapeOnly: Selection[] = [{ kind: 'shape', id: 's' }]
/** A wedge turned all three ways: no two of its corners stand in for each other under a mirror. */
const tipped = (patch: Partial<FreeShape> = {}): FreeShape => ({
  ...newShape('s', 'ground', 'wedge', 'solid', { x: 3, z: 1 }),
  size: { x: 1, y: 2, z: 3 },
  lift: 0.5,
  rotation: { yaw: 0.4, pitch: 0.3, roll: -0.2 },
  ...patch,
})
const prism = tipped({ kind: 'prism', outline: [{ x: -1, z: 0 }, { x: 1, z: 0 }, { x: -1, z: 1 }] })

function house(shape: FreeShape = tipped()): HouseDoc {
  const doc = emptyDoc()
  doc.shapes.s = shape
  return doc
}

/** The corners of the shape's solid in the world, each once, rounded and sorted. */
function points(doc: HouseDoc, shape: FreeShape, then: Matrix4 = new Matrix4()): string[] {
  const position = shapeWorldGeometry(doc, shape).applyMatrix4(then).getAttribute('position')
  const all = Array.from({ length: position.count }, (_, i) => new Vector3().fromBufferAttribute(position, i))
  // To a tenth of a millimetre: positions are stored as 32-bit floats. "+ 0" folds -0 into 0.
  return [...new Set(all.map((p) => p.toArray().map((v) => Math.round(v * 1e4) + 0).join()))].sort()
}

function placed(doc: HouseDoc, placement: Placement): FreeShape {
  const result = insertClip(doc, extractGroup(doc, shapeOnly).clip, placement, { replace: true })
  if ('error' in result) throw new Error(result.error)
  return result.doc.shapes.s
}

/** The reflection through the plane x = at, or z = at. */
const reflection = (axis: 'x' | 'z', at: number) =>
  new Matrix4()
    .makeTranslation(axis === 'x' ? 2 * at : 0, 0, axis === 'z' ? 2 * at : 0)
    .multiply(new Matrix4().makeScale(axis === 'x' ? -1 : 1, 1, axis === 'z' ? -1 : 1))

const doc = () => useHouse.getState().doc
const labels = () => useHouse.getState().past.map((entry) => entry.label)

beforeEach(() => {
  useUI.setState({ tool: 'select', editing: false, activeLevelId: 'ground', toasts: [], viewing: null })
  useHouse.getState().load(house())
  useUI.getState().setSelected(shapeOnly)
})
afterEach(() => cancelPlacing())

describe('mirroring and turning a shape', () => {
  it.each<['x' | 'z', string, FreeShape]>([
    ['x', 'wedge', tipped()],
    ['z', 'wedge', tipped()],
    ['x', 'prism', prism],
    ['z', 'prism', prism],
    ['x', 'cut prism', { ...prism, mode: 'cut' }],
  ])('mirrors left to right or front to back (%s): a tipped %s lands where its mirror image stands', (axis, _name, shape) => {
    const before = house(shape)
    const after = placed(before, { centre: { x: 1, z: 2 }, mirror: axis })
    expect(points(before, after)).toEqual(points(before, shape, reflection(axis, axis === 'x' ? 1 : 2)))
  })

  it('turns it about the centre given, as the plan turns', () => {
    const before = house()
    const after = placed(before, { centre: { x: 0, z: 0 }, angle: Math.PI / 2 })
    // +x turns toward +z.
    const quarter = new Matrix4().makeRotationY(-Math.PI / 2)
    expect(points(before, after)).toEqual(points(before, tipped(), quarter))
  })

  it('does both from the card and the group card, one commit each', () => {
    expect(rotateGroup(Math.PI / 2)).toBe(true)
    expect(mirrorGroup('x')).toBe(true)
    expect(labels()).toEqual(['Rotate 1 object', 'Mirror 1 object'])
  })

  it('leaves an attached shape on its wall (following it is the wall work)', () => {
    const attach = { wallId: 'w', offset: 1, side: 'left' } as const
    const walled = docWith({ w: [0, 0, 4, 0] })
    walled.shapes.s = tipped({ attach })
    expect(placed(walled, { centre: { x: 0, z: 0 }, mirror: 'x' }).attach).toEqual(attach)
  })

  it('refuses a move that takes its centre off the lot', () => {
    const result = insertClip(doc(), extractGroup(doc(), shapeOnly).clip, { centre: { x: 0, z: 0 }, offset: { x: 20, z: 0 } }, { replace: true })
    expect(result).toEqual({ error: OFF_LOT })
  })
})

describe('copying a shape', () => {
  it('comes back from the clipboard text as it was', () => {
    const parsed = parseClip(copyText(doc(), shapeOnly)!.text)
    expect(parsed).toMatchObject({ clip: { shapes: [tipped()] } })
  })

  it('reads a clip from before shapes existed', () => {
    const walled = docWith({ w: [0, 0, 4, 0] })
    const copy = JSON.parse(copyText(walled, [{ kind: 'wall', id: 'w' }])!.text)
    delete copy.clip.shapes
    copy.docVersion = 6
    expect(parseClip(JSON.stringify(copy))).toMatchObject({ clip: { shapes: [] } })
  })

  it('duplicates into a ghost to place, and pasting places a new one', () => {
    duplicate()
    expect(usePlacing.getState().placing).toMatchObject({ verb: 'Duplicate', clip: { shapes: [{ kind: 'wedge' }] } })
    expect(labels()).toEqual([])
    cancelPlacing()
    pasteText(copyText(doc(), shapeOnly)!.text)
    const { clip, levels } = usePlacing.getState().placing!
    const result = insertClip(doc(), clip, { centre: { x: 0, z: 0 }, offset: { x: 2, z: 0 } }, { freshIds: true, levels })
    if ('error' in result) throw new Error(result.error)
    expect(Object.values(result.doc.shapes).map((shape) => shape.at)).toEqual([{ x: 3, z: 1 }, { x: 5, z: 1 }])
  })

  it('takes an attached shape without its wall as a free one, where it stood', () => {
    const walled = docWith({ w: [0, 5, 4, 5] })
    // Its stored place lags the wall.
    walled.shapes.s = { ...newShape('s', 'ground', 'box', 'cut', { x: -9, z: -9 }), attach: { wallId: 'w', offset: 1, side: 'left' } }
    const parsed = parseClip(copyText(walled, shapeOnly)!.text)
    if (!parsed || !('clip' in parsed)) throw new Error('no clip')
    const [copy] = parsed.clip.shapes!
    expect(copy.attach).toBeUndefined()
    expect(shapePose(emptyDoc(), copy).elements).toEqual(shapePose(walled, walled.shapes.s).elements)
  })

  it('carries an attached shape on the copy of its wall', () => {
    const walled = docWith({ w: [0, 0, 4, 0] })
    walled.shapes.s = { ...newShape('s', 'ground', 'box', 'cut', { x: 1, z: 0 }), attach: { wallId: 'w', offset: 1, side: 'left' } }
    const { clip } = extractGroup(walled, [{ kind: 'wall', id: 'w' }, ...shapeOnly])
    const result = insertClip(walled, clip, { centre: { x: 0, z: 0 }, offset: { x: 0, z: 3 } }, { freshIds: true })
    if ('error' in result) throw new Error(result.error)
    const wall = result.selected.find((one) => one.kind === 'wall')!
    const copy = result.selected.find((one) => one.kind === 'shape')!
    expect(result.doc.shapes[copy.id].attach?.wallId).toBe(wall.id)
    expect(wall.id).not.toBe('w')
  })

  it('lowers a shape pasted too high to the top of the house', () => {
    const two = house(tipped({ lift: 5 }))
    two.levels.push({ id: 'up', height: 3 })
    const { clip } = extractGroup(two, shapeOnly)
    const result = insertClip(two, clip, { centre: { x: 0, z: 0 } }, { freshIds: true, levels: { ground: 'up' } })
    if ('error' in result) throw new Error(result.error)
    const copy = result.doc.shapes[result.selected[0].id]
    expect(copy).toMatchObject({ levelId: 'up', lift: 3 })
  })
})

describe('selecting shapes', () => {
  it('takes them with select all, cuts too', () => {
    const two = house()
    two.shapes.c = newShape('c', 'ground', 'box', 'cut', { x: 0, z: 0 })
    useHouse.getState().load(two)
    selectAll()
    expect(useUI.getState().selected.map((one) => one.id).sort()).toEqual(['c', 's'])
  })

  it('boxes the ones wholly inside, on the level asked', () => {
    const down: Project = ({ x, z }) => ({ x: x * 10, y: z * 10 })
    const two = emptyDoc()
    two.levels.push({ id: 'up', height: 3 })
    two.shapes.in = newShape('in', 'ground', 'box', 'solid', { x: 2, z: 2 })
    two.shapes.half = newShape('half', 'ground', 'box', 'solid', { x: 5, z: 2 })
    two.shapes.above = newShape('above', 'up', 'box', 'solid', { x: 2, z: 2 })
    const found = boxSelection(two, 'ground', { left: 0, top: 0, right: 50, bottom: 50 }, down)
    expect(found).toEqual([{ kind: 'shape', id: 'in' }])
  })

  it('draws no group ring round one shape alone (it has its own), and one round two', () => {
    expect(ringOf(doc(), extractGroup(doc(), shapeOnly).clip)).toBeNull()
    const two = house()
    two.shapes.t = newShape('t', 'ground', 'box', 'solid', { x: -3, z: 0 })
    expect(ringOf(two, extractGroup(two, [...shapeOnly, { kind: 'shape', id: 't' }]).clip)).not.toBeNull()
  })
})

describe('the brush on a shape', () => {
  const hit = (house: HouseDoc) => targetAt(house, { selection: { kind: 'shape', id: 's' } }, 'body', { x: 0, z: 0 })

  it('paints a solid as one part named "Shape", in one commit', () => {
    const target = hit(doc())!
    expect(partLabel(doc(), target)).toBe('Shape')
    useBrush.setState({ family: 'wall', kind: 'brick', color: 'sage', colourOnly: false, stroke: [] })
    addToStroke(target)
    endStroke()
    expect(doc().shapes.s.finish).toEqual({ kind: 'brick', color: 'sage' })
    expect(labels()).toEqual(['Paint 1 part'])
  })

  it('picks a solid’s finish up with Alt', () => {
    const painted = house(tipped({ finish: { kind: 'brick', color: 'rose' } }))
    useHouse.getState().load(painted)
    pickUp(hit(doc()))
    expect(useBrush.getState()).toMatchObject({ family: 'wall', kind: 'brick', color: 'rose' })
    expect(labels()).toEqual([])
  })

  it('does not paint a cut', () => {
    expect(hit(house(tipped({ mode: 'cut' })))).toBeNull()
  })
})
