// v35 traced glass, P4 (SPEC v35 rules 1, 6 and 7; design D): the switch. Turning Traced glass on, after Bounced light
// has engaged: the texture layers fill, the traced shaders are compiled ahead (never in a frame), the house's clear
// glass materials are marked a batch a frame, and only then does the traced colour come in, in one frame
// (glassUniforms.share 1). Turning it off: share 0 in that frame (exactly today's picture), then the marks go a batch a
// frame. Made with DDGI's system (DDGI.tsx) and attached to it; it reaches DDGI only through GlassHost.
// Lazy (rule 7): until it is first wanted nothing of it exists but this object; 60 s after it is turned off, the
// texture layers and the BVH's glass (the proxy, its records and the shading buffer) are let go again.
import type { Material, Mesh, Object3D } from 'three'
import { Group, Scene } from 'three'
import { paneKind } from '../../../features/glass/glassMaterial'
import { onceNoneIsLost } from '../compileThrough'
import { PROBE_MARK } from '../ddgiEnvironment'
import {
  glassOutput,
  glassUniforms,
  markGlass,
  noLayers,
  PANE_TRACED,
  unmarkGlass,
  type GlassClient,
  type GlassHost,
  type GlassViews,
  type TextureLayers,
} from './contract'
import { textureLayers } from './textureLayers'
import { makeGlassOutput, type TracedGlassOutput } from './traceNodes'

/** the meshes whose render data a frame of the switch makes again at most (as DDGI's SWITCH_BATCH), a material at least */
export const GLASS_BATCH = 60
/** how long the switch waits for the texture layers before marking anyway (design D2; records still pending are held) */
export const LAYER_WAIT_MS = 2000
/** how long after turning off the texture layers and the BVH's glass are kept for a quick On again */
export const FREE_MS = 60_000

export type TracedGlassPhase = 'off' | 'preparing' | 'switching' | 'on' | 'leaving'

/** What DDGI.tsx hands the traced system (and the tests their stand-ins). */
export interface TracedGlassOptions {
  /** where the house's glass is drawn: the switch marks the clear glass materials it finds there */
  scene: Object3D
  /** gives DDGI the layers its hit records read (DDGISystem.attachGlass with this system and `layers`) */
  attach(layers: TextureLayers): void
  /** new texture layers (textureLayers, which allocates nothing until read) */
  layers?: () => TextureLayers
  /** the traced output for these layers (makeGlassOutput) */
  output?: (host: GlassHost, layers: TextureLayers) => TracedGlassOutput
  now?: () => number
}

/** window.__ddgi.glass: the switch's state for the harness, and the output's debug view */
export interface TracedGlassHook {
  readonly phase: TracedGlassPhase
  readonly wanted: boolean
  readonly share: number
  /** materials marked with the live output's token */
  readonly marked: number
  /** the compile ahead of this turning on has ended */
  readonly compiled: boolean
  readonly lastCompileMs: number
  /** pipeline variants the last compile ahead compiled (one copy each) */
  readonly variants: number
  /** turnings on that reached share 1 */
  readonly switches: number
  readonly lastError: string | null
  /** each phase entered, with performance.now(), the last 64 */
  readonly timeline: { phase: TracedGlassPhase; at: number }[]
  /** GLASS_MODE (traceNodes.ts) */
  setMode(mode: number): void
  readonly mode: number
}

const TIMELINE = 64

/** A task of its own (not a microtask): the compile ahead never starts inside a frame. */
const nextTask = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

/** the one material a mesh draws with, or null (glass panes have one: see giSource's glassPanes) */
const singleMaterial = (mesh: Mesh): Material | null => (Array.isArray(mesh.material) || !mesh.material ? null : mesh.material)

/**
 * Roughly the key of the pipeline a mesh draws its material with, past the material's own settings: three keys it by
 * the geometry's attributes, the instancing, the handedness of its placement (the front face's winding) and the shadows.
 */
function variantKey(mesh: Mesh, material: Material): string {
  const instanced = (mesh as Mesh & { isInstancedMesh?: boolean }).isInstancedMesh === true
  const attributes = Object.keys(mesh.geometry.attributes).sort().join(',')
  const mirrored = mesh.matrixWorld.determinant() < 0
  return `${material.uuid}|${instanced}|${mirrored}|${mesh.receiveShadow}|${mesh.castShadow}|${attributes}`
}

/**
 * The traced glass's switch (design D), as DDGISystem calls it (GlassClient) and DDGI.tsx drives it (setWanted).
 * Phases, as Bounced light's: off -> preparing -> switching -> on -> leaving -> off.
 * - preparing: waits for Bounced light engaged, the BVH with the glass proxy live (host.views()) and the texture layers
 *   filled (or LAYER_WAIT_MS), then compiles ahead in a task of its own;
 * - switching: marks the traced materials a batch a frame (share still 0: today's picture), then share 1;
 * - on: a traced material new to the scene (an edit's tint) is marked before its first draw;
 * - leaving: share 0 at once, the marks off a batch a frame, then the output and the compile's copies go.
 */
export class TracedGlassSystem implements GlassClient {
  private wanted = false
  private phase: TracedGlassPhase = 'off'
  /** counts the turnings on and off: a compile belongs to the one it started in, and a stale one does nothing */
  private generation = 0
  private disposed = false
  private layers: TextureLayers | null = null
  private output: TracedGlassOutput | null = null
  /** the views the output's shaders were built on: a new views object needs a new output (traceNodes) */
  private outputViews: GlassViews | null = null
  /** the materials marked with the output's token */
  private readonly marked = new Set<Material>()
  /** what the switch (marking) or the leave (unmarking) still has to do, a batch a frame */
  private queue: Material[] = []
  /** when preparing first found Bounced light engaged and the glass views live */
  private readySince: number | null = null
  private compiling = false
  private compiled = false
  /** the compile ahead running now, settled (never rejects); its copies are freed only after it */
  private compileRun: Promise<void> | null = null
  private copies: { meshes: Object3D[]; materials: Material[] } | null = null
  private proxy: Scene | null = null
  private freeTimer: ReturnType<typeof setTimeout> | null = null
  private readonly makeLayers: () => TextureLayers
  private readonly makeOutput: (host: GlassHost, layers: TextureLayers) => TracedGlassOutput
  private readonly now: () => number
  private lastCompileMs = 0
  private variants = 0
  private switches = 0
  private lastError: string | null = null
  private readonly timeline: { phase: TracedGlassPhase; at: number }[] = []

  constructor(
    private readonly host: GlassHost,
    private readonly options: TracedGlassOptions,
  ) {
    this.makeLayers = options.layers ?? textureLayers
    this.makeOutput = options.output ?? makeGlassOutput
    this.now = options.now ?? (() => performance.now())
  }

  /**
   * Whether Traced glass acts (tracedGlassActs: the setting On, Bounced light On, New, WebGPU). On: the BVH takes the
   * glass from DDGI's next build, and the switch starts once Bounced light has engaged. Off: share 0 in this call.
   */
  setWanted(on: boolean) {
    if (this.disposed || on === this.wanted) return
    this.wanted = on
    this.generation++
    this.compiled = false
    if (on) {
      if (this.freeTimer !== null) clearTimeout(this.freeTimer)
      this.freeTimer = null
      if (!this.layers) {
        this.layers = this.makeLayers()
        this.options.attach(this.layers)
      }
      this.host.setGlassWanted(true)
      this.readySince = null
      // Turned on again while leaving: the materials still marked stay marked, the switch marks the rest.
      if (this.phase === 'off' || this.phase === 'leaving') this.enter('preparing')
      this.queue = []
      return
    }
    glassUniforms.share.value = 0
    if (this.phase === 'off') {
      this.scheduleFree()
    } else if (this.marked.size === 0) {
      this.queue = []
      this.finishLeave()
    } else {
      this.queue = [...this.marked]
      this.enter('leaving')
    }
  }

  /** v51: on its way on or off, which only frames bring to an end (none that has failed). */
  get busy(): boolean {
    return this.lastError === null && this.phase !== 'off' && this.phase !== 'on'
  }

  /** GlassClient: each traced frame of Bounced light's, before the frame is drawn. */
  frame() {
    if (this.disposed) return
    if (this.phase === 'preparing') this.prepare()
    else if (this.phase === 'switching') this.switchStep()
    else if (this.phase === 'on') this.follow()
    else if (this.phase === 'leaving') this.leaveStep()
  }

  /** GlassClient: the preparing phase reads host.engaged each frame; this only restarts the layers' wait from now. */
  afterEngage() {
    this.readySince = null
  }

  /**
   * GlassClient: Bounced light turning off. Today's glass in this same call (share 0, before DDGI's probeShare 0) and
   * every mark off at once: DDGI's frames stop here, and its own leave makes the meshes' render data again. Still
   * wanted (the view unmounted with both On), the switch starts again once Bounced light is back.
   */
  beforeLeave() {
    glassUniforms.share.value = 0
    this.generation++
    this.compiled = false
    this.queue = []
    for (const material of this.marked) unmarkGlass(material)
    this.marked.clear()
    if (this.phase === 'off') return
    this.finishLeave()
    if (this.wanted) {
      this.readySince = null
      this.enter('preparing')
    }
  }

  /** GlassClient: DDGI's system is being freed: everything of the traced glass goes. */
  dispose() {
    if (this.disposed) return
    glassUniforms.share.value = 0
    for (const material of this.marked) unmarkGlass(material)
    this.marked.clear()
    this.queue = []
    this.dropOutput()
    this.afterCompile(() => this.releaseCopies())
    if (this.freeTimer !== null) clearTimeout(this.freeTimer)
    this.freeTimer = null
    const layers = this.layers
    this.afterCompile(() => layers?.dispose())
    this.layers = null
    this.disposed = true
    this.generation++
    this.phase = 'off'
  }

  hook(): TracedGlassHook {
    // eslint-disable-next-line @typescript-eslint/no-this-alias -- the hook's getters read this system's live state
    const system = this
    return {
      get phase() {
        return system.phase
      },
      get wanted() {
        return system.wanted
      },
      get share() {
        return glassUniforms.share.value
      },
      get marked() {
        return system.marked.size
      },
      get compiled() {
        return system.compiled
      },
      get lastCompileMs() {
        return system.lastCompileMs
      },
      get variants() {
        return system.variants
      },
      get switches() {
        return system.switches
      },
      get lastError() {
        return system.lastError
      },
      get timeline() {
        return [...system.timeline]
      },
      setMode(mode: number) {
        glassUniforms.mode.value = mode
      },
      get mode() {
        return glassUniforms.mode.value
      },
    }
  }

  private enter(phase: TracedGlassPhase) {
    this.phase = phase
    this.timeline.push({ phase, at: this.now() })
    if (this.timeline.length > TIMELINE) this.timeline.shift()
  }

  /**
   * preparing: Bounced light engaged (its own compile ahead done: two at once share the renderer's state), the BVH with
   * the proxy live, the layers filled or waited for, then the compile ahead; the switch starts the frame after it ends.
   */
  private prepare() {
    if (!this.host.engaged || this.compiling) return
    const views = this.host.views()
    const layers = this.layers
    if (!views || !layers) return
    const now = this.now()
    this.readySince ??= now
    if (layers.pending > 0 && now - this.readySince < LAYER_WAIT_MS) return
    if (this.compiled) this.startSwitch(views)
    else this.startCompile(views)
  }

  /**
   * The output for these views, set live before anything is marked or compiled with its token (a material marked for
   * no live output builds today's shader). A new views object (the BVH's glass made again) needs a new output, and the
   * materials marked for the old one are marked for the new one.
   */
  private ensureOutput(views: GlassViews): TracedGlassOutput {
    if (this.output && this.outputViews === views) return this.output
    const old = this.output
    const output = this.makeOutput(this.host, this.layers ?? noLayers)
    this.output = output
    this.outputViews = views
    glassOutput.current = output
    for (const material of this.marked) markGlass(material, output.token)
    if (old) this.afterCompile(() => old.dispose())
    return output
  }

  /** The output gone: no shader is built for its token again. */
  private dropOutput() {
    const output = this.output
    if (output && glassOutput.current === output) glassOutput.current = null
    // freed once a compile ahead running with it has settled (as DDGI's dispose waits for its own)
    if (output) this.afterCompile(() => output.dispose())
    this.output = null
    this.outputViews = null
  }

  /**
   * The compile ahead (design D2), in a task of its own and through host.runCompile (one compile at a time). One that a
   * turning off (and maybe on again) has overtaken neither counts as done nor starts a switch: the turning on now
   * compiles for itself once it has ended.
   */
  private startCompile(views: GlassViews) {
    this.compiling = true
    const generation = this.generation
    const current = () => !this.disposed && this.wanted && generation === this.generation
    const output = this.ensureOutput(views)
    const start = this.now()
    const run = nextTask()
      .then(() => this.host.runCompile(async () => (current() ? this.compileAhead(output, current) : undefined)))
      .then(() => {
        if (!current()) return
        this.lastCompileMs = this.now() - start
        this.compiled = true
      })
      .catch((error: unknown) => {
        if (!current()) return
        // The switch then compiles as it goes: slower, but the picture is right.
        this.lastError = error instanceof Error ? error.message : String(error)
        this.compiled = true
      })
      .finally(() => {
        this.compiling = false
        if (this.compileRun === run) this.compileRun = null
      })
    this.compileRun = run
  }

  /**
   * One copy of a pane per pipeline variant of the traced materials (variantKey), each with a copy of its material
   * marked as the material will be once the switch marks it: Bounced light's PROBE_MARK as the material has it, and
   * GLASS_MARK with GLASS_REFRESH (material.clone() copies none of them). Compiled through a stand-in scene with the
   * real lights and environment, into the effects' target (host.compileInto). The copies stay while on, which keeps
   * the traced shaders cached for a pane that mounts later; they go after the leave's last batch.
   */
  private async compileAhead(output: TracedGlassOutput, current: () => boolean) {
    this.releaseCopies()
    const traced = this.tracedMaterials()
    const variants = new Map<string, Mesh>()
    this.options.scene.traverseVisible((object) => {
      const mesh = object as Mesh & { isSkinnedMesh?: boolean; isBatchedMesh?: boolean }
      const material = mesh.isMesh && !mesh.isSkinnedMesh && !mesh.isBatchedMesh ? singleMaterial(mesh) : null
      if (!material || !traced.has(material)) return
      const key = variantKey(mesh, material)
      if (!variants.has(key)) variants.set(key, mesh)
    })
    const copied = new Map<Material, Material>()
    const root = new Group()
    root.matrixWorldAutoUpdate = false
    for (const mesh of variants.values()) {
      const material = mesh.material as Material
      let copy = copied.get(material)
      if (!copy) {
        copy = material.clone()
        const probes = (material as unknown as Record<string, unknown>)[PROBE_MARK]
        if (probes !== undefined) (copy as unknown as Record<string, unknown>)[PROBE_MARK] = probes
        markGlass(copy, output.token)
        copied.set(material, copy)
      }
      const pane = mesh.clone(false) as Mesh
      pane.material = copy
      // Where the pane is (its handedness is part of the pipeline's key), and compiled wherever the camera looks.
      pane.matrixAutoUpdate = false
      pane.matrix.copy(mesh.matrixWorld)
      pane.matrixWorld.copy(mesh.matrixWorld)
      pane.frustumCulled = false
      root.children.push(pane)
    }
    this.copies = { meshes: [...root.children], materials: [...copied.values()] }
    this.variants = variants.size
    if (variants.size === 0 || !current()) return
    this.proxy ??= new Scene()
    await this.host.compileInto(root, this.proxy)
  }

  /**
   * The compile's copies freed: three frees what it made for them (the real panes keep the shaders they use). Not while a compile that was
   * given up may still come back and go on with them (SPEC v57 rule 56).
   */
  private releaseCopies() {
    const { copies } = this
    if (!copies) return
    this.copies = null
    onceNoneIsLost(() => {
      for (const mesh of copies.meshes) mesh.dispatchEvent({ type: 'dispose' })
      for (const material of copies.materials) material.dispose()
    })
  }

  /** Runs once no compile ahead can use what it was given: the one running now has settled (at once if none is), and none is lost. */
  private afterCompile(callback: () => void) {
    if (this.compileRun) void this.compileRun.then(() => onceNoneIsLost(callback))
    else onceNoneIsLost(callback)
  }

  /**
   * The materials drawn on a traced pane now (paneKind TRACED: clear glass on a flat, non-Block unit). Marked per
   * material: a pass-through pane sharing one (a Block unit's clear glass) keeps today's output through its pane record.
   */
  private tracedMaterials(): Set<Material> {
    const traced = new Set<Material>()
    this.options.scene.traverseVisible((object) => {
      const mesh = object as Mesh
      const material = mesh.isMesh ? singleMaterial(mesh) : null
      if (material && !traced.has(material) && paneKind(mesh, material) === PANE_TRACED) traced.add(material)
    })
    return traced
  }

  /** How many shown meshes draw each of `materials` (what a mark makes three build again). */
  private meshCounts(materials: Iterable<Material>): Map<Material, number> {
    const counts = new Map<Material, number>()
    for (const material of materials) counts.set(material, 0)
    this.options.scene.traverseVisible((object) => {
      const mesh = object as Mesh
      const material = mesh.isMesh ? singleMaterial(mesh) : null
      const count = material ? counts.get(material) : undefined
      if (material && count !== undefined) counts.set(material, count + 1)
    })
    return counts
  }

  /**
   * The next batch of the queue: materials until their meshes would pass GLASS_BATCH, one at least. A mark changes the
   * material's shader key and version, so three makes every mesh's render data drawn with it again at its next draw,
   * finding the shaders compiled ahead; the batch keeps that work to about one of Bounced light's batches a frame.
   */
  private nextBatch(): Material[] {
    const counts = this.meshCounts(this.queue)
    let meshes = 0
    let taken = 0
    while (taken < this.queue.length) {
      const count = counts.get(this.queue[taken]) ?? 0
      if (taken > 0 && meshes + count > GLASS_BATCH) break
      meshes += count
      taken++
    }
    return this.queue.splice(0, taken)
  }

  /** switching: every traced material not yet marked for this output goes in the queue. */
  private startSwitch(views: GlassViews) {
    // Every material in `marked` carries the output's token: ensureOutput marks them again for a new one.
    this.ensureOutput(views)
    this.queue = [...this.tracedMaterials()].filter((material) => !this.marked.has(material))
    this.enter('switching')
  }

  /** A batch marked a frame; the frame after the last, share 1 (the traced colour, in one frame). */
  private switchStep() {
    const output = this.followViews()
    if (!output) return
    if (this.queue.length > 0) {
      for (const material of this.nextBatch()) this.mark(material, output)
      return
    }
    // A traced material that appeared during the switch is marked now, before its first draw.
    if (this.markNew(output) > 0) return
    glassUniforms.share.value = 1
    this.switches++
    this.enter('on')
  }

  /** on: the output follows the views, and a new traced material (an edit's tint) is marked before its first draw. */
  private follow() {
    const output = this.followViews()
    if (output) this.markNew(output)
  }

  /** The live output for the views now (a new one for new views); null while the BVH has no glass views. */
  private followViews(): TracedGlassOutput | null {
    const views = this.host.views()
    return views ? this.ensureOutput(views) : this.output
  }

  /** Marks the traced materials not marked yet; returns how many. About as cheap as DDGI's followMaterials. */
  private markNew(output: TracedGlassOutput): number {
    let marked = 0
    for (const material of this.tracedMaterials()) {
      if (this.marked.has(material)) continue
      this.mark(material, output)
      marked++
    }
    return marked
  }

  private mark(material: Material, output: TracedGlassOutput) {
    markGlass(material, output.token)
    this.marked.add(material)
  }

  /** leaving: a batch unmarked a frame (share is 0, so a marked pane draws today's picture), then the end. */
  private leaveStep() {
    if (this.queue.length > 0) {
      for (const material of this.nextBatch()) {
        unmarkGlass(material)
        this.marked.delete(material)
      }
      return
    }
    // Marked since the leave began: none should be, but none is left behind.
    for (const material of this.marked) unmarkGlass(material)
    this.marked.clear()
    this.finishLeave()
  }

  /** Off: the output and the compile's copies go, and the layers and the BVH's glass after FREE_MS. */
  private finishLeave() {
    this.dropOutput()
    this.afterCompile(() => {
      if (this.phase === 'off' || this.disposed) this.releaseCopies()
    })
    this.enter('off')
    if (!this.wanted) this.scheduleFree()
  }

  private scheduleFree() {
    if (this.freeTimer !== null || !this.layers) return
    this.freeTimer = setTimeout(() => {
      this.freeTimer = null
      if (this.wanted || this.disposed || this.phase !== 'off') return
      this.host.setGlassWanted(false)
      this.options.attach(noLayers)
      const { layers } = this
      this.afterCompile(() => layers?.dispose())
      this.layers = null
      this.proxy = null
    }, FREE_MS)
  }
}
