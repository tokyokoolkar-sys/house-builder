// v53 (SPEC v53 rules 28 to 34): what stands on and round the houses of the American suburb: porches, garage doors, shutters,
// brackets, fences and mailboxes, built with the kit.
import type { Vec } from './faces'
import { SIDES, tan, type Body, type Face, type Kit, type Side } from './kit'
import type { Paint } from './paints'

const { front, left, right, top, bottom } = SIDES
const TRIM: Paint = 'trim'

/** A pair of shutters open beside a window. */
export function shutters(kit: Kit, face: Face, u: number, v: number, w: number, h: number, paint: Paint): void {
  for (const a of [u - SHUTTER - 0.1, u + w + 0.1]) kit.boxOn(face, a, a + SHUTTER, v - 0.02, v + h + 0.02, 0, 0.035, paint)
}
export const SHUTTER = 0.3

/** A garage's door of four long panels, the top one with a row of small panes, and the boards round it. */
export function garageDoor(kit: Kit, body: Body, side: Side, u: number, w: number, raised: boolean): void {
  const [v, h] = [0.03, 2.2]
  const face = body.open(side, u, v, w, h)
  const panel = h / 4
  kit.boxOn(face, u, u + w, v, v + h, -0.16, -0.15, 'dark', front)
  for (let i = 0; i < 4; i += 1) kit.boxOn(face, u, u + w, v + i * panel + 0.01, v + (i + 1) * panel - 0.012, -0.15, -0.11, TRIM, front | top | bottom)
  const n = Math.round(w / 0.62)
  for (let i = 0; i < n; i += 1) {
    const [a, b] = [u + (w * i) / n + 0.07, u + (w * (i + 1)) / n - 0.07]
    kit.boxOn(face, a, b, v + 3 * panel + 0.13, v + 4 * panel - 0.13, -0.11, -0.1, 'glass', SIDES.all, kit.glass)
    if (raised) for (let k = 0; k < 3; k += 1) kit.boxOn(face, a, b, v + k * panel + 0.1, v + (k + 1) * panel - 0.1, -0.11, -0.095, TRIM)
  }
  // a centimetre off the opening, whose edges they would lie in one plane with
  for (const [a, b] of [[u - 0.16, u - 0.01], [u + w + 0.01, u + w + 0.16]]) kit.boxOn(face, a, b, 0, v + h + 0.01, 0, 0.04, TRIM)
  kit.boxOn(face, u - 0.16, u + w + 0.16, v + h + 0.01, v + h + 0.18, 0, 0.05, TRIM)
}

/** A square column that grows narrower to its top. */
function column(kit: Kit, x: number, z: number, y0: number, y1: number, low: number, high: number, paint: Paint): void {
  const at = (sx: number, sz: number, y: number, k: number) => [x + sx * k, y, z + sz * k] as const
  for (const [sx, sz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const [ax, az, bx, bz] = sx === 0 ? [-1, sz, 1, sz] : [sx, -1, sx, 1]
    kit.solid.quad(at(ax, az, y0, low), at(bx, bz, y0, low), at(bx, bz, y1, high), at(ax, az, y1, high), paint, [sx, 0, sz])
  }
}

/** A wooden bracket under a roof's edge: its top at height `v` of a face, `reach` out from it. One that `hangs` goes lower than what is behind it. */
export function bracket(kit: Kit, face: Face, u: number, v: number, reach: number, paint: Paint, hangs = false): void {
  const [half, drop] = [0.045, reach * 0.9]
  kit.boxOn(face, u - half, u + half, v - drop, v, 0, 0.09, paint, hangs ? SIDES.free : SIDES.all)
  kit.boxOn(face, u - half, u + half, v - 0.1, v, 0.09, reach, paint)
  const at = (k: number, up: number, out: number) => kit.on(face, u + k * (half - 0.01), up, out)
  // the slanting piece between the two
  const [a, b, c, d] = [[v - drop + 0.05, 0.09], [v - 0.1, reach - 0.05], [v - 0.1, reach - 0.17], [v - drop + 0.17, 0.09]] as const
  kit.solid.quad(at(-1, ...a), at(1, ...a), at(1, ...b), at(-1, ...b), paint, [face.N[0], -1, face.N[2]])
  kit.solid.quad(at(-1, ...d), at(1, ...d), at(1, ...c), at(-1, ...c), paint, [-face.N[0], 1, -face.N[2]])
  for (const k of [-1, 1]) kit.solid.quad(at(k, ...a), at(k, ...b), at(k, ...c), at(k, ...d), paint, [face.U[0] * k, 0, face.U[2] * k])
}

/** A porch's railing between two posts: a rail on turned bars, and one under them. */
function balusters(kit: Kit, face: Face, floor: number): void {
  const [low, high] = [floor + 0.1, floor + 0.8]
  kit.boxOn(face, 0, face.l, high, high + 0.06, -0.035, 0.035, TRIM, SIDES.free)
  kit.boxOn(face, 0, face.l, low, low + 0.05, -0.025, 0.025, TRIM, SIDES.free)
  const n = Math.max(2, Math.round(face.l / 0.2))
  const [r, foot, { U, N }] = [0.016, low + 0.05, face]
  for (let i = 1; i < n; i += 1) {
    // three-sided, flat to the street: there are up to eighty of them
    const u = (face.l * i) / n
    const side = (u0: number, d0: number, u1: number, d1: number, out: Vec) => kit.solid.quad(kit.on(face, u + u0, foot, d0), kit.on(face, u + u1, foot, d1), kit.on(face, u + u1, high, d1), kit.on(face, u + u0, high, d0), TRIM, out)
    side(-r, r, r, r, N)
    for (const k of [-1, 1]) side(k * r, r, 0, -r, [2 * k * U[0] - N[0], 0, 2 * k * U[2] - N[2]])
  }
}

export interface PorchPlan {
  x0: number
  x1: number
  /** the wall behind it, and how far it comes out from that */
  z: number
  deep: number
  floor: number
  /** how many openings between posts there are along its front, and which one the steps go up in */
  bays: number
  entry: number
}

export interface PorchLook {
  roof: Paint
  posts: 'square' | 'round' | 'tapered'
  /** how high over its floor the beam is */
  head: number
  rails: boolean
  /** a slope down to the street, or a gable that looks to it, its triangle in `gable`'s paint */
  shape: 'slope' | 'gable'
  pitch: number
  gable?: Paint
  /** the slope its own runs up into: the eaves' height of that roof and its pitch */
  into?: { y: number; pitch: number }
}

export const PORCH_ROOF = 0.16
const BEAM = 0.24
const INSET = { square: 0.1, round: 0.12, tapered: 0.28 } as const

/** The middle of one of a porch's bays. */
export function bayMiddle({ x0, x1, bays }: PorchPlan, posts: PorchLook['posts'], i: number): number {
  const inset = INSET[posts]
  return x0 + inset + ((x1 - x0 - 2 * inset) * (i + 0.5)) / bays
}

/** A porch: its floor, posts, beam, ceiling and roof, and the steps up to it. Returns the z the steps end at, and how far its roof runs in over the house. */
export function porch(kit: Kit, plan: PorchPlan, look: PorchLook): { stepsEnd: number; inwards: number; top: number } {
  const { x0, x1, z, deep, floor, bays, entry } = plan
  const { roof, posts, head, rails, shape, pitch, gable = TRIM, into } = look
  const edge = z + deep
  const inset = INSET[posts]
  const beam = floor + head
  const y = beam + BEAM
  const t = tan(pitch)
  kit.box(x0, 0, z, x1, floor - 0.07, edge - 0.03, 'accent1')
  kit.box(x0 - 0.02, floor - 0.07, z, x1 + 0.02, floor, edge, 'path')
  // the beam, and its two arms back to the wall
  const line = edge - 0.03 - inset
  const [b0, b1] = [line - 0.09, line + 0.09]
  kit.box(x0, beam, b0, x1, y, b1, TRIM)
  for (const x of [x0, x1 - 0.18]) kit.box(x, beam, z, x + 0.18, y, b0, TRIM)
  kit.solid.quad([x0, y, z], [x1, y, z], [x1, y, b1], [x0, y, b1], TRIM, [0, -1, 0])

  const across = Array.from({ length: bays + 1 }, (_, i) => x0 + inset + ((x1 - x0 - 2 * inset) * i) / bays)
  const half = posts === 'tapered' ? 0.25 : posts === 'round' ? 0.09 : 0.075
  for (const x of across) {
    if (posts === 'tapered') {
      kit.box(x - 0.25, floor, line - 0.25, x + 0.25, floor + 0.86, line + 0.25, 'accent1')
      kit.box(x - 0.28, floor + 0.86, line - 0.28, x + 0.28, floor + 0.92, line + 0.28, TRIM)
      // up into its capital, which is wider than the beam on it
      column(kit, x, line, floor + 0.92, beam - 0.03, 0.17, 0.115, TRIM)
      kit.box(x - 0.15, beam - 0.07, line - 0.15, x + 0.15, beam, line + 0.15, TRIM)
      continue
    }
    // up into its capital, not to the top of it
    if (posts === 'round') kit.post(x, line, floor, beam - 0.03, half, TRIM, half * 0.85)
    else kit.box(x - half, floor, line - half, x + half, beam - 0.03, line + half, TRIM)
    kit.box(x - half - 0.03, beam - 0.08, line - half - 0.012, x + half + 0.03, beam, line + half + 0.012, TRIM)
  }
  if (rails) {
    for (let i = 0; i < bays; i += 1) if (i !== entry) balusters(kit, kit.face([across[i] + half, line], [across[i + 1] - half, line]), floor)
    for (const x of [across[0], across[bays]]) balusters(kit, kit.face([x, z], [x, line - half]), floor)
  }

  const bay = across[1] - across[0]
  const stepsEnd = kit.steps(bayMiddle(plan, posts, entry), Math.min(2.1, bay - 2 * half - 0.1), edge, floor, 'path')
  if (shape === 'gable') {
    const w = x1 - x0
    const face = kit.face([x0, b1], [x1, b1])
    kit.wall(face, [[0, y], [w, y], [w / 2, y + (w / 2) * t]], [], gable)
    const high = kit.gableRoof(x0, x1, z, b1, y, pitch, 'z', { roof, trim: TRIM, over: 0.42, verge: [0, 0.5] })
    for (const u of [0.1, w / 2, w - 0.1]) bracket(kit, face, u, y + (w / 2 - Math.abs(u - w / 2) - 0.045) * t, 0.45, TRIM, true)
    return { stepsEnd, inwards: 0, top: high }
  }
  // over a low house it runs on up to where it meets the roof behind it, and a little way under that
  const inwards = into ? Math.max(0, ((b1 - z) * t + y + PORCH_ROOF - into.y - 0.14) / (tan(into.pitch) - t)) + 0.12 : 0
  const back = z - inwards
  kit.shedRoof({ x0, x1, z0: back, z1: b1 }, y, pitch, { roof, trim: TRIM, front: 0.32, side: 0.18, back: 0, course: 0.3 })
  for (const [x, out] of [[x0, -1], [x1, 1]] as const) kit.solid.quad([x, y, b1], [x, y, back], [x, y + (b1 - back) * t, back], [x, y + (b1 - back) * t, back], TRIM, [out, 0, 0])
  return { stepsEnd, inwards, top: y + (b1 - back) * t + PORCH_ROOF }
}

const BOARDS = 1.6
/** A board fence along x or along z, from one end to the other, with its posts and a rail on it. */
export function fence(kit: Kit, a: readonly [number, number], b: readonly [number, number]): void {
  const alongX = Math.abs(b[0] - a[0]) > Math.abs(b[1] - a[1])
  const [from, to, at] = alongX ? [Math.min(a[0], b[0]), Math.max(a[0], b[0]), a[1]] : [Math.min(a[1], b[1]), Math.max(a[1], b[1]), a[0]]
  if (to - from < 0.25) return
  const box = (p: number, q: number, y0: number, y1: number, half: number) => (alongX ? kit.box(p, y0, at - half, q, y1, at + half, 'wood') : kit.box(at - half, y0, p, at + half, y1, q, 'wood'))
  box(from + 0.05, to - 0.05, 0.04, BOARDS, 0.015)
  const n = Math.max(1, Math.round((to - from) / 2.7))
  for (let i = 0; i <= n; i += 1) {
    const p = from + 0.05 + ((to - from - 0.1) * i) / n
    box(p - 0.05, p + 0.05, 0, BOARDS + 0.08, 0.05)
  }
  box(from + 0.06, to - 0.06, BOARDS, BOARDS + 0.04, 0.04)
}

/** A mailbox on its post by the street, its door to the road and its flag down. */
export function mailbox(kit: Kit, x: number, z: number, paint: Paint): void {
  kit.box(x - 0.05, 0, z - 0.05, x + 0.05, 1, z + 0.05, 'wood')
  kit.box(x - 0.1, 1, z - 0.24, x + 0.1, 1.16, z + 0.24, paint)
  kit.box(x - 0.07, 1.16, z - 0.24, x + 0.07, 1.22, z + 0.24, paint)
  kit.box(x + 0.1, 1.06, z - 0.12, x + 0.115, 1.1, z + 0.08, TRIM)
}

/** A band round the foot of a wall from `v0` to `v1`, left open where a door is. */
export function band(kit: Kit, face: Face, [v0, v1]: readonly [number, number], out: number, paint: Paint, wrap: number, gap?: readonly [number, number]): void {
  const pieces = gap ? [[-wrap, gap[0]], [gap[1], face.l + wrap]] : [[-wrap, face.l + wrap]]
  for (const [a, b] of pieces) if (b - a > 0.02) kit.boxOn(face, a, b, v0, v1, 0, out, paint, front | top | left | right)
}
