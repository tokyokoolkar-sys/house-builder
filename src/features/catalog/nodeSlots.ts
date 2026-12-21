// v40: what a catalog-textured material carries on WebGPU (catalogNodes.ts), kept apart from three's WebGPU build so
// the main bundle does not load it: the node slots' names, the userData keys the nodes read, and the nodes themselves
// once the WebGPU renderer's module has put them here (webgpuRenderer.ts, as installLens).
//
// clone() does not copy the slots, so a copy made to compile a material's shader ahead (Bounced light's
// probeMarkedCopy) takes them here, in the same order: three keys a shader by the material's own properties in order
// (RenderObject.getMaterialCacheKey).
import type { Texture } from 'three'

/** v40: set in a material's userData while it shows a catalog texture (its stand-ins or its maps), for traced glass */
export const CATALOG_SHOWN = 'catalogShown'

export const NODE_SLOTS = ['contextNode', 'normalNode', 'colorNode', 'roughnessNode'] as const

/**
 * v47 (SPEC v47 rule 9): a numeric own property, 1 while the material is hex-tiled. three keys a shader by its own
 * numbers as on or off (RenderObject.getMaterialCacheKey), so a hex-tiled material keys apart from a plain one even
 * where both hold a colour node; set with the slots when a material is made, so its place never moves.
 */
export const HEX_MARK = 'catalogHexTiled'

/** the userData keys materials.ts sets and the nodes read: one copy covers 1 / (sx, sy) UV units; cos and sin of the turn */
export const UV_KEYS = { sx: 'catalogSx', sy: 'catalogSy', cos: 'catalogCos', sin: 'catalogSin' } as const

export interface CatalogNodes {
  /** material.contextNode: every texture sampled at the turned, scaled UVs */
  contextNode: object
  /** material.normalNode: the normal map turned back into the mesh's tangent frame */
  normalNode: object
  /** v47: the slots of a hex-tiled catalog material (hexTile.ts), its turn and unit read from its userData */
  hex: { colorNode: object; roughnessNode: object; normalNode: object }
  /** v47: the colour node of a catalog material drawn with hex tiling off: three's own, with the slow variation */
  varied: object
  /** v47: the colour and normal nodes of a street material hex-tiled (its own maps, `tile` metres a copy) */
  streetHex: (map: Texture, normalMap: Texture, tile: number) => { colorNode: object; normalNode: object }
  /** v47: the colour node of a street material with hex tiling off: three's own, with the slow variation */
  streetVaried: object
}

let nodes: CatalogNodes | null = null

/** The nodes, once the WebGPU renderer's module has given them; null on WebGL. */
export const catalogNodes = (): CatalogNodes | null => nodes

export function setCatalogNodes(given: CatalogNodes): void {
  nodes = given
}

/** The node slots, empty, and the hex mark, off, as own properties in their order: on WebGPU, as a material is made. */
export function initNodeSlots(material: object): void {
  const target = material as Record<string, unknown>
  for (const slot of NODE_SLOTS) target[slot] = null
  target[HEX_MARK] = 0
}

/** Copies the node slots and the hex mark `from` has as its own properties onto `to`, in their order. */
export function copyNodeSlots(from: object, to: object): void {
  const source = from as Record<string, unknown>
  const target = to as Record<string, unknown>
  for (const slot of [...NODE_SLOTS, HEX_MARK]) if (Object.hasOwn(source, slot)) target[slot] = source[slot]
}
