// Shaders made while the page goes on drawing: three's compileAsync, given what the frames draw with, so that it makes the very ones they
// ask for. Bounced light compiles through this (ddgiSystem), and what makes them where that is off (plainShapes).
import { DepthTexture, HalfFloatType, RenderTarget, type Camera, type Light, type Object3D, type Scene } from 'three'
import { sweepAfter } from '../afterCompile'

/** The parts of three's WebGPURenderer a compile ahead uses. */
export interface CompilingRenderer {
  compileAsync(scene: Object3D, camera: Camera, targetScene?: Scene | null): Promise<void>
  getRenderTarget(): RenderTarget | null
  setRenderTarget(target: RenderTarget | null): void
  _finishPreCompile(): void
  lighting?: { getNode(scene: Object3D): { getLights(): Light[] } }
}

/** The scene's lights as three drew them last frame (in its order, which keys the shaders), else as found. */
export function sceneLights(renderer: unknown, scene: Scene): Light[] {
  const drawn = (renderer as Partial<CompilingRenderer>).lighting?.getNode(scene).getLights()
  if (drawn && drawn.length > 0) return [...drawn]
  const found: Light[] = []
  scene.traverseVisible((object) => {
    if ((object as Light).isLight) found.push(object as Light)
  })
  return found
}

/**
 * The target the house is drawn into (EffectsGPU's scene pass): half float, four samples, a depth texture. Its formats
 * are part of each pipeline's key, so pipelines compiled for it are the ones the frames use.
 */
export function compileTarget(): RenderTarget {
  const target = new RenderTarget(1, 1, { type: HalfFloatType, samples: 4 })
  target.depthTexture = new DepthTexture(1, 1)
  return target
}

/** the compile that runs, whoever's it is: two at once would share the renderer's compile state */
let running: Promise<void> | null = null

/**
 * One compile of `root` through `proxy` as `scene` is drawn, with `lights` after any found under root. `wanted` is asked once its turn has
 * come: whoever asked for it may be gone by then, and `target` with them.
 */
export async function compileThrough(renderer: CompilingRenderer, scene: Scene, target: RenderTarget, root: Object3D, view: Camera, proxy: Scene, lights: Light[], wanted: () => boolean): Promise<void> {
  while (running) await running
  if (!wanted()) return
  const run = compile(renderer, scene, target, root, view, proxy, lights)
  const ended = run.then(
    () => undefined,
    () => undefined,
  )
  running = ended
  try {
    await run
  } finally {
    if (running === ended) running = null
  }
}

async function compile(renderer: CompilingRenderer, scene: Scene, target: RenderTarget, root: Object3D, view: Camera, proxy: Scene, lights: Light[]): Promise<void> {
  proxy.environment = scene.environment
  proxy.environmentIntensity = scene.environmentIntensity
  proxy.environmentRotation.copy(scene.environmentRotation)
  proxy.fog = scene.fog
  const nodes = scene as unknown as { environmentNode?: unknown; fogNode?: unknown }
  Object.assign(proxy, { environmentNode: nodes.environmentNode ?? null, fogNode: nodes.fogNode ?? null })
  // compileAsync adds the lights it finds in its target scene to those it found under root.
  proxy.traverseVisible = (callback: (object: Object3D) => void) => {
    for (const light of lights) callback(light)
  }
  const previous = renderer.getRenderTarget()
  // compileAsync sets the target before each piece of work and, after it, sets it to the target it was called with,
  // then yields to the page: the page's frames would draw into the compile's target. Each piece's end is wrapped
  // here to put the page's target back.
  const own = Object.prototype.hasOwnProperty.call(renderer, '_finishPreCompile')
  const ownFinish = own ? renderer._finishPreCompile : undefined
  const finish = renderer._finishPreCompile
  renderer._finishPreCompile = function (this: CompilingRenderer) {
    finish.call(this)
    this.setRenderTarget(previous)
  }
  const sweep = sweepAfter(scene, lights)
  try {
    renderer.setRenderTarget(target)
    const done = renderer.compileAsync(root, view, proxy)
    renderer.setRenderTarget(previous)
    await done
  } finally {
    if (own) renderer._finishPreCompile = ownFinish as () => void
    else delete (renderer as Partial<CompilingRenderer>)._finishPreCompile
    sweep()
  }
}
