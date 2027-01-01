// v57 rule 56: the colours the rays see are read a few at a time while the rays' tree is built, and come out as they would without.
import { BoxGeometry, DataTexture, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, Scene, SRGBColorSpace, Texture } from 'three'
import { afterEach, expect, it, vi } from 'vitest'
import { readMeansAhead } from './albedo'
import { DDGISystem } from './ddgiSystem'

const { ahead } = vi.hoisted(() => ({ ahead: { on: true } }))
vi.mock('./albedo', async (real) => {
  const module = await real<typeof import('./albedo')>()
  return { ...module, readMeansAhead: (...of: Parameters<typeof module.readMeansAhead>) => (ahead.on ? module.readMeansAhead(...of) : Promise.resolve()) }
})
afterEach(() => void (ahead.on = true))

interface Inside {
  checkScene(now: number): void
  writeSurfaces(bvh: unknown): void
  building: boolean
  surfaces: { array: Float32Array }
}

/** A house of finishes with patterns, one with vertex colours and one whose picture comes late; `reads` holds which patterns were read. */
function patterned() {
  const reads: number[] = []
  const root = new Group()
  for (let i = 0; i < 12; i++) {
    const data = Uint8Array.from({ length: 64 * 4 }, (_, at) => (at * 7 + i * 31) % 256)
    const map = new DataTexture(data, 8, 8)
    map.colorSpace = SRGBColorSpace
    Object.defineProperty(map.image, 'data', { get: () => (reads.push(i), data) })
    const geometry = new BoxGeometry()
    const vertexColors = i === 3
    if (vertexColors) geometry.setAttribute('color', new Float32BufferAttribute(Array.from({ length: geometry.attributes.position.count * 3 }, (_, at) => (at % 11) / 11), 3))
    const mesh = new Mesh(geometry, new MeshStandardMaterial({ map, vertexColors, color: 0x88aacc + i }))
    mesh.position.x = 2 * i
    mesh.castShadow = true
    root.add(mesh)
  }
  return { root, reads }
}

/** What the rays see of it after the first build, and which patterns the last step still had to read. */
async function built(read: boolean, renderer = {}, inspect: (system: DDGISystem) => void = () => {}) {
  ahead.on = read
  const { root, reads } = patterned()
  const scene = new Scene()
  scene.add(root)
  const system = new DDGISystem({ library: { materialNodes: new Map() }, compute() {}, ...renderer } as never, scene, { content: () => root })
  const inside = system as unknown as Inside
  const write = inside.writeSurfaces.bind(system)
  const left: number[] = []
  inside.writeSurfaces = (bvh) => {
    const before = reads.length
    write(bvh)
    left.push(...reads.slice(before))
  }
  system.setEnabled(true)
  inside.checkScene(1000)
  inside.checkScene(1300)
  await vi.waitFor(() => expect(inside.building).toBe(false))
  const seen = [...inside.surfaces.array]
  inspect(system)
  system.dispose()
  return { seen, left: new Set(left).size }
}

it('the rays see the same colours to the last digit, and the last step has none left to read', async () => {
  const [before, now] = [await built(false), await built(true)]
  expect(before.left).toBe(12)
  expect(now.left).toBe(0)
  expect(now.seen.some((value) => value > 0 && value < 1)).toBe(true)
  expect(now.seen).toEqual(before.seen)
})

it('waits for the card before it reads, and the house does not wait for either', async () => {
  const done = vi.fn(() => new Promise<void>(() => {}))
  const busy = await built(true, { backend: { isWebGPUBackend: true, device: { queue: { onSubmittedWorkDone: done } }, get: () => ({ buffer: {} }) } })
  expect(done).toHaveBeenCalledTimes(1)
  expect(busy.left).toBe(12)
})

it('the large buffers of the light are made without a copy, and the rays again when their number changes', async () => {
  vi.stubGlobal('GPUBufferUsage', { STORAGE: 128, VERTEX: 32, COPY_SRC: 4, COPY_DST: 8 })
  const made: number[] = []
  const known = new Map<object, { buffer?: object }>()
  const device = { queue: { onSubmittedWorkDone: () => Promise.resolve() }, createBuffer: ({ size }: { size: number }) => ({ at: made.push(size) }) }
  const get = (of: object) => known.get(of) ?? known.set(of, {}).get(of)!
  try {
    await built(true, { backend: { isWebGPUBackend: true, device, get } }, (system) => {
      const inside = system as unknown as { buildKernels(sky: Texture): void; rays: { array: Float32Array }; maps: Record<'irradiance' | 'distance', { array: Float32Array }> }
      const sky = new Texture()
      const sizes = () => [inside.rays, inside.maps.irradiance, inside.maps.distance].map(({ array }) => array.byteLength)
      inside.buildKernels(sky)
      expect(made).toEqual(sizes())
      system.setRaysPerProbe(32)
      inside.buildKernels(sky)
      expect(made.slice(3)).toEqual([sizes()[0]])
    })
    expect(made).toHaveLength(4)
  } finally {
    vi.unstubAllGlobals()
  }
})

it('reads for a few milliseconds in each picture, and stops when nobody asks any more', async () => {
  let now = 0
  vi.spyOn(performance, 'now').mockImplementation(() => now)
  try {
    const { root, reads } = patterned()
    const meshes = root.children as Mesh[]
    // A picture's data is asked for twice, so each takes two of them and two fit.
    for (const mesh of meshes) {
      const { image } = (mesh.material as MeshStandardMaterial).map as DataTexture
      const { data } = image
      Object.defineProperty(image, 'data', { get: () => (now++, data) })
    }
    reads.length = 0
    const perPicture: number[] = []
    let from = 0
    const next = async () => {
      if (now > 0) perPicture.push((now - from) / 2)
      from = now
    }
    await readMeansAhead(meshes, next, () => perPicture.length < 4)
    expect(perPicture).toEqual([2, 2, 2, 2])
    const before = now
    // Known ones are not read again, and with nothing to read no picture is waited for.
    await readMeansAhead(meshes.slice(0, 8), () => Promise.reject(new Error('nothing to wait for')), () => true)
    expect(now).toBe(before)
  } finally {
    vi.restoreAllMocks()
  }
})

it('a picture that is not there yet is asked again, and not remembered', async () => {
  const late = new DataTexture(null, 0, 0)
  ;(late as { image: unknown }).image = undefined
  const mesh = new Mesh(new BoxGeometry(), new MeshStandardMaterial({ map: late }))
  const next = vi.fn(async () => undefined)
  await readMeansAhead([mesh], next, () => true)
  await readMeansAhead([mesh], next, () => true)
  expect(next).toHaveBeenCalledTimes(2)
})
