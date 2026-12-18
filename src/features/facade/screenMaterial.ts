// A screen panel's material: the facade finish with a repeated round-hole tile as an alpha map (SPEC v16 rule 13).
import { CanvasTexture, MeshStandardMaterial, RepeatWrapping } from 'three'
import type { TrimFinish } from '../../core/types'
import { surfaceMaterial } from '../finishes/materials'

/** A screen hole's radius as a share of its cell. */
const HOLE_SHARE = 0.3

/** One tile of a screen's holes: a round hole in the middle of a white cell; the holes are transparent. */
function holeTexture(): CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 64
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, 64, 64)
  ctx.globalCompositeOperation = 'destination-out'
  ctx.beginPath()
  ctx.arc(32, 32, 64 * HOLE_SHARE, 0, Math.PI * 2)
  ctx.fill()
  return new CanvasTexture(canvas)
}

/**
 * A screen panel's own material: a copy of the cached trim material (never the cached one itself, which frames and
 * leaves of the same finish share) with the hole tile repeated once per spacing. v40: of the finish without its
 * texture, so a screen draws its kind (SPEC v40 rule 5): a copy is not followed as the catalog's maps come and go.
 */
export function screenMaterial(finish: TrimFinish, length: number, height: number, spacing: number): MeshStandardMaterial {
  const material = surfaceMaterial('trim', { kind: finish.kind, color: finish.color }).clone()
  const holes = holeTexture()
  holes.wrapS = holes.wrapT = RepeatWrapping
  holes.repeat.set(length / spacing, height / spacing)
  material.alphaMap = holes
  material.alphaTest = 0.5
  return material
}

