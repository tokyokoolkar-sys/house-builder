// v36 (SPEC v36 rules 7 and 8): which copies are drawn whole, cut or not at all, judged by where their parts reach;
// and the outer boxes' hits.
import { Box3, Matrix4, Mesh, Raycaster, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import type { CellPart, FacadeCell, FacadePattern } from '../../../core/types'
import { clearOf, type FaceRect } from './drivers'
import { shownRect } from './outerBoxes'
import { copyMatrix, partGeometry, partMatrix } from './partGeometry'
import { boxRaycast, copyExtent, drawnCopies } from './patternDraw'
import { copy, part, pattern } from './patternTestKit'
import { placeCopies, type Copy } from './placeCopies'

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

/** The first round's extent and drawn copies, as they were: each part's unit box under copy × part matrices. */
const reference = {
  extent(cell: FacadeCell, c: Copy): FaceRect | null {
    if (cell.parts.length === 0) return null
    const all = new Box3()
    for (const p of cell.parts) all.union(new Box3(new Vector3(-0.5, -0.5, -0.5), new Vector3(0.5, 0.5, 0.5)).applyMatrix4(copyMatrix(c, 0).multiply(partMatrix(p))))
    return { x0: all.min.x, y0: all.min.y, x1: all.max.x, y1: all.max.y }
  },
  drawn(p: FacadePattern, f: { length: number; height: number; openings: FaceRect[] }, copies: Copy[], top?: number): Copy[] {
    const E = 1e-6
    const meets = (a: FaceRect, b: FaceRect) => a.x0 < b.x1 - E && b.x0 < a.x1 - E && a.y0 < b.y1 - E && b.y0 < a.y1 - E
    const inside = (a: FaceRect, b: FaceRect) => a.x0 >= b.x0 - E && a.x1 <= b.x1 + E && a.y0 >= b.y0 - E && a.y1 <= b.y1 + E
    const shown = shownRect(p, f)
    if (!shown) return []
    const clears = f.openings.map(clearOf)
    const out: Copy[] = []
    for (const c of copies) {
      const e = reference.extent(p.cell, c)
      if (!e) {
        out.push(c)
        continue
      }
      if (e.y1 > (top ?? Infinity) + E || !meets(e, shown)) continue
      const met = clears.filter((clear) => meets(e, clear))
      if (met.length > 0 && (p.atOpenings === 'skip' || met.some((clear) => inside(e, clear)))) continue
      out.push({ ...c, clipped: met.length > 0 || !inside(e, shown) })
    }
    return out
  },
}

let seed = 7
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
const r = (a: number, b: number) => a + (b - a) * rnd()
const randomPart = (t: number): CellPart => {
  const kind = (['box', 'cylinder', 'wedge', 'prism'] as const)[t % 4]
  return part({
    kind,
    x: r(-1, 1),
    y: r(-1, 1),
    z: r(-0.2, 0.2),
    sx: r(0.05, 1),
    sy: r(0.05, 1),
    sz: r(0.05, 1),
    yaw: r(-180, 180),
    pitch: r(-90, 90),
    roll: r(-180, 180),
    ...(kind === 'prism' ? { outline: [{ x: 0, z: 0 }, { x: r(0.5, 2), z: 0 }, { x: r(0.5, 2), z: r(0.5, 2) }, { x: r(-1, 0.2), z: r(0.3, 1.5) }] } : {}),
  })
}
const randomCopy = (turned: boolean) =>
  copy({ x: r(0, 5), y: r(0, 5), turn: turned ? r(-60, 60) : 0, tilt: turned ? r(-60, 60) : 0, scale: r(0.3, 2), scaleX: r(0.3, 2), scaleY: r(0.3, 2) })

describe('the extent, worked out once per cell', () => {
  it('G: holds every placed vertex of 400 random parts and copies', () => {
    let worst = 0
    const v = new Vector3()
    for (let t = 0; t < 400; t++) {
      const p = randomPart(t)
      const c = randomCopy(true)
      const e = copyExtent({ ...pattern().cell, parts: [p] }, c)!
      const m = copyMatrix(c, 0).multiply(partMatrix(p))
      const position = partGeometry(p).getAttribute('position')
      for (let i = 0; i < position.count; i++) {
        v.fromBufferAttribute(position, i).applyMatrix4(m)
        worst = Math.max(worst, e.x0 - v.x, v.x - e.x1, e.y0 - v.y, v.y - e.y1)
      }
    }
    expect(worst).toBeLessThanOrEqual(1e-9)
  })

  it('is the first round’s extent, turned or not, for random cells of several parts', () => {
    for (let t = 0; t < 300; t++) {
      const cell = { ...pattern().cell, parts: Array.from({ length: 1 + (t % 5) }, (_, i) => randomPart(t + i)) }
      const c = randomCopy(t % 2 === 0)
      const [a, b] = [copyExtent(cell, c)!, reference.extent(cell, c)!]
      for (const k of ['x0', 'y0', 'x1', 'y1'] as const) expect(a[k]).toBeCloseTo(b[k], 12)
    }
  })

  it('draws the same copies, clipped the same, as the first round, cut or skip, with a top', () => {
    const f = { length: 6, height: 4, openings: [{ x0: 1, y0: 1, x1: 2, y1: 2.5 }, { x0: 3.5, y0: 0, x1: 4.5, y1: 2.2 }] }
    for (let t = 0; t < 40; t++) {
      const p = pattern({ cell: { w: 0.3, h: 0.3, d: 0.1, parts: Array.from({ length: 1 + (t % 4) }, (_, i) => ({ ...randomPart(t + i), x: r(-0.2, 0.2), y: r(-0.2, 0.2), sx: r(0.05, 0.3), sy: r(0.05, 0.3), sz: r(0.05, 0.2) })) }, atOpenings: t % 2 ? 'cut' : 'skip' })
      const copies = Array.from({ length: 300 }, () => randomCopy(t % 3 === 0))
      const top = t % 5 === 0 ? 3 : undefined
      expect(drawnCopies(p, f, copies, top)).toEqual(reference.drawn(p, f, copies, top))
    }
  })

  it('takes under 10 ms for 20 000 copies of 24 parts', () => {
    const parts = Array.from({ length: 24 }, (_, i) => part({ x: (i % 6) * 0.05 - 0.15, y: Math.floor(i / 6) * 0.05 - 0.1, sx: 0.04, sy: 0.04, sz: 0.04 }))
    const p = pattern({ cell: { ...pattern().cell, parts } })
    const copies = Array.from({ length: 20000 }, (_, i) => copy({ x: (i % 200) * 0.5 + 0.25, y: Math.floor(i / 200) * 0.5 + 0.25 }))
    const f = { length: 100, height: 50, openings: [] }
    const best = (run: () => unknown) => {
      let fastest = Infinity
      for (let i = 0; i < 5; i++) {
        const start = performance.now()
        run()
        fastest = Math.min(fastest, performance.now() - start)
      }
      return fastest
    }
    expect(drawnCopies(p, f, copies)).toHaveLength(20000)
    expect(best(() => drawnCopies(p, f, copies))).toBeLessThan(10)
  })
})
