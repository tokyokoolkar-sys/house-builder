// v55 (SPEC v55 rules 17 to 20): the four styles' parts by numbers: joints that close, rails that end in their posts, gaps no
// child gets through, everything inside the stair, on every shape of stair the brief names.
import { describe, expect, it } from 'vitest'
import { AUTO_FLOOR_Y, RAILING_HEIGHT } from '../../core/constants'
import { emptyDoc } from '../../core/doc'
import { useHouse } from '../../core/store'
import { stairRise } from '../../core/levels'
import { styledRailing, styledStair, styledVoid } from '../../core/stairStyles'
import { stairPlan } from '../../core/stairs'
import type { HouseDoc, Railing, Stair, StairBend, StairStyle, Vec2, Void } from '../../core/types'
import { addWall, at, rect } from '../voids/testDocs'
import { stairProblem } from '../stairs/stairRules'
import { formsOf, levelBars, stepBars } from './drawRailing'
import { addTracks, trackOfNodes } from './holeLegs'
import { railingLayout, stairBlockers, stairLayout, stairRailing, stairSite, voidLayout, voidSite } from './layout'
import { endView, lengthOf, type Railing as Lines } from './legs'
import { partMeshes, partsBox } from './partGeometry'
import { dot, plus, rightOf, type P2, type Part } from './parts'
import { sizesOf } from './sizes'

const STYLES: StairStyle[] = ['classic', 'steelWood', 'glass', 'plaster']
const right = (steps: number): StairBend => ({ steps, turn: 'right' })
const left = (steps: number): StairBend => ({ steps, turn: 'left' })
const half = (bend: StairBend): StairBend => ({ ...bend, half: true })

type Patch = Partial<Stair> & { height?: number; walls?: [Vec2, Vec2][]; alone?: true; opening?: Vec2[] }

/** A room of 20 x 20 m on two storeys with this stair in it, and walls and an opening upstairs of its own. */
function hall(style: StairStyle, { height = 3, walls = [], alone, opening, ...patch }: Patch): { doc: HouseDoc; stair: Stair & { style: StairStyle } } {
  const doc = emptyDoc()
  doc.levels = alone ? [{ id: 'ground', height }] : [{ id: 'ground', height }, { id: 'l1', height: 3 }]
  const room = rect(-10, -10, 10, 10)
  for (const { id } of doc.levels) {
    room.forEach((a, i) => addWall(doc, `${id}-${i}`, id, a, room[(i + 1) % 4]))
    walls.forEach(([a, b], i) => addWall(doc, `${id}-own-${i}`, id, a, b))
  }
  const plain: Stair = { id: 's', levelId: 'ground', at: at(0, 0), dir: 0, width: 1, railing: true, handrail: 'both', finish: { kind: 'wood', color: '#be9060' }, ...patch }
  const stair = { ...styledStair(plain, style), style }
  doc.stairs.s = stair
  if (opening) doc.voids.h = { id: 'h', levelId: 'l1', nodes: opening, railing: true, railingFinish: { kind: 'metal', color: '#6e757d' } }
  return { doc, stair }
}

const SHAPES: [string, Patch][] = [
  ['straight', {}],
  ['straight, 0.6 m wide', { width: 0.6 }],
  ['straight, 2 m wide', { width: 2 }],
  ['straight, going 0.23', { going: 0.23 }],
  ['straight, going 0.3', { going: 0.3 }],
  ['one quarter turn', { bends: [right(9)] }],
  ['one quarter turn to the left, 0.6 m', { width: 0.6, bends: [left(9)] }],
  ['one half turn', { bends: [half(right(9))] }],
  ['one half turn, 0.6 m', { width: 0.6, bends: [half(left(8))] }],
  ['two landings', { bends: [right(6), left(5)] }],
  ['a flight of 2 steps between two landings', { bends: [right(7), right(2)] }],
  ['three landings', { width: 0.8, bends: [right(5), right(4), left(3)] }],
  ['an old U, close', { kind: 'u', turn: 'right' }],
  ['an old L', { kind: 'l', turn: 'left' }],
  ['between two walls', { handrail: 'auto', walls: [[at(-0.5, -0.6), at(6, -0.6)], [at(-0.5, 0.6), at(6, 0.6)]] }],
  ['along a wall, an L', { handrail: 'auto', bends: [right(9)], walls: [[at(-2, -0.6), at(8, -0.6)]] }],
  ['along a wall, handrails by hand', { walls: [[at(-2, -0.6), at(8, -0.6)]] }],
  ['no storey above', { alone: true }],
  ['on a platform', { base: 0.4 }],
  ['one handrail', { handrail: 'left', bends: [right(8)] }],
  ['no handrail', { handrail: undefined }],
  ['a landing low over the floor, and the flight from it', { bends: [left(2), right(7)] }],
  ['a close half turn, the second flight short, 0.6 m', { height: 2.45, width: 0.6, bends: [{ ...half(left(9)), close: true }] }],
  ['an old U, its second flight short, 0.6 m', { height: 2.45, width: 0.6, kind: 'u', turn: 'right', split: 9 }],
  ['a run of 0.1 m at the head of a half turn', { height: 2.9, width: 0.95, going: 0.23, bends: [right(6), half(left(3))] }],
  ['a half turn with a handrail on its left only, 0.6 m', { height: 2.65, width: 0.6, going: 0.25, handrail: 'left', bends: [half(right(9))] }],
  ['an edge upstairs that ends 0.1 m past a corner, at a wall', { height: 3.75, width: 2, dir: 1, handrail: 'right', at: at(0.25, 0.55), bends: [], base: 0.55, walls: [[at(1.35, 0.63), at(1.35, 6.4)]] }],
  ['a half turn with a handrail on its right only, 0.6 m', { height: 2.65, width: 0.6, going: 0.25, handrail: 'right', bends: [half(right(9))] }],
]
const HEAD = 17 * 0.28
/** 40 stairs of 1 to 4 landings that may stand, by chance but always the same ones. */
function byChance(): [string, Patch][] {
  let seed = 7
  const next = (count: number) => {
    seed = (Math.imul(seed, 1103515245) + 12345) >>> 0
    return Math.floor((seed / 2 ** 32) * count)
  }
  const found: [string, Patch][] = []
  while (found.length < 40) {
    const bends = Array.from({ length: 1 + next(4) }, () => {
      const bend = next(2) ? right(2 + next(7)) : left(2 + next(7))
      return next(3) === 0 ? half(bend) : bend
    })
    const patch: Patch = { height: 3 + next(5) * 0.25, width: 0.6 + next(13) * 0.05, going: [undefined, 0.23, 0.3][next(3)], bends }
    const { doc, stair } = hall('classic', patch)
    if (stairProblem(doc, stair) === null) found.push([JSON.stringify(patch), patch])
  }
  return found
}
SHAPES.push(...byChance())
const CASES = STYLES.flatMap((style) => SHAPES.map(([name, patch]) => [style, name, patch] as const))

describe('what the house says of a styled stair', () => {
  it('is one answer for a stair and an equal one, and another for the stair held elsewhere or in a changed house', () => {
    const { doc, stair } = hall('classic', { walls: [[at(-2, -0.6), at(8, -0.6)]] })
    const site = stairSite(doc, stair)
    expect(stairSite(doc, { ...stair })).toBe(site)
    const held = { ...stair, at: at(0, 3) }
    expect(stairSite(doc, held)).toEqual(stairSite(structuredClone(doc), held))
    expect(stairSite(doc, held)).not.toEqual(site)
    expect(stairSite(doc, stair)).toEqual(site)
    const changed = structuredClone(doc)
    delete changed.walls['ground-own-0']
    expect(stairSite(changed, stair)).not.toEqual(site)
  })

  it('stays while it and the other stairs do, is new with one of those, and never looks at a railing', () => {
    const { doc, stair } = hall('classic', { railing: true })
    useHouse.getState().load(doc)
    const now = () => useHouse.getState().doc
    const site = stairSite(now(), now().stairs[stair.id])
    expect(site.hole!.runs.length).toBeGreaterThan(0)
    const was = now().stairs[stair.id]
    useHouse.getState().commit('Wider', (d) => void (d.stairs[stair.id].width += 0.1))
    // What draws it still asks for the stair it was drawn as, in the house after the change.
    expect(stairSite(now(), was)).toBe(site)
    const wider = stairSite(now(), now().stairs[stair.id])
    expect(wider).not.toEqual(site)
    // Another whose hole takes in the whole of this one's: no edge of it is left to guard.
    useHouse.getState().commit('Another over it', (d) => void (d.stairs.other = { ...structuredClone(d.stairs[stair.id]), id: 'other', at: at(was.at.x - 0.2, was.at.z), width: 3, railing: false }))
    const beside = stairSite(now(), now().stairs[stair.id])
    expect(beside).not.toEqual(wider)
    expect(beside).toEqual(stairSite(structuredClone(now()), now().stairs[stair.id]))
    useHouse.getState().undo()
    expect(stairSite(now(), now().stairs[stair.id])).toBe(wider)

    const watched = Object.defineProperty(hall('classic', { railing: true, handrail: 'auto' }).doc, 'railings', { enumerable: false, get: () => expect.unreachable('looked at the railings') })
    expect(stairSite(watched, watched.stairs[stair.id]).hole).not.toBeNull()
  })

  it.each(STYLES)('%s: is left as it was by whoever lays the stair out or walks it', (style) => {
    const { doc, stair } = hall(style, { handrail: 'auto', bends: [right(9)], walls: [[at(-2, -0.6), at(8, -0.6)]] })
    const site = stairSite(doc, stair)
    const before = JSON.stringify(site)
    stairLayout(stair, stairRise(doc, stair), site)
    stairBlockers(doc, stair)
    expect(JSON.stringify(site)).toBe(before)
  })
})

function laid(style: StairStyle, patch: Patch) {
  const { doc, stair } = hall(style, patch)
  const height = stairRise(doc, stair)
  const site = stairSite(doc, stair)
  const plan = stairPlan(stair, height)
  const railing = stairRailing(stair, plan, height, site)
  const sizes = (owner: 'stair' | 'hole') => sizesOf(style, owner === 'stair' ? stair.width : undefined)
  return { doc, stair, height, plan, railing, sizes, ...formsOf(railing, sizes), drawn: stairLayout(stair, height, site) }
}

/** A part's outline on plan. */
function outline(part: Part): P2[] {
  if (part.kind === 'flat') return part.outline
  const dir = { x: Math.cos(part.at.yaw), z: -Math.sin(part.at.yaw) }
  const spot = (x: number, z: number) => plus(plus(part.at, dir, x), rightOf(dir), z)
  const box = (x0: number, x1: number, z: number) => [spot(x0, -z), spot(x1, -z), spot(x1, z), spot(x0, z)]
  if (part.kind === 'box' || part.kind === 'point') return box(-part.size[0] / 2, part.size[0] / 2, part.size[2] / 2)
  if (part.kind === 'round') return part.axis === 'up' ? box(-part.radius, part.radius, part.radius) : box(-part.radius, part.radius, part.length / 2)
  if (part.kind === 'nose') return box(0, part.size[0], part.size[2] / 2)
  if (part.kind === 'prism') return box(Math.min(...part.outline.map(([x]) => x)), Math.max(...part.outline.map(([x]) => x)), part.width / 2)
  if (part.kind === 'plate') return box(0, part.size[0], part.size[2] / 2)
  const across = (part.kind === 'rail' ? part.section.width : part.thick) / 2
  const cut = (x: number, skew: number, z: number) => spot(x + skew * z, z)
  if (part.kind === 'rim') return box(0, part.length, across)
  return [cut(0, part.skew[0], -across), cut(part.length, part.skew[1], -across), cut(part.length, part.skew[1], across), cut(0, part.skew[0], across)]
}

/** How far a point lies outside an outline, 0 within it. */
function outside(p: P2, nodes: readonly P2[]): number {
  let inside = false
  let near = Infinity
  nodes.forEach((a, i) => {
    const b = nodes[(i + 1) % nodes.length]
    if (a.z > p.z !== b.z > p.z && p.x < ((b.x - a.x) * (p.z - a.z)) / (b.z - a.z) + a.x) inside = !inside
    const [dx, dz] = [b.x - a.x, b.z - a.z]
    const t = Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz || 1)))
    near = Math.min(near, Math.hypot(p.x - a.x - t * dx, p.z - a.z - t * dz))
  })
  return inside ? 0 : near
}

describe('the sizes at a stair’s side', () => {
  it.each(STYLES)('%s: a rail and a bar are slimmer than the post they stand at, at any width', (style) => {
    for (let width = 0.6; width <= 2.001; width += 0.01) {
      const { band, rail, post, bar } = sizesOf(style, width)
      expect(rail.width).toBeLessThanOrEqual(band)
      if (!post || !bar) continue
      expect(rail.width).toBeLessThan(post.size)
      expect(bar.size).toBeLessThan(post.size * 0.7)
      expect(post.size + 2 * Math.max(post.foot, post.cap)).toBeLessThanOrEqual(band + 1e-9)
    }
  })
})

describe('a styled stair', () => {
  it.each(CASES)('%s, %s: every handrail ends in a post, a mitre, a block or on a wall, its top 20 mm under the post’s', (_, __, patch) => {
    const { railing, forms, sizes } = laid(_, patch)
    // Each end of each leg belongs to exactly one joint.
    const ends = railing.joints.flatMap((joint) => joint.ends.map(({ leg, end }) => `${leg}:${end}`)).sort()
    expect(ends).toEqual(railing.legs.flatMap((_leg, i) => [`${i}:0`, `${i}:1`]).sort())
    railing.joints.forEach((joint, i) => {
      const form = forms[i]
      for (const end of joint.ends) {
        const view = endView(railing, end)
        if (form.form !== 'post' && form.form !== 'block') continue
        const { middle, dir, half: size } = form.spot
        const off = { x: view.at.x - middle.x, z: view.at.z - middle.z }
        // The rail's middle ends within the post, and all its width goes in.
        expect(Math.abs(dot(off, dir))).toBeLessThanOrEqual(size[0] + 1e-6)
        expect(Math.abs(dot(off, rightOf(dir)))).toBeLessThanOrEqual(size[1] + 1e-6)
        if (form.form === 'post') expect(form.top - view.y).toBeGreaterThanOrEqual(0.02 - 1e-9)
        else expect(form.top).toBeGreaterThanOrEqual(view.y - 1e-9)
      }
      if (form.form !== 'mitre') return
      const [one, two] = joint.ends.map((end) => endView(railing, end))
      expect(Math.hypot(one.at.x - two.at.x, one.at.z - two.at.z, one.y - two.y)).toBeLessThan(1e-3)
    })
    void sizes
  })

  it.each(CASES)('%s, %s: no two posts stand in one place', (style, _, patch) => {
    const { forms } = laid(style, patch)
    const spots = forms.flatMap((form) => (form.form === 'post' || form.form === 'block' ? [form] : []))
    spots.forEach((a, i) => {
      for (const b of spots.slice(i + 1)) {
        const off = { x: b.spot.middle.x - a.spot.middle.x, z: b.spot.middle.z - a.spot.middle.z }
        const reach = (axis: P2) => [a, b].reduce((sum, { spot }) => sum + Math.abs(dot(spot.dir, axis)) * spot.half[0] + Math.abs(dot(rightOf(spot.dir), axis)) * spot.half[1], 0)
        const apart = Math.abs(off.x) >= reach({ x: 1, z: 0 }) - 1e-6 || Math.abs(off.z) >= reach({ x: 0, z: 1 }) - 1e-6 || a.top <= b.foot || b.top <= a.foot
        expect(apart, `${JSON.stringify(a.spot)} and ${JSON.stringify(b.spot)}`).toBe(true)
      }
    })
  })

  it.each(CASES)('%s, %s: nothing stands out past the stair’s sides, only the steps’ fronts forward', (style, _, patch) => {
    const { plan, drawn, height } = laid(style, patch)
    const room = plan.outline.map(({ f, s }) => ({ x: f, z: s }))
    for (const part of drawn.stair) {
      const top = part.kind === 'flat' ? part.top : part.at.y
      // What stands at the head goes on over the floor upstairs, where the railing round the hole does.
      if (top > height - 0.25 && !patch.alone) continue
      const out = Math.max(...outline(part).map((p) => outside(p, room)))
      // A wall stands 25 mm past the side here, and what is held by it or ends on it reaches it.
      expect(out, JSON.stringify(part)).toBeLessThanOrEqual(part.kind === 'nose' || patch.walls ? 0.025 + 1e-6 : 1e-3)
    }
  })

  it.each(CASES)('%s, %s: all that stops the walker leaves 0.51 m between a flight’s two sides', (style, _, patch) => {
    const { doc, stair, plan } = laid(style, patch)
    const blockers = stairBlockers(doc, stair)
    for (const flight of plan.flights) {
      const along = { x: flight.along.f, z: flight.along.s }
      const length = (flight.risers - 1) * flight.going
      const foot = { x: flight.at.f, z: flight.at.s }
      for (const { outline: quad, bottom, top } of blockers) {
        const off = quad.map((p) => ({ x: p.x - foot.x, z: p.z - foot.z }))
        const [xs, zs] = [off.map((p) => dot(p, along)), off.map((p) => dot(p, rightOf(along)))]
        // On this flight, at the height of whoever walks on it.
        const [x0, x1] = [Math.max(0, Math.min(...xs)), Math.min(length, Math.max(...xs))]
        const feet = (x: number) => flight.bottom + ((flight.top - flight.bottom) / flight.risers) * (x / flight.going)
        if (x1 - x0 < 1e-3 || bottom > feet(x1) + 1.8 || top < feet(x0) + 0.2) continue
        const [z0, z1] = [Math.min(...zs), Math.max(...zs)]
        if (z0 > stair.width / 2 - 1e-3 || z1 < -stair.width / 2 + 1e-3) continue
        expect(Math.min(Math.abs(z0), Math.abs(z1))).toBeGreaterThanOrEqual(0.255 - 1e-6)
      }
    }
  })

  it.each(CASES)('%s, %s: the railing upstairs leaves the way out 0.51 m too', (style, _, patch) => {
    const { stair, plan, height, drawn, forms, railing } = laid(style, patch)
    const { at: foot, along, going, risers } = plan.flights[plan.flights.length - 1]
    const way = { x: along.f, z: along.s }
    const head = plus({ x: foot.f, z: foot.s }, way, (risers - 1) * going)
    const things = [
      ...drawn.hole.filter(({ kind }) => kind === 'rail' || kind === 'round' || kind === 'box').map(outline),
      ...forms.flatMap((form, i) => (form.form !== 'post' && form.form !== 'upright' && form.form !== 'block' ? [] : form.top < height + 0.3 || railing.joints[i].ends.every(({ leg }) => railing.legs[leg].owner === 'hole') ? [] : [outline({ kind: 'box', of: 'wood', at: { ...form.spot.middle, y: 0, yaw: Math.atan2(-form.spot.dir.z, form.spot.dir.x) }, size: [form.spot.half[0] * 2, 1, form.spot.half[1] * 2] })])),
    ]
    for (const points of things) {
      const off = points.map((p) => ({ x: p.x - head.x, z: p.z - head.z }))
      const [xs, zs] = [off.map((p) => dot(p, way)), off.map((p) => dot(p, rightOf(way)))]
      if (Math.max(...xs) < 0.001 || Math.min(...xs) > 0.3) continue
      if (Math.min(...zs) > stair.width / 2 || Math.max(...zs) < -stair.width / 2) continue
      expect(Math.min(...zs) < 0 && Math.max(...zs) > 0).toBe(false)
      expect(Math.min(...zs.map(Math.abs))).toBeGreaterThanOrEqual(0.255 - 2e-4)
    }
  })

  it.each(STYLES)('%s: an opening beside it upstairs that ends anywhere near its head leaves every number a number and every rail’s end in one joint', (style) => {
    for (const side of [1, -1])
      for (let gap = 0; gap <= 0.501; gap += 0.01) {
        const [near, far] = [Math.min(side * 0.5, side * 2), Math.max(side * 0.5, side * 2)]
        const { railing, drawn } = laid(style, { opening: rect(HEAD - gap - 1.5, near, HEAD - gap, far) })
        const ends = railing.joints.flatMap((joint) => joint.ends.map(({ leg, end }) => `${leg}:${end}`)).sort()
        expect(ends).toEqual(railing.legs.flatMap((_leg, i) => [`${i}:0`, `${i}:1`]).sort())
        for (const { line } of railing.legs) expect(lengthOf(line)).toBeGreaterThan(0.01)
        JSON.stringify([railing, drawn], (_key, value) => {
          if (typeof value === 'number' && !Number.isFinite(value)) throw new Error(`no number, ${gap.toFixed(2)} m from the head`)
          return value as unknown
        })
      }
  })

  it('never draws a part without a size, or with a number that is none', () => {
    const sound: Part = { kind: 'box', of: 'frame', at: { x: 0, y: 0, z: 0, yaw: 0 }, size: [1, 1, 1] }
    const broken: Part[] = [
      { ...sound, at: { ...sound.at, x: NaN } },
      { ...sound, size: [1, 0, 1] },
      { kind: 'rail', of: 'wood', at: sound.at, length: 0, climb: 0, section: sizesOf('glass').rail, skew: [0, 0], from: 0 },
      { kind: 'slab', of: 'glass', at: sound.at, length: 1, foot: [0, 0], head: [1, Infinity], thick: 0.01, skew: [0, 0], from: 0 },
    ]
    expect(partMeshes(broken)).toEqual([])
    expect(partMeshes([...broken, sound])).toHaveLength(1)
  })

  it.each(CASES)('%s, %s: draws each part in one shape with others as it draws it alone', (style, _, patch) => {
    const { drawn } = laid(style, patch)
    const parts = [...drawn.stair, ...drawn.hole].filter((part) => !part.thin && part.of !== 'glass' && part.kind !== 'round')
    const numbers = (some: readonly Part[], of: string, name: string) => partMeshes(some).filter((mesh) => mesh.of === of && !mesh.at).flatMap(({ geometry }) => Array.from(geometry.getAttribute(name).array))
    for (const of of new Set(parts.map((part) => part.of)))
      for (const name of ['position', 'normal', 'uv']) expect(numbers(parts, of, name)).toEqual(parts.filter((part) => part.of === of).flatMap((part) => numbers([part], of, name)))
  })

  it('is made of the same sorts of shapes however wide it is pulled: a new sort wants a shader, and the picture waits for it', () => {
    for (const style of ['classic', 'steelWood', 'glass', 'plaster'] as const)
      for (const bends of [[], [{ steps: 8, turn: 'right' as const }, { steps: 2, turn: 'right' as const }]]) {
        const sorts = new Set<string>()
        for (let width = 0.6; width <= 1.6; width += 0.02) sorts.add([...new Set(partMeshes(stairLayout({ at: { x: 0, z: 0 }, dir: 0, width, bends, handrail: 'both', style }, 2.7).stair).map(({ of, at }) => `${of}${at ? ' copies' : ''}`))].sort().join())
        expect([...sorts], `${style}, ${bends.length} bends`).toHaveLength(1)
      }
  })

  it.each(CASES)('%s, %s: is drawn in sound triangles', (style, _, patch) => {
    const { drawn } = laid(style, patch)
    for (const { geometry, at: places } of [...partMeshes(drawn.stair), ...partMeshes(drawn.hole)]) {
      for (const name of ['position', 'normal', 'uv']) expect(Array.from(geometry.getAttribute(name).array).every(Number.isFinite)).toBe(true)
      expect(places?.every((matrix) => matrix.elements.every(Number.isFinite)) ?? true).toBe(true)
      // Every triangle faces the way its corners' normals do.
      const [p, n] = [geometry.getAttribute('position').array, geometry.getAttribute('normal').array]
      for (let i = 0; i < p.length; i += 9) {
        const [u, v] = [0, 1].map((k) => [0, 1, 2].map((c) => p[i + 3 * (k + 1) + c] - p[i + c]))
        const face = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
        const size = Math.hypot(...face)
        if (size > 1e-9) expect((face[0] * n[i] + face[1] * n[i + 1] + face[2] * n[i + 2]) / size).toBeGreaterThan(0)
      }
    }
  })

  it.each(CASES.filter(([style]) => style !== 'steelWood'))('%s, %s: has no closed underside near the floor, where Bounced light would take the grass under it for light', (style, _, patch) => {
    const { drawn } = laid(style, patch)
    // Flights, landings and Plaster's walls; White classic's slabs are the boards its bars stand on.
    for (const { geometry } of partMeshes(drawn.stair.filter(({ kind, of }) => of === 'frame' && (kind === 'prism' || kind === 'flat' || (kind === 'slab' && style === 'plaster'))))) {
      const [p, n] = [geometry.getAttribute('position').array, geometry.getAttribute('normal').array]
      for (let i = 0; i < p.length; i += 9) {
        const low = Math.min(p[i + 1], p[i + 4], p[i + 7])
        if (n[i + 1] < -0.2 && low > 1e-6) expect(low).toBeGreaterThan(0.49)
      }
    }
  })

  it('Plaster: the wall beside a flight ends below in one plane with the body, level where that is', () => {
    for (const bends of [[], [right(4)], [right(9)], [half(right(9))]]) {
      const { plan, drawn } = laid('plaster', { bends })
      const [{ top, bottom, risers, going }] = plan.flights
      const slope = (top - bottom) / risers / going
      for (const part of drawn.stair) {
        if (part.kind !== 'slab') continue
        const falls = Math.abs(part.foot[1] - part.foot[0]) / part.length
        expect(Math.min(falls, Math.abs(falls - slope))).toBeLessThan(1e-4)
      }
    }
  })

  it('White classic: the post on a low landing’s inner corner goes down to the floor with the landing, leaving no slot under it', () => {
    for (const steps of [2, 3, 4]) {
      const { plan, drawn } = laid('classic', { bends: [right(steps)] })
      const { top } = plan.landings[0]
      const under = drawn.stair.flatMap((part) => (part.kind === 'box' && part.of === 'frame' && Math.abs(part.at.y + part.size[1] / 2 - top) < 1e-6 ? [part.at.y - part.size[1] / 2] : []))
      expect(under).toHaveLength(1)
      expect(under[0]).toBeCloseTo(0, 6)
    }
  })

  it('meets the railing upstairs in one post that the stair owns, as tall as the higher rail needs', () => {
    for (const style of STYLES)
      for (const width of [0.6, 0.8, 1, 2])
        for (const bends of [undefined, [right(9)], [half(left(9))]]) {
          const { railing, forms, height } = laid(style, { width, bends })
          const heads = railing.joints.flatMap((joint, i) => (joint.owner === 'stair' && joint.ends.some(({ leg }) => railing.legs[leg].owner === 'hole') ? [{ joint, form: forms[i] }] : []))
          expect(heads.length, `${style} ${width}`).toBeGreaterThanOrEqual(2)
          for (const { joint, form } of heads) {
            expect(joint.floor).toBe(height)
            if (form.form === 'post' || form.form === 'block' || form.form === 'upright') expect(form.top).toBeGreaterThanOrEqual(height + RAILING_HEIGHT - 1e-6)
            else expect(form.form).toBe('nothing else')
          }
          // And no end of the railing round the hole is left without one there.
          for (const joint of railing.joints) if (joint.owner === 'hole') expect(joint.kind).not.toBe('end')
        }
  })

  it('a rail beside a wall is held by brackets at most 0.9 m apart, each reaching the wall, with nothing under it', () => {
    for (const style of STYLES) {
      const { railing, drawn } = laid(style, { handrail: 'auto', walls: [[at(-0.5, -0.6), at(6, -0.6)], [at(-0.5, 0.6), at(6, 0.6)]] })
      const own = railing.legs.filter(({ owner }) => owner === 'stair')
      expect(own.map(({ held, out }) => [held, out])).toEqual([['wall', 1]])
      const places = own[0].brackets!.map(({ d }) => d)
      const edges = [0, ...places, lengthOf(own[0].line)]
      edges.slice(1).forEach((d, i) => expect(d - edges[i]).toBeLessThanOrEqual(0.9 + 1e-6))
      expect(places.length).toBeGreaterThanOrEqual(4)
      expect(drawn.stair.filter((part) => part.kind === 'box' && part.of === 'frame' && part.thin)).toEqual([])
      expect(drawn.stair.some((part) => part.of === 'glass')).toBe(false)
    }
  })

  it('an upstairs railing that comes to a wall ends on its face, without a post', () => {
    for (const style of STYLES) {
      const { railing, forms } = laid(style, { handrail: 'auto', bends: [right(9)], walls: [[at(-2, -0.6), at(8, -0.6)]] })
      const ends = railing.joints.flatMap((joint, i) => (joint.owner === 'hole' && joint.ends.length === 1 ? [{ joint, form: forms[i] }] : []))
      expect(ends.length).toBeGreaterThanOrEqual(1)
      for (const { joint, form } of ends) {
        expect(form.form).toBe('wall')
        expect(endView(railing, joint.ends[0]).at.z).toBeCloseTo(-0.525)
      }
    }
  })

  it.each(['classic', 'steelWood', 'glass'] as const)('%s: a rail ends on a wall in a plate 25 mm larger all round, at a stair’s side no wider than its band', (style) => {
    for (const width of [1, 0.6]) {
      const { drawn, sizes } = laid(style, { width, handrail: 'auto', bends: [right(9)], walls: [[at(-2, -width / 2 - 0.1), at(8, -width / 2 - 0.1)]] })
      for (const owner of ['stair', 'hole'] as const) {
        const { rail, band } = sizes(owner)
        const plates = drawn[owner].filter((part): part is Extract<Part, { kind: 'plate' }> => part.kind === 'plate')
        expect(plates.length).toBeGreaterThan(0)
        for (const { size: [deep, high, wide], bevel } of plates) {
          expect(deep).toBeGreaterThanOrEqual(0.015)
          expect(deep).toBeLessThanOrEqual(0.018)
          expect(bevel).toBeGreaterThan(0)
          expect(high).toBeGreaterThanOrEqual(rail.height + 0.05 - 1e-9)
          expect(wide).toBeCloseTo(owner === 'stair' ? Math.min(rail.width + 0.05, band) : rail.width + 0.05)
        }
      }
    }
  })

  it.each([
    ['an old U, close', { kind: 'u', turn: 'right' }],
    ['a half turn', { bends: [half(right(9))] }],
    ['a half turn to the left, 0.6 m', { width: 0.6, bends: [half(left(8))] }],
  ] as [string, Patch][])('Glass, %s: the landing is whole on the turn’s inside, and the rail across is mitred on the one that comes up', (_, patch) => {
    const { drawn, plan, stair } = laid('glass', patch)
    const [{ top, from, to, turn }] = plan.landings
    // The board has no slot: four corners, back from the panes only at its three outer edges.
    const [board] = drawn.stair.filter((part): part is Extract<Part, { kind: 'flat' }> => part.kind === 'flat' && part.of === 'wood' && part.top === top)
    expect(board.outline).toHaveLength(4)
    const edge = Math.min(from.f, to.f)
    expect(Math.min(...board.outline.map(({ x }) => x))).toBeCloseTo(edge)
    // No flight's pane reaches into it, and the one across stands in its board, or without a well in the last step's.
    const panes = drawn.stair.filter((part): part is Extract<Part, { kind: 'slab' }> => part.kind === 'slab' && part.of === 'glass')
    const middle = ((turn === 'right' ? 1 : -1) * (Math.abs(to.s - from.s) - stair.width)) / 2
    const inside = panes.filter((part) => outline(part).every(({ z }) => Math.abs(z - middle) < 0.2))
    const across = inside.filter((part) => Math.abs(Math.sin(part.at.yaw)) > 0.5)
    expect(across).toHaveLength(1)
    const stands = Math.abs(to.s - from.s) - 2 * stair.width < 0.02 ? top - plan.rise : top
    expect(across[0].at.y).toBeLessThan(stands)
    expect(across[0].at.y).toBeGreaterThan(stands - 0.035)
    for (const part of inside) if (part !== across[0]) expect(Math.max(...outline(part).map(({ x }) => x))).toBeLessThan(edge)
    // One upright piece of rail, where the next flight starts higher; none where the first one ends.
    expect(drawn.stair.filter((part) => part.kind === 'box' && part.of === 'wood' && Math.abs(part.at.z - middle) < 0.2 && Math.abs(part.at.x - edge) < 0.2 && Math.abs(part.at.y - top - 0.95) < 0.3)).toHaveLength(1)
  })

  it.each(STYLES.flatMap((style) => [0.6, 1].map((width) => [style, width] as const)))('%s, %f m wide: where two flights have no well between them, all that joins their railings stands back from the landing', (style, width) => {
    for (const patch of [{ kind: 'u', turn: 'left' }, { bends: [{ ...half(right(9)), close: true }] }] as Patch[]) {
      const { doc, stair, drawn, plan } = laid(style, { ...patch, width })
      const [{ from, to, top, turn }] = plan.landings
      const edge = Math.min(from.f, to.f)
      const middle = ((turn === 'right' ? 1 : -1) * width) / 2
      const near = (outline: readonly P2[]) => outline.every(({ x, z }) => Math.abs(z - middle) < 0.2 && Math.abs(x - edge) < 0.3)
      for (const { outline: points, top: high } of stairBlockers(doc, stair)) if (high > top + 0.3 && near(points)) expect(Math.max(...points.map(({ x }) => x))).toBeLessThanOrEqual(edge + 1e-9)
      for (const part of drawn.stair) if (part.kind !== 'flat' && part.kind !== 'nose' && near(outline(part))) expect(Math.max(...outline(part).map(({ x }) => x))).toBeLessThanOrEqual(edge + 1e-6)
    }
  })

  it('takes the corner between two panes 10 mm wide', () => {
    const { railing, starts } = laid('glass', { bends: [right(9)] })
    const corner = railing.joints.find((joint) => joint.owner === 'stair' && joint.ends.length === 2 && joint.on === 'landing')!
    const [a, b] = corner.ends.map(({ leg, end }) => {
      const view = endView(railing, { leg, end })
      const pane = plus(view.at, view.into, starts[leg][end].fill)
      return [0.006, -0.006].map((side) => plus(pane, rightOf(view.into), side))
    })
    const gap = Math.min(...a.flatMap((p) => b.map((q) => Math.hypot(p.x - q.x, p.z - q.z))))
    expect(gap).toBeCloseTo(0.01, 3)
  })

  it('stands on stairs that may stand there', () => {
    for (const [name, patch] of SHAPES) {
      const { doc, stair } = hall('classic', patch)
      expect(stairProblem(doc, stair), name).toBeNull()
    }
  })
})

describe('bars', () => {
  it('leave no gap of 0.10 m on a flight, whatever its going and wherever its posts stand', () => {
    for (const style of ['classic', 'steelWood'] as const)
      for (let going = 0.23; going <= 0.3001; going += 0.005)
        for (let steps = 1; steps <= 12; steps++)
          for (const inset of [0.02, 0.06, 0.11, 0.17]) {
            const { size, pitch } = sizesOf(style).bar!
            const [from, to] = [inset, steps * going - inset / 2]
            if (to <= from) continue
            const bars = stepBars({ going }, from, to, size, pitch)
            const edges = [from, ...bars.flatMap((x) => [x - size / 2, x + size / 2]), to]
            for (let i = 0; i < edges.length; i += 2) {
              expect(edges[i + 1] - edges[i], `${style} ${going.toFixed(3)} x ${steps}, ${inset}`).toBeLessThan(0.1)
              expect(edges[i + 1] - edges[i]).toBeGreaterThan(0)
            }
            // Each stands on one step: none across a step's front.
            for (const x of bars) expect(Math.floor((x - size / 2) / going + 1e-9)).toBe(Math.floor((x + size / 2) / going - 1e-9))
          }
  })

  it('are two to a step on a White classic stair of a usual going', () => {
    const { size, pitch } = sizesOf('classic').bar!
    expect(stepBars({ going: 0.28 }, 0.1, 0.1 + 0.28 * 5, size, pitch)).toHaveLength(10)
  })

  it('stand evenly on the level, no gap of 0.10 m', () => {
    for (const size of [0.014, 0.041])
      for (let clear = 0.02; clear < 6; clear += 0.037) {
        const bars = levelBars(0.3, 0.3 + clear, size)
        const edges = [0.3, ...bars.flatMap((x) => [x - size / 2, x + size / 2]), 0.3 + clear]
        const gaps = Array.from({ length: bars.length + 1 }, (_, i) => edges[2 * i + 1] - edges[2 * i])
        expect(Math.max(...gaps)).toBeLessThan(0.1)
        expect(Math.max(...gaps) - Math.min(...gaps)).toBeLessThan(1e-9)
        expect(Math.min(...gaps)).toBeGreaterThan(0)
      }
  })
})

describe('a styled railing on its own', () => {
  const placed = (nodes: Vec2[], style: StairStyle) => styledRailing({ id: 'r', levelId: 'ground', nodes, kind: 'bars', height: 1, finish: { kind: 'metal', color: '#8d9296' } } as Railing, style)
  const lines = (nodes: Vec2[], style: StairStyle): Lines => {
    const railing: Lines = { legs: [], joints: [] }
    addTracks(railing, [trackOfNodes(nodes)!], 0, 0, 1, [], sizesOf(style))
    return railing
  }
  const corner = (degrees: number): Vec2[] => [at(-2, 0), at(0, 0), at(2 * Math.cos((degrees * Math.PI) / 180), 2 * Math.sin((degrees * Math.PI) / 180))]

  it.each(STYLES)('%s: goes round corners of any angle, and is drawn 0.2 m long', (style) => {
    for (const nodes of [corner(150), corner(10), corner(90), [at(0, 0), at(0.2, 0)], [at(0, 0), at(2, 0), at(2, 2), at(0, 2), at(0, 0)]]) {
      const { height } = placed(nodes, style)
      const parts = railingLayout(style, { nodes, height }, [])
      expect(parts.length).toBeGreaterThan(0)
      for (const { geometry } of partMeshes(parts)) {
        geometry.computeBoundingBox()
        const { min, max } = geometry.boundingBox!
        expect([min.x, min.y, min.z, max.x, max.y, max.z].every((v) => Number.isFinite(v) && Math.abs(v) < 4)).toBe(true)
      }
    }
  })

  it.each(STYLES)('%s: nodes 1 to 5 mm apart are one point, at a corner, at an end and where a ring closes', (style) => {
    const joints = (nodes: P2[]) => {
      const railing: Lines = { legs: [], joints: [] }
      const track = trackOfNodes(nodes)!
      addTracks(railing, [track], 0, 0, 1, [], sizesOf(style))
      return [railing.joints.length, railing.legs.length, ...formsOf(railing, () => sizesOf(style)).forms.map(({ form }) => form)]
    }
    const corner = [at(0, 0), at(2, 0), at(2, 2)]
    const ring = [at(0, 0), at(2, 0), at(2, 2), at(0, 2), at(0, 0)]
    for (const e of [0.001, 0.0015, 0.003, 0.005])
      for (const by of [at(e, 0), at(0, e), at(-e, 0), at(e, -e)]) {
        const twice = (nodes: P2[], i: number) => [...nodes.slice(0, i + 1), at(nodes[i].x + by.x, nodes[i].z + by.z), ...nodes.slice(i + 1)]
        for (const i of [0, 1, 2]) expect(joints(twice(corner, i))).toEqual(joints(corner))
        for (const i of [1, 3]) expect(joints(twice(ring, i))).toEqual(joints(ring))
      }
  })

  it('has one joint at each corner and each end; a ring has no end', () => {
    expect(lines(corner(90), 'classic').joints.map(({ kind }) => kind).sort()).toEqual(['end', 'end', 'meet'])
    expect(lines([at(0, 0), at(2, 0), at(2, 2), at(0, 2), at(0, 0)], 'classic').joints.map(({ kind }) => kind)).toEqual(['meet', 'meet', 'meet', 'meet'])
  })

  it.each(STYLES)('follows a wide curve, where each of the many nodes turns ever so slightly: %s', (style) => {
    // 8 m long and 0.3 m deep, a node every 6 cm: 2 mrad at each.
    const radius = (4 ** 2 + 0.3 ** 2) / (2 * 0.3)
    const reach = Math.asin(4 / radius)
    const wide = Array.from({ length: 133 }, (_, i) => {
      const angle = reach * (i / 66 - 1)
      return at(radius * Math.sin(angle), 0.3 - radius * (1 - Math.cos(angle)))
    })
    for (const nodes of [wide, wide.toReversed()]) {
      const { points } = trackOfNodes(nodes)!
      for (const p of nodes) {
        const off = points.slice(1).map((b, i) => {
          const a = points[i]
          const [along, { x, z }] = [{ x: b.x - a.x, z: b.z - a.z }, { x: p.x - a.x, z: p.z - a.z }]
          const t = Math.min(1, Math.max(0, (x * along.x + z * along.z) / (along.x ** 2 + along.z ** 2)))
          return Math.hypot(x - t * along.x, z - t * along.z)
        })
        expect(Math.min(...off)).toBeLessThan(0.0015)
      }
      expect(points.length).toBeLessThan(30)
      const box = partsBox(railingLayout(style, { nodes, height: 1 }, []))
      expect(box.max.z).toBeGreaterThan(0.3)
    }
  })

  it('has a post every 1.2 m along a curve and at its ends, and at no other place', () => {
    const arc = Array.from({ length: 33 }, (_, i) => at(3 * Math.cos((i / 32) * Math.PI), 3 * Math.sin((i / 32) * Math.PI)))
    const parts = railingLayout('steelWood', { nodes: arc, height: 1 }, [])
    const posts = parts.filter((part) => part.kind === 'box' && part.of === 'frame' && part.size[1] > 0.9)
    expect(posts).toHaveLength(Math.ceil((3 * Math.PI) / 1.2) + 1)
  })
})

describe('the railing round a drawn opening', () => {
  it('covers the slab’s cut edge from the ceiling below to the floor, and closes a ring of any shape', () => {
    for (const style of STYLES) {
      const { doc } = hall(style, { at: at(-8, -8) })
      const shape = styledVoid({ id: 'v', levelId: 'l1', nodes: [at(2, 2), at(5, 2), at(5, 4), at(3, 5)], railing: true, railingFinish: { kind: 'metal', color: '#8d9296' } } as Void, style)
      doc.voids.v = shape
      const parts = voidLayout(style, voidSite(doc, shape))
      const boards = parts.filter((part): part is Extract<Part, { kind: 'slab' }> => part.kind === 'slab' && part.at.y < -0.1)
      expect(boards).toHaveLength(4)
      for (const { at: { y }, head } of boards) {
        expect(y).toBeCloseTo(-0.2)
        expect(y + head[0]).toBeCloseTo(AUTO_FLOOR_Y)
      }
    }
  })
})

describe('the cut edges of the glass', () => {
  const panes = (parts: readonly Part[]) => parts.filter((part): part is Extract<Part, { kind: 'slab' }> => part.kind === 'slab' && part.of === 'glass')
  const rims = (parts: readonly Part[]) => parts.filter((part): part is Extract<Part, { kind: 'rim' }> => part.kind === 'rim')

  it('are drawn on every pane, in one thin mesh for a stair and one for the railing round its hole, and are no unit of glass', () => {
    const { drawn } = laid('glass', { bends: [right(6), left(5)] })
    for (const parts of [drawn.stair, drawn.hole]) {
      expect(panes(parts).length).toBeGreaterThan(1)
      expect(rims(parts).map(({ at: place, length }) => [place, length])).toEqual(panes(parts).map(({ at: place, length }) => [place, length]))
      expect(rims(parts).every(({ ends }) => ends[0] && ends[1])).toBe(true)
      const meshes = partMeshes(parts).filter(({ of }) => of === 'edge')
      expect(meshes).toHaveLength(1)
      expect(meshes[0].thin).toBe(true)
      expect(meshes[0].pane).toBeUndefined()
    }
  })

  it('stand round an opening and on a railing of its own too; round a curve only at its two ends', () => {
    const { doc } = hall('glass', { at: at(-8, -8) })
    const shape = styledVoid({ id: 'v', levelId: 'l1', nodes: [at(2, 2), at(5, 2), at(5, 4), at(3, 5)], railing: true, railingFinish: { kind: 'metal', color: '#8d9296' } } as Void, 'glass')
    doc.voids.v = shape
    for (const parts of [voidLayout('glass', voidSite(doc, shape)), railingLayout('glass', { nodes: [at(0, 0), at(3, 0)], height: 1 }, [])]) {
      expect(rims(parts).length).toBeGreaterThan(1)
      expect(rims(parts)).toHaveLength(panes(parts).length)
    }
    const arc = Array.from({ length: 33 }, (_, i) => at(3 * Math.cos((i / 32) * Math.PI), 3 * Math.sin((i / 32) * Math.PI)))
    const round = rims(railingLayout('glass', { nodes: arc, height: 1 }, []))
    expect(round.flatMap(({ ends }) => ends).filter(Boolean)).toHaveLength(2)
    expect([round[0].ends[0], round[round.length - 1].ends[1]]).toEqual([true, true])
  })
})

describe('what a style costs', () => {
  const cost = (style: StairStyle) => {
    const { drawn } = laid(style, { height: 3.1, bends: [right(6), right(6)] })
    const meshes = [...partMeshes(drawn.stair), ...partMeshes(drawn.hole)]
    return { calls: meshes.length, triangles: meshes.reduce((sum, { geometry, at: places }) => sum + (geometry.getAttribute('position').count / 3) * (places?.length ?? 1), 0) }
  }
  it('White classic with two landings, both rails and the railing upstairs: at most 25 draw calls and 12,000 triangles', () => {
    const { calls, triangles } = cost('classic')
    expect(calls).toBeLessThanOrEqual(25)
    expect(triangles).toBeLessThanOrEqual(12_000)
  })
  // The other three as they are today, with a little room; every pane is a unit of its own in the traced glass, hence Glass's calls.
  it.each([
    ['steelWood', 15, 12_000],
    ['glass', 32, 10_000],
    ['plaster', 8, 4_000],
  ] as const)('%s: at most %i draw calls and %i triangles', (style, most, corners) => {
    const { calls, triangles } = cost(style)
    expect(calls).toBeLessThanOrEqual(most)
    expect(triangles).toBeLessThanOrEqual(corners)
  })
})
