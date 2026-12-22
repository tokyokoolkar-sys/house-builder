// v29 DDGI (SPEC v29 rules 6 and 7): how the lit materials take the probes. three's EnvironmentNode adds the
// environment's `radiance` (reflections) and `iblIrradiance` (its diffuse light). PhysicalLightingModel reads
// iblIrradiance three times: for the diffuse layer, for the multiple-scattering part of the specular lobe (rough metals
// get much of their brightness from it), and for sheen. So the probes do not add a separate diffuse term: this node
// gives the probe irradiance AS iblIrradiance, and all three uses see light that walls and roofs have shadowed and
// bounced. The reflections are scaled down where the probes see less than the open sky (see setup).
// The setup is EnvironmentNode's own (three r187, EnvironmentNode.js lines 55-115) with those two changes.
import {
  bentNormalView,
  cameraWorldMatrix,
  clearcoatNormalView,
  clamp,
  clearcoatRoughness,
  div,
  float,
  isolate,
  luminance,
  materialEnvIntensity,
  max,
  mix,
  normalView,
  normalWorld,
  pmremTexture,
  positionViewDirection,
  pow4,
  retroreflectivity,
  roughness,
  select,
} from 'three/tsl'
import {
  EnvironmentNode,
  MeshStandardNodeMaterial,
  NodeUpdateType,
  type Node,
  type NodeBuilder,
} from 'three/webgpu'
import { LensPhysicalNodeMaterial } from '../../features/glass/lensGPU'
import { fragmentIrradiance, fragmentReach, type DDGIVolume } from './DDGIVolume'
import { GLASS_MARK, glassOutput } from './glass/contract'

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
    iblIrradiance: { addAssign(value: unknown): void }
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

const irradianceContext = (normalWorldNode: AnyNode) => ({
  getUV: () => normalWorldNode,
  getTextureLevel: () => float(1),
})

/** The visibility below which the reflections are gone: a sealed room's probes see a few thousandths of the sky. */
const SKY_FLOOR = 1e-4

/**
 * EnvironmentNode with the probes as its diffuse light and its reflections scaled by how much of the open sky's light
 * the probes see there.
 */
export class DDGIEnvironmentNode extends EnvironmentNode {
  static get type() {
    return 'DDGIEnvironmentNode'
  }

  constructor(
    envNode: Node,
    private readonly volume: DDGIVolume,
  ) {
    super(envNode)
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
    // Units: EnvironmentNode's iblIrradiance is the PMREM at full roughness along the normal (the cosine-weighted mean
    // radiance, E / pi) times pi times the environment intensity, so it is irradiance E; PhysicalLightingModel divides it
    // by pi again before multiplying by the albedo. The probes store E / pi and volumeIrradiance multiplies by pi, so
    // they are E too and go in unchanged.
    // Strength: the rays that miss see the environment map at its full strength (times the dev skyIntensity), not
    // scene.environmentIntensity. v28's 0.6 was chosen beside a 1.35 hemisphere light that DDGI turns off; at full
    // strength the probes matched v28 outdoors within 3.5% (measured before v50 lowered the fill and the map's sky
    // together), and the 0.3 walking dim leaves them alone.
    // A material's envMapIntensity does not scale them: in three r187 it scales the environment only for a material
    // with its own envMap (materialEnvIntensity), so v28 ignores it on every material this node handles (one with its
    // own envMap keeps three's node: see ddgiMaterialClasses).
    const probes = isolate(fragmentIrradiance(this.volume) as never) as unknown as AnyNode
    // The open sky's irradiance here at the strength the missed rays carry, so the ratio below compares like with like
    // and does not change when walking dims the environment: only compared with, never added.
    const sky = isolate(envNode.context(irradianceContext(normalWorld as unknown as AnyNode)).mul(Math.PI).mul(this.volume.volume.skyIntensity) as never)
    // Reflection occlusion: the share of the open sky's light the probes find here, by luminance. In a sealed room it
    // is a few thousandths, so the sky's reflections go; in the open the probes see the sky (and the lit ground, which
    // the environment map has as its lawn), so it is about 1 and clamped there. A sunlit room gets reflections as bright
    // as its light, which is what reflections of a lit room would be, though they show the sky's picture.
    const ratio = clamp(div(luminance(probes as never), max(luminance(sky as never), SKY_FLOOR)), 0, 1)
    // probeShare 0 draws exactly what three's own node draws (the environment's diffuse light, the reflections
    // unscaled), whatever the probes hold: a material is switched to this node some frames before the probes are
    // turned on for all of them at once (see DDGISystem), and back after they are turned off.
    const { probeShare, reflectionOcclusion } = this.volume.volume
    const on = (probeShare as unknown as AnyNode & { greaterThan(value: number): Node }).greaterThan(0)
    // Past the probe box the probes fade into the open sky's light at the missed rays' strength: what a probe out on the
    // lawn would see. (Not environmentLight: Bounced light turns the hemisphere light off, so that alone is too dark.)
    const reach = isolate(fragmentReach(this.volume) as never) as unknown as AnyNode
    const lit = mix(sky as never, probes as never, reach as never)
    const share = (probeShare as unknown as AnyNode).mul(reach)
    const environmentLight = isolate(envNode.context(irradianceContext(normalWorld as unknown as AnyNode)).mul(Math.PI).mul(materialEnvIntensity) as never)
    const occlusion = mix(float(1), ratio, (reflectionOcclusion as unknown as AnyNode).mul(share) as never)
    const visibility = isolate(select(on as never, occlusion, float(1)) as never) as unknown as AnyNode
    builder.context.radiance.addAssign((radiance as AnyNode).mul(visibility))
    builder.context.iblIrradiance.addAssign(select(on as never, mix(environmentLight as never, lit as never, probeShare as never), environmentLight as never))
    const clearcoatRadiance = builder.context.lightingModel.clearcoatRadiance
    if (clearcoatRadiance) {
      const coat = envNode.context(radianceContext(clearcoatRoughness, clearcoatNormalView as unknown as AnyNode)).mul(materialEnvIntensity)
      clearcoatRadiance.addAssign(isolate(coat.mul(visibility) as never))
    }
  }
}

/**
 * v35 traced glass (contract.ts): a material's output as the physical class passes it on: through the live GlassOutput
 * when the material carries GLASS_MARK set to that output's token, else `base` itself, the very node it was given, so an
 * unmarked material's shader is exactly Bounced light's. `base` is vec4(outgoingLight, alpha); three adds the fog after
 * (NodeMaterial.setupOutput), so a traced pane is fogged as the pane is.
 */
export function tracedOutput(material: object, builder: NodeBuilder, base: Node): Node {
  const live = glassOutput.current
  if (live === null || (material as Record<string, unknown>)[GLASS_MARK] !== live.token) return base
  return live.output(builder, base)
}

/** A node material class whose environment node is swapped for the probes' one. */
type WithEnvironment = new () => { setupEnvironment(builder: NodeBuilder): EnvironmentNode | null }

/**
 * A material the system has switched to the probes carries this property, set to its volume's uuid. three copies a
 * material's properties onto the node material it builds from (NodeLibrary.fromMaterial), and puts each property's
 * value in the shader's cache key, so a marked material's shaders are told apart from its unmarked ones.
 */
export const PROBE_MARK = 'ddgiProbes'

/** what a material may carry that gives it an environment of its own */
type OwnEnvironment = { envMap?: unknown; envNode?: unknown }

/**
 * The node material classes the renderer's library hands out for MeshStandardMaterial and MeshPhysicalMaterial (glass
 * included) while DDGI is on: three's own, with the environment node above for a material the system has marked
 * (PROBE_MARK), and exactly three's otherwise. v35: the physical class also passes a glass material marked with
 * GLASS_MARK through the traced glass's output (tracedOutput). Made per volume, so the classes carry it.
 * A material with its own envMap (or envNode) keeps three's environment as it is, with no probes and no occlusion:
 * its own map says what surrounds it, not the scene's sky. No house material sets one today.
 */
export function ddgiMaterialClasses(volume: DDGIVolume): { standard: WithEnvironment; physical: WithEnvironment } {
  const swap = (material: OwnEnvironment & { [PROBE_MARK]?: string }, environment: EnvironmentNode | null) => {
    if (material.envMap || material.envNode || material[PROBE_MARK] !== volume.uuid) return environment
    return environment?.envNode ? new DDGIEnvironmentNode(environment.envNode, volume) : null
  }
  class DDGIStandardNodeMaterial extends MeshStandardNodeMaterial {
    setupEnvironment(builder: NodeBuilder): EnvironmentNode | null {
      return swap(this as OwnEnvironment, super.setupEnvironment(builder))
    }
  }
  // Glass lens: on the lens's class, so a lens material keeps its lighting model with Bounced light On (lensGPU.ts).
  class DDGIPhysicalNodeMaterial extends LensPhysicalNodeMaterial {
    setupEnvironment(builder: NodeBuilder): EnvironmentNode | null {
      return swap(this as OwnEnvironment, super.setupEnvironment(builder))
    }

    // v35: clear glass marked for the traced look (GLASS_MARK) has its output traced; every other material keeps its own.
    setupOutput(builder: NodeBuilder, outputNode: Node): Node {
      return super.setupOutput(builder, tracedOutput(this, builder, outputNode))
    }
  }
  return { standard: DDGIStandardNodeMaterial, physical: DDGIPhysicalNodeMaterial }
}
