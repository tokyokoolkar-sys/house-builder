// v53 (SPEC v53 rules 7 to 11): what the neighbours' houses are built from: walls with real openings, windows and doors set
// back in them, roofs laid in courses, dormers, chimneys, steps and rails. A house stands in its lot's frame: x across the
// frontage, y up, the street towards +z.
import { ShapeUtils, Vector2 } from 'three'
import { add, cross, Faces, mix, sub, type Vec } from './faces'
import type { Paint } from './paints'

/** a spot on an upright face: along it from its left end seen from outside, and up */
export type Spot = readonly [number, number]
const UP: Vec = [0, 1, 0]
const DOWN: Vec = [0, -1, 0]
export const tan = (degrees: number): number => Math.tan((degrees * Math.PI) / 180)

/** An upright plane: `o` its left foot seen from outside, `U` along it, `N` out of it, `l` its length. */
export interface Face {
  o: Vec
  U: Vec
  N: Vec
  l: number
}

/** which sides of a box on a face are drawn: `all` is all but its back, which lies in the wall; `free` is for one that stands free */
export const SIDES = { front: 1, left: 2, right: 4, top: 8, bottom: 16, back: 32, all: 31, free: 63 } as const

export interface WindowLook {
  frame: Paint
  /** panes across and up */
  cols?: number
  rows?: number
  /** how far the head is arched over the opening's own height */
  rise?: number
  sill?: Paint
  head?: Paint
  /** how far back in the wall it stands */
  inset?: number
  /** 0 to 1: how far a blind is down */
  blind?: number
  bar?: number
}

export interface DoorLook {
  leaf: Paint
  frame: Paint
  /** the height of the light over the leaf */
  light?: number
  rise?: number
  panels?: number
  /** glass in its upper half */
  glazed?: boolean
}

const COURSE = 0.3
/** how far the lower edge of a course stands off the slope */
const LIFT = 0.035
/** how many courses lie on a slope so long */
export const coursesIn = (long: number, course = COURSE): number => Math.max(1, Math.round(long / course))

const INSET = 0.13
const EDGE = 0.06

export class Kit {
  /** what is drawn and casts */
  readonly solid = new Faces()
  readonly glass = new Faces()
  /** the plain walls and roofs bounced light meets, never drawn */
  readonly hull = new Faces()

  /** An upright box between two heights of a rectangle in plan; its underside is drawn when it hangs free. */
  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, paint: Paint, faces = this.solid): void {
    if (x1 < x0 || y1 < y0 || z1 < z0) throw new Error(`a box turned inside out: ${[x0, y0, z0, x1, y1, z1].join(' ')}`)
    const v = (i: number, j: number, k: number): Vec => [i ? x1 : x0, j ? y1 : y0, k ? z1 : z0]
    faces.quad(v(0, 0, 1), v(1, 0, 1), v(1, 1, 1), v(0, 1, 1), paint, [0, 0, 1])
    faces.quad(v(0, 0, 0), v(1, 0, 0), v(1, 1, 0), v(0, 1, 0), paint, [0, 0, -1])
    faces.quad(v(0, 0, 0), v(0, 0, 1), v(0, 1, 1), v(0, 1, 0), paint, [-1, 0, 0])
    faces.quad(v(1, 0, 0), v(1, 0, 1), v(1, 1, 1), v(1, 1, 0), paint, [1, 0, 0])
    faces.quad(v(0, 1, 0), v(1, 1, 0), v(1, 1, 1), v(0, 1, 1), paint, UP)
    if (y0 > 0.02) faces.quad(v(0, 0, 0), v(1, 0, 0), v(1, 0, 1), v(0, 0, 1), paint, DOWN)
  }

  /** An upright round post, `r1` wide at its top. */
  post(x: number, z: number, y0: number, y1: number, r: number, paint: Paint, r1 = r, sides = 8): void {
    const at = (i: number, y: number, k: number): Vec => {
      const a = (i / sides) * Math.PI * 2
      return [x + Math.cos(a) * k, y, z + Math.sin(a) * k]
    }
    for (let i = 0; i < sides; i += 1) {
      const middle = ((i + 0.5) / sides) * Math.PI * 2
      this.solid.quad(at(i, y0, r), at(i + 1, y0, r), at(i + 1, y1, r1), at(i, y1, r1), paint, [Math.cos(middle), 0, Math.sin(middle)])
      this.solid.tri(at(i + 1, y1, r1), at(i, y1, r1), [x, y1, z], paint)
    }
  }

  /** The upright plane from plan point p to q, left to right seen from outside. */
  face(p: readonly [number, number], q: readonly [number, number]): Face {
    const l = Math.hypot(q[0] - p[0], q[1] - p[1])
    const U: Vec = [(q[0] - p[0]) / l, 0, (q[1] - p[1]) / l]
    return { o: [p[0], 0, p[1]], U, N: cross(U, UP), l }
  }

  on({ o, U, N }: Face, u: number, v: number, out = 0): Vec {
    return [o[0] + U[0] * u + N[0] * out, o[1] + v, o[2] + U[2] * u + N[2] * out]
  }

  /** A box on a face, from `d0` to `d1` out of it. */
  boxOn(face: Face, u0: number, u1: number, v0: number, v1: number, d0: number, d1: number, paint: Paint, sides: number = SIDES.all, faces = this.solid): void {
    if (u1 - u0 < 1e-6 || v1 - v0 < 1e-6) return
    const at = (i: number, j: number, k: number) => this.on(face, i ? u1 : u0, j ? v1 : v0, k ? d1 : d0)
    const back = (n: Vec): Vec => [-n[0], -n[1], -n[2]]
    if (sides & SIDES.front) faces.quad(at(0, 0, 1), at(1, 0, 1), at(1, 1, 1), at(0, 1, 1), paint, face.N)
    if (sides & SIDES.back) faces.quad(at(0, 0, 0), at(1, 0, 0), at(1, 1, 0), at(0, 1, 0), paint, back(face.N))
    if (sides & SIDES.left) faces.quad(at(0, 0, 0), at(0, 0, 1), at(0, 1, 1), at(0, 1, 0), paint, back(face.U))
    if (sides & SIDES.right) faces.quad(at(1, 0, 0), at(1, 0, 1), at(1, 1, 1), at(1, 1, 0), paint, face.U)
    if (sides & SIDES.top) faces.quad(at(0, 1, 0), at(1, 1, 0), at(1, 1, 1), at(0, 1, 1), paint, UP)
    if (sides & SIDES.bottom) faces.quad(at(0, 0, 0), at(1, 0, 0), at(1, 0, 1), at(0, 0, 1), paint, DOWN)
  }

  /** A flat sheet `out` of a face, seen from in front of it or from behind. */
  private sheet(face: Face, outline: readonly Spot[], holes: readonly (readonly Spot[])[], paint: Paint, out: number, seen: 1 | -1): void {
    const spots = [...outline, ...holes.flat()]
    const flat = (path: readonly Spot[]) => path.map(([u, v]) => new Vector2(u, v))
    for (const [a, b, c] of ShapeUtils.triangulateShape(flat(outline), holes.map(flat))) {
      const [A, B, C] = [spots[a], spots[b], spots[c]]
      const turned = ((B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0])) * seen < 0
      const [p, q, r] = turned ? [A, C, B] : [A, B, C]
      this.solid.tri(this.on(face, ...p, out), this.on(face, ...q, out), this.on(face, ...r, out), paint)
    }
  }

  /** The strip between two spots of a face, `deep` into the wall; it faces left of the way from a to b, or right of it. */
  private strip(face: Face, a: Spot, b: Spot, deep: number, paint: Paint, side: 1 | -1): void {
    const out = add([0, side * (b[0] - a[0]), 0], face.U, -side * (b[1] - a[1]))
    this.solid.quad(this.on(face, ...a), this.on(face, ...b), this.on(face, ...b, -deep), this.on(face, ...a, -deep), paint, out)
  }

  /** A wall's sheet with the reveals of its openings: its outline and holes, each counter-clockwise. */
  wall(face: Face, outline: readonly Spot[], holes: readonly (readonly Spot[])[], paint: Paint, reveal = 0.16): void {
    this.sheet(face, outline, holes, paint, 0, 1)
    for (const hole of holes) hole.forEach((a, i) => this.strip(face, a, hole[(i + 1) % hole.length], reveal, paint, 1))
  }

  /** What stands up behind a wall that goes on over the roof: its back above `base`, and its top edge, given right to left. */
  parapet(face: Face, top: readonly Spot[], base: number, thick: number, paint: Paint): void {
    this.sheet(face, [[top[top.length - 1][0], base], [top[0][0], base], ...top], [], paint, -thick, -1)
    for (let i = 0; i + 1 < top.length; i += 1) this.strip(face, top[i], top[i + 1], thick, paint, -1)
  }

  /** An opening `w` by `h`, its head arched by `rise`. */
  private opening(u: number, v: number, w: number, h: number, rise: number): Spot[] {
    const path: Spot[] = [[u, v], [u + w, v], [u + w, v + h]]
    if (rise > 0) for (let i = 1; i < 6; i += 1) path.push([u + w - (w * i) / 6, v + h + rise * 4 * (i / 6) * (1 - i / 6)])
    path.push([u, v + h])
    return path
  }

  private pane(face: Face, path: readonly Spot[], out: number, room: number): void {
    for (let i = 1; i + 1 < path.length; i += 1) this.glass.tri(this.on(face, ...path[0], out), this.on(face, ...path[i], out), this.on(face, ...path[i + 1], out), 'glass', room)
  }

  /** A window set back in the wall, its hole added to `holes`; `room` is the room whose light shows in it. */
  window(face: Face, holes: Spot[][], u: number, v: number, w: number, h: number, room: number, look: WindowLook): void {
    const { frame, cols = 2, rows = 1, rise = 0, sill, head, inset = INSET, blind = 0, bar = 0.045 } = look
    const path = this.opening(u, v, w, h, rise)
    holes.push(path)
    this.pane(face, path, -inset, room)
    const [d0, d1] = [-inset, -inset + 0.05]
    const { front, left, right, top, bottom } = SIDES
    this.boxOn(face, u, u + EDGE, v, v + h, d0, d1, frame, front | right)
    this.boxOn(face, u + w - EDGE, u + w, v, v + h, d0, d1, frame, front | left)
    this.boxOn(face, u + EDGE, u + w - EDGE, v, v + EDGE, d0, d1, frame, front | top)
    this.boxOn(face, u + EDGE, u + w - EDGE, v + h - EDGE, v + h, d0, d1, frame, front | bottom | (rise > 0 ? top : 0))
    for (let i = 1; i < cols; i += 1) this.boxOn(face, u + (w * i) / cols - bar / 2, u + (w * i) / cols + bar / 2, v + EDGE, v + h - EDGE, d0, d1 - 0.012, frame, front | left | right)
    for (let i = 1; i < rows; i += 1) this.boxOn(face, u + EDGE, u + w - EDGE, v + (h * i) / rows - bar / 2, v + (h * i) / rows + bar / 2, d0, d1 - 0.016, frame, front | top | bottom)
    if (blind > 0.02) this.boxOn(face, u + EDGE, u + w - EDGE, v + h * (1 - blind), v + h - EDGE, d0, d0 + 0.012, 'blind', front | bottom)
    // a centimetre off the opening's own edges, which they would lie in one plane with
    if (sill) this.boxOn(face, u - 0.07, u + w + 0.07, v - 0.08, v + 0.01, -0.05, 0.08, sill)
    if (head) this.boxOn(face, u - 0.09, u + w + 0.09, v + h + 0.01, v + h + 0.16, -0.02, 0.035, head)
  }

  /** A door set back in the wall, its hole added to `holes`. */
  door(face: Face, holes: Spot[][], u: number, v: number, w: number, h: number, room: number, look: DoorLook): void {
    const { leaf, frame, light = 0, rise = 0, panels = 2, glazed = false } = look
    const path = this.opening(u, v, w, h + light, rise)
    holes.push(path)
    const back = -0.16
    const lit = light + rise > 0
    if (lit) this.pane(face, path, back, room)
    const { front, left, right, top, bottom } = SIDES
    this.boxOn(face, u + 0.07, u + w - 0.07, v, lit ? v + h : v + h - 0.07, back, back + 0.04, leaf, front)
    this.boxOn(face, u, u + 0.07, v, v + h + light, back, back + 0.07, frame, front | right)
    this.boxOn(face, u + w - 0.07, u + w, v, v + h + light, back, back + 0.07, frame, front | left)
    if (lit) this.boxOn(face, u + 0.07, u + w - 0.07, v + h, v + h + 0.07, back, back + 0.07, frame, front | top | bottom)
    else this.boxOn(face, u + 0.07, u + w - 0.07, v + h - 0.07, v + h, back, back + 0.07, frame, front | bottom)
    for (let i = 0; i < panels; i += 1) {
      const [y0, y1] = [v + 0.18 + ((h - 0.3) * i) / panels, v + 0.06 + ((h - 0.3) * (i + 1)) / panels]
      const seen = glazed && i === panels - 1
      const [a, b, out] = [u + 0.2, u + w - 0.2, back + 0.055]
      if (seen) this.pane(face, [[a, y0], [b, y0], [b, y1], [a, y1]], out, room)
      else this.boxOn(face, a, b, y0, y1, back + 0.04, out, leaf)
    }
    this.boxOn(face, u + w - 0.2, u + w - 0.16, v + 0.95, v + 1.1, back + 0.04, back + 0.09, 'dark')
  }

  /** One slope of a roof laid in courses, its lower edge p0 to p1 and its upper one q0 to q1, a board along both its ends. */
  slope(p0: Vec, p1: Vec, q1: Vec, q0: Vec, paint: Paint, verge: Paint, course = COURSE): void {
    const along = sub(p1, p0)
    const board = 0.04 / Math.hypot(...along)
    const inwards = (a: Vec, b: Vec) => mix(a, b, board)
    for (const [p, q, pIn, qIn, way] of [[p0, q0, inwards(p0, p1), inwards(q0, q1), -1], [p1, q1, inwards(p1, p0), inwards(q1, q0), 1]] as const) {
      const [P, Q, PIn, QIn] = [p, q, pIn, qIn].map((v) => add(v, UP, LIFT))
      const out: Vec = [along[0] * way, along[1] * way, along[2] * way]
      this.solid.quad(p, q, Q, P, verge, out)
      this.solid.quad(P, Q, QIn, PIn, verge, UP)
      this.solid.quad(pIn, qIn, QIn, PIn, verge, [-out[0], -out[1], -out[2]])
      this.solid.quad(p, pIn, PIn, P, verge, sub(p, q))
    }
    this.courses(inwards(p0, p1), inwards(p1, p0), inwards(q1, q0), inwards(q0, q1), paint, course)
  }

  private courses(p0: Vec, p1: Vec, q1: Vec, q0: Vec, paint: Paint, course: number): void {
    const up = sub(mix(q0, q1, 0.5), mix(p0, p1, 0.5))
    const n = coursesIn(Math.hypot(...up), course)
    const across = cross(sub(p1, p0), sub(q0, p0))
    const out: Vec = across[1] < 0 ? [-across[0], -across[1], -across[2]] : across
    const riser: Vec = [out[0], 0, out[2]]
    for (let i = 0; i < n; i += 1) {
      const [a0, a1] = [mix(p0, q0, i / n), mix(p1, q1, i / n)]
      const [b0, b1] = [mix(p0, q0, (i + 1) / n), mix(p1, q1, (i + 1) / n)]
      const [c0, c1] = [add(a0, UP, LIFT), add(a1, UP, LIFT)]
      this.solid.quad(c0, c1, b1, b0, paint, out)
      this.solid.quad(a0, a1, c1, c0, paint, Math.hypot(...riser) < 1e-6 ? UP : riser)
    }
  }

  /**
   * A gable roof over a rectangle whose walls end at `y`, its ridge along `axis`: `over` past the eaves, `verge` past its
   * low end and its high end along the ridge. Returns how high its ridge stands.
   */
  gableRoof(x0: number, x1: number, z0: number, z1: number, y: number, pitch: number, axis: 'x' | 'z', look: { roof: Paint; trim: Paint; over?: number; verge?: readonly [number, number]; thick?: number; course?: number; gutter?: boolean }): number {
    const { roof, trim, over = 0.35, verge = [0.2, 0.2], thick = 0.14, course = COURSE, gutter = true } = look
    const t = tan(pitch)
    const [a0, a1, b0, b1] = axis === 'x' ? [x0 - verge[0], x1 + verge[1], z0, z1] : [z0 - verge[0], z1 + verge[1], x0, x1]
    const at = (a: number, h: number, b: number): Vec => (axis === 'x' ? [a, h, b] : [b, h, a])
    const [half, mid] = [(b1 - b0) / 2, (b0 + b1) / 2]
    const [ridge, eave] = [y + half * t, y - over * t]
    for (const s of [-1, 1]) {
      const b = mid + s * (half + over)
      this.slope(at(a0, eave + thick, b), at(a1, eave + thick, b), at(a1, ridge + thick, mid), at(a0, ridge + thick, mid), roof, trim, course)
      this.solid.quad(at(a0, eave, b), at(a1, eave, b), at(a1, eave + thick, b), at(a0, eave + thick, b), trim, at(0, 0, s))
      if (over > 0) this.solid.quad(at(a0, eave, b), at(a1, eave, b), at(a1, y, mid + s * half), at(a0, y, mid + s * half), trim, DOWN)
      if (gutter) {
        const [p, q] = [at(a0, eave + thick - 0.09, Math.min(b, b + s * 0.09)), at(a1, eave + thick + 0.01, Math.max(b, b + s * 0.09))]
        this.box(p[0], p[1], p[2], q[0], q[1], q[2], trim)
      }
    }
    for (const [a, out, reach] of [[a0, -1, verge[0]], [a1, 1, verge[1]]] as const) {
      for (const s of [-1, 1]) {
        const b = mid + s * (half + over)
        this.solid.quad(at(a, eave, b), at(a, ridge, mid), at(a, ridge + thick, mid), at(a, eave + thick, b), trim, at(out, 0, 0))
        if (reach > 0) this.solid.quad(at(a, eave, b), at(a, ridge, mid), at(a - out * reach, ridge, mid), at(a - out * reach, eave, b), trim, DOWN)
      }
    }
    const [p, q] = [at(a0 + 0.01, ridge + thick - 0.02, mid - 0.1), at(a1 - 0.01, ridge + thick + 0.06, mid + 0.1)]
    this.box(p[0], p[1], p[2], q[0], q[1], q[2], roof)
    return ridge + thick
  }

  chimney(x: number, z: number, y0: number, y1: number, w: number, d: number, paint: Paint, pots = 2): void {
    const ring = (grow: number, from: number, to: number) => this.box(x - w / 2 - grow, from, z - d / 2 - grow, x + w / 2 + grow, to, z + d / 2 + grow, paint)
    ring(0, y0, y1)
    ring(0.05, y1 - 0.28, y1 - 0.18)
    ring(0.06, y1, y1 + 0.08)
    for (let i = 0; i < pots; i += 1) {
      const k = (i + 0.5) / pots - 0.5
      this.post(w > d ? x + k * w : x, w > d ? z : z + k * d, y1 + 0.08, y1 + 0.42, 0.11, paint, 0.09)
    }
  }

  /** A dormer on a slope that falls towards +z from a ridge at (zr, yr) by `t` a metre: its face at zf, `w` wide, `h` high. */
  dormer(x: number, zf: number, w: number, h: number, zr: number, yr: number, t: number, room: number, look: { wall: Paint; roof: Paint; trim: Paint; gabled: boolean; window: WindowLook }): void {
    const { wall, roof, trim, gabled } = look
    const [x0, x1] = [x - w / 2, x + w / 2]
    const base = yr - (zf - zr) * t
    const top = base + h
    const meets = (y: number) => Math.max(zr, zr + (yr - y) / t)
    const face = this.face([x0, zf], [x1, zf])
    const holes: Spot[][] = []
    const m = 0.16
    const rise = gabled ? (w / 2) * tan(42) : 0
    this.window(face, holes, m, base + 0.12, w - 2 * m, h - 0.24, room, look.window)
    this.wall(face, [[0, base - 0.1], [w, base - 0.1], [w, top], ...(gabled ? [[w / 2, top + rise] as const] : []), [0, top]], holes, wall)
    for (const [side, out] of [[x0, -1], [x1, 1]] as const) this.solid.quad([side, base, zf], [side, top, zf], [side, top, meets(top)], [side, top, meets(top)], wall, [out, 0, 0])
    if (!gabled) {
      this.box(x0 - 0.1, top, Math.max(meets(top) - 0.1, zr), x1 + 0.1, top + 0.12, zf + 0.14, trim)
      return
    }
    const front = zf + 0.15
    for (const s of [-1, 1]) {
      const [ex, ey] = [x + s * (w / 2 + 0.12), top - 0.12 * tan(42)]
      this.solid.quad([ex, ey + 0.09, front], [x, top + rise + 0.09, front], [x, top + rise + 0.09, meets(top + rise + 0.09)], [ex, ey + 0.09, meets(ey + 0.09)], roof, UP)
      this.solid.quad([ex, ey - 0.03, front], [x, top + rise - 0.03, front], [x, top + rise + 0.09, front], [ex, ey + 0.09, front], trim, [0, 0, 1])
      this.solid.quad([ex, ey - 0.03, front], [ex, ey + 0.09, front], [ex, ey + 0.09, meets(ey + 0.09)], [ex, ey - 0.03, meets(ey - 0.03)], trim, [s, 0, 0])
      this.solid.quad([ex, ey - 0.03, front], [x, top + rise - 0.03, front], [x, top + rise - 0.03, meets(top + rise - 0.03)], [ex, ey - 0.03, meets(ey - 0.03)], trim, DOWN)
    }
  }

  /** A railing from plan point p to q: two rails, thin bars, and a post at each end. */
  rail(p: readonly [number, number], q: readonly [number, number], y: number, h: number, paint: Paint, gap = 0.12): void {
    const face = this.face(p, q)
    this.boxOn(face, 0, face.l, y + h - 0.05, y + h, -0.025, 0.025, paint, SIDES.free)
    this.boxOn(face, 0, face.l, y + 0.06, y + 0.09, -0.015, 0.015, paint, SIDES.free)
    const n = Math.max(1, Math.round(face.l / gap))
    for (let i = 0; i <= n; i += 1) {
      const r = i === 0 || i === n ? 0.025 : 0.009
      const u = Math.min(face.l - r, Math.max(r, (face.l * i) / n))
      const [a, b] = [this.on(face, u - r, y, -r), this.on(face, u + r, y + h, r)]
      this.box(Math.min(a[0], b[0]), y, Math.min(a[2], b[2]), Math.max(a[0], b[0]), y + h - 0.05, Math.max(a[2], b[2]), paint)
    }
  }

  /** Steps down from height `y` at `z`, round x: towards the street, or with `way` -1 to the garden. Returns the z they end at. */
  steps(x: number, w: number, z: number, y: number, paint: Paint, going = 0.28, way: 1 | -1 = 1): number {
    const n = Math.max(1, Math.round(y / 0.17))
    for (let i = 0; i < n; i += 1) {
      const foot = z + way * (n - i) * going
      this.box(x - w / 2, (y * i) / n, Math.min(z, foot), x + w / 2, (y * (i + 1)) / n, Math.max(z, foot), paint)
    }
    return z + way * n * going
  }

  /** The hull of a house: its walls up to `y`, and a roof of two slopes meeting along `axis` at `ridge`, `at` across it. */
  shell({ x0, x1, z0, z1 }: Plan, y: number, axis: 'x' | 'z', at: number, ridge: number, wall: Paint, roof: Paint): void {
    const { hull } = this
    const corner = (x: number, h: number, z: number): Vec => [x, h, z]
    for (const [p, q, out] of [
      [[x0, z1], [x1, z1], [0, 0, 1]],
      [[x1, z0], [x0, z0], [0, 0, -1]],
      [[x0, z0], [x0, z1], [-1, 0, 0]],
      [[x1, z1], [x1, z0], [1, 0, 0]],
    ] as const) hull.quad(corner(p[0], 0, p[1]), corner(q[0], 0, q[1]), corner(q[0], y, q[1]), corner(p[0], y, p[1]), wall, out)
    if (axis === 'x') {
      hull.quad([x0, y, z1], [x1, y, z1], [x1, ridge, at], [x0, ridge, at], roof, UP)
      hull.quad([x0, y, z0], [x1, y, z0], [x1, ridge, at], [x0, ridge, at], roof, UP)
      hull.quad([x0, y, z0], [x0, y, z1], [x0, ridge, at], [x0, ridge, at], wall, [-1, 0, 0])
      hull.quad([x1, y, z0], [x1, y, z1], [x1, ridge, at], [x1, ridge, at], wall, [1, 0, 0])
    } else {
      hull.quad([x0, y, z0], [x0, y, z1], [at, ridge, z1], [at, ridge, z0], roof, UP)
      hull.quad([x1, y, z0], [x1, y, z1], [at, ridge, z1], [at, ridge, z0], roof, UP)
      hull.quad([x0, y, z0], [x1, y, z0], [at, ridge, z0], [at, ridge, z0], wall, [0, 0, -1])
      hull.quad([x0, y, z1], [x1, y, z1], [at, ridge, z1], [at, ridge, z1], wall, [0, 0, 1])
    }
  }
}

export interface Plan {
  x0: number
  x1: number
  z0: number
  z1: number
}

export type Side = 'front' | 'back' | 'left' | 'right'
const EVERY_SIDE: readonly Side[] = ['front', 'back', 'left', 'right']

/** A part of a house with four walls, which take their windows and doors before they are drawn. */
export class Body {
  readonly faces: Record<Side, Face>
  private readonly holes: Record<Side, Spot[][]> = { front: [], back: [], left: [], right: [] }
  private readonly kit: Kit
  private readonly paint: Paint
  private readonly y: readonly [number, number]

  constructor(kit: Kit, plan: Plan, y: readonly [number, number], paint: Paint) {
    const { x0, x1, z0, z1 } = plan
    this.kit = kit
    this.y = y
    this.paint = paint
    this.faces = { front: kit.face([x0, z1], [x1, z1]), back: kit.face([x1, z0], [x0, z0]), left: kit.face([x0, z0], [x0, z1]), right: kit.face([x1, z1], [x1, z0]) }
  }

  window(side: Side, u: number, v: number, w: number, h: number, room: number, look: WindowLook): void {
    this.kit.window(this.faces[side], this.holes[side], u, v, w, h, room, look)
  }

  door(side: Side, u: number, v: number, w: number, h: number, room: number, look: DoorLook): void {
    this.kit.door(this.faces[side], this.holes[side], u, v, w, h, room, look)
  }

  /** The walls, each a rectangle or, with `tops`, whatever stands on it: the outline from its top right corner to its top left one. */
  close(tops: Partial<Record<Side, readonly Spot[]>> = {}, skip: readonly Side[] = []): void {
    const [low, high] = this.y
    for (const side of EVERY_SIDE) {
      if (skip.includes(side)) continue
      const { l } = this.faces[side]
      const top = tops[side] ?? [[l, high], [0, high]]
      this.kit.wall(this.faces[side], [[0, low], [l, low], ...top], this.holes[side], this.paint)
    }
  }
}
