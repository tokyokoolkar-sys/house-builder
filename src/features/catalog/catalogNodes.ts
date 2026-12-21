// v40 (SPEC v40 rule 6), WebGPU only: the nodes every catalog-textured material shares, so that an id is one GPU
// texture whatever its scales and turns. Each material reads its own scale and turn (userData, set by materials.ts)
// and its own maps (its map, normalMap and roughnessMap slots, which hold the id's shared Textures).
//
// One graph for all of them, and it must stay one: three keys a plain material's shader by its properties' values, and
// writes a node-valued property as present or not, whatever the node holds (RenderObject.getMaterialCacheKey; a plain
// material's customProgramCacheKey is its onBeforeCompile). Two catalog materials therefore share a shader, so nothing
// that differs between them may be in the graph itself: only references, read against the drawn material.
//
// The UVs: texture = S · R(-turn) · uv, as three's own uv transform on WebGL (Texture.matrix, setUvTransform), so both
// renderers turn the same way. The normal: on WebGPU the tangent frame follows the mesh's own uv (TangentUtils), so the
// sampled normal is turned back by the turn before it is put in that frame; on WebGL the frame follows the transformed
// uv and three does it.
import { context, materialReference, TBNViewMatrix, uv, vec2, vec3 } from 'three/tsl'
import type { Node } from 'three/webgpu'
import { catalogHexNodes, catalogVariedColour, streetHexNodes, streetVariedColour } from '../textures/hexTile'
import { UV_KEYS, type CatalogNodes } from './nodeSlots'

// As in lensGPU.ts: three's typings lose a reference's kind, so these are cast to short names.
type F = Node<'float'>
type V4 = Node<'vec4'>

const sx = materialReference(`userData.${UV_KEYS.sx}`, 'float') as unknown as F
const sy = materialReference(`userData.${UV_KEYS.sy}`, 'float') as unknown as F
const cos = materialReference(`userData.${UV_KEYS.cos}`, 'float') as unknown as F
const sin = materialReference(`userData.${UV_KEYS.sin}`, 'float') as unknown as F

const base = uv()
const turned = vec2(sx.mul(cos.mul(base.x).add(sin.mul(base.y))), sy.mul(cos.mul(base.y).sub(sin.mul(base.x))))

/** Every texture of the material sampled at the turned, scaled UVs (TextureNode reads context.getUV). */
const catalogContext = context({ getUV: () => turned })

const tangentNormal = (materialReference('normalMap', 'texture') as unknown as V4).xyz.mul(2).sub(1)
const backTurned = vec2(cos.mul(tangentNormal.x).sub(sin.mul(tangentNormal.y)), sin.mul(tangentNormal.x).add(cos.mul(tangentNormal.y)))

/**
 * The normal map, read at the material's UVs and turned back into the mesh's tangent frame (view space). Three builds a
 * material's normal with getUV set to null (Normal.js, r187: `setupNormal().context({ getUV: null, … })`), so without a
 * context of its own the map would be read at the mesh's UVs, unscaled and unturned. The tangent frame reads uv()
 * itself, not getUV, so it stays the mesh's.
 */
const catalogNormal = context((TBNViewMatrix as unknown as Node<'mat3'>).mul(vec3(backTurned, tangentNormal.z)).normalize(), { getUV: () => turned })

/** What webgpuRenderer.ts puts in nodeSlots.ts for materials.ts; v47: and the hex-tiled and varied slots (hexTile.ts). */
export const CATALOG_NODES: CatalogNodes = {
  contextNode: catalogContext,
  normalNode: catalogNormal,
  hex: catalogHexNodes(turned, cos, sin),
  varied: catalogVariedColour(),
  streetHex: streetHexNodes,
  streetVaried: streetVariedColour(),
}
