// v45 (SPEC v45 C5): the street's photo maps, Poly Haven CC0, normalised as v31's photo textures
// (scripts/photo-normalise.mjs): each diffuse map a neutral detail map whose exact linear mean the manifest records,
// each normal map re-centred. A material's colour is the colour it should average to, divided by its map's mean.
// The maps are fetched once, the first time a street is drawn in the New look; until they arrive, or if they fail,
// the street is drawn flat.
import { Color, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RepeatWrapping, SRGBColorSpace, Texture } from 'three'
import { create } from 'zustand'

/** where the maps are served: public/textures/street/v1/ */
export const STREET_TEXTURE_BASE = `${import.meta.env.BASE_URL}textures/street/v1/`

export interface StreetMapSpec {
  stem: string
  /** metres one copy of the map covers (Poly Haven's asset dimensions) */
  tile: number
  /** the stored diffuse map's exact mean, linear, per channel (manifest.json's storedMeanLinear) */
  meanLinear: readonly [number, number, number]
}

export const STREET_MAPS = {
  asphalt: { stem: 'asphalt', tile: 4.04, meanLinear: [0.50808, 0.50817, 0.50698] },
  sidewalk: { stem: 'sidewalk', tile: 2.0, meanLinear: [0.65325, 0.65284, 0.65171] },
  concrete: { stem: 'concrete', tile: 2.0, meanLinear: [0.20952, 0.20865, 0.20622] },
} as const satisfies Record<string, StreetMapSpec>

export type StreetMapKind = keyof typeof STREET_MAPS

export interface StreetMaps {
  map: Texture
  normal: Texture
}

type Status = 'idle' | 'loading' | 'ready' | 'failed'

interface StreetTextureState {
  status: Status
  maps: Record<StreetMapKind, StreetMaps> | null
}

export const useStreetTextures = create<StreetTextureState>()(() => ({ status: 'idle', maps: null }))

async function bitmap(url: string, colorSpaceConversion: ColorSpaceConversion): Promise<ImageBitmap> {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`${url}: ${response.status}`)
  const blob = await response.blob()
  // Decoded off the main thread and flipped here: three does not flip an ImageBitmap (flipY is false below).
  return createImageBitmap(blob, { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion })
}

function texture(image: ImageBitmap, spec: StreetMapSpec, diffuse: boolean): Texture {
  const t = new Texture(image)
  t.flipY = false
  t.colorSpace = diffuse ? SRGBColorSpace : NoColorSpace
  t.wrapS = RepeatWrapping
  t.wrapT = RepeatWrapping
  // the geometry's uvs are in metres
  t.repeat.set(1 / spec.tile, 1 / spec.tile)
  t.magFilter = LinearFilter
  t.minFilter = LinearMipmapLinearFilter
  t.anisotropy = 8
  t.generateMipmaps = true
  if (diffuse) t.userData.meanLinear = [...spec.meanLinear]
  t.needsUpdate = true
  return t
}

/** Fetches the street's maps once (a later call does nothing); the store says when they are ready or have failed. */
export function requestStreetTextures(): void {
  if (useStreetTextures.getState().status !== 'idle') return
  useStreetTextures.setState({ status: 'loading' })
  const kinds = Object.keys(STREET_MAPS) as StreetMapKind[]
  void Promise.all(
    kinds.map(async (kind) => {
      const spec = STREET_MAPS[kind]
      const [diffuse, normal] = await Promise.all([bitmap(`${STREET_TEXTURE_BASE}${spec.stem}_diff.jpg`, 'default'), bitmap(`${STREET_TEXTURE_BASE}${spec.stem}_nor.jpg`, 'none')])
      return [kind, { map: texture(diffuse, spec, true), normal: texture(normal, spec, false) }] as const
    }),
  ).then(
    (loaded) => useStreetTextures.setState({ status: 'ready', maps: Object.fromEntries(loaded) as Record<StreetMapKind, StreetMaps> }),
    (error: unknown) => {
      console.warn('street textures: drawn flat', error)
      useStreetTextures.setState({ status: 'failed' })
    },
  )
}

/** The colour (linear) a material under `kind`'s map takes so the surface averages to `colour` (sRGB hex). */
export function streetMapColour(kind: StreetMapKind, colour: string): Color {
  const target = new Color(colour)
  const [r, g, b] = STREET_MAPS[kind].meanLinear
  return new Color(target.r / r, target.g / g, target.b / b)
}
