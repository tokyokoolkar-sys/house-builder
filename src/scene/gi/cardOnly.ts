// v57 rule 56: storage that only the card writes and reads. three fills a new buffer with a copy of its array, and for the probes' rays and maps
// that was 170 MB of zeros in the one picture in which Bounced light begins. WebGPU hands out every buffer as zeros by itself.
import type { StorageBufferAttribute, WebGPURenderer } from 'three/webgpu'

/** What three's WebGPU backend has of its own, as far as it is used here; a stub or its WebGL 2 one has none of it. */
interface Backend {
  isWebGPUBackend?: boolean
  device?: GPUDevice | null
  get(attribute: StorageBufferAttribute): { buffer?: GPUBuffer }
}

/** The uses three gives a storage attribute's buffer (WebGPUBackend.createStorageAttribute; cardOnly.test.ts holds the two together). */
function uses(): number {
  // The browser's own table, which TypeScript does not know.
  const { STORAGE, VERTEX, COPY_SRC, COPY_DST } = (globalThis as unknown as { GPUBufferUsage: Record<'STORAGE' | 'VERTEX' | 'COPY_SRC' | 'COPY_DST', number> }).GPUBufferUsage
  return STORAGE | VERTEX | COPY_SRC | COPY_DST
}

/** The backend's device where three draws with WebGPU, else null. */
const deviceOf = (backend: Backend | undefined) => (backend?.isWebGPUBackend ? (backend.device ?? null) : null)

/** Resolves once the card has done all it was given so far; at once where there is no WebGPU. A canvas read before that waits for it, and the page with it. */
export async function cardDone(renderer: WebGPURenderer): Promise<void> {
  // A lost card has nothing left to do.
  await deviceOf(renderer.backend as unknown as Backend | undefined)?.queue.onSubmittedWorkDone().catch(() => undefined)
}

/**
 * Makes the buffer of each that has none yet, without a copy: three takes a buffer that is there already as its own, and frees it with
 * the attribute. Only for arrays that nobody writes: what is in them never reaches the card. Left to three where it cannot be done.
 */
export function makeOnCard(renderer: WebGPURenderer, attributes: readonly StorageBufferAttribute[]): void {
  const backend = renderer.backend as unknown as Backend | undefined
  const device = deviceOf(backend)
  if (!backend || !device) return
  for (const attribute of attributes) {
    const data = backend.get(attribute)
    data.buffer ??= device.createBuffer({ label: attribute.name, size: attribute.array.byteLength, usage: uses() })
  }
}
