// v40: what a catalog-textured material carries on WebGPU (catalogNodes.ts), kept apart from three's WebGPU build so
// the main bundle does not load it: the node slots' names, the userData keys the nodes read, and the nodes themselves
// once the WebGPU renderer's module has put them here (webgpuRenderer.ts, as installLens).
//
// clone() does not copy the slots, so a copy made to compile a material's shader ahead (Bounced light's
// probeMarkedCopy) takes them here, in the same order: three keys a shader by the material's own properties in order
// (RenderObject.getMaterialCacheKey).

/** v40: set in a material's userData while it shows a catalog texture (its stand-ins or its maps), for traced glass */
export const CATALOG_SHOWN = 'catalogShown'

export const NODE_SLOTS = ['contextNode', 'normalNode'] as const

/** the userData keys materials.ts sets and the nodes read: one copy covers 1 / (sx, sy) UV units; cos and sin of the turn */
export const UV_KEYS = { sx: 'catalogSx', sy: 'catalogSy', cos: 'catalogCos', sin: 'catalogSin' } as const

export interface CatalogNodes {
  /** material.contextNode: every texture sampled at the turned, scaled UVs */
  contextNode: object
  /** material.normalNode: the normal map turned back into the mesh's tangent frame */
  normalNode: object
}

let nodes: CatalogNodes | null = null

/** The nodes, once the WebGPU renderer's module has given them; null on WebGL. */
export const catalogNodes = (): CatalogNodes | null => nodes

export function setCatalogNodes(given: CatalogNodes): void {
  nodes = given
}

/** Copies the node slots `from` has as its own properties onto `to`. */
export function copyNodeSlots(from: object, to: object): void {
  const source = from as Record<string, unknown>
  const target = to as Record<string, unknown>
  for (const slot of NODE_SLOTS) if (Object.hasOwn(source, slot)) target[slot] = source[slot]
}
