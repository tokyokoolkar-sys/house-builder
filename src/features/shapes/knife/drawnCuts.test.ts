// Outlines as a hand draws them, by the thousand, on cones and curved walls (SPEC v50 rules 16, 17): every one is a solid the
// real cutter takes. Two of their corners can come nearly in line with the tip or the arc's middle, or a sharp corner be cut
// by a strip right beside it, and nothing of that may collapse.
import { BoxGeometry, Ray, Vector2, Vector3 } from 'three'
import { beforeAll, describe, expect, it } from 'vitest'
import { cutGeometry, loadManifold } from '../../../core/csg'
import { isSimplePolygon } from '../../../core/geometry'
import type { FreeShape, Vec2 } from '../../../core/types'
import { bendReach } from '../bend'
import { shapeLocalGeometry, shapeWorldGeometry } from '../geometry'
import { cutIntoOf, pushed } from '../push'
import { skylightParts } from '../skylight/skylight'
import { outlineInStrips, welded } from '../strips'
import { faceHit, faceOf, flatHit } from './face'
import { circleOutline } from './outline'
import { fitsOn } from './seat'
import { hostTops } from './surfaces'
import { flatRoof, knifed, lot, p } from './testFloors'

beforeAll(loadManifold)

const random = (seed: number) => {
  let state = seed * 7919 + 1
  return () => ((state = (state * 48271) % 2147483647) / 2147483647)
}
/** a circle, a rectangle or points round a middle, near and far by turns and often sharp; all on a grid */
function outlineOf(next: () => number, grid: number): Vec2[] {
  const snap = (v: number) => Math.round(v / grid) * grid
  const kind = next()
  if (kind < 0.3) return circleOutline(p(0, 0), grid * (1 + Math.floor((next() * 1.2) / grid)))
  const [w, h] = [snap(next() * 2) + grid, snap(next() * 1.5) + grid]
  if (kind < 0.4) return [p(0, 0), p(w, 0), p(w, h), p(0, h)]
  const n = 3 + Math.floor(next() * 6)
  const points = Array.from({ length: n }, (_, i) => {
    const [angle, far] = [((i + next() * 0.8) / n) * Math.PI * 2, 0.2 + next() * 1.2]
    return p(snap(far * Math.cos(angle)), snap(far * Math.sin(angle)))
  })
  return points.filter((q, i) => points.findIndex((one) => one.x === q.x && one.z === q.z) === i)
}
const drawable = (points: readonly Vec2[]) => points.length > 2 && isSimplePolygon([...points])
const refused = (made: ReturnType<typeof cutGeometry>) => made instanceof Error
const BLOCK = new BoxGeometry(40, 40, 40)
const CHIP = new BoxGeometry(0.01, 0.01, 0.01)

describe('any outline drawn by hand', () => {
  it('on a cone is a hole the cutter makes, a solid, and glass', () => {
    const wrong: string[] = []
    let made = 0
    for (let seed = 0; seed < 1500; seed++) {
      const next = random(seed)
      const [radius, pitchDeg, grid] = [[2, 3, 4, 7][seed % 4], 15 + Math.floor(next() * 10) * 5, [0.1, 0.25, 0.5][seed % 3]]
      const doc = lot([], [flatRoof('r', [p(-radius, 0), p(radius, 0)], { style: 'cone', bulges: [radius, radius], overhangs: [0.3, 0.3], pitchDeg, pitchDegB: pitchDeg })])
      const [turn, far] = [next() * 6.2, (0.25 + next() * 0.6) * radius]
      const over = new Ray(new Vector3(far * Math.cos(turn), 30, far * Math.sin(turn)), new Vector3(0, -1, 0))
      const { ref } = flatHit(doc, 'ground', over)!
      const from = faceHit(faceOf(doc, ref)!, over)!
      const points = outlineOf(next, grid).map((q) => p(from.x + q.x, from.z + q.z))
      if (!drawable(points)) continue
      const shape = (push: number): FreeShape => knifed(doc, ref, points, pushed(push, cutIntoOf(doc, knifed(doc, ref, points, { mode: 'cut', depth: 0.1 })))!)
      const cut = shape(-9)
      if (!fitsOn(hostTops(doc, cut.host!)[0], cut)) continue
      made++
      if (refused(cutGeometry(BLOCK, [shapeWorldGeometry(doc, cut)]))) wrong.push(`cut ${seed}`)
      if (refused(cutGeometry(shapeWorldGeometry(doc, shape(0.4)), [CHIP]))) wrong.push(`solid ${seed}`)
      const { panes } = skylightParts(cut)
      if (!panes.length || panes.some(({ geometry }) => !geometry.getAttribute('position').array.every(Number.isFinite))) wrong.push(`glass ${seed}`)
    }
    expect(made).toBeGreaterThan(500)
    expect(wrong).toEqual([])
  }, 60000)

  it('on a curved wall is too, however deep it goes towards the arc’s middle', () => {
    const wrong: string[] = []
    let made = 0
    for (let seed = 0; seed < 1500; seed++) {
      const next = random(seed)
      const bend = (seed % 2 ? 1 : -1) * (0.4 + next() * 5)
      const outline = outlineOf(next, [0.1, 0.25, 0.5][seed % 3])
      if (!drawable(outline)) continue
      made++
      const [xs, zs] = [outline.map((q) => q.x), outline.map((q) => q.z)]
      const [width, height] = [Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs)]
      for (const mode of ['cut', 'solid'] as const) {
        const most = Math.min(8, bendReach(bend)[mode === 'cut' ? 'in' : 'out'])
        const depth = seed % 3 ? Math.max(0.05, most * next()) : most
        const geometry = shapeLocalGeometry({ kind: 'prism', mode, bend, outline, size: { x: width, y: height, z: depth }, rotation: { yaw: 0, pitch: 0, roll: 0 } } as unknown as FreeShape)
        if (refused(mode === 'cut' ? cutGeometry(BLOCK, [geometry]) : cutGeometry(geometry, [CHIP]))) wrong.push(`${mode} ${seed}`)
      }
    }
    expect(made).toBeGreaterThan(500)
    expect(wrong).toEqual([])
  }, 60000)
})

describe('strips', () => {
  const apart = (a: Vector2, b: Vector2) => a.distanceTo(b)

  it('come to an end where a hole lies on the outline', () => {
    const square = [new Vector2(0, 0), new Vector2(1, 0), new Vector2(1, 1), new Vector2(0, 1)]
    const strips = outlineInStrips(square, 0.1, [[new Vector2(0.2, -0.1), new Vector2(0.8, 0.5), new Vector2(0.2, 0.5)]])
    expect(strips.triangles.length).toBeLessThan(200)
  })

  it('have no two points together, nor a corner that is only a line, and are the same where none are near', () => {
    // Its last corner is a needle: a strip cuts it right beside its point.
    const needle = [new Vector2(0, 0), new Vector2(1, 0), new Vector2(1, 1), new Vector2(0.500001, 0.6), new Vector2(0.5, 0.6000001), new Vector2(0, 1)]
    const before = outlineInStrips(needle, 0.1)
    const after = welded(before, apart)
    expect(after.points.length).toBeLessThan(before.points.length)
    after.points.forEach((a, i) => after.points.forEach((b, j) => expect(i === j || a.distanceTo(b) > 2e-5).toBe(true)))
    const edges = new Set(after.triangles.flatMap(([a, b, c]) => [`${a}>${b}`, `${b}>${c}`, `${c}>${a}`]))
    const open = [...edges].filter((key) => !edges.has(key.split('>').reverse().join('>')))
    // What the triangles leave open is the edge itself, the same way round.
    const [loop] = after.loops
    expect(open.sort()).toEqual(loop.map((i, k) => `${i}>${loop[(k + 1) % loop.length]}`).sort())
    const square = outlineInStrips([new Vector2(0, 0), new Vector2(1, 0), new Vector2(1, 1), new Vector2(0, 1)], 0.1)
    expect(welded(square, apart)).toEqual(square)
  })
})
