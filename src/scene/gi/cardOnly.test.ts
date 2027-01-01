import { StorageBufferAttribute, WebGPURenderer } from 'three/webgpu'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { makeOnCard } from './cardOnly'

interface Made { label?: string; size: number; usage: number; mappedAtCreation?: boolean }
interface Inside { device: unknown; createStorageAttribute(attribute: StorageBufferAttribute): void; destroyAttribute(attribute: StorageBufferAttribute): void }

/** three's own renderer and backend, on a card that only writes down what is asked of it. */
function onCard() {
  const made: Made[] = []
  const destroyed: number[] = []
  const renderer = new WebGPURenderer({ canvas: { addEventListener() {}, style: {} } as never })
  const backend = renderer.backend as unknown as Inside
  backend.device = {
    createBuffer: (asked: Made) => {
      // three hands over one object for all and empties it again.
      const { size } = asked
      const at = made.push({ ...asked }) - 1
      return { size, getMappedRange: () => new ArrayBuffer(size), unmap() {}, destroy: () => void destroyed.push(at) }
    },
  }
  return { renderer, backend, made, destroyed }
}

beforeEach(() => vi.stubGlobal('GPUBufferUsage', { MAP_READ: 1, MAP_WRITE: 2, COPY_SRC: 4, COPY_DST: 8, INDEX: 16, VERTEX: 32, UNIFORM: 64, STORAGE: 128, INDIRECT: 256 }))
afterEach(() => vi.unstubAllGlobals())
const attribute = () => new StorageBufferAttribute(new Float32Array(64), 4)

it('the buffer is the one three would make, but for the copy, and three takes it and frees it as its own', () => {
  const { renderer, backend, made, destroyed } = onCard()
  backend.createStorageAttribute(attribute())
  const one = attribute()
  makeOnCard(renderer, [one])
  const [theirs, ours] = made
  expect(theirs.mappedAtCreation).toBe(true)
  expect(ours.mappedAtCreation ?? false).toBe(false)
  expect([ours.size, ours.usage, ours.label]).toEqual([theirs.size, theirs.usage, theirs.label])
  // It is used for the first time: nothing more is made.
  backend.createStorageAttribute(one)
  expect(made).toHaveLength(2)
  backend.destroyAttribute(one)
  expect(destroyed).toEqual([1])
})

it('one that is there already stays', () => {
  const { renderer, made } = onCard()
  const one = attribute()
  makeOnCard(renderer, [one])
  makeOnCard(renderer, [one])
  expect(made).toHaveLength(1)
})

it('is left to three where there is no card: before the renderer has one, on its WebGL 2 backend and on a stub', () => {
  const { renderer, backend, made } = onCard()
  backend.device = null
  makeOnCard(renderer, [attribute()])
  const get = vi.fn()
  makeOnCard({ backend: { isWebGLBackend: true, get } } as never, [attribute()])
  makeOnCard({} as never, [attribute()])
  expect(made).toHaveLength(0)
  expect(get).not.toHaveBeenCalled()
})
