// v55 (SPEC v55 rule 14): how a Plain stair is drawn where it turns, read off the meshes themselves.
import { createHash } from 'node:crypto'
import { BoxGeometry, ExtrudeGeometry, Mesh, Vector3 } from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { HANDRAIL_HEIGHT } from '../../core/constants'
import { DEFAULT_FINISH } from '../../core/finishes'
import { stairPlan } from '../../core/stairs'
import type { Stair } from '../../core/types'
import { mountScene, type Rig } from '../walls/testRig'
import { HANDRAIL_POST, HANDRAIL_SECTION, type OpenSides } from './handrails'
import { StairParts } from './StairParts'
import { LANDING_DEPTH, TREAD_THICKNESS } from './stairGeometry'

vi.mock('@react-three/drei', () => ({ Html: () => null, Edges: () => null }))

let rig: Rig | undefined
afterEach(async () => {
  await rig?.unmount()
  rig = undefined
})

const HEIGHT = 3.2
const DEEP = TREAD_THICKNESS + LANDING_DEPTH
const stairOf = (more: Partial<Stair>): Stair => ({ id: 's', levelId: 'l', at: { x: 0, z: 0 }, dir: 0, width: 0.9, finish: DEFAULT_FINISH.stair(), handrail: 'both', ...more })

async function draw(stair: Stair, open?: OpenSides): Promise<Mesh[]> {
  rig = await mountScene(<StairParts stair={stair} open={open} height={HEIGHT} base={0} look="solid" />)
  const meshes = rig.find((o): o is Mesh => o instanceof Mesh && (o.geometry instanceof BoxGeometry || o.geometry instanceof ExtrudeGeometry))
  for (const mesh of meshes) mesh.updateWorldMatrix(true, false)
  return meshes
}
const corners = (mesh: Mesh): Vector3[] => {
  const at = mesh.geometry.getAttribute('position')
  return Array.from({ length: at.count }, (_, i) => new Vector3().fromBufferAttribute(at, i).applyMatrix4(mesh.matrixWorld))
}
const near = (a: number, b: number) => Math.abs(a - b) < 1e-6
/** its size before it is turned, for a box */
const sizeOf = (mesh: Mesh) => (mesh.geometry instanceof BoxGeometry ? mesh.geometry.parameters : undefined)

interface Post {
  x: number
  z: number
  /** how wide it is along the world's x and z */
  wide: { x: number; z: number }
  bottom: number
  top: number
}
const postsOf = (meshes: Mesh[]): Post[] =>
  meshes.flatMap((mesh) => {
    const size = sizeOf(mesh)
    // Upright, as thick as a post one way and no wider than two and the gap between them the other, and high enough to be one.
    if (!size || size.height < 0.5 || !near(Math.min(size.width, size.depth), HANDRAIL_POST) || Math.max(size.width, size.depth) > 2 * HANDRAIL_POST + 0.02) return []
    const { x, y, z } = mesh.getWorldPosition(new Vector3())
    const at = corners(mesh)
    const wide = { x: Math.max(...at.map((p) => p.x)) - Math.min(...at.map((p) => p.x)), z: Math.max(...at.map((p) => p.z)) - Math.min(...at.map((p) => p.z)) }
    return [{ x, z, wide, bottom: y - size.height / 2, top: y + size.height / 2 }]
  })
/** a handrail's pieces: their two ends, and which way their upper face looks */
const railsOf = (meshes: Mesh[]) =>
  meshes.flatMap((mesh) => {
    const size = sizeOf(mesh)
    if (!size || !near(size.height, HANDRAIL_SECTION) || !near(size.depth, HANDRAIL_SECTION)) return []
    const end = (x: number) => new Vector3(x, 0, 0).applyMatrix4(mesh.matrixWorld)
    const across = new Vector3(0, 0, 1).transformDirection(mesh.matrixWorld)
    return [{ a: end(-size.width / 2), b: end(size.width / 2), across }]
  })
const stringersOf = (meshes: Mesh[]) => meshes.filter((mesh) => mesh.geometry instanceof ExtrudeGeometry).map(corners)

const CASES: Record<string, Partial<Stair>> = {
  'an L to the left': { bends: [{ steps: 6, turn: 'left' }] },
  'an L to the right': { bends: [{ steps: 6, turn: 'right' }] },
  'a U': { bends: [{ steps: 6, turn: 'left', half: true }] },
  'a close U': { bends: [{ steps: 6, turn: 'right', half: true, close: true }] },
  'three landings': { bends: [{ steps: 5, turn: 'left' }, { steps: 4, turn: 'left' }, { steps: 4, turn: 'right' }] },
  'round over itself': { bends: Array.from({ length: 4 }, () => ({ steps: 3, turn: 'left' as const })), width: 0.7 },
  'an L from before v55': { kind: 'l', turn: 'right', split: 5 },
  'a U from before v55': { kind: 'u', turn: 'left' },
  'a narrow L': { bends: [{ steps: 7, turn: 'left' }], width: 0.6 },
  'steep steps': { bends: [{ steps: 7, turn: 'right' }], going: 0.23 },
  'the other way round': { bends: [{ steps: 6, turn: 'left' }], dir: 3 },
}

describe.each(Object.entries(CASES))('a Plain stair where it turns: %s', (_, more) => {
  // Every case climbs along +x or -z from the origin; dir 3 turns the plan, so it is read back in the stair's own frame.
  const stair = stairOf(more)
  const plan = stairPlan(stair, HEIGHT)
  const own = ({ x, z }: { x: number; z: number }) => (stair.dir === 3 ? { f: -z, s: x } : { f: x, s: z })
  const slope = Math.max(...plan.flights.map((flight) => (flight.top - flight.bottom) / flight.risers / flight.going))
  /** the landing it is on, with this much round it */
  const landingAt = (p: { f: number; s: number }, round: number) =>
    plan.landings.find(({ from, to }) => Math.abs(p.f - (from.f + to.f) / 2) < Math.abs(to.f - from.f) / 2 + round && Math.abs(p.s - (from.s + to.s) / 2) < Math.abs(to.s - from.s) / 2 + round)

  it('has one post at a corner, on the landing, up to the higher of its two handrails', async () => {
    const posts = postsOf(await draw(stair))
    expect(posts.length).toBeGreaterThan(4)
    // Round over itself, a stair has another post right above the first.
    // Nor do two of them touch: where flights lie side by side one post holds both rails.
    const apart = (p: Post, q: Post) => Math.max(Math.abs(p.x - q.x) - (p.wide.x + q.wide.x) / 2, Math.abs(p.z - q.z) - (p.wide.z + q.wide.z) / 2)
    posts.forEach((p, i) => posts.slice(i + 1).forEach((q) => expect(p.top <= q.bottom || q.top <= p.bottom || apart(p, q) > 0.02).toBe(true)))
    for (const { bottom, top } of posts) expect(top - bottom).toBeLessThan(HANDRAIL_HEIGHT + 0.25)
    for (const post of posts) {
      const landing = landingAt(own(post), 0.03)
      if (!landing || post.bottom > landing.top + 0.5 || post.top < landing.top) continue
      expect(landingAt(own(post), 1e-6 - Math.min(post.wide.x, post.wide.z) / 2)).toBe(landing)
      expect(post.bottom).toBeCloseTo(landing.top, 6)
      expect(post.top).toBeGreaterThan(landing.top + HANDRAIL_HEIGHT - 1e-6)
    }
  })

  it('has handrails as steep as its flights, level on the landings, and upright', async () => {
    const meshes = await draw(stair)
    const posts = postsOf(meshes)
    for (const { a, b, across } of railsOf(meshes)) {
      const run = Math.hypot(b.x - a.x, b.z - a.z)
      // Where its height steps up it is inside a post, and not drawn.
      expect(run).toBeGreaterThan(1e-6)
      for (const end of [a, b]) expect(posts.some((p) => Math.abs(p.x - end.x) < p.wide.x / 2 && Math.abs(p.z - end.z) < p.wide.z / 2 && p.bottom < end.y && p.top > end.y)).toBe(true)
      expect(Math.abs(b.y - a.y) / run).toBeLessThan(slope + 1e-6)
      expect(across.y).toBeCloseTo(0, 6)
      const [from, to] = [landingAt(own(a), 1e-6), landingAt(own(b), 1e-6)]
      if (from && from === to) expect(b.y).toBeCloseTo(a.y, 6)
    }
  })

  it('has nothing of its handrails stick out over a post, nor a post over them', async () => {
    const meshes = await draw(stair)
    const rails = meshes.filter((mesh) => {
      const size = sizeOf(mesh)
      return size && near(size.height, HANDRAIL_SECTION) && near(size.depth, HANDRAIL_SECTION)
    })
    for (const post of postsOf(meshes)) {
      // The cut ends: the corners of every piece that lie inside the post on plan, of the rails that meet at this height.
      const ends = rails.flatMap(corners).filter((p) => Math.abs(p.x - post.x) < post.wide.x / 2 && Math.abs(p.z - post.z) < post.wide.z / 2 && p.y > post.bottom && p.y < post.top + 0.1)
      expect(ends.length).toBeGreaterThanOrEqual(8)
      const highest = Math.max(...ends.map(({ y }) => y))
      expect(highest).toBeLessThan(post.top)
      // No higher than the rail that climbs from it has got at the post's side.
      expect(post.top - highest).toBeLessThan((slope * HANDRAIL_POST) / 2 + 0.002)
    }
    for (const mesh of rails) {
      const at = corners(mesh)
      const [first, last] = [mesh.localToWorld(new Vector3(-sizeOf(mesh)!.width / 2, 0, 0)), mesh.localToWorld(new Vector3(sizeOf(mesh)!.width / 2, 0, 0))]
      const run = Math.hypot(last.x - first.x, last.z - first.z)
      const along = at.map((p) => ((p.x - first.x) * (last.x - first.x) + (p.z - first.z) * (last.z - first.z)) / run)
      for (const t of along) expect(Math.min(Math.abs(t), Math.abs(t - run))).toBeLessThan(1e-6)
    }
  })

  it('has its side rails end against the landings: none lower than one, none only standing on it', async () => {
    const stringers = stringersOf(await draw(stair))
    expect(stringers).toHaveLength(plan.flights.length * 2)
    plan.flights.forEach((flight, i) => {
      const length = (flight.risers - 1) * flight.going
      for (const points of stringers.slice(i * 2, i * 2 + 2)) {
        const lowest = (along: number) => {
          const there = points.filter((p) => {
            const { f, s } = own(p)
            return near((f - flight.at.f) * flight.along.f + (s - flight.at.s) * flight.along.s, along)
          })
          return Math.min(...there.map(({ y }) => y))
        }
        const rise = (flight.top - flight.bottom) / flight.risers
        if (i < plan.landings.length) expect(lowest(length)).toBeCloseTo(plan.landings[i].top - DEEP, 6)
        if (i > 0) expect(lowest(0)).toBeCloseTo(flight.bottom + rise - DEEP, 6)
      }
    })
  })
})

// Its left side is open but for a few centimetres beside the landing's outer corner, where a wall ends: one rail before it, one after.
it.each([0.01, 0.04, 0.08])('has one post at a corner a wall leaves %s m of closed', async (gap) => {
  const stair = stairOf({ bends: [{ steps: 6, turn: 'left' }], width: 1, handrail: 'auto' })
  const all = stairPlan(stair, HEIGHT).flights.map((flight) => ({ left: [], right: [[0, (flight.risers - 1) * flight.going]] as [number, number][] }))
  const posts = postsOf(await draw(stair, { flights: all, landings: [[[[0, 1]], [[gap, 1]]]] }))
  const landing = stairPlan(stair, HEIGHT).landings[0]
  const corner = { x: Math.max(landing.from.f, landing.to.f), z: Math.max(landing.from.s, landing.to.s) }
  expect(posts.filter((p) => Math.hypot(p.x - corner.x, p.z - corner.z) < 0.2)).toHaveLength(1)
})

it('has no post without a rail, for a landing open for less than one', async () => {
  const stair = stairOf({ bends: [{ steps: 6, turn: 'left' }], width: 1, handrail: 'auto' })
  const shut = stairPlan(stair, HEIGHT).flights.map((flight, i) => ({ left: i === 0 ? ([[0, (flight.risers - 1) * flight.going]] as [number, number][]) : [], right: [] }))
  const count = async (open: OpenSides) => {
    const posts = postsOf(await draw(stair, open)).length
    await rig?.unmount()
    rig = undefined
    return posts
  }
  expect(await count({ flights: shut, landings: [[[], [[0, 0.02]]]] })).toBe(await count({ flights: shut, landings: [[[], []]] }))
})

it('draws nothing between two landings a single step apart', async () => {
  const stair = stairOf({ bends: [{ steps: 5, turn: 'left' }, { steps: 1, turn: 'left' }] })
  const plan = stairPlan(stair, HEIGHT)
  expect(plan.flights[1].risers).toBe(1)
  const meshes = await draw(stair)
  expect(stringersOf(meshes)).toHaveLength(4)
  expect(meshes.flatMap(corners).every(({ x, y, z }) => Number.isFinite(x + y + z))).toBe(true)
})

describe('a Plain stair without a landing', () => {
  const digest = (meshes: Mesh[]) => createHash('sha256').update(JSON.stringify(meshes.map((mesh) => corners(mesh).map((p) => p.toArray().map((n) => Math.round(n * 1e6) + 0))))).digest('hex').slice(0, 16)

  it.each([
    ['straight', { handrail: 'both' }, 'deec43f442a957a0'],
    ['narrow, on its right', { width: 0.6, handrail: 'right', dir: 2, going: 0.25 }, '053080f4337ea098'],
    ['a spiral', { kind: 'spiral', handrail: 'both' }, '1860ac1789886ce1'],
  ] as [string, Partial<Stair>, string][])('is drawn as before v55: %s', async (_, more, before) => {
    expect(digest(await draw(stairOf(more)))).toBe(before)
  })
})
