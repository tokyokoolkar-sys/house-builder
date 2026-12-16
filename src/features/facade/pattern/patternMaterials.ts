// v36 (SPEC v36 rules 7, 8 and 15): what a cell part is drawn with, per look. Brick, concrete and painted wear the wall
// finishes of today (their drawn patterns, switching with the look in place, as the facade layer's trim does);
// terracotta, corten, aluminium, timber and GRC wear their own drawn finishes (patternFinishes), the same map in both
// looks, with New's normal map in New as the wall finishes have; glass is the look's glass: New glass in New (not
// traced: it carries no unit data), Classic's own otherwise.
//
// Every material is made in white: a part's colour, shaded by its copy, is the instance colour (or a cut copy's vertex
// colour), which the material's colour multiplies. So one material serves every colour of a kind, and the drawn
// finish's headroom is kept (surfaceMaterial raises its white as it would raise any colour; a drawn finish's white is
// raised by its map's mean, so the map averages to the colour chosen).
import { Color, MeshStandardMaterial, type DataTexture, type Material, type Texture, type Vector2 } from 'three'
import { DEFAULT_GLASS } from '../../../core/constants'
import { resolveColor } from '../../../core/finishes'
import type { Look } from '../../../core/look'
import type { CellPart, ColorRef, FacadeMaterial, FacadeMaterialKind } from '../../../core/types'
import { surfaceMaterial } from '../../finishes/materials'
import { siteGlass } from '../../glass/glassMaterial'
import { HeldCache } from './heldCache'
import { finishMap, finishMean, finishNormal, isDrawnKind, type DrawnKind } from './patternFinishes'
import { holdPatternTexture, holesTexture, meshTexture, openBin, type HoleShape } from './patternTextures'

const WHITE = '#ffffff'
const WHITE_LINEAR = new Color(1, 1, 1)

/** The wall finish kind each finish-wearing material reuses. */
const FINISHED: Partial<Record<FacadeMaterialKind, string>> = { brick: 'brick', concrete: 'concrete', painted: 'plaster' }

/** roughness, metalness of the drawn kinds (lower metalness than true metal, as the trim's: Classic has no environment) */
export const FLAT: Readonly<Record<DrawnKind, readonly [number, number]>> = {
  terracotta: [0.8, 0],
  corten: [0.75, 0.25],
  aluminium: [0.4, 0.35],
  timber: [0.85, 0],
  grc: [0.9, 0],
}

/** Classic's glass, as the railings draw theirs. */
const CLASSIC_GLASS = new MeshStandardMaterial({ color: '#cfe6ef', roughness: 0.85, transparent: true, opacity: 0.35, depthWrite: false })

/** What a sheet part shows through: a panel's holes at its bin, or a mesh's weave. */
export type Sheet = { kind: 'holes'; shape: HoleShape; pitch: number; open: number } | { kind: 'mesh' }

/** A part's sheet for a copy whose open rule gives `open` (null: the panel's own); null for a solid part or a panel without holes. */
export function sheetOf(part: CellPart, open: number | null): Sheet | null {
  if (part.kind === 'mesh') return { kind: 'mesh' }
  if (part.kind !== 'panel' || !part.holes) return null
  return { kind: 'holes', shape: part.holes.shape, pitch: part.holes.pitch, open: openBin(open ?? part.holes.open) }
}

const sheetKey = (sheet: Sheet | null | undefined) => (!sheet ? '' : sheet.kind === 'mesh' ? 'mesh' : `${sheet.shape}:${sheet.pitch}:${sheet.open}`)

const drawn = new Map<string, MeshStandardMaterial>()

/**
 * A drawn kind's shared material in a look: its map (the same in both looks) and, in New, its normal map; white raised
 * by the map's mean, so the colour multiplying it reads as chosen. Roughness and metalness are FLAT's in both looks.
 */
function drawnMaterial(kind: DrawnKind, look: Look): MeshStandardMaterial {
  const key = `${kind}|${look}`
  let material = drawn.get(key)
  if (!material) {
    const [roughness, metalness] = FLAT[kind]
    material = new MeshStandardMaterial({ color: WHITE, map: finishMap(kind), roughness, metalness })
    material.color.multiplyScalar(1 / finishMean(kind))
    if (look === 'new') material.normalMap = finishNormal(kind)
    drawn.set(key, material)
  }
  return material
}

/** The shared material of a kind in this look, in white. */
function baseMaterial(kind: FacadeMaterialKind, look: Look): Material {
  const finished = FINISHED[kind]
  if (finished) return surfaceMaterial('wall', { kind: finished, color: WHITE })
  if (isDrawnKind(kind)) return drawnMaterial(kind, look)
  return siteGlass(CLASSIC_GLASS, DEFAULT_GLASS, look)
}

/** How many sheet and cut-copy materials are kept beyond those a mounted mesh holds (each hole pitch is a key). */
export const PATTERN_MATERIAL_MAX = 64

/** A variant's shared material, what it adds to it, the hold on its texture, and the shared material's state it copied. */
interface Follow {
  base: Material
  vertexColors: boolean
  texture: DataTexture | null
  release: () => void
  seen: string
}

const following = new Map<Material, Follow>()
const variants = new HeldCache<Material>(PATTERN_MATERIAL_MAX, (variant) => {
  following.get(variant)?.release()
  following.delete(variant)
  variant.dispose()
})

type Slots = Material & { map?: Texture | null; normalMap?: Texture | null; color?: Color; normalScale?: Vector2; roughness?: number; metalness?: number }

/**
 * What a variant copies of its shared material, as one string: its version (a rebuild asked for, as the look's switch
 * does), and what the photo setting changes in place without one (the maps, the colour, the normal strength).
 */
function stateOf(base: Material): string {
  const { version, map, normalMap, color, normalScale, roughness, metalness } = base as Slots
  return [version, map?.uuid, normalMap?.uuid, color?.r, color?.g, color?.b, normalScale?.x, normalScale?.y, roughness, metalness].join(',')
}

/** Copies the shared material as it is now into its variant, then the variant's own: the alpha map, the vertex colours. */
function refresh(variant: Material, follow: Follow): void {
  variant.copy(follow.base)
  const own = variant as Material & { alphaMap: Texture | null; vertexColors: boolean }
  if (follow.texture) {
    own.alphaMap = follow.texture
    variant.alphaTest = 0.5
  }
  own.vertexColors = follow.vertexColors
  variant.needsUpdate = true
  follow.seen = stateOf(follow.base)
}

/**
 * Brings a variant up to its shared material when that has changed since (photo maps arriving or switched, a look
 * painted in place): the meshes wearing one call it every frame. Any other material is left alone.
 */
export function followBase(material: Material): void {
  const follow = following.get(material)
  if (follow && stateOf(follow.base) !== follow.seen) refresh(material, follow)
}

/**
 * A part material's look (SPEC v36 rule 7): the kind's shared material, or for a sheet (alpha-tested holes or weave) or
 * a cut copy (vertex colours) a variant of it, kept per look, sheet and kind; the colour is never in it (see the top).
 * A variant follows its shared material (followBase); past PATTERN_MATERIAL_MAX, the least recently used variants no
 * mesh holds (holdPatternMaterial) are disposed.
 */
export function patternMaterial(material: FacadeMaterial, look: Look, options: { sheet?: Sheet | null; vertexColors?: boolean } = {}): Material {
  const base = baseMaterial(material.kind, look)
  const { sheet, vertexColors = false } = options
  if (!sheet && !vertexColors) return base
  const key = [material.kind, look, sheetKey(sheet), vertexColors].join('|')
  const variant = variants.get(key, () => {
    const made = base.clone()
    const texture = !sheet ? null : sheet.kind === 'mesh' ? meshTexture() : holesTexture(sheet.shape, sheet.pitch, sheet.open)
    const follow: Follow = { base, vertexColors, texture, release: texture ? holdPatternTexture(texture) : () => {}, seen: '' }
    following.set(made, follow)
    refresh(made, follow)
    return made
  })
  followBase(variant)
  return variant
}

/** Keeps a variant from being disposed until the returned release is called (a mounted mesh wearing it); others are ignored. */
export const holdPatternMaterial = (material: Material): (() => void) => variants.hold(material)

/** How many variants are kept, for the tests. */
export const patternMaterialCount = () => variants.size

/**
 * A part's colour on one copy (linear): its material's colour moved toward black by a negative shade, toward white by
 * a positive one, by that fraction.
 */
export function shadedColor(color: ColorRef, shade: number, target = new Color()): Color {
  target.set(resolveColor(color))
  const t = Math.min(1, Math.max(-1, Number.isFinite(shade) ? shade : 0))
  return t < 0 ? target.multiplyScalar(1 + t) : target.lerp(WHITE_LINEAR, t)
}
