// v36 (SPEC v36 rule 7): a pattern face's cut copies through what can go wrong: manifold failing to load, a large
// kept layout, and renders React throws away.
import { act, startTransition, Suspense, useState } from 'react'
import { Matrix4, Mesh, type BufferGeometry } from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { FacadePattern } from '../../../core/types'
import { mountScene, type Rig } from '../../walls/testRig'
import { cutPlan } from './cutCopies'
import { PatternFace } from './PatternFace'
import { drawnCopies } from './patternDraw'
import { part, pattern } from './patternTestKit'
import { placeCopies } from './placeCopies'

/** manifold's loader: the real one until a test makes it fail. */
const loader = vi.hoisted(() => ({ fail: false, calls: 0 }))
vi.mock('../../../core/csg', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../core/csg')>()
  return {
    ...actual,
    loadManifold: () => {
      loader.calls++
      return loader.fail ? Promise.reject(new Error('offline')) : actual.loadManifold()
    },
  }
})
/** Every geometry the cut path merged, and whether it has been disposed, to account for each one. */
const merged = vi.hoisted(() => [] as { geometry: BufferGeometry; disposed: boolean }[])
vi.mock('./cutCopies', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./cutCopies')>()
  return {
    ...actual,
    mergePieces: (...args: Parameters<typeof actual.mergePieces>) => {
      const geometry = actual.mergePieces(...args)
      if (geometry) {
        const entry = { geometry, disposed: false }
        geometry.addEventListener('dispose', () => void (entry.disposed = true))
        merged.push(entry)
      }
      return geometry
    },
  }
})

const face = { length: 2, height: 1.5, openings: [{ x0: 0.8, y0: 0.5, x1: 1.2, y1: 1 }] }
const host: { setPattern: (p: FacadePattern) => void } = { setPattern: () => {} }
function Host({ initial }: { initial: FacadePattern }) {
  const [p, setPattern] = useState(initial)
  Object.assign(host, { setPattern })
  return <PatternFace pattern={p} length={face.length} height={face.height} openings={face.openings} frame={new Matrix4()} look="new" keyPrefix="t" gap={0.05} />
}
const cutMeshes = (rig: Rig) => rig.find((o): o is Mesh => o instanceof Mesh && o.name.startsWith('t:cut'))
async function until(ready: () => boolean) {
  for (let i = 0; i < 500 && !ready(); i++) await act(() => new Promise((resolve) => setTimeout(resolve, 20)))
}
const wait = (ms: number) => act(() => new Promise((resolve) => setTimeout(resolve, ms)))
const disposedOf = (geometry: BufferGeometry) => {
  let disposed = false
  geometry.addEventListener('dispose', () => void (disposed = true))
  return () => disposed
}

afterEach(() => {
  loader.fail = false
  vi.restoreAllMocks()
})

describe('PatternFace when manifold fails to load', () => {
  it('warns once, draws no cut copies rather than the old layout’s, and does not try again in a loop', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const p = pattern({ cell: { w: 0.3, h: 0.3, d: 0.1, parts: [part({ sx: 0.21 })] }, atOpenings: 'cut' })
    const rig = await mountScene(<Host initial={p} />)
    await until(() => cutMeshes(rig).length > 0)
    const old = cutMeshes(rig)[0].geometry
    const oldGone = disposedOf(old)
    loader.fail = true
    const calls = loader.calls
    await act(async () => host.setPattern({ ...p, offsetX: 0.013 }))
    await until(() => cutMeshes(rig).length === 0)
    expect(cutMeshes(rig)).toHaveLength(0)
    expect(oldGone()).toBe(true)
    await wait(300)
    expect(loader.calls).toBe(calls + 1)
    const said = () => warn.mock.calls.filter((c) => String(c[0]).startsWith('Pattern facades')).length
    expect(said()).toBe(1)
    // Another edit tries once more, and says nothing new.
    await act(async () => host.setPattern({ ...p, offsetX: 0.027 }))
    await wait(300)
    expect(loader.calls).toBe(calls + 2)
    expect(said()).toBe(1)
    expect(cutMeshes(rig)).toHaveLength(0)
    await rig.unmount()
  })
})

describe('PatternFace’s kept layouts', () => {
  // A 0.06 m cell of eight parts on the 2 × 1.5 face: 94 copies cut, so 752 pieces.
  const large = (offsetX: number) =>
    pattern({ cell: { w: 0.06, h: 0.06, d: 0.05, parts: Array.from({ length: 8 }, (_, i) => part({ x: (i % 3) * 0.02 - 0.02, y: Math.floor(i / 3) * 0.02 - 0.01, sx: 0.015, sy: 0.015, sz: 0.02 })) }, atOpenings: 'cut', offsetX })

  it('a kept layout of more than 500 pieces is merged in slices, the old draws kept meanwhile', async () => {
    let now = 0
    expect(cutPlan(drawnCopies(large(0), face, placeCopies(large(0), face))).cut.length * 8).toBeGreaterThan(500)
    const rig = await mountScene(<Host initial={large(0)} />)
    await until(() => cutMeshes(rig).length > 0)
    const first = cutMeshes(rig).map((m) => m.geometry.getAttribute('position').count)
    await act(async () => host.setPattern(large(0.011)))
    await until(() => cutMeshes(rig)[0]?.geometry.getAttribute('position').count !== first[0])
    const second = cutMeshes(rig)[0].geometry
    // Back to the first layout: every piece is kept, but too many to merge in the render. Slices always yield here.
    vi.spyOn(performance, 'now').mockImplementation(() => (now += 100))
    await act(async () => host.setPattern(large(0)))
    expect(cutMeshes(rig)[0].geometry).toBe(second)
    await until(() => cutMeshes(rig)[0].geometry !== second)
    expect(cutMeshes(rig).map((m) => m.geometry.getAttribute('position').count)).toEqual(first)
    await rig.unmount()
  }, 60_000)

  it('disposes what a render React threw away merged (an update suspended in a transition)', async () => {
    const p = pattern({ cell: { w: 0.3, h: 0.3, d: 0.1, parts: [part({ sx: 0.23 })] }, atOpenings: 'cut' })
    const q = { ...p, offsetX: 0.021 }
    // Every piece of p and q is kept.
    const keep = await mountScene(<Host initial={q} />)
    await until(() => cutMeshes(keep).length > 0)
    await keep.unmount()
    const rig = await mountScene(
      <Suspense fallback={null}>
        <Host initial={p} />
        <Gate />
      </Suspense>,
    )
    await until(() => cutMeshes(rig).length > 0)
    merged.length = 0
    // One transition: the face moves to q (merged while rendering), and its sibling suspends, so React throws that
    // render away, keeps p on screen, and renders again once the sibling is ready.
    let open = () => {}
    const ready = new Promise<void>((resolve) => (open = resolve))
    await act(async () => startTransition(() => {
      host.setPattern(q)
      gate.set(ready)
    }))
    expect(merged.length).toBeGreaterThan(0)
    await act(async () => {
      gate.done = true
      open()
      await ready
    })
    await until(() => merged.length > 1 && cutMeshes(rig).length > 0 && merged.some(({ geometry }) => geometry === cutMeshes(rig)[0].geometry))
    const drawn = new Set(cutMeshes(rig).map((m) => m.geometry))
    expect(merged.length).toBeGreaterThan(drawn.size)
    // Each one merged is drawn, or was disposed.
    expect(merged.filter(({ geometry, disposed }) => !drawn.has(geometry) && !disposed)).toEqual([])
    await rig.unmount()
  })
})

/** A sibling that suspends on the promise it is given until `done`. */
const gate: { set: (ready: Promise<void>) => void; done: boolean } = { set: () => {}, done: false }
function Gate() {
  const [ready, setReady] = useState<Promise<void> | null>(null)
  Object.assign(gate, { set: setReady })
  if (ready && !gate.done) throw ready
  return null
}
