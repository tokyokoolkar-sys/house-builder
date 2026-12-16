// v36 (SPEC v36 rule 7): a pattern face's cut copies through what can go wrong: manifold failing to load, a large
// kept layout, and renders React throws away.
import { act, useState } from 'react'
import { Matrix4, Mesh, type BufferGeometry } from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { FacadePattern } from '../../../core/types'
import { mountScene, type Rig } from '../../walls/testRig'
import { PatternFace } from './PatternFace'
import { part, pattern } from './patternTestKit'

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

