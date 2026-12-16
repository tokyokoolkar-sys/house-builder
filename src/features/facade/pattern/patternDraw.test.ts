// v36 (SPEC v36 rules 7 and 8): which copies are drawn whole, cut or not at all, judged by where their parts reach;
// and the outer boxes' hits.
import { Matrix4, Mesh, Raycaster, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { boxRaycast, copyExtent, drawnCopies } from './patternDraw'
import { copy, part, pattern } from './patternTestKit'
import { placeCopies } from './placeCopies'

/** A 2 × 1.5 face with a window from x 0.8 to 1.2, y 0.5 to 1 (clear rectangle 0.75..1.25, 0.45..1.05). */
const face = { length: 2, height: 1.5, openings: [{ x0: 0.8, y0: 0.5, x1: 1.2, y1: 1 }] }
const clear = { x0: 0.75, y0: 0.45, x1: 1.25, y1: 1.05 }
const meetsClear = (r: { x0: number; y0: number; x1: number; y1: number }) => r.x0 < clear.x1 - 1e-6 && r.x1 > clear.x0 + 1e-6 && r.y0 < clear.y1 - 1e-6 && r.y1 > clear.y0 + 1e-6
/** The reviewer's case: a 0.25 m cell whose part sits 0.2 right of its centre, reaching 0.1 past the cell's side. */
const stickingOut = (atOpenings: 'cut' | 'skip') => pattern({ cell: { w: 0.25, h: 0.25, d: 0.1, parts: [part({ x: 0.2, sx: 0.2 })] }, atOpenings })

describe('a copy’s extent', () => {
  it('reaches as far as its parts, past the cell’s box', () => {
    const cell = stickingOut('cut').cell
    const extent = copyExtent(cell, copy({ x: 1, y: 0.5 }))!
    expect(extent.x0).toBeCloseTo(1.1, 9)
    expect(extent.x1).toBeCloseTo(1.3, 9)
    expect(extent.y0).toBeCloseTo(0.45, 9)
    expect(extent.y1).toBeCloseTo(0.55, 9)
  })

  it('takes a turned copy’s depth into its width', () => {
    const cell = pattern({ cell: { w: 0.25, h: 0.25, d: 0.1, parts: [part({ sx: 0.25, sz: 0.25, z: 0 })] } }).cell
    const extent = copyExtent(cell, copy({ x: 1, turn: 45 }))!
    expect(extent.x1 - extent.x0).toBeCloseTo(0.25 * Math.SQRT2, 9)
  })

  it('is none for a cell with no parts', () => {
    expect(copyExtent({ w: 0.25, h: 0.25, d: 0.1, parts: [] }, copy())).toBeNull()
  })
})

describe('the copies drawn (SPEC v36 rule 7)', () => {
  it('cut at openings: a copy whose part sticks into the clear rectangle is clipped, never drawn whole', () => {
    const p = stickingOut('cut')
    const placed = placeCopies(p, face)
    // The layout judges the cell's box, so some copy it leaves whole reaches the window.
    expect(placed.some((c) => !c.clipped && meetsClear(copyExtent(p.cell, c)!))).toBe(true)
    const drawn = drawnCopies(p, face, placed)
    expect(drawn.filter((c) => !c.clipped).some((c) => meetsClear(copyExtent(p.cell, c)!))).toBe(false)
    expect(drawn.filter((c) => c.clipped).some((c) => meetsClear(copyExtent(p.cell, c)!))).toBe(true)
  })

  it('skip at openings: no copy reaching the clear rectangle is drawn', () => {
    const p = stickingOut('skip')
    const drawn = drawnCopies(p, face, placeCopies(p, face))
    expect(drawn.length).toBeGreaterThan(0)
    expect(drawn.some((c) => meetsClear(copyExtent(p.cell, c)!))).toBe(false)
  })

  it('a copy turned near the face’s end is clipped there', () => {
    const p = pattern({ cell: { w: 0.25, h: 0.25, d: 0.1, parts: [part({ sx: 0.25, sz: 0.1 })] }, rules: [{ property: 'turn', driver: { kind: 'constant', value: 1 }, min: 0, max: 60, ease: 'linear' }] })
    const placed = placeCopies(p, { ...face, openings: [] })
    const last = placed.filter((c) => !c.clipped).at(-1)!
    expect(copyExtent(p.cell, last)!.x1).toBeGreaterThan(2)
    const drawn = drawnCopies(p, { ...face, openings: [] }, placed)
    for (const c of drawn.filter((one) => !one.clipped)) {
      const extent = copyExtent(p.cell, c)!
      expect(extent.x0).toBeGreaterThanOrEqual(-1e-6)
      expect(extent.x1).toBeLessThanOrEqual(2 + 1e-6)
    }
  })

  it('draws a copy whole when its parts stay clear though its cell box does not', () => {
    // A small part in a large cell: the cells' boxes cross the window's clear rectangle, their parts may not.
    const p = pattern({ cell: { w: 0.5, h: 0.5, d: 0.1, parts: [part({ sx: 0.05, sy: 0.05 })] }, atOpenings: 'cut' })
    const placed = placeCopies(p, face)
    const drawn = drawnCopies(p, face, placed)
    expect(drawn.filter((c) => c.clipped).length).toBeLessThan(placed.filter((c) => c.clipped).length)
  })

  it('leaves out a copy reaching above the top', () => {
    const p = pattern({ cell: { w: 0.25, h: 0.25, d: 0.1, parts: [part({ y: 0.1, sy: 0.1 })] } })
    const drawn = drawnCopies(p, { ...face, openings: [] }, placeCopies(p, { ...face, openings: [] }), 1)
    expect(drawn.length).toBeGreaterThan(0)
    for (const c of drawn) expect(copyExtent(p.cell, c)!.y1).toBeLessThanOrEqual(1 + 1e-6)
  })
})

describe('the outer boxes’ hits', () => {
  const mesh = new Mesh()
  mesh.raycast = boxRaycast([{ x0: 0, y0: 0, x1: 1, y1: 1, depth: 0.2 }])
  mesh.updateMatrixWorld()
  const normalOf = (origin: Vector3, direction: Vector3) => {
    const [hit] = new Raycaster(origin, direction).intersectObject(mesh)
    return hit.face!.normal.toArray()
  }

  it('report the met face’s own normal: front, side or top', () => {
    expect(normalOf(new Vector3(0.5, 0.5, 5), new Vector3(0, 0, -1))).toEqual([0, 0, 1])
    expect(normalOf(new Vector3(-5, 0.5, 0.1), new Vector3(1, 0, 0))).toEqual([-1, 0, 0])
    expect(normalOf(new Vector3(5, 0.5, 0.1), new Vector3(-1, 0, 0))).toEqual([1, 0, 0])
    expect(normalOf(new Vector3(0.5, 5, 0.1), new Vector3(0, -1, 0))).toEqual([0, 1, 0])
  })

  it('in the mesh’s own space, as a mesh’s triangle hits give theirs', () => {
    const turned = new Mesh()
    turned.raycast = mesh.raycast
    turned.applyMatrix4(new Matrix4().makeRotationY(Math.PI / 2))
    turned.updateMatrixWorld()
    const [hit] = new Raycaster(new Vector3(5, 0.5, -0.5), new Vector3(-1, 0, 0)).intersectObject(turned)
    expect(hit.face!.normal.toArray()).toEqual([0, 0, 1])
  })
})
