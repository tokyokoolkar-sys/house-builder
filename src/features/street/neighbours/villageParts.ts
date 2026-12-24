// v53 (SPEC v53 rules 35 to 42): what stands on and round the houses of the village lane: dry stone walls, gates and rail
// fences, the hoods and porches over the doors, and the barn, built with the kit.
import type { Random } from '../../../core/random'
import { Body, gable, Kit, SIDES, tan, type Face, type Plan, type Side } from './kit'
import type { Paint } from './paints'
import { bracket } from './suburbParts'

const { front, left, right } = SIDES
const TRIM: Paint = 'trim'

/** where the wall along the lane stands: its back and its front */
export const WALL = { back: -0.54, front: -0.16, high: 0.95 } as const
const COURSES = [0.2, 0.18, 0.17, 0.16, 0.14] as const
/** what its stones are painted with: mostly two near tones, now and then a lighter or a darker one */
const STONES: readonly Paint[] = ['wall3', 'wall1', 'wall3', 'wall1', 'wall4', 'accent1']

/** Cuts a stretch into pieces of about `least` to `most`, none of them a sliver. */
function pieces(r: Random, a: number, b: number, least: number, most: number): [number, number][] {
  const out: [number, number][] = []
  // the first is cut short, so that the joints of one course are not over those of the next
  for (let x = a, long = r.range(least * 0.5, most); x < b - 1e-9; long = r.range(least, most)) {
    const end = b - x - long < least * 0.5 ? b : x + long
    out.push([x, end])
    x = end
  }
  return out
}

/** A dry stone wall along the lane from x `a` to `b`: courses of stones, each its own way out, and rough stones on top. */
export function stoneWall(kit: Kit, r: Random, a: number, b: number): void {
  const joint = 0.007
  const stone = (p: number, q: number, y0: number, y1: number, back: number, front: number, paint: Paint) => kit.box(p === a ? p : p + joint, y0, back, q === b ? q : q - joint, y1, front, paint)
  let y = 0
  for (const h of COURSES) {
    for (const [p, q] of pieces(r, a, b, 0.32, 0.82)) {
      const [out, low] = [r.range(0, 0.045), r.range(0.004, 0.022)]
      stone(p, q, y === 0 ? 0 : y + 0.004, y + h - low, WALL.back + 0.045 - out, WALL.front - 0.045 + out, r.pick(STONES))
    }
    y += h
  }
  kit.box(a + 0.02, 0, WALL.back + 0.06, b - 0.02, y, WALL.front - 0.06, 'accent1')
  for (const [p, q] of pieces(r, a, b, 0.6, 1.05)) stone(p, q, y, y + r.range(0.07, 0.1), WALL.back, WALL.front, 'wall1')
}

/** how high a rail fence is */
const RAILS = 1.1
/** A post-and-rail fence along x or along z from one spot to another. */
export function railFence(kit: Kit, a: readonly [number, number], b: readonly [number, number]): void {
  const alongX = Math.abs(b[0] - a[0]) > Math.abs(b[1] - a[1])
  const [from, to, at] = alongX ? [Math.min(a[0], b[0]), Math.max(a[0], b[0]), a[1]] : [Math.min(a[1], b[1]), Math.max(a[1], b[1]), a[0]]
  if (to - from < 0.5) return
  const box = (p: number, q: number, y0: number, y1: number, half: number) => (alongX ? kit.box(p, y0, at - half, q, y1, at + half, 'wood') : kit.box(at - half, y0, p, at + half, y1, q, 'wood'))
  const n = Math.max(1, Math.round((to - from) / 2.2))
  for (let i = 0; i <= n; i += 1) {
    const p = from + 0.05 + ((to - from - 0.1) * i) / n
    box(p - 0.05, p + 0.05, 0, RAILS, 0.05)
  }
  for (const y of [0.42, 0.88]) box(from + 0.1, to - 0.1, y, y + 0.1, 0.02)
}

/** how far back from the lane a gate's posts stand */
const HINGE = -0.46
/** A gate `w` wide standing open: its leaf goes back from the lane at `x`, just past the way; pickets for a path, five bars for a drive. */
export function openGate(kit: Kit, x: number, w: number, kind: 'pickets' | 'bars'): void {
  const [half, end] = [0.02, HINGE - 0.05 - w]
  const high = kind === 'bars' ? 1.15 : 0.95
  kit.box(x - 0.055, 0, HINGE - 0.055, x + 0.055, high + 0.12, HINGE + 0.055, 'wood')
  const bar = (y: number, h: number, thick = half) => kit.box(x - thick, y, end, x + thick, y + h, HINGE - 0.055, 'wood')
  const upright = (z: number, wide: number, y0: number, y1: number, thick: number) => kit.box(x - thick, y0, z - wide / 2, x + thick, y1, z + wide / 2, 'wood')
  if (kind === 'bars') {
    for (const y of [0.18, 0.38, 0.6, 0.83, 1.05]) bar(y, 0.09)
    for (const z of [end + 0.05, (end + HINGE) / 2, HINGE - 0.12]) upright(z, 0.09, 0.12, 1.2, half + 0.012)
    return
  }
  for (const y of [0.24, 0.68]) bar(y, 0.07)
  const n = Math.round(w / 0.16)
  for (let i = 0; i < n; i += 1) upright(end + (w * (i + 0.5)) / n, 0.075, 0.08, high - 0.09 * Math.abs((2 * (i + 0.5)) / n - 1), half + 0.012)
}

/** A flat stone over a door on two brackets, its underside at `v`. */
export function flatHood(kit: Kit, face: Face, u: number, v: number): void {
  kit.boxOn(face, u - 0.8, u + 0.8, v, v + 0.07, 0, 0.55, TRIM)
  for (const k of [-0.62, 0.62]) bracket(kit, face, u + k, v, 0.4, TRIM)
}

/** A small roof over a front door that slopes to the lane, on two brackets. */
export function leanHood(kit: Kit, x: number, z: number, y: number, roof: Paint): void {
  const [half, out, rise] = [0.82, 0.62, 0.3]
  const [foot, top] = [y + 0.06, y + 0.06 + rise]
  kit.box(x - half, y, z, x + half, foot, z + out, TRIM)
  kit.slope([x - half, foot, z + out], [x + half, foot, z + out], [x + half, top, z], [x - half, top, z], roof, TRIM, 0.24)
  for (const k of [-1, 1]) {
    const at = x + k * half
    kit.solid.quad([at, foot, z], [at, foot, z + out], [at, top, z], [at, top, z], TRIM, [k, 0, 0])
    bracket(kit, kit.face([x - half, z], [x + half, z]), half + k * 0.62, y, 0.45, TRIM)
  }
}

/** A small roof over a front door with its gable to the lane, on two brackets, all of it under the sill of a window upstairs. Returns how high it stands. */
export function gableHood(kit: Kit, x: number, z: number, y: number, roof: Paint): number {
  const [half, out, pitch] = [0.8, 0.7, 34]
  const face = kit.face([x - half, z + out], [x + half, z + out])
  kit.box(x - half, y, z, x + half, y + 0.09, z + out, TRIM)
  kit.wall(face, gable(2 * half, y + 0.09, pitch), [], TRIM)
  for (const k of [-0.62, 0.62]) bracket(kit, kit.face([x - half, z], [x + half, z]), half + k, y, 0.5, TRIM)
  return kit.gableRoof(x - half, x + half, z, z + out, y + 0.09, pitch, 'z', { roof, trim: TRIM, over: 0.1, verge: [0, 0.07], thick: 0.06, course: 0.22, gutter: false })
}

/** how wide a stone porch is, and how far it comes out */
export const PORCH = { half: 0.98, out: 1.25 } as const
/** A closed porch of stone before a door, open to the lane under a steep gable. Returns how high it stands. */
export function stonePorch(kit: Kit, x: number, z: number, floor: number, wall: Paint, roof: Paint): number {
  const { half, out } = PORCH
  const [thick, y] = [0.3, floor + 2.12]
  const face = kit.face([x - half, z + out], [x + half, z + out])
  kit.box(x - half, 0, z, x - half + thick, y, z + out, wall)
  kit.box(x + half - thick, 0, z, x + half, y, z + out, wall)
  kit.box(x - half + thick, 0, z, x + half - thick, floor, z + out - 0.02, 'path')
  kit.box(x - half, y, z, x + half, y + 0.2, z + out, wall)
  kit.wall(face, gable(2 * half, y + 0.2, 45), [], wall)
  return kit.gableRoof(x - half, x + half, z, z + out, y + 0.2, 45, 'z', { roof, trim: TRIM, over: 0.1, verge: [0, 0.08], thick: 0.08, course: 0.25, gutter: false })
}

/** Doors of upright planks with three boards across, one leaf or two, set back in an opening. */
export function plankDoors(kit: Kit, body: Body, side: Side, u: number, v: number, w: number, h: number, leaves: 1 | 2, paint: Paint): void {
  const face = body.open(side, u, v, w, h)
  kit.boxOn(face, u, u + w, v, v + h, -0.17, -0.16, 'dark', front)
  for (let i = 0; i < leaves; i += 1) {
    const [a, b] = [u + (w * i) / leaves + 0.015, u + (w * (i + 1)) / leaves - 0.015]
    const n = Math.max(3, Math.round((b - a) / 0.26))
    for (let k = 0; k < n; k += 1) kit.boxOn(face, a + ((b - a) * k) / n + 0.006, a + ((b - a) * (k + 1)) / n - 0.006, v + 0.02, v + h - 0.02, -0.16, -0.12, paint, front | left | right)
    for (const y of [0.12, 0.5, 0.86]) kit.boxOn(face, a + 0.04, b - 0.04, v + h * y - 0.07, v + h * y + 0.07, -0.12, -0.09, paint)
  }
}

export interface BarnPlan extends Plan {
  /** the way its ridge goes */
  axis: 'x' | 'z'
  /** the middle of its doors, along the front from its left end */
  door: number
}
export const BARN = { eaves: 3.5, pitch: 42, over: 0.28, verge: 0.18, door: 2.7 } as const

/** A barn: tall doors to the yard and hardly another opening, of stone, or of boards on a stone foot. */
export function barn(kit: Kit, { door, axis, ...plan }: BarnPlan, look: { wall: Paint; roof: Paint; leaf: Paint; boards: boolean }): void {
  const { roof, leaf, boards } = look
  const wall: Paint = boards ? 'wood' : look.wall
  const { eaves, pitch, over, verge } = BARN
  const body = new Body(kit, plan, [0, eaves], wall)
  const { faces } = body
  const t = tan(pitch)
  const [w, l] = [plan.x1 - plan.x0, plan.z1 - plan.z0]
  const across = axis === 'x' ? l : w
  const dw = BARN.door
  plankDoors(kit, body, 'front', door - dw / 2, 0.03, dw, 2.9, 2, leaf)
  kit.boxOn(faces.front, door - dw / 2 - 0.18, door + dw / 2 + 0.18, 2.94, 3.2, 0, 0.045, 'dark')
  // up under the gable, where hay goes in
  if (axis === 'z') plankDoors(kit, body, 'front', w / 2 - 0.45, eaves + 0.3, 0.9, 1.15, 1, leaf)
  if (boards) {
    // a strip over every joint of the boards, up to the eaves or the slope of the roof, and none over an opening
    for (const side of ['front', 'left', 'right'] as const) {
      const face = faces[side]
      const n = Math.round(face.l / 0.46)
      const sloped = (side === 'front') === (axis === 'z')
      kit.boxOn(face, 0, side === 'front' ? door - dw / 2 - 0.2 : face.l, 0, 0.42, 0, 0.05, 'accent1')
      if (side === 'front') kit.boxOn(face, door + dw / 2 + 0.2, face.l, 0, 0.42, 0, 0.05, 'accent1')
      for (let i = 0; i < n; i += 1) {
        const u = (face.l * (i + 0.5)) / n
        if (side === 'front' && Math.abs(u - door) < dw / 2 + 0.22) continue
        const top = sloped ? eaves + (across / 2 - Math.abs(u - across / 2) - 0.1) * t : eaves - 0.02
        if (side === 'front' && axis === 'z' && Math.abs(u - w / 2) < 0.5) continue
        kit.boxOn(face, u - 0.025, u + 0.025, 0.42, top, 0, 0.022, wall, front | left | right)
      }
    }
  } else {
    // slits for air, high up
    const slit = (side: Side, u: number, v: number) => {
      kit.boxOn(body.open(side, u - 0.08, v, 0.16, 0.8), u - 0.08, u + 0.08, v, v + 0.8, -0.17, -0.16, 'dark', front)
    }
    const spots = (side: Side, n: number) => Array.from({ length: n }, (_, i) => (faces[side].l * (i + 0.5)) / n)
    for (const side of ['left', 'right', 'back'] as const) for (const u of spots(side, faces[side].l > 6.5 ? 3 : 2)) slit(side, u, 1.7)
    if (axis === 'x') for (const u of spots('front', 4)) if (Math.abs(u - door) > dw / 2 + 0.5) slit('front', u, 1.7)
  }
  const ends = gable(across, eaves, pitch)
  body.close(axis === 'x' ? { left: ends, right: ends } : { front: ends, back: ends })
  kit.gableRoof(plan.x0, plan.x1, plan.z0, plan.z1, eaves, pitch, axis, { roof, trim: 'wood', over, verge: [verge, verge], course: 0.32 })
  kit.shell(plan, eaves, axis, axis === 'x' ? (plan.z0 + plan.z1) / 2 : (plan.x0 + plan.x1) / 2, eaves + (across / 2) * t, wall, roof)
}

/** A stone step before a door in any wall, `out` from it. */
export function doorstep(kit: Kit, face: Face, u: number, floor: number, out: number): void {
  kit.boxOn(face, u - 0.68, u + 0.68, 0, floor, 0, out, 'path', SIDES.all & ~SIDES.bottom)
}
