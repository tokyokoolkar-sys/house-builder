// v29 DDGI (SPEC v29 rule 7): while the probes give all diffuse ambient, the environment gives reflections only. three's
// EnvironmentNode adds both `radiance` and `iblIrradiance`, scaled by the same envMapIntensity, so a material cannot
// drop only the diffuse part; these materials swap in an environment node that adds the reflections and not the rest.
// The setup is EnvironmentNode's own (three r187, EnvironmentNode.js lines 55-115) without the iblIrradiance line.
import {
  bentNormalView,
  cameraWorldMatrix,
  clearcoatNormalView,
  clearcoatRoughness,
  isolate,
  materialEnvIntensity,
  normalView,
  pmremTexture,
  positionViewDirection,
  pow4,
  retroreflectivity,
  roughness,
} from 'three/tsl'
import {
  EnvironmentNode,
  MeshPhysicalNodeMaterial,
  MeshStandardNodeMaterial,
  NodeUpdateType,
  type Node,
  type NodeBuilder,
} from 'three/webgpu'

type AnyNode = Node & Record<string, unknown> & { context(values: object): AnyNode; mul(value: unknown): AnyNode }

/** what EnvironmentNode's setup reads and keeps, which its typings leave out */
interface EnvironmentInternals {
  envNode: AnyNode
  _pmremNode: AnyNode | null
  updateBeforeType: string
  _getPMREMNodeCache(renderer: unknown): WeakMap<object, AnyNode>
  _getEnvTexture(builder: NodeBuilder): unknown
}

interface BuilderInternals {
  material: { useAnisotropy?: boolean; anisotropy?: number; useRetroreflection?: boolean; retroreflectivity?: number }
  renderer: unknown
  context: {
    radiance: { addAssign(value: unknown): void }
    lightingModel: { clearcoatRadiance?: { addAssign(value: unknown): void } | null }
  }
}

// EnvironmentNode's own lookups (not exported by three), copied as they are.
const radianceContext = (roughnessNode: unknown, normalViewNode: AnyNode) => {
  let reflectVec: AnyNode | null = null
  return {
    getUV: () => {
      if (reflectVec === null) {
        reflectVec = (positionViewDirection.negate() as unknown as AnyNode & { reflect(n: unknown): AnyNode }).reflect(normalViewNode)
        // Mixing the reflection with the normal keeps rough objects from gathering light from behind their tangent plane.
        reflectVec = (pow4(roughnessNode as never) as unknown as { mix(a: unknown, b: unknown): AnyNode }).mix(reflectVec, normalViewNode)
        reflectVec = (reflectVec as unknown as { normalize(): AnyNode }).normalize()
        reflectVec = (reflectVec as unknown as { transformDirection(m: unknown): AnyNode }).transformDirection(cameraWorldMatrix)
      }
      return reflectVec
    },
    getTextureLevel: () => roughnessNode,
  }
}

const retroRadianceContext = (roughnessNode: unknown, normalViewNode: AnyNode) => {
  let retroVec: AnyNode | null = null
  return {
    getUV: () => {
      if (retroVec === null) {
        // The retroreflective lobe returns light toward its source, so the environment is sampled along the view direction.
        retroVec = (pow4(roughnessNode as never) as unknown as { mix(a: unknown, b: unknown): AnyNode }).mix(positionViewDirection, normalViewNode)
        retroVec = (retroVec as unknown as { normalize(): AnyNode }).normalize()
        retroVec = (retroVec as unknown as { transformDirection(m: unknown): AnyNode }).transformDirection(cameraWorldMatrix)
      }
      return retroVec
    },
    getTextureLevel: () => roughnessNode,
  }
}

/** EnvironmentNode adding reflections (and clearcoat reflections) but no diffuse environment light. */
export class ReflectionsOnlyEnvironmentNode extends EnvironmentNode {
  static get type() {
    return 'ReflectionsOnlyEnvironmentNode'
  }

  setup(nodeBuilder: NodeBuilder): undefined {
    const self = this as unknown as EnvironmentInternals
    const builder = nodeBuilder as unknown as BuilderInternals
    const { material } = builder
    let envNode = self.envNode
    if (envNode.isTextureNode || envNode.isMaterialReferenceNode) {
      const cache = self._getPMREMNodeCache(builder.renderer)
      let pmremNode = cache.get(envNode)
      if (pmremNode === undefined) {
        pmremNode = pmremTexture(self._getEnvTexture(nodeBuilder) as never) as unknown as AnyNode
        cache.set(envNode, pmremNode)
      }
      self._pmremNode = pmremNode
      self.updateBeforeType = envNode.isMaterialReferenceNode ? NodeUpdateType.OBJECT : NodeUpdateType.RENDER
      envNode = pmremNode
    }
    const useAnisotropy = material.useAnisotropy === true || (material.anisotropy ?? 0) > 0
    const radianceNormalView = (useAnisotropy ? bentNormalView : normalView) as unknown as AnyNode
    let radiance: unknown = isolate(envNode.context(radianceContext(roughness, radianceNormalView)).mul(materialEnvIntensity) as never)
    if (material.useRetroreflection === true || (material.retroreflectivity ?? 0) > 0) {
      const retroRadiance = isolate(envNode.context(retroRadianceContext(roughness, radianceNormalView)).mul(materialEnvIntensity) as never)
      radiance = (retroreflectivity.clamp() as unknown as { mix(a: unknown, b: unknown): unknown }).mix(radiance, retroRadiance)
    }
    builder.context.radiance.addAssign(radiance)
    // (EnvironmentNode adds iblIrradiance here: left out, the probes give the diffuse light.)
    const clearcoatRadiance = builder.context.lightingModel.clearcoatRadiance
    if (clearcoatRadiance) {
      const coat = envNode.context(radianceContext(clearcoatRoughness, clearcoatNormalView as unknown as AnyNode)).mul(materialEnvIntensity)
      clearcoatRadiance.addAssign(isolate(coat as never))
    }
  }
}

/** The environment node a standard material makes, swapped for the reflections-only one. */
function reflectionsOnly(environment: EnvironmentNode | null): EnvironmentNode | null {
  return environment ? new ReflectionsOnlyEnvironmentNode(environment.envNode) : null
}

/** MeshStandardMaterial's node material, with reflections-only environment light. */
export class ReflectionsStandardNodeMaterial extends MeshStandardNodeMaterial {
  setupEnvironment(builder: NodeBuilder): EnvironmentNode | null {
    return reflectionsOnly(super.setupEnvironment(builder))
  }
}

/** MeshPhysicalMaterial's node material (glass included), with reflections-only environment light. */
export class ReflectionsPhysicalNodeMaterial extends MeshPhysicalNodeMaterial {
  setupEnvironment(builder: NodeBuilder): EnvironmentNode | null {
    return reflectionsOnly(super.setupEnvironment(builder))
  }
}
