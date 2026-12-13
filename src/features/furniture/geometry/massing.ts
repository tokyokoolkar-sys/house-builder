// v18: the building blocks of a piece's drawn body (SPEC v18 rule 6). A Massing holds the piece's parts in its own
// frame: origin at the bottom centre of the body, x across, z from back (-d/2) to front (+d/2), y up. Every part is cut
// back to the body box when it is added, so the body holds by construction; the parts are merged into one geometry.
import { BoxGeometry, BufferGeometry, CylinderGeometry, RingGeometry } from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { metricUVs, roundUVs } from '../../finishes/uv'

/** a part thinner than this is dropped: it would only add triangles nobody can see */
const MIN_SIDE = 1e-4
const SEGMENTS = 24
/** a ring's hole, as a share of its outer radius */
const RING_HOLE = 0.85

export interface Box {
  x0: number
  x1: number
  y0: number
  y1: number
  z0: number
  z1: number
}
/** a rectangle on the plan (x across, z front-back) */
export interface Rect {
  x0: number
  x1: number
  z0: number
  z1: number
}
/** a cut in a top: down to `floorTop` when given (a bowl's floor), else right through */
export interface Hole {
  rect: Rect
  floorTop?: number
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/** two ends of a span, in order, held inside [min, max] */
function within(a: number, b: number, min: number, max: number): [number, number] {
  return [clamp(Math.min(a, b), min, max), clamp(Math.max(a, b), min, max)]
}

/** what is left of a box once a rectangle of its top is cut out: up to four boxes, full height. */
function outside(p: Box, r: Rect): Box[] {
  if (r.x1 <= p.x0 || r.x0 >= p.x1 || r.z1 <= p.z0 || r.z0 >= p.z1) return [p]
  const pieces: Box[] = []
  if (r.x0 > p.x0) pieces.push({ ...p, x1: r.x0 })
  if (r.x1 < p.x1) pieces.push({ ...p, x0: r.x1 })
  const x0 = Math.max(p.x0, r.x0)
  const x1 = Math.min(p.x1, r.x1)
  if (r.z0 > p.z0) pieces.push({ ...p, x0, x1, z1: r.z0 })
  if (r.z1 < p.z1) pieces.push({ ...p, x0, x1, z0: r.z1 })
  return pieces
}

/** v21: the group of a piece's geometry that holds its lit part (a lens, a shade), when it has one; group 0 is the rest */
export const LIT_GROUP = 1

export class Massing {
  private readonly parts: BufferGeometry[] = []
  /** v21: the parts added inside `lit`, drawn as the geometry's second group, so a mesh can give them their own material */
  private readonly litParts: BufferGeometry[] = []
  private glowing = false

  constructor(
    readonly w: number,
    readonly d: number,
    readonly h: number,
  ) {}

  /** a box of the piece's frame, cut back to the body */
  box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): this {
    const [a, b] = within(x0, x1, -this.w / 2, this.w / 2)
    const [c, e] = within(y0, y1, 0, this.h)
    const [f, g] = within(z0, z1, -this.d / 2, this.d / 2)
    if (b - a < MIN_SIDE || e - c < MIN_SIDE || g - f < MIN_SIDE) return this
    const geometry = new BoxGeometry(b - a, e - c, g - f)
    geometry.translate((a + b) / 2, (c + e) / 2, (f + g) / 2)
    this.add(metricUVs(geometry))
    return this
  }

  /** a box whose top has rectangular cut-outs: the rest is full height, and each hole's floor is a box of its own */
  holed(body: Box, holes: Hole[]): this {
    let pieces: Box[] = [body]
    for (const hole of holes) pieces = pieces.flatMap((p) => outside(p, hole.rect))
    for (const p of pieces) this.box(p.x0, p.x1, p.y0, p.y1, p.z0, p.z1)
    for (const hole of holes) {
      if (hole.floorTop === undefined) continue
      const r = hole.rect
      this.box(r.x0, r.x1, body.y0, hole.floorTop, r.z0, r.z1)
    }
    return this
  }

  /** a solid upright cylinder, elliptical on the plan */
  disc(cx: number, cz: number, rx: number, rz: number, y0: number, y1: number): this {
    return this.upright(cx, cz, rx, rz, y0, y1, false)
  }

  /** an upright cylinder with no top or bottom: a wall, open at both ends */
  shell(cx: number, cz: number, rx: number, rz: number, y0: number, y1: number): this {
    return this.upright(cx, cz, rx, rz, y0, y1, true)
  }

  /** a flat ring on the plane y, its hole `inner` share of its outer size */
  ring(cx: number, cz: number, rx: number, rz: number, y: number, inner = RING_HOLE): this {
    const [x, z] = [this.fit(cx, rx, this.w / 2), this.fit(cz, rz, this.d / 2)]
    if (x < MIN_SIDE || z < MIN_SIDE || y < 0 || y > this.h) return this
    const geometry = new RingGeometry(inner, 1, SEGMENTS)
    geometry.rotateX(-Math.PI / 2)
    geometry.scale(x, 1, z)
    geometry.translate(cx, y, cz)
    this.add(geometry)
    return this
  }

  /** a cylinder with its axis along z (a door seen from the front), centred at height cy */
  discZ(cx: number, cy: number, r: number, z0: number, z1: number): this {
    const radius = Math.min(this.fit(cx, r, this.w / 2), cy, this.h - cy)
    const [a, b] = within(z0, z1, -this.d / 2, this.d / 2)
    if (radius < MIN_SIDE || b - a < MIN_SIDE) return this
    const geometry = new CylinderGeometry(radius, radius, b - a, SEGMENTS)
    geometry.rotateX(Math.PI / 2)
    geometry.translate(cx, cy, (a + b) / 2)
    this.add(roundUVs(geometry, 2 * radius, b - a))
    return this
  }

  /**
   * v21: the parts `build` adds are the piece's lit part (SPEC v21 L5). A piece with any is built as two groups, the
   * rest first and its lit part as LIT_GROUP; a piece without stays one geometry with no groups, exactly as before.
   */
  lit(build: (m: this) => void): this {
    this.glowing = true
    try {
      build(this)
    } finally {
      this.glowing = false
    }
    return this
  }

  /** the piece as one geometry; a piece with no parts (never built) is a plain box of its body */
  build(): BufferGeometry {
    if (this.litParts.length > 0) return this.buildLit()
    const merged = this.parts.length > 0 ? mergeGeometries(this.parts, false) : null
    for (const part of this.parts) part.dispose()
    if (merged) return merged
    const box = new BoxGeometry(this.w, this.h, this.d)
    box.translate(0, this.h / 2, 0)
    return metricUVs(box)
  }

  /** v21: the rest and the lit part, each merged, then merged again as two groups (the lit one second) */
  private buildLit(): BufferGeometry {
    const lit = mergeGeometries(this.litParts, false)
    const rest = this.parts.length > 0 ? mergeGeometries(this.parts, false) : null
    for (const part of [...this.parts, ...this.litParts]) part.dispose()
    if (!rest) {
      // All of it is lit: one group, the lit one, so the mesh's second material draws it.
      lit.addGroup(0, lit.getIndex()?.count ?? lit.getAttribute('position').count, LIT_GROUP)
      return lit
    }
    const merged = mergeGeometries([rest, lit], true)
    rest.dispose()
    lit.dispose()
    return merged
  }

  private add(part: BufferGeometry): void {
    ;(this.glowing ? this.litParts : this.parts).push(part)
  }

  /** a radius held inside the body from its centre, so a round part never leaves the box */
  private fit(c: number, r: number, half: number): number {
    return Math.max(0, Math.min(r, half - Math.abs(c)))
  }

  private upright(cx: number, cz: number, rx: number, rz: number, y0: number, y1: number, open: boolean): this {
    const [x, z] = [this.fit(cx, rx, this.w / 2), this.fit(cz, rz, this.d / 2)]
    const [c, e] = within(y0, y1, 0, this.h)
    if (x < MIN_SIDE || z < MIN_SIDE || e - c < MIN_SIDE) return this
    const geometry = new CylinderGeometry(1, 1, e - c, SEGMENTS, 1, open)
    geometry.scale(x, 1, z)
    geometry.translate(cx, (c + e) / 2, cz)
    this.add(roundUVs(geometry, 2 * x, e - c))
    return this
  }
}
