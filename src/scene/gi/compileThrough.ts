// Shaders made while the page goes on drawing: three's compileAsync, given what the frames draw with, so that it makes the very ones they
// ask for. Bounced light compiles through this (ddgiSystem), and what makes them where that is off (plainShapes).
import { DepthTexture, HalfFloatType, RenderTarget, type Camera, type Light, type Object3D, type Scene } from 'three'
import { sweepAfter } from '../afterCompile'

/** The parts of three's WebGPURenderer a compile ahead uses. */
export interface CompilingRenderer {
  /** `onProgress` hears of each thing that is done */
  compileAsync(scene: Object3D, camera: Camera, targetScene?: Scene | null, onProgress?: () => void): Promise<void>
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

/** v57 (SPEC v57 rule 56): a compile that has finished nothing for this long counts as lost, ms. A slow one finishes a shader now and then. */
export const LOST_MS = 8000

/** the ends of those that are lost, which may still come */
const lost = new Set<Promise<void>>()

/** Calls back once no lost compile can still use what it was given: at once if there is none, and never if one does not come back. */
export function onceNoneIsLost(callback: () => void): void {
  if (lost.size === 0) callback()
  else void Promise.all(lost).then(() => onceNoneIsLost(callback))
}

/**
 * Settles as the compile does, or fails once it is lost: whatever waits for its turn would else wait for ever, Bounced light with it.
 * Only time in which the page is shown counts: in a hidden one timers are held back, and a sound compile with them.
 */
function unlessLost(start: (beat: () => void) => Promise<void>): Promise<void> {
  return new Promise((resolve, reject) => {
    const page = typeof document === 'undefined' ? undefined : document
    let over = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const end = (how: () => void) => {
      over = true
      clearTimeout(timer)
      page?.removeEventListener('visibilitychange', beat)
      how()
    }
    const beat = () => {
      if (over) return
      clearTimeout(timer)
      timer = setTimeout(late, LOST_MS)
    }
    page?.addEventListener('visibilitychange', beat)
    beat()
    const run = start(beat)
    const ended = run.then(
      () => void lost.delete(ended),
      () => void lost.delete(ended),
    )
    function late() {
      if (page?.hidden) return beat()
      lost.add(ended)
      end(() => reject(new Error('A compile ahead did not come back')))
    }
    run.then(
      () => end(resolve),
      (error: unknown) => end(() => reject(error as Error)),
    )
  })
}

/** each renderer's end of a piece of a compile, wrapped once for all that run: a lost one may still come back beside the next */
const wrapped = new WeakMap<CompilingRenderer, { runs: number; previous: RenderTarget | null; undo: () => void }>()

/**
 * compileAsync sets the target before each piece of work and, after it, sets it to the target it was called with, then yields to the
 * page: the page's frames would draw into the compile's target. Each piece's end is wrapped here to put the page's target back. Hands
 * back the way out.
 */
function keepPageTarget(renderer: CompilingRenderer, previous: RenderTarget | null): () => void {
  let hook = wrapped.get(renderer)
  if (!hook) {
    const own = Object.prototype.hasOwnProperty.call(renderer, '_finishPreCompile')
    const finish = renderer._finishPreCompile
    const made = {
      runs: 0,
      previous,
      undo: () => {
        if (own) renderer._finishPreCompile = finish
        else delete (renderer as Partial<CompilingRenderer>)._finishPreCompile
      },
    }
    renderer._finishPreCompile = function (this: CompilingRenderer) {
      finish.call(this)
      this.setRenderTarget(made.previous)
    }
    wrapped.set(renderer, made)
    hook = made
  }
  const now = hook
  now.runs++
  now.previous = previous
  return () => {
    if (--now.runs > 0) return
    now.undo()
    wrapped.delete(renderer)
  }
}

/** the compile that runs, whoever's it is: two at once would share the renderer's compile state */
let running: Promise<void> | null = null

/**
 * One compile of `root` through `proxy` as `scene` is drawn, with `lights` after any found under root. `wanted` is asked once its turn has
 * come: whoever asked for it may be gone by then, and `target` with them. Tells whether it ran.
 */
export async function compileThrough(renderer: CompilingRenderer, scene: Scene, target: RenderTarget, root: Object3D, view: Camera, proxy: Scene, lights: Light[], wanted: () => boolean): Promise<boolean> {
  while (running) await running
  if (!wanted()) return false
  const run = unlessLost((beat) => compile(renderer, scene, target, root, view, proxy, lights, beat))
  const ended = run.then(
    () => undefined,
    () => undefined,
  )
  running = ended
  try {
    await run
    return true
  } finally {
    if (running === ended) running = null
  }
}

async function compile(renderer: CompilingRenderer, scene: Scene, target: RenderTarget, root: Object3D, view: Camera, proxy: Scene, lights: Light[], beat: () => void): Promise<void> {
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
  const unwrap = keepPageTarget(renderer, previous)
  const sweep = sweepAfter(scene, lights)
  try {
    renderer.setRenderTarget(target)
    const done = renderer.compileAsync(root, view, proxy, beat)
    renderer.setRenderTarget(previous)
    await done
  } finally {
    unwrap()
    sweep()
  }
}
