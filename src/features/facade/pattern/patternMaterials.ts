// v36 (SPEC v36 rules 7, 8 and 15): what a cell part is drawn with, per look. Brick, concrete and painted wear the wall
// finishes of today (their drawn patterns, switching with the look in place, as the facade layer's trim does);
// terracotta, corten, aluminium, timber and GRC are flat colours for now (their drawn finishes come later, here only);
// glass is the look's glass: New glass in New (not traced: it carries no unit data), Classic's own otherwise.
//
// Every material is made in white: a part's colour, shaded by its copy, is the instance colour (or a cut copy's vertex
// colour), which the material's colour multiplies. So one material serves every colour of a kind, and the drawn
// finish's headroom is kept (surfaceMaterial raises its white as it would raise any colour).
import { Color, MeshStandardMaterial, type Material } from 'three'
import { DEFAULT_GLASS } from '../../../core/constants'
import { resolveColor } from '../../../core/finishes'
import type { Look } from '../../../core/look'
import type { CellPart, ColorRef, FacadeMaterial, FacadeMaterialKind } from '../../../core/types'
import { surfaceMaterial } from '../../finishes/materials'
import { siteGlass } from '../../glass/glassMaterial'
import { holesTexture, meshTexture, openBin, type HoleShape } from './patternTextures'

const WHITE = '#ffffff'
const WHITE_LINEAR = new Color(1, 1, 1)

/** The wall finish kind each finish-wearing material reuses. */
const FINISHED: Partial<Record<FacadeMaterialKind, string>> = { brick: 'brick', concrete: 'concrete', painted: 'plaster' }

/** roughness, metalness of the flat kinds (lower metalness than true metal, as the trim's: Classic has no environment) */
export const FLAT: Partial<Record<FacadeMaterialKind, readonly [number, number]>> = {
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

const flats = new Map<FacadeMaterialKind, MeshStandardMaterial>()

/** The shared material of a kind in this look, in white. */
function baseMaterial(kind: FacadeMaterialKind, look: Look): Material {
  const finished = FINISHED[kind]
  if (finished) return surfaceMaterial('wall', { kind: finished, color: WHITE })
  if (kind === 'glass') return siteGlass(CLASSIC_GLASS, DEFAULT_GLASS, look)
  let flat = flats.get(kind)
  if (!flat) {
    const [roughness, metalness] = FLAT[kind] ?? [0.9, 0]
    flat = new MeshStandardMaterial({ color: WHITE, roughness, metalness })
    flats.set(kind, flat)
  }
  return flat
}

const variants = new Map<string, Material>()

/**
 * A part material's look (SPEC v36 rule 7): the kind's shared material, or for a sheet (alpha-tested holes or weave) or
 * a cut copy (vertex colours) a copy of it of its own, kept per look, sheet and kind; the colour is never in it (see
 * the top). A copy is made from the shared material as it is drawn in that look, so it is asked for again when the
 * look changes.
 */
export function patternMaterial(material: FacadeMaterial, look: Look, options: { sheet?: Sheet | null; vertexColors?: boolean } = {}): Material {
  const base = baseMaterial(material.kind, look)
  const { sheet, vertexColors = false } = options
  if (!sheet && !vertexColors) return base
  const key = [material.kind, look, sheetKey(sheet), vertexColors].join('|')
  let variant = variants.get(key)
  if (!variant) {
    variant = base.clone()
    const textured = variant as Material & { alphaMap?: unknown; vertexColors: boolean }
    if (sheet) {
      textured.alphaMap = sheet.kind === 'mesh' ? meshTexture() : holesTexture(sheet.shape, sheet.pitch, sheet.open)
      variant.alphaTest = 0.5
    }
    textured.vertexColors = vertexColors
    variants.set(key, variant)
  }
  return variant
}

/**
 * A part's colour on one copy (linear): its material's colour moved toward black by a negative shade, toward white by
 * a positive one, by that fraction.
 */
export function shadedColor(color: ColorRef, shade: number, target = new Color()): Color {
  target.set(resolveColor(color))
  const t = Math.min(1, Math.max(-1, Number.isFinite(shade) ? shade : 0))
  return t < 0 ? target.multiplyScalar(1 + t) : target.lerp(WHITE_LINEAR, t)
}
