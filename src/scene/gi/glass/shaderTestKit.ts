// Test helper: WGSL built from node graphs without a GPU. three's WGSLNodeBuilder reads only a few things from its
// renderer while it writes a shader (no device, no pipeline); this stub gives them, with the scene's lighting off, so a
// test can read the generated text of a compute kernel or a material's fragment shader and count its bindings.
import { PerspectiveCamera, Scene, type Material, type Object3D } from 'three'
import { WGSLNodeBuilder, type ComputeNode } from 'three/webgpu'

/** the canvas a viewport texture is keyed by */
const canvasTarget = {}

function shaderRenderer() {
  return {
    getCanvasTarget: () => canvasTarget,
    backend: {
      capabilities: { getUniformBufferLimit: () => 65536 },
      utils: { getTextureSampleData: () => ({ primarySamples: 1 }) },
      compatibilityMode: false,
    },
    contextNode: { isContextNode: true, getFlowContextData: () => ({}) },
    library: { fromMaterial: (material: Material) => material },
    lighting: { enabled: false, createNode: () => null },
    shadowMap: { enabled: false },
    debug: { diagnostics: { keywords: false } },
    toneMapping: 0,
    outputColorSpace: 'srgb',
    getRenderTarget: () => null,
    getOutputRenderTarget: () => null,
    getMRT: () => null,
    getColorBufferType: () => 1016,
    hasFeature: () => false,
    hasCompatibility: () => false,
  }
}

type Builder = WGSLNodeBuilder & { material: Material | null; scene: Scene; camera: PerspectiveCamera; build(): void }

/** The WGSL of a compute kernel. */
export function computeWgsl(node: ComputeNode): string {
  const builder = new WGSLNodeBuilder(node as never, shaderRenderer() as never) as unknown as Builder & { computeShader: string; compute: ComputeNode }
  builder.compute = node
  builder.build()
  return builder.computeShader
}

/** The fragment shader WGSL a node material builds for this object (its material), with the scene's lighting off. */
export function fragmentWgsl(object: Object3D & { material: Material }, scene = new Scene()): string {
  const builder = new WGSLNodeBuilder(object as never, shaderRenderer() as never) as unknown as Builder & { fragmentShader: string }
  builder.material = object.material
  builder.scene = scene
  builder.camera = new PerspectiveCamera()
  builder.build()
  return builder.fragmentShader
}

/** The module-scope bindings of a shader by kind: storage buffers, sampled textures, samplers. */
export function bindingCounts(wgsl: string) {
  const declarations = wgsl.split('\n').filter((line) => /^(@binding\(\s*\d+\s*\)\s*@group\(\s*\d+\s*\)\s*)?var(<[^>]*>)?\s+\w+\s*:/.test(line.trim()))
  const count = (test: RegExp) => declarations.filter((line) => test.test(line)).length
  return {
    storage: count(/var<storage/),
    textures: count(/:\s*texture_/),
    samplers: count(/:\s*sampler/),
  }
}
