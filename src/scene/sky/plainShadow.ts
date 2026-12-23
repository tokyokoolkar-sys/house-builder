// v53: a shadow is a thing's shape and nothing more, but three draws a wall into the map once for each of its materials,
// and reads every picture on the way: 2,424 draws for the 1,009 casters of the 40-room house. While a map is drawn, each
// solid caster wears one plain material shared by all, so it is drawn once and nothing is read.
import { BackSide, DoubleSide, FrontSide, MeshBasicMaterial, type Material, type Mesh, type Object3D, type Scene, type Side } from 'three'

/** the side three draws into a shadow map for a material that names none (Renderer `_shadowSide`) */
const CAST_SIDE: Record<Side, Side> = { [FrontSide]: BackSide, [BackSide]: FrontSide, [DoubleSide]: DoubleSide }
const PLAIN = new Map([FrontSide, BackSide, DoubleSide].map((side): [Side, Material] => [side, new MeshBasicMaterial({ shadowSide: side })]))

/** What of a material can change a shadow besides its side: holes, a moved surface, glass, a cut. */
const SHAPING = ['alphaMap', 'displacementMap', 'positionNode', 'depthNode', 'maskNode', 'maskShadowNode', 'castShadowNode', 'castShadowPositionNode', 'opacityNode', 'alphaTestNode'] as const

/** The side a plain solid material casts with; null for one that has more to say. */
function plainSide(material: Material): Side | null {
  const its = material as Material & Partial<Record<(typeof SHAPING)[number], unknown>> & { wireframe?: boolean }
  if (!its.visible || its.transparent || its.alphaTest > 0 || its.alphaHash || its.wireframe || its.clippingPlanes?.length) return null
  if (SHAPING.some((name) => its[name])) return null
  return its.shadowSide ?? CAST_SIDE[its.side]
}

/** The one plain material that casts as all of a mesh's do; null when there is none. */
export function plainCaster({ material, geometry }: Pick<Mesh, 'material' | 'geometry'>): Material | null {
  if (!Array.isArray(material)) {
    const side = plainSide(material)
    return side === null ? null : PLAIN.get(side)!
  }
  // Only what a group names is drawn: with one material the whole geometry is.
  const { groups, index, attributes, drawRange } = geometry
  if (groups.reduce((sum, { count }) => sum + count, 0) !== (index ?? attributes.position).count || drawRange.count !== Infinity) return null
  let one: Side | null = null
  for (const { materialIndex = 0 } of groups) {
    const its = material[materialIndex]
    const side = its ? plainSide(its) : null
    if (side === null || (one !== null && side !== one)) return null
    one = side
  }
  return one === null ? null : PLAIN.get(one)!
}

/** Has every solid caster wear its plain material; returns what gives them their own back. */
export function wearPlain(root: Object3D): () => void {
  const own: [Mesh, Mesh['material']][] = []
  const visit = (object: Object3D) => {
    if (!object.visible) return
    const mesh = object as Mesh
    if (mesh.castShadow && mesh.isMesh) {
      const plain = plainCaster(mesh)
      if (plain) {
        own.push([mesh, mesh.material])
        mesh.material = plain
      }
    }
    object.children.forEach(visit)
  }
  visit(root)
  return () => own.forEach(([mesh, material]) => (mesh.material = material))
}

/** Has a shadow of three's nodes draw its map so. The scene's own look at its casters (shadowKeeper.ts) skips that draw. */
export function drawPlainly<T extends object>(shadow: T): T {
  const its = shadow as T & { renderShadow: (frame: { scene: Scene }) => void }
  const draw = its.renderShadow
  its.renderShadow = (frame) => {
    const { scene } = frame
    const look = scene.onBeforeRender
    const dress = wearPlain(scene)
    scene.onBeforeRender = () => {}
    try {
      draw.call(its, frame)
    } finally {
      scene.onBeforeRender = look
      dress()
    }
  }
  return shadow
}
