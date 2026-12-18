// Photo textures (SPEC v31 rules 2-5): Poly Haven photo maps for three finishes in the New look, when the setting is
// On. Each diffuse map was made a neutral detail map offline (scripts/photo-normalise.mjs): divided by its mean colour
// (per channel, linear) and by a headroom H so 8 bits hold it, so its mean is 1 / H. The material's colour is the
// finish's colour (linear) x H x the drawn pattern's effective mean: the photo then tints by the finish's colour and
// is as bright as the drawn pattern it replaces. The normal maps are Poly Haven's nor_gl, re-centred so their mean normal
// is +Z (a baked-in tilt would light like a slightly turned surface). Each diffuse texture carries its stored map's exact
// linear mean (userData.meanLinear), which bounced light reads instead of a small downscale of a high-contrast photo.
//
// The maps are fetched lazily, per kind, the first time a material of that kind asks for them; a kind whose maps fail
// to arrive keeps its drawn finish for the rest of the page, and is not asked for again.
import { LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RepeatWrapping, SRGBColorSpace, Texture } from 'three'
import type { FinishFamily } from '../../core/finishes'

/** where the maps are served: public/textures/photo/v1/ */
export const PHOTO_BASE = `${import.meta.env.BASE_URL}textures/photo/v1/`

export interface PhotoKind {
  /** file stem: <stem>_diff.jpg, <stem>_nor.jpg */
  stem: string
  /** metres one copy of the map covers (Poly Haven's asset dimensions) */
  tile: number
  /** the headroom H the diffuse map was stored with (manifest.json) */
  headroom: number
  /**
   * the drawn pattern's mean as the bounced light reads it (albedo.ts: the drawn texture's mean, linear, times the
   * pattern's headroom to the 2.2), so a photo surface is as bright as the drawn one (SPEC v31 rule 4)
   */
  drawnMean: number
  /** the stored diffuse map's exact mean, linear, per channel (about 1 / H; manifest.json's storedMeanLinear) */
  meanLinear: readonly [number, number, number]
}

/**
 * The first wave (SPEC v31 rule 2), by "family:kind". Stairs in oak would reuse oak's maps only if they shared oak's
 * drawn pattern; a wooden stair is drawn with the trim's grain, not oak's boards, so it stays drawn.
 */
export const PHOTO_KINDS: Readonly<Record<string, PhotoKind>> = {
  'wall:brick': { stem: 'brick', tile: 1.0, headroom: 5.6251, drawnMean: 0.8013, meanLinear: [0.17911, 0.17718, 0.17516] },
  'floor:oak': { stem: 'oak', tile: 1.7, headroom: 1.5227, drawnMean: 0.8772, meanLinear: [0.65775, 0.65702, 0.65418] },
  'roof:shingle': { stem: 'shingle', tile: 1.5, headroom: 1.8442, drawnMean: 0.7485, meanLinear: [0.53959, 0.54108, 0.54063] },
}

/** The kind's photo maps, or null when it has none (and stays drawn). */
export const photoKind = (family: FinishFamily, kind: string): PhotoKind | null => PHOTO_KINDS[`${family}:${kind}`] ?? null

/** What a finish's (linear) colour is multiplied by under the photo map. */
export const photoGain = (spec: PhotoKind): number => spec.headroom * spec.drawnMean

export interface PhotoMaps {
  map: Texture
  normal: Texture
  gain: number
}

type Load =
  | { status: 'loading'; waiting: Set<() => void> }
  | { status: 'ready'; diffuse: ImageBitmap; normal: ImageBitmap }
  | { status: 'failed' }

const loads = new Map<string, Load>()
/**
 * Per kind and scale: the first scale made owns the picture; the others are Textures on the same TextureSource (see
 * share). On WebGL, Textures with one source and the same sampler settings share one WebGLTexture, so a kind's bitmap
 * is uploaded once. On WebGPU each Texture object is its own GPU texture (three r187 renderers/common/Textures.js), so
 * each scale in use uploads its own copy: at most two per kind today (unit 1, and the gable's SHINGLE_TILE).
 */
const textures = new Map<string, PhotoMaps>()
const firsts = new Map<string, PhotoMaps>()
let warned = false
let waiterFailed = false

async function bitmap(url: string, colorSpaceConversion: ColorSpaceConversion): Promise<ImageBitmap> {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`${url}: ${response.status}`)
  const blob = await response.blob()
  // Decoded off the main thread and flipped here: three does not flip an ImageBitmap (flipY is false below).
  return createImageBitmap(blob, { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion })
}

function start(key: string, spec: PhotoKind): void {
  const load: Load = { status: 'loading', waiting: new Set() }
  loads.set(key, load)
  // allSettled, not all: when one of the two fails, the other may still decode, and its bitmap is closed here.
  void Promise.allSettled([bitmap(`${PHOTO_BASE}${spec.stem}_diff.jpg`, 'default'), bitmap(`${PHOTO_BASE}${spec.stem}_nor.jpg`, 'none')]).then(
    ([diffuse, normal]) => {
      if (diffuse.status === 'fulfilled' && normal.status === 'fulfilled') {
        loads.set(key, { status: 'ready', diffuse: diffuse.value, normal: normal.value })
        // Each waiter in its own try: one that throws must not keep the maps from the others, nor go unhandled.
        for (const ready of load.waiting) {
          try {
            ready()
          } catch (error) {
            if (!waiterFailed) {
              waiterFailed = true
              console.error(`Photo textures: a material waiting for ${key} failed to take its maps`, error)
            }
          }
        }
        return
      }
      for (const result of [diffuse, normal]) if (result.status === 'fulfilled') result.value.close()
      loads.set(key, { status: 'failed' })
      if (!warned) {
        warned = true
        const error = diffuse.status === 'rejected' ? diffuse.reason : (normal as PromiseRejectedResult).reason
        console.warn(`Photo textures: ${key} kept its drawn finish (${String(error)})`)
      }
    },
  )
}

function texture(image: ImageBitmap, repeat: number, colorSpace: string): Texture {
  const t = new Texture(image)
  t.flipY = false
  t.colorSpace = colorSpace
  t.wrapS = t.wrapT = RepeatWrapping
  t.magFilter = LinearFilter
  t.minFilter = LinearMipmapLinearFilter
  t.anisotropy = 8
  t.repeat.set(repeat, repeat)
  t.needsUpdate = true
  return t
}

/**
 * Another scale of a kind's map: a new Texture on the first one's TextureSource, with its sampler settings and
 * userData. Not Texture.clone(): its copy() sets needsUpdate, which also bumps the shared source's version, and WebGL
 * then uploads the bitmap a second time. Here only this Texture's own version is set (to the first's, above 0, so
 * either renderer treats it as ready rather than binding a placeholder); the source's version is left alone.
 */
export function share(first: Texture, repeat: number): Texture {
  const t = new Texture()
  t.source = first.source
  t.mapping = first.mapping
  t.channel = first.channel
  t.wrapS = first.wrapS
  t.wrapT = first.wrapT
  t.magFilter = first.magFilter
  t.minFilter = first.minFilter
  t.anisotropy = first.anisotropy
  t.format = first.format
  t.internalFormat = first.internalFormat
  t.type = first.type
  t.generateMipmaps = first.generateMipmaps
  t.premultiplyAlpha = first.premultiplyAlpha
  t.flipY = first.flipY
  t.unpackAlignment = first.unpackAlignment
  t.colorSpace = first.colorSpace
  t.userData = JSON.parse(JSON.stringify(first.userData))
  t.repeat.set(repeat, repeat)
  t.version = first.version
  return t
}

/**
 * The photo maps for this kind at this scale (`unit`: metres one UV unit covers) once they are here, else null. The
 * first call for a kind starts its fetch; `onReady` is called once when the maps arrive (not when they are already
 * here, nor when they fail). A kind with no photo maps, or whose maps failed, gives null and fetches nothing.
 */
export function photoMaps(family: FinishFamily, kind: string, unit: number, onReady: () => void): PhotoMaps | null {
  const spec = photoKind(family, kind)
  if (!spec) return null
  const key = `${family}:${kind}`
  let load = loads.get(key)
  if (!load) {
    start(key, spec)
    load = loads.get(key)!
  }
  if (load.status === 'loading') load.waiting.add(onReady)
  if (load.status !== 'ready') return null
  const textureKey = `${key}:${unit}`
  let maps = textures.get(textureKey)
  if (!maps) {
    const repeat = unit / spec.tile
    const first = firsts.get(key)
    const gain = photoGain(spec)
    if (first) {
      maps = { map: share(first.map, repeat), normal: share(first.normal, repeat), gain }
    } else {
      maps = { map: texture(load.diffuse, repeat, SRGBColorSpace), normal: texture(load.normal, repeat, NoColorSpace), gain }
      // The exact mean for bounced light (albedo.ts); share copies userData.
      maps.map.userData.meanLinear = [...spec.meanLinear]
      firsts.set(key, maps)
    }
    textures.set(textureKey, maps)
  }
  return maps
}

/** What has been asked for, by kind: 'loading', 'ready' or 'failed' (for tests and measurements). */
export const photoLoads = (): Record<string, Load['status']> => Object.fromEntries([...loads].map(([key, load]) => [key, load.status]))
