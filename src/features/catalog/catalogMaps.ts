// v40 (SPEC v40 rules 4-6): which catalog textures the house draws, and their maps.
//
// The house's ids are read from the document on every change: the first CATALOG_CAP in id order are drawn, and an id
// that has left the house has its maps let go (its GPU textures freed; a pick of it again fetches again, from the
// browser's cache for 4 hours). An id's three maps are fetched once a page, from URLs built from the list, decoded and
// re-centred in a worker, and become three Textures that every material of that id shares: on WebGPU each Texture is
// one GPU texture, so the id is one copy whatever its scales and turns (those are in the material's nodes,
// catalogNodes.ts); on WebGL each material takes Textures on the same source (one upload). Arrived maps go on the GPU
// one a frame before any material has them (a material's three uploads in one frame measured 50-100 ms with Bounced
// light On); materials then wait for their maps with a callback, and the callbacks are called one a frame. A download that fails warns once for that id and is not
// asked again this page; the id draws its kind.
import { CanvasTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RepeatWrapping, SRGBColorSpace, Texture } from 'three'
import { useHouse } from '../../core/store'
import type { HouseDoc } from '../../core/types'
import { drawnTextureIds, textureIds } from './catalogRules'
import { catalogEntry, loadCatalog, mapUrls, onCatalogLoaded } from './catalogList'
import type { MapsReply, MapsRequest } from './catalogWorker'

export interface CatalogMaps {
  colour: Texture
  normal: Texture
  rough: Texture
}

type Load =
  /** `answered` once the worker's maps are in hand (going up to the GPU) */
  | { status: 'loading'; waiting: Set<() => void>; released: boolean; answered?: true }
  | { status: 'ready'; maps: CatalogMaps; bitmaps: ImageBitmap[] }
  | { status: 'failed' }

const loads = new Map<string, Load>()
const changeListeners = new Set<() => void>()
const releaseListeners = new Set<(id: string) => void>()
/** the callbacks of materials whose maps have arrived, called one a frame */
const queue: (() => void)[] = []
let pacing = false
let worker: Worker | null = null
let watching = false
let houseIds: readonly string[] = []
let drawn: ReadonlySet<string> = new Set()
let waiterFailed = false
/** puts a texture on the GPU ahead of its first draw (CatalogHost: the renderer's initTexture) */
let upload: ((texture: Texture) => void) | null = null

/** The renderer's upload, while there is one. */
export function setCatalogUpload(given: ((texture: Texture) => void) | null): void {
  upload = given
}

/** Sets a texture's sampler settings: the stand-ins' and the maps' are the same, so a swap makes no new shader. */
function sampled(texture: Texture, colorSpace: string): Texture {
  texture.colorSpace = colorSpace
  texture.wrapS = texture.wrapT = RepeatWrapping
  texture.magFilter = LinearFilter
  texture.minFilter = LinearMipmapLinearFilter
  texture.anisotropy = 8
  texture.flipY = false
  texture.needsUpdate = true
  return texture
}

function pixel(css: string): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 1
  const context = canvas.getContext('2d')!
  context.fillStyle = css
  context.fillRect(0, 0, 1, 1)
  return canvas
}

let standIns: CatalogMaps | null = null
/** One-pixel maps a textured material holds until its own arrive: white, flat, rough (as DECISIONS "v40 trial"). */
export function catalogStandIns(): CatalogMaps {
  if (!standIns) {
    standIns = {
      colour: sampled(new CanvasTexture(pixel('#ffffff')), SRGBColorSpace),
      normal: sampled(new CanvasTexture(pixel('rgb(128,128,255)')), NoColorSpace),
      rough: sampled(new CanvasTexture(pixel('#ffffff')), NoColorSpace),
    }
    // Bounced light reads the material's colour (the mean, until the maps arrive) times this.
    standIns.colour.userData.meanLinear = [1, 1, 1]
  }
  return standIns
}

function workerFor(): Worker {
  if (!worker) {
    const made = new Worker(new URL('./catalogWorker.ts', import.meta.url), { type: 'module' })
    made.onmessage = (event: MessageEvent<MapsReply>) => arrived(event.data)
    // The worker could not start or died (its own errors come back as replies): every id it held fails, as a failed
    // download does, and the next id asked for gets a new worker.
    made.onerror = made.onmessageerror = (event: Event) => {
      event.preventDefault()
      // Only for the worker in use: one already let go has failed its ids.
      if (worker !== made) return
      made.terminate()
      if (worker === made) worker = null
      for (const [id, load] of [...loads]) if (load.status === 'loading' && !load.answered) arrived({ id, error: 'the decoder stopped' })
    }
    worker = made
  }
  return worker
}

function pace(): void {
  if (pacing) return
  pacing = true
  requestAnimationFrame(function step() {
    const next = queue.shift()
    if (next) {
      try {
        next()
      } catch (error) {
        if (!waiterFailed) {
          waiterFailed = true
          console.error('Poly Haven textures: a material failed to take its maps', error)
        }
      }
    }
    if (queue.length) requestAnimationFrame(step)
    else pacing = false
  })
}

function arrived(reply: MapsReply): void {
  const load = loads.get(reply.id)
  if ('error' in reply) {
    if (load?.status === 'loading' && !load.released) {
      loads.set(reply.id, { status: 'failed' })
      console.warn(`Poly Haven textures: ${reply.id} draws its finish instead (${reply.error})`)
      notifyChange()
    } else loads.delete(reply.id)
    return
  }
  if (load?.status !== 'loading' || load.released) {
    for (const bitmap of reply.maps) bitmap.close()
    if (load?.status === 'loading') loads.delete(reply.id)
    return
  }
  load.answered = true
  const [colour, normal, rough] = reply.maps
  const entry = catalogEntry(reply.id)
  const maps: CatalogMaps = {
    colour: sampled(new Texture(colour), SRGBColorSpace),
    normal: sampled(new Texture(normal), NoColorSpace),
    rough: sampled(new Texture(rough), NoColorSpace),
  }
  // The exact mean for bounced light (albedo.ts), from the list: a 1k photo's small downscale is not.
  if (entry) maps.colour.userData.meanLinear = [...entry.mean]
  const bitmaps = [...reply.maps]
  const current = () => loads.get(reply.id) === load
  // Still 'loading' while the maps go up, one a frame; ready, and the waiting materials called, after. Let go meanwhile
  // (and not asked for again), they are freed instead. A map goes up even while let go: asked for again before the
  // last step, every map must be on the GPU before a material takes it.
  const uploads = [maps.colour, maps.normal, maps.rough].map((texture) => () => {
    if (current()) upload?.(texture)
  })
  queue.push(...uploads, () => {
    if (!current() || load.released) {
      for (const texture of Object.values(maps)) texture.dispose()
      for (const bitmap of bitmaps) bitmap.close()
      if (current()) loads.delete(reply.id)
      return
    }
    loads.set(reply.id, { status: 'ready', maps, bitmaps })
    queue.push(...load.waiting)
  })
  pace()
}

/**
 * The id's maps once they are here, else null. The first call for an id the list holds starts its fetch; `onReady` is
 * called once when they arrive (one material a frame), not when they are here already, nor when they fail.
 */
export function catalogMaps(id: string, onReady: () => void): CatalogMaps | null {
  let load = loads.get(id)
  if (!load) {
    const entry = catalogEntry(id)
    if (!entry) return null
    load = { status: 'loading', waiting: new Set(), released: false }
    loads.set(id, load)
    const request: MapsRequest = { id, urls: mapUrls(entry) }
    workerFor().postMessage(request)
  }
  if (load.status === 'loading') {
    load.released = false
    load.waiting.add(onReady)
  }
  return load.status === 'ready' ? load.maps : null
}

/** Whether the id's maps are here (on the GPU, ready for a material). */
export const catalogReady = (id: string): boolean => loads.get(id)?.status === 'ready'

/** Whether the id's download failed this page (it then draws its kind). */
export const catalogFailed = (id: string): boolean => loads.get(id)?.status === 'failed'

/** Whether the house draws this id: it is among the first CATALOG_CAP of the house's ids (rule 4). */
export const catalogDrawn = (id: string): boolean => drawn.has(id)

/** The house's texture ids, in id order, as last read. */
export const catalogHouseIds = (): readonly string[] => houseIds

function release(id: string): void {
  const load = loads.get(id)
  if (!load || load.status === 'failed') return
  if (load.status === 'loading') {
    // The worker's answer is closed when it comes.
    load.released = true
    load.waiting.clear()
    return
  }
  loads.delete(id)
  for (const listener of releaseListeners) listener(id)
  for (const texture of Object.values(load.maps)) texture.dispose()
  for (const bitmap of load.bitmaps) bitmap.close()
}

function notifyChange(): void {
  for (const listener of changeListeners) listener()
}

const sameIds = (a: ReadonlySet<string>, b: ReadonlySet<string>) => a.size === b.size && [...a].every((id) => b.has(id))

function readHouse(doc: HouseDoc): void {
  houseIds = textureIds(doc)
  const next = drawnTextureIds(houseIds)
  if (houseIds.length) void loadCatalog().catch(() => undefined)
  const changed = !sameIds(next, drawn)
  drawn = next
  for (const id of [...loads.keys()]) if (!drawn.has(id)) release(id)
  if (changed) notifyChange()
}

/** Starts following the house (once): which ids it draws, and letting go of the ones it no longer has. */
export function watchCatalog(): void {
  if (watching) return
  watching = true
  readHouse(useHouse.getState().doc)
  useHouse.subscribe((state, before) => {
    if (state.doc !== before.doc) readHouse(state.doc)
  })
  onCatalogLoaded(notifyChange)
}

/** Called when the drawn ids change, a download fails, or the list arrives; returns the unsubscribe. */
export function onCatalogChange(listener: () => void): () => void {
  changeListeners.add(listener)
  return () => changeListeners.delete(listener)
}

/** Called just before an id's maps are freed; returns the unsubscribe. */
export function onCatalogRelease(listener: (id: string) => void): () => void {
  releaseListeners.add(listener)
  return () => releaseListeners.delete(listener)
}

/** What has been asked for, by id: 'loading', 'ready' or 'failed' (for tests and measurements). */
export const catalogLoads = (): Record<string, Load['status']> => Object.fromEntries([...loads].map(([id, load]) => [id, load.status]))
