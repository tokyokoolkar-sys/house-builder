// The New look's glass (SPEC v21 21d): one material per glass value, shared by every pane that wears it. Clear glass
// reflects the sky; patterned or frosted glass bends what is behind it through three's transmission pass.
import { MeshPhysicalMaterial, type Material, type Object3D, type Texture } from 'three'
import type { Look } from '../../core/look'
import type { Glass, GlassUnit } from '../../core/types'
import { isThin, paneCount, paneOpacity, thickestPane } from './glassUnit'
import { GLASS_TINT_COLOR, GLASS_TINT_OPACITY } from './tints'
import { blockKey, blockTexture, PATTERN_STRENGTH, PATTERN_THICKNESS, patternTexture, patternTextureCount, type DrawnPattern } from './patterns'
import { PANE_PASS, PANE_TRACED, unitDataOf, type PaneKind } from '../../scene/gi/glass/unitData'
import { markLens } from './lens'
import { lensBeforeCompile } from './lensGL'

/** at most this rough, unpatterned glass stays on the clear path (SPEC v21 rule R3) */
export const CLEAR_ROUGHNESS_MAX = 0.3
/** three's physical material shades a perfect mirror badly; glass is never smoother than this */
const ROUGHNESS_MIN = 0.05
const IOR = 1.5

/** The clear path (rule R3): no pattern, and smooth enough. Anything else is drawn through the transmission pass (R4). */
export const isClearGlass = (glass: Glass) => glass.pattern === 'none' && glass.roughness <= CLEAR_ROUGHNESS_MAX

/** v24 (SPEC v24 G1): the block grid a glass draws, if it has one: only the Blocks pattern reads it. */
const blockOf = (glass: Glass) => (glass.pattern === 'blocks' ? glass.block : undefined)

/**
 * The key a glass value shares its material under. Without a pattern the size draws nothing, so it is left out; a block
 * grid (v24) is part of the key when it draws, and absent glass keys as before.
 */
const keyOf = (glass: Glass) => {
  const { pattern, size, tint, roughness } = glass
  const block = blockOf(glass)
  const grid = block ? `:${block.w}x${block.h}+${block.joint}` : ''
  return `${pattern}:${pattern === 'none' ? '-' : size}:${tint}:${roughness}${grid}`
}

const materials = new Map<string, MeshPhysicalMaterial>()
/** v35: the glass value each New glass material was made for (every glass value sharing it draws the same) */
const glassOf = new WeakMap<Material, Glass>()
/** a pattern's map at one size: a clone of the pattern's texture, sharing its image, with its own repeat */
const sized = new Map<string, Texture>()

/** The pattern's normal map repeating once every `size` metres (glass UVs are in metres). */
function sizedTexture(pattern: DrawnPattern, size: number): Texture {
  const key = `${pattern}:${size}`
  let texture = sized.get(key)
  if (!texture) {
    texture = patternTexture(pattern).clone()
    texture.repeat.set(1 / size, 1 / size)
    texture.needsUpdate = true
    sized.set(key, texture)
  }
  return texture
}

/**
 * v24 (SPEC v24 G1, G2): a block grid's map, one tile to a block and its joint: the repeat is 1 / (w + joint) across and
 * 1 / (h + joint) up, the tile's metres. Shared like sizedTexture, under the block's own key.
 */
function blockTextureSized(block: NonNullable<Glass['block']>): Texture {
  const width = block.w + block.joint
  const height = block.h + block.joint
  const jointU = block.joint / width
  const jointV = block.joint / height
  const shape = height / width
  const key = `${blockKey(jointU, jointV, shape)}:${width}:${height}`
  let texture = sized.get(key)
  if (!texture) {
    texture = blockTexture(jointU, jointV, shape).clone()
    texture.repeat.set(1 / width, 1 / height)
    texture.needsUpdate = true
    sized.set(key, texture)
  }
  return texture
}

/**
 * v34 (SPEC v34 rule 7): what a glass unit other than Thin changes in its panes' material: the transmission pass's
 * thickness, metres, and how many panes stand one behind the other.
 */
interface Layering {
  thickness: number
  panes: number
}

/** A unit's layering, or null for Thin, which keeps the material exactly as before v34. */
function layeringOf(glass: Glass, unit: GlassUnit | undefined): Layering | null {
  if (isThin(unit)) return null
  return { thickness: Math.max(PATTERN_THICKNESS[glass.pattern], thickestPane(unit) / 1000), panes: paneCount(unit) }
}

/**
 * What of a unit's layering changes the material, as a key: clear glass has no transmission pass, so only its pane count
 * (its opacity) counts, and one pane is Thin's material; glass drawn through the transmission pass also keys its thickness.
 */
const layeringKey = (glass: Glass, { thickness, panes }: Layering): string => {
  if (!isClearGlass(glass)) return `${thickness}x${panes}`
  return panes === 1 ? '' : `x${panes}`
}

function makeGlass(glass: Glass, layering: Layering | null): MeshPhysicalMaterial {
  const panes = layering?.panes ?? 1
  const color = GLASS_TINT_COLOR[glass.tint]
  const roughness = Math.max(ROUGHNESS_MIN, glass.roughness)
  if (isClearGlass(glass)) {
    // Rule R3: blended over what lies behind it, so water and other glass still show through, and the sky (the
    // scene's environment in New) is reflected off it.
    return new MeshPhysicalMaterial({
      color,
      metalness: 0,
      roughness,
      ior: IOR,
      transmission: 0,
      transparent: true,
      // v34: stacked panes blend to one pane's tint (SPEC v34 rule 7).
      opacity: paneOpacity(GLASS_TINT_OPACITY[glass.tint], panes),
      // Glass must not hide what lies behind it from the transparent sort.
      depthWrite: false,
    })
  }
  // Rule R4: drawn through the transmission pass, which blurs with the roughness and bends with the pattern's normals.
  const material = new MeshPhysicalMaterial({
    color,
    metalness: 0,
    roughness,
    ior: IOR,
    transmission: 1,
    // v34: a unit's thickest single pane, when that is more than the pattern's (SPEC v34 rule 7). Opaque-drawn, so the
    // nearest pane of a stacked unit hides the ones behind it.
    thickness: layering?.thickness ?? PATTERN_THICKNESS[glass.pattern],
    transparent: false,
  })
  if (glass.pattern !== 'none') {
    const block = blockOf(glass)
    material.normalMap = block ? blockTextureSized(block) : sizedTexture(glass.pattern, glass.size)
    const strength = PATTERN_STRENGTH[glass.pattern]
    material.normalScale.set(strength, strength)
  }
  // Glass lens (SPEC "Glass lens" rules 1, 8): the backdrop is read where the exit ray reaches the distance behind.
  // WebGPU reads the mark (lensGPU.ts); WebGL compiles the lens in (lensGL.ts). The glass's key above is unchanged.
  markLens(material, glass)
  material.onBeforeCompile = lensBeforeCompile
  return material
}

/**
 * The New look's material for this glass: the same object for every equal glass value (SPEC v21 rules R2, R7). v34: and
 * glass unit (SPEC v34 rule 7): Thin, or none, keys and draws as before; any other adds its thickness and panes to the key.
 */
export function glassMaterial(glass: Glass, unit?: GlassUnit): MeshPhysicalMaterial {
  const layering = layeringOf(glass, unit)
  const extra = layering ? layeringKey(glass, layering) : ''
  const key = extra ? `${keyOf(glass)}|${extra}` : keyOf(glass)
  let material = materials.get(key)
  if (!material) {
    material = makeGlass(glass, layering)
    materials.set(key, material)
    glassOf.set(material, glass)
  }
  return material
}

/**
 * v35 (SPEC v35 rule 2): the glass value a New glass material draws, or undefined for any other material (Classic's
 * glass included). Every glass value sharing the material keys alike, so the pattern and roughness read here are theirs.
 */
export const glassInfo = (material: Material): Glass | undefined => glassOf.get(material)

/**
 * v35 (SPEC v35 rule 2): how the traced glass treats a pane mesh drawn with `material`: traced (PANE_TRACED) when the
 * material is clear New glass, the mesh carries unit data (unitData.ts), it is not bent along a curved wall and its
 * unit is not Block; drawn as today and crossed with its tint (PANE_PASS) for any other New glass; 0 for a material
 * that is not New glass. Decided per pane, not per material: a Block, Single, Thin or Laminated clear pane share one
 * material (SPEC v34 rule 7).
 */
export function paneKind(mesh: Object3D, material: Material): PaneKind | 0 {
  const glass = glassInfo(material)
  if (!glass) return 0
  const unit = unitDataOf(mesh)
  return isClearGlass(glass) && unit !== undefined && !unit.bent && unit.unitKind !== 'block' ? PANE_TRACED : PANE_PASS
}

/**
 * What a glass site draws (SPEC v21 rule R1): its own Classic material when the drawn look is Classic, else the glass's
 * New one. A site drawn with draw options of its own (a red invalid opening) passes `plain` false and keeps Classic.
 * v34: an opening's panes pass its glass unit (SPEC v34 rule 7).
 */
export function siteGlass<M extends Material>(classic: M, glass: Glass, look: Look, plain = true, unit?: GlassUnit): M | MeshPhysicalMaterial {
  return look === 'new' && plain ? glassMaterial(glass, unit) : classic
}

/** How much the glass caches hold, for the tests (SPEC v21 rule R7). */
export const glassCacheSize = () => ({ materials: materials.size, textures: sized.size, patterns: patternTextureCount() })
