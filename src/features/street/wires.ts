// v53 (SPEC v53 rules 26 and 27): the tight street's poles as they are drawn, with their arms, lamps and transformers, and
// the wires from one to the next. In plan: x and z as the street has them.
import { BufferGeometry, Float32BufferAttribute } from 'three'
import type { Facing } from '../site/street'
import type { WireLine } from '../site/wirePoles'
import { add, Faces, mix, type Vec } from './neighbours/faces'
import { Kit } from './neighbours/kit'
import { planGeometry } from './neighbours/neighbourGeometry'
import { POLE } from './streetParts'

const HIGH = 9.4
/** the wires: how high they hang, how far towards the road from their poles, how thick, and how far they sag */
const WIRES = [
  ...[0.2, 0.7, 1.2].map((out) => ({ high: 9, out, thick: 0.014, sag: 0.35 })),
  ...[0.25, 1].map((out) => ({ high: 8.3, out, thick: 0.014, sag: 0.35 })),
  { high: 6.85, out: 0.2, thick: 0.025, sag: 0.5 },
  { high: 6.55, out: 0.22, thick: 0.025, sag: 0.5 },
] as const
/** the lines of the two roads that cross hang one under the other */
const LOWER = 0.45
const STEPS = 8

const TOWARDS: Record<Facing, readonly [number, number]> = { 0: [0, 1], 90: [1, 0], 180: [0, -1], 270: [-1, 0] }
const drop = (facing: Facing) => (facing % 180 === 0 ? 0 : LOWER)

/** Every pole once, with the arms of each line it is in, its lamp, and a transformer on every other one. */
export function wirePoles(lines: readonly WireLine[]): Faces {
  const kit = new Kit()
  const stand = new Set<string>()
  for (const { facing, poles } of lines) {
    const [dx, dz] = TOWARDS[facing]
    poles.forEach(({ x, z }, i) => {
      /** a box from `a` to `b` metres towards the road, `half` to either side */
      const reach = (a: number, b: number, half: number, y0: number, y1: number, paint: 'dark' | 'trim') => {
        const [ax, az, bx, bz] = [x + dx * a, z + dz * a, x + dx * b, z + dz * b]
        const [hx, hz] = dx === 0 ? [half, 0] : [0, half]
        kit.box(Math.min(ax, bx) - hx, y0, Math.min(az, bz) - hz, Math.max(ax, bx) + hx, y1, Math.max(az, bz) + hz, paint)
      }
      const low = drop(facing)
      for (const [y, from, to] of [[8.86, -0.12, 1.3], [8.16, -0.12, 1.1]] as const) reach(from, to, 0.04, y - low, y + 0.08 - low, 'dark')
      // the wires on the arms rest on insulators, the thick cables under them on a bracket each
      for (const { high, out, thick } of WIRES) {
        if (high > 8) reach(out - 0.03, out + 0.03, 0.03, high - 0.06 - low, high - 0.005 - low, 'trim')
        else reach(0, out + 0.04, 0.025, high - 0.06 - low, high - thick / 2 - low, 'dark')
      }
      const place = `${x.toFixed(2)} ${z.toFixed(2)}`
      if (stand.has(place)) return
      stand.add(place)
      kit.post(x, z, 0, HIGH, 0.15, 'roof0', 0.1)
      // the lamp hangs where every other street's does
      const top = POLE.height - 0.12
      reach(0.1, POLE.arm, 0.04, top, top + 0.08, 'dark')
      reach(POLE.arm - POLE.head, POLE.arm, POLE.headWidth / 2, top - POLE.headHeight, top - 0.001, 'dark')
      // under the lower of the arms of a line that crosses here, over the cables
      if (i % 2 === 1) kit.post(x - dz * 0.32, z + dx * 0.32, 7, 7.6, 0.2, 'wall0', 0.2, true)
    })
  }
  return kit.solid
}

/** The middle of every wire from pole to pole, a spot at each of its bends. */
const strands = (lines: readonly WireLine[]): { spots: Vec[]; thick: number; towards: readonly [number, number] }[] =>
  lines.flatMap(({ facing, poles }) =>
    poles.slice(1).flatMap((pole, i) =>
      WIRES.map(({ high, out, thick, sag }) => {
        const towards = TOWARDS[facing]
        const [a, b] = [poles[i], pole].map(({ x, z }): Vec => [x + towards[0] * out, high - drop(facing), z + towards[1] * out])
        const spots = Array.from({ length: STEPS + 1 }, (_, k) => add(mix(a, b, k / STEPS), [0, -4 * sag * (k / STEPS) * (1 - k / STEPS), 0]))
        return { spots, thick, towards }
      }),
    ),
  )

/** The wires as solid things, three-sided: one edge up, one below to either hand. */
export function wires(lines: readonly WireLine[]): Faces {
  const faces = new Faces()
  for (const { spots, thick, towards: [dx, dz] } of strands(lines)) {
    const edges = [[0, 1], [-0.87, -0.5], [0.87, -0.5]].map(([side, up]): Vec => [dx * side * thick, up * thick, dz * side * thick])
    spots.slice(1).forEach((q, k) => {
      const p = spots[k]
      edges.forEach((from, e) => {
        const to = edges[(e + 1) % 3]
        faces.quad(add(p, from), add(q, from), add(q, to), add(p, to), 'dark', add(from, to))
      })
    })
  }
  return faces
}

/**
 * The wires as three.js draws them, and a thread through the middle of each: that is always a pixel wide, so a wire far off
 * is a line and not a row of dots. Both take the light from below: a wire shows dark against the sky, and its thread, where
 * that is all there is of it, just as dark.
 */
export function wireGeometry(lines: readonly WireLine[]): { cables: BufferGeometry; threads: BufferGeometry } {
  const cables = planGeometry(wires(lines))
  const normal = cables.getAttribute('normal')
  for (let i = 0; i < normal.count; i += 1) normal.setXYZ(i, 0, -1, 0)
  const ends = strands(lines).flatMap(({ spots }) => spots.slice(1).flatMap((q, k) => [spots[k], q]))
  const threads = new BufferGeometry()
  threads.setAttribute('position', new Float32BufferAttribute(ends.flat(), 3))
  threads.setAttribute('normal', new Float32BufferAttribute(ends.flatMap(() => [0, -1, 0]), 3))
  return { cables, threads }
}
