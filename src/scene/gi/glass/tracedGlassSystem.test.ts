// v35 traced glass, P4 (SPEC v35 rules 1, 6 and 7; design D): the switch with a stand-in host and frames called by
// hand. Off -> preparing -> switching -> on -> leaving -> off; only clear glass on traced panes is marked; a quick Off then
// On keeps the marks consistent; a compile overtaken by Off then On does nothing; Bounced light's leave takes today's
// glass back before the probes' light goes.
import { BoxGeometry, Group, Mesh, MeshStandardMaterial, PerspectiveCamera, RenderTarget, Scene, type Material, type Object3D } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_GLASS } from '../../../core/constants'
import { glassMaterial } from '../../../features/glass/glassMaterial'
import { compileThrough, LOST_MS, type CompilingRenderer } from '../compileThrough'
import { PROBE_MARK } from '../ddgiEnvironment'
import { DDGISystem } from '../ddgiSystem'
import { GLASS_MARK, GLASS_REFRESH, glassOutput, glassUniforms, noLayers, type GlassHost, type GlassViews, type TextureLayers } from './contract'
import { FREE_MS, GLASS_BATCH, LAYER_WAIT_MS, TracedGlassSystem } from './tracedGlassSystem'
import { glassUnitData, onePaneUnit, unitUserData } from './unitData'
import type { TracedGlassOutput } from './traceNodes'

const clear = glassMaterial(DEFAULT_GLASS)
const tinted = glassMaterial({ ...DEFAULT_GLASS, tint: 'green' })
const frosted = glassMaterial({ ...DEFAULT_GLASS, roughness: 0.6 })
const ribbed = glassMaterial({ ...DEFAULT_GLASS, pattern: 'ribs' })

let panes = 0
/** a pane drawn with `material`, on a one-pane unit (or a Block unit) */
function pane(material: Material, block = false) {
  const mesh = new Mesh(new BoxGeometry(0.8, 1, 0.01), material)
  const key = `u${++panes}`
  mesh.userData = unitUserData(block ? glassUnitData(key, 'block', 0, 0.08, 0.08) : onePaneUnit(key, 0.01))
  return mesh
}

const marked = (material: Material) => (material as unknown as Record<string, unknown>)[GLASS_MARK]

interface Stub {
  host: GlassHost & { engaged: boolean; glassWanted: boolean[]; compiles: Object3D[][]; finishCompile: (() => void) | null }
  views: { current: GlassViews | null }
  outputs: (TracedGlassOutput & { disposed: boolean })[]
  layers: (TextureLayers & { pending: number; disposed: boolean })[]
  attached: TextureLayers[]
  clock: { now: number }
}

/** A host that engages when told, has views when told, and compiles at once (or when `hold`, when finishCompile is called). */
function stub(hold = false): Stub {
  const views: Stub['views'] = { current: null }
  let compiling = Promise.resolve()
  const host: Stub['host'] = {
    volume: {} as never,
    uniforms: {} as never,
    lampData: new Float32Array(16),
    engaged: false,
    glassWanted: [],
    compiles: [],
    finishCompile: null,
    views: () => views.current,
    paneIndex: () => -1,
    setGlassWanted(on: boolean) {
      host.glassWanted.push(on)
    },
    queueRefresh() {},
    async runCompile(task) {
      const before = compiling
      let done = () => {}
      compiling = new Promise<void>((resolve) => (done = resolve))
      await before
      try {
        await task()
      } finally {
        done()
      }
    },
    async compileInto(root) {
      host.compiles.push([...root.children])
      if (hold) await new Promise<void>((resolve) => (host.finishCompile = resolve))
      return true
    },
  }
  return { host, views, outputs: [], layers: [], attached: [], clock: { now: 0 } }
}

function system(s: Stub, scene: Object3D) {
  return new TracedGlassSystem(s.host, {
    scene,
    attach: (layers) => s.attached.push(layers),
    layers: () => {
      const layers = { ...noLayers, pending: 0, disposed: false, dispose: () => (layers.disposed = true) }
      s.layers.push(layers)
      return layers
    },
    output: () => {
      const output = { token: `token-${s.outputs.length + 1}`, output: (_: unknown, base: never) => base, setMode() {}, mode: 0, disposed: false, dispose: () => (output.disposed = true) }
      s.outputs.push(output)
      return output as never
    },
    now: () => s.clock.now,
  })
}

const someViews = () => ({}) as GlassViews
/** lets the compile's task and its promise chain run */
const settle = () => new Promise((resolve) => setTimeout(resolve, 5))

/** frames until the phase is reached (at most 20), letting tasks run between them */
async function framesUntil(traced: TracedGlassSystem, phase: string) {
  for (let i = 0; i < 20 && traced.hook().phase !== phase; i++) {
    traced.frame()
    await settle()
  }
  expect(traced.hook().phase).toBe(phase)
}

/** Under fake timers: a compile, whoever's, that is given up as lost; what is handed back has it come back after all. */
async function loseOne(): Promise<() => void> {
  let comeBack = () => {}
  const renderer = { compileAsync: () => new Promise<void>((resolve) => (comeBack = resolve)), getRenderTarget: () => null, setRenderTarget() {}, _finishPreCompile() {} } as unknown as CompilingRenderer
  const run = compileThrough(renderer, new Scene(), new RenderTarget(1, 1), new Group(), new PerspectiveCamera(), new Scene(), [], () => true).then(() => 'made', () => 'lost')
  await vi.advanceTimersByTimeAsync(LOST_MS)
  expect(await run).toBe('lost')
  return comeBack
}

function house() {
  const scene = new Scene()
  const root = new Group()
  scene.add(root)
  const window = pane(clear)
  const block = pane(clear, true)
  const frost = pane(frosted)
  const ribs = pane(ribbed)
  const wall = new Mesh(new BoxGeometry(), new MeshStandardMaterial())
  root.add(window, block, frost, ribs, wall)
  scene.updateMatrixWorld(true)
  return { scene, root, window, block, frost, ribs, wall }
}

beforeEach(() => {
  glassUniforms.share.value = 0
  glassOutput.current = null
})
afterEach(() => {
  vi.useRealTimers()
  for (const material of [clear, tinted, frosted, ribbed]) {
    delete (material as unknown as Record<string, unknown>)[GLASS_MARK]
    delete (material as unknown as Record<string, unknown>)[GLASS_REFRESH]
  }
})

describe('the traced glass switch', () => {
  it('builds nothing until wanted: no layers, no output, no glass in the BVH', () => {
    const s = stub()
    const traced = system(s, house().scene)
    traced.frame()
    traced.setWanted(false)
    expect([s.layers.length, s.outputs.length, s.host.glassWanted.length, traced.hook().phase]).toEqual([0, 0, 0, 'off'])
    expect(glassOutput.current).toBeNull()
  })

  it('goes off, preparing, switching, on, leaving, off; share 1 only after every traced material is marked', async () => {
    const s = stub()
    const { scene } = house()
    const traced = system(s, scene)
    traced.setWanted(true)
    expect(s.host.glassWanted).toEqual([true])
    expect(s.attached).toEqual([s.layers[0]])
    expect(traced.hook().phase).toBe('preparing')
    // Waits for Bounced light engaged, then for the glass views.
    traced.frame()
    s.host.engaged = true
    traced.frame()
    expect(s.outputs).toHaveLength(0)
    s.views.current = someViews()
    traced.frame()
    // The output is live before the compile ahead marks anything with its token.
    expect(glassOutput.current).toBe(s.outputs[0])
    await settle()
    expect(traced.hook().compiled).toBe(true)
    expect(marked(clear)).toBeUndefined()
    traced.frame()
    expect(traced.hook().phase).toBe('switching')
    expect(glassUniforms.share.value).toBe(0)
    traced.frame()
    expect(marked(clear)).toBe('token-1')
    expect(glassUniforms.share.value).toBe(0)
    traced.frame()
    expect([traced.hook().phase, glassUniforms.share.value, traced.hook().switches]).toEqual(['on', 1, 1])

    traced.setWanted(false)
    // Today's glass in the same call, the marks a batch a frame after it.
    expect([traced.hook().phase, glassUniforms.share.value]).toEqual(['leaving', 0])
    expect(marked(clear)).toBe('token-1')
    traced.frame()
    expect(marked(clear)).toBeUndefined()
    traced.frame()
    expect(traced.hook().phase).toBe('off')
    expect(glassOutput.current).toBeNull()
    expect(s.outputs[0].disposed).toBe(true)
    expect(traced.hook().timeline.map((step) => step.phase)).toEqual(['preparing', 'switching', 'on', 'leaving', 'off'])
  })

  it('marks only the clear glass of traced panes: frosted, ribbed and the walls untouched; a Block pane shares the mark', async () => {
    const s = stub()
    const { scene, frost, ribs, wall, block } = house()
    const traced = system(s, scene)
    s.host.engaged = true
    s.views.current = someViews()
    traced.setWanted(true)
    await framesUntil(traced, 'on')
    expect(traced.hook().marked).toBe(1)
    expect(marked(clear)).toBe('token-1')
    // The Block unit's pane draws the same clear material: its pane record keeps today's output (design 0.1).
    expect(block.material).toBe(clear)
    for (const mesh of [frost, ribs, wall]) expect(marked(mesh.material as Material)).toBeUndefined()
  })

  it('compiles one copy per pipeline variant, marked for the probes and the glass (clone() copies neither)', async () => {
    const s = stub()
    const { scene, root } = house()
    ;(clear as unknown as Record<string, unknown>)[PROBE_MARK] = 'volume'
    const mirrored = pane(clear)
    mirrored.scale.x = -1
    root.add(mirrored, pane(clear), pane(tinted))
    scene.updateMatrixWorld(true)
    const traced = system(s, scene)
    s.host.engaged = true
    s.views.current = someViews()
    traced.setWanted(true)
    await framesUntil(traced, 'switching')
    // clear (as drawn, and mirrored) and tinted: three variants; the Block pane is a variant of clear as drawn.
    const copies = s.host.compiles[0] as Mesh[]
    expect(copies).toHaveLength(3)
    expect(traced.hook().variants).toBe(3)
    for (const copy of copies) {
      const material = copy.material as Material & Record<string, unknown>
      expect(material).not.toBe(clear)
      expect(material).not.toBe(tinted)
      expect(material[GLASS_MARK]).toBe('token-1')
      expect(material[GLASS_REFRESH]).toBe(glassUniforms.share)
    }
    expect((copies[0].material as unknown as Record<string, unknown>)[PROBE_MARK]).toBe('volume')
    const copy = clear.clone() as unknown as Record<string, unknown>
    expect([copy[GLASS_MARK], copy[PROBE_MARK], copy[GLASS_REFRESH]]).toEqual([undefined, undefined, undefined])
    delete (clear as unknown as Record<string, unknown>)[PROBE_MARK]
  })

  it('marks a batch a frame: materials until their meshes pass GLASS_BATCH', async () => {
    const s = stub()
    const scene = new Scene()
    const materials = Array.from({ length: 3 }, (_, i) => glassMaterial({ ...DEFAULT_GLASS, roughness: 0.01 * (i + 1) }))
    for (const material of materials) for (let i = 0; i < GLASS_BATCH / 2 + 1; i++) scene.add(pane(material))
    const traced = system(s, scene)
    s.host.engaged = true
    s.views.current = someViews()
    traced.setWanted(true)
    await framesUntil(traced, 'switching')
    const count = () => materials.filter((material) => marked(material) !== undefined).length
    traced.frame()
    expect(count()).toBe(1)
    traced.frame()
    expect(count()).toBe(2)
    traced.frame()
    expect([count(), glassUniforms.share.value]).toEqual([3, 0])
    traced.frame()
    expect(glassUniforms.share.value).toBe(1)
    traced.dispose()
    expect(count()).toBe(0)
  })

  it('waits for the texture layers, or LAYER_WAIT_MS', async () => {
    const s = stub()
    const traced = system(s, house().scene)
    s.host.engaged = true
    s.views.current = someViews()
    traced.setWanted(true)
    s.layers[0].pending = 3
    traced.frame()
    await settle()
    expect(s.host.compiles).toHaveLength(0)
    s.clock.now = LAYER_WAIT_MS - 1
    traced.frame()
    await settle()
    expect(s.host.compiles).toHaveLength(0)
    s.clock.now = LAYER_WAIT_MS
    traced.frame()
    await settle()
    expect(s.host.compiles).toHaveLength(1)
  })

  it('marks a new tint while on before its first draw (the frame before it is drawn)', async () => {
    const s = stub()
    const { scene, root } = house()
    const traced = system(s, scene)
    s.host.engaged = true
    s.views.current = someViews()
    traced.setWanted(true)
    await framesUntil(traced, 'on')
    const edited = pane(tinted)
    root.add(edited)
    // DDGI calls frame() before the effects draw: the tint is marked in the frame it first draws in.
    traced.frame()
    expect(marked(tinted)).toBe('token-1')
    expect(traced.hook().marked).toBe(2)
    expect(glassUniforms.share.value).toBe(1)
  })

  it('a quick Off then On within the leave keeps the marks consistent, with the same output', async () => {
    const s = stub()
    const { scene, root } = house()
    root.add(pane(tinted))
    const traced = system(s, scene)
    s.host.engaged = true
    s.views.current = someViews()
    traced.setWanted(true)
    await framesUntil(traced, 'on')
    traced.setWanted(false)
    // One tiny batch of the leave: both materials have one or two meshes, so the first frame takes both. Hold it off
    // by turning on again at once.
    traced.setWanted(true)
    expect(traced.hook().phase).toBe('preparing')
    expect([marked(clear), marked(tinted)]).toEqual(['token-1', 'token-1'])
    await framesUntil(traced, 'on')
    expect([marked(clear), marked(tinted)]).toEqual(['token-1', 'token-1'])
    expect(s.outputs).toHaveLength(1)
    expect(glassOutput.current).toBe(s.outputs[0])
    expect(glassUniforms.share.value).toBe(1)
    // And Off, one frame of the leave, On again: what was unmarked is marked again, nothing marked twice over.
    traced.setWanted(false)
    traced.frame()
    expect([marked(clear), marked(tinted)]).toEqual([undefined, undefined])
    traced.setWanted(true)
    await framesUntil(traced, 'on')
    expect([marked(clear), marked(tinted), traced.hook().marked]).toEqual(['token-1', 'token-1', 2])
  })

  it('a compile overtaken by Off then On neither counts as done nor starts a switch', async () => {
    const s = stub(true)
    const traced = system(s, house().scene)
    s.host.engaged = true
    s.views.current = someViews()
    traced.setWanted(true)
    traced.frame()
    await settle()
    expect(s.host.compiles).toHaveLength(1)
    traced.setWanted(false)
    traced.setWanted(true)
    s.host.finishCompile?.()
    await settle()
    expect(traced.hook().compiled).toBe(false)
    traced.frame()
    expect(traced.hook().phase).toBe('preparing')
    expect(marked(clear)).toBeUndefined()
    // The turning on now compiles for itself.
    await settle()
    expect(s.host.compiles).toHaveLength(2)
    s.host.finishCompile?.()
    await framesUntil(traced, 'on')
    expect(traced.hook().compiled).toBe(true)
    expect(marked(clear)).toBe(s.outputs.at(-1)!.token)
  })

  it('follows a new views object with a new output, marking again for it', async () => {
    const s = stub()
    const traced = system(s, house().scene)
    s.host.engaged = true
    s.views.current = someViews()
    traced.setWanted(true)
    await framesUntil(traced, 'on')
    s.views.current = someViews()
    traced.frame()
    expect(s.outputs).toHaveLength(2)
    expect(s.outputs[0].disposed).toBe(true)
    expect(glassOutput.current).toBe(s.outputs[1])
    expect(marked(clear)).toBe('token-2')
  })

  it('lets the layers and the BVH glass go FREE_MS after Off, not if turned on again before', async () => {
    vi.useFakeTimers()
    const s = stub()
    const traced = system(s, house().scene)
    traced.setWanted(true)
    traced.setWanted(false)
    expect(traced.hook().phase).toBe('off')
    vi.advanceTimersByTime(FREE_MS - 1)
    traced.setWanted(true)
    traced.setWanted(false)
    vi.advanceTimersByTime(FREE_MS - 1)
    expect(s.layers[0].disposed).toBe(false)
    vi.advanceTimersByTime(1)
    expect(s.layers[0].disposed).toBe(true)
    // (DDGI ignores a repeat of setGlassWanted)
    expect(s.host.glassWanted).toEqual([true, true, false])
    expect(s.attached).toEqual([s.layers[0], noLayers])
    // On again: new layers (a disposed one stays empty).
    traced.setWanted(true)
    expect(s.layers).toHaveLength(2)
    expect(s.attached.at(-1)).toBe(s.layers[1])
  })

  it('frees nothing that a compile given up as lost was given, until that comes back', async () => {
    vi.useFakeTimers()
    const comeBack = await loseOne()
    vi.useRealTimers()

    const s = stub()
    const traced = system(s, house().scene)
    s.host.engaged = true
    s.views.current = someViews()
    traced.setWanted(true)
    await framesUntil(traced, 'on')
    const copy = (s.host.compiles[0][0] as Mesh).material as Material
    const freed = vi.spyOn(copy, 'dispose')
    s.views.current = someViews()
    traced.frame()
    traced.dispose()
    await settle()
    const gone = () => [freed.mock.calls.length > 0, ...s.outputs.map(({ disposed }) => disposed), s.layers[0].disposed]
    expect(gone()).toEqual([false, false, false, false])
    comeBack()
    await settle()
    expect(gone()).toEqual([true, true, true, true])
  })

  it('nor as it makes its own anew, after Bounced light was off for a moment', async () => {
    const s = stub()
    const traced = system(s, house().scene)
    s.host.engaged = true
    s.views.current = someViews()
    traced.setWanted(true)
    await framesUntil(traced, 'on')
    const freed = vi.spyOn((s.host.compiles[0][0] as Mesh).material as Material, 'dispose')
    vi.useFakeTimers()
    const comeBack = await loseOne()
    vi.useRealTimers()
    traced.beforeLeave()
    await framesUntil(traced, 'on')
    expect(s.host.compiles).toHaveLength(2)
    expect(freed).not.toHaveBeenCalled()
    comeBack()
    await settle()
    expect(freed).toHaveBeenCalledTimes(1)
    traced.dispose()
  })

  it('and its layers neither, FREE_MS after Off', async () => {
    vi.useFakeTimers()
    const comeBack = await loseOne()
    const s = stub()
    const traced = system(s, house().scene)
    traced.setWanted(true)
    traced.setWanted(false)
    await vi.advanceTimersByTimeAsync(FREE_MS)
    expect(s.layers[0].disposed).toBe(false)
    comeBack()
    await vi.advanceTimersByTimeAsync(1)
    expect(s.layers[0].disposed).toBe(true)
  })

  it("Bounced light's leave: today's glass and no marks in that call; still wanted, it switches again once engaged", async () => {
    const s = stub()
    const traced = system(s, house().scene)
    s.host.engaged = true
    s.views.current = someViews()
    traced.setWanted(true)
    await framesUntil(traced, 'on')
    s.host.engaged = false
    traced.beforeLeave()
    expect([glassUniforms.share.value, marked(clear), glassOutput.current]).toEqual([0, undefined, null])
    expect(traced.hook().phase).toBe('preparing')
    traced.frame()
    expect(traced.hook().phase).toBe('preparing')
    s.host.engaged = true
    await framesUntil(traced, 'on')
    expect([glassUniforms.share.value, marked(clear)]).toEqual([1, 'token-2'])
  })

  it("sets share 0 before DDGI's probeShare 0, in the leave's own call", async () => {
    const scene = new Scene()
    const ddgi = new DDGISystem({ library: { materialNodes: new Map() }, compute() {} } as never, scene, { content: () => null })
    const traced = new TracedGlassSystem(ddgi, { scene, attach: (layers) => ddgi.attachGlass(traced, layers), layers: () => noLayers })
    ddgi.attachGlass(traced)
    ddgi.setEnabled(true)
    traced.setWanted(true)
    ddgi.uniforms.probeShare.value = 1
    glassUniforms.share.value = 1
    const seen: number[] = []
    const leave = traced.beforeLeave.bind(traced)
    traced.beforeLeave = () => {
      seen.push(ddgi.uniforms.probeShare.value)
      leave()
      seen.push(glassUniforms.share.value, ddgi.uniforms.probeShare.value)
    }
    ddgi.setEnabled(false)
    expect(seen).toEqual([1, 0, 1])
    expect(ddgi.uniforms.probeShare.value).toBe(0)
    ddgi.dispose()
  })
})
