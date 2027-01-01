// v29 DDGI: turning the probes on and off in any order, at any phase. three's node library must hold three's own
// material classes when no system is on and the live system's when one is (a system still leaving must not write its
// "before" over the next one's), a compile ahead left over from an earlier turning on must not start a switch, what a
// compile draws with is freed only after it, and meshes queued to be made again are never dropped.
import { BoxGeometry, DirectionalLight, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, PerspectiveCamera, Scene, type Material, type RenderTarget } from 'three'
import { float } from 'three/tsl'
import type { NodeBuilder } from 'three/webgpu'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LOST_MS } from './compileThrough'
import { DDGIEnvironmentNode, PROBE_MARK } from './ddgiEnvironment'
import { DDGISystem } from './ddgiSystem'

/** stands in for three's MeshStandardNodeMaterial and MeshPhysicalNodeMaterial in the stub library */
class ThreeStandard {}
class ThreePhysical {}

/** What the tests reach inside a system for: its phase and the steps the page's frames take. */
interface Inside {
  phase: 'off' | 'warming' | 'switching' | 'on' | 'leaving'
  warm: number
  refreshing: Mesh[]
  copies: { meshes: unknown[]; materials: Material[] } | null
  startSwitch(): void
  followMaterials(): void
  advanceSwitch(): void
}
const inside = (system: DDGISystem) => system as unknown as Inside

function setup(meshes = 300) {
  const library = { materialNodes: new Map<string, unknown>([['MeshStandardMaterial', ThreeStandard], ['MeshPhysicalMaterial', ThreePhysical]]) }
  const renderer = { library, compute() {} }
  const scene = new Scene()
  const geometry = new BoxGeometry()
  const materials: MeshStandardMaterial[] = []
  for (let i = 0; i < meshes; i++) {
    const material = new MeshStandardMaterial()
    materials.push(material)
    scene.add(new Mesh(geometry, material))
  }
  const make = () => new DDGISystem(renderer as never, scene, { content: () => null })
  const live = () => library.materialNodes.get('MeshStandardMaterial')
  const physical = () => library.materialNodes.get('MeshPhysicalMaterial')
  return { library, renderer, scene, materials, make, live, physical }
}

/** Switched on all the way, as the frames would after the warm-up and the compile (without the GPU). */
function engage(system: DDGISystem) {
  system.setEnabled(true)
  const s = inside(system)
  s.startSwitch()
  s.followMaterials()
  s.refreshing = []
  s.phase = 'on'
}

const waitFor = async (done: () => boolean, ms = 2000) => {
  const end = Date.now() + ms
  while (!done()) {
    if (Date.now() > end) throw new Error('timed out')
    await new Promise((resolve) => setTimeout(resolve, 5))
  }
}

/**
 * Whether the class the library hands out now builds this material (as three copies its properties onto the node
 * material) with `system`'s probes.
 */
function takesProbesOf(live: unknown, material: Material, system: DDGISystem): boolean {
  if (typeof live !== 'function' || live === ThreeStandard) return false
  const node = new (live as new () => Record<string, unknown> & { setupEnvironment(builder: NodeBuilder): unknown })()
  node[PROBE_MARK] = (material as unknown as Record<string, unknown>)[PROBE_MARK]
  const environment = node.setupEnvironment({ environmentNode: float(1) } as unknown as NodeBuilder)
  return environment instanceof DDGIEnvironmentNode && (environment as unknown as { volume: unknown }).volume === system.volume
}

describe("three's material classes", () => {
  it('Off then On while the old system is still leaving: the new one keeps its classes, and its materials take its probes', async () => {
    const { make, live, physical, materials } = setup()
    const a = make()
    engage(a)
    // The setting turned Off: the view unmounts and lets the system go once it is off (DDGI.tsx letGo).
    a.disposeOnceOff()
    expect(inside(a).phase).toBe('leaving')
    // On again a frame later: a new system, as nothing is kept.
    const b = make()
    b.setEnabled(true)
    const bClass = live()
    expect(bClass).not.toBe(ThreeStandard)
    await waitFor(() => inside(a).phase === 'off')
    expect(live()).toBe(bClass)
    expect(physical()).not.toBe(ThreePhysical)
    engage(b)
    expect(takesProbesOf(live(), materials[0], b)).toBe(true)
    expect(takesProbesOf(live(), materials[0], a)).toBe(false)
    b.dispose()
    expect(live()).toBe(ThreeStandard)
    expect(physical()).toBe(ThreePhysical)
  })

  it('On, Off, On during the warm-up, one system or two: the live one holds the library', async () => {
    const { make, live, physical, materials } = setup(20)
    const a = make()
    a.setEnabled(true)
    const aClass = live()
    a.setEnabled(false)
    // Nothing was switched yet, so the leave ends at once and three's classes are back.
    expect(inside(a).phase).toBe('off')
    expect(live()).toBe(ThreeStandard)
    a.setEnabled(true)
    expect(live()).toBe(aClass)
    engage(a)
    expect(takesProbesOf(live(), materials[3], a)).toBe(true)
    // During the warm-up again, the setting Off and On: a new system.
    a.setEnabled(false)
    a.setEnabled(true)
    expect(inside(a).phase).toBe('warming')
    a.disposeOnceOff()
    const b = make()
    b.setEnabled(true)
    await waitFor(() => inside(a).phase === 'off')
    a.dispose()
    expect(live()).not.toBe(aClass)
    engage(b)
    expect(takesProbesOf(live(), materials[3], b)).toBe(true)
    b.dispose()
    expect([live(), physical()]).toEqual([ThreeStandard, ThreePhysical])
  })

  it('unmount and remount during the switch: the kept system comes back with its classes; the setting Off and On gives a new one', async () => {
    const { make, live, materials } = setup()
    const a = make()
    a.setEnabled(true)
    const aClass = live()
    const s = inside(a)
    s.startSwitch()
    s.followMaterials()
    s.phase = 'switching'
    // Unmount (Plan): kept, turned off mid-switch. Remount: the same system on again.
    a.setEnabled(false)
    expect(s.phase).toBe('leaving')
    a.setEnabled(true)
    expect(s.phase).toBe('warming')
    expect(live()).toBe(aClass)
    await new Promise((resolve) => setTimeout(resolve, 200))
    expect(live()).toBe(aClass)
    engage(a)
    expect(takesProbesOf(live(), materials[0], a)).toBe(true)
    // Unmount with the setting Off mid-switch, then On: a new system while the old one leaves.
    s.startSwitch()
    s.phase = 'switching'
    a.disposeOnceOff()
    const b = make()
    b.setEnabled(true)
    const bClass = live()
    await waitFor(() => inside(a).phase === 'off')
    expect(live()).toBe(bClass)
    engage(b)
    expect(takesProbesOf(live(), materials[0], b)).toBe(true)
    // And unmounted for good: three's classes.
    b.disposeOnceOff()
    await waitFor(() => inside(b).phase === 'off')
    expect(live()).toBe(ThreeStandard)
  })

  it('two systems on at once, the older let go first: the newer keeps the library', () => {
    const { make, live } = setup(4)
    const a = make()
    a.setEnabled(true)
    const b = make()
    b.setEnabled(true)
    const bClass = live()
    a.dispose()
    expect(live()).toBe(bClass)
    b.dispose()
    expect(live()).toBe(ThreeStandard)
  })
})

describe('whether the light has settled (SPEC v51 rule 2)', () => {
  it('is said when off, and when on only with nothing changed for a while and no rebuild under way', () => {
    const system = setup(1).make()
    expect(system.settled).toBe(true)
    system.setEnabled(true)
    expect(system.settled).toBe(false)
    engage(system)
    const s = inside(system) as unknown as { clock: number; fastStart: number; sunStart: number; building: boolean; pending: unknown }
    Object.assign(s, { clock: 20, fastStart: 5, sunStart: 5, building: false, pending: null })
    expect(system.settled).toBe(true)
    s.sunStart = 18
    expect(system.settled).toBe(false)
    s.sunStart = 5
    s.building = true
    expect(system.settled).toBe(false)
  })
})

describe('a light that cannot be traced (SPEC v51 rule 2)', () => {
  it('is said to stall after a few seconds of frames without an environment, and no sooner', () => {
    const { make, scene } = setup(1)
    scene.environment = null
    const system = make()
    system.setEnabled(true)
    ;(system as unknown as { dtOverride: number }).dtOverride = 100
    for (let i = 0; i < 30; i += 1) system.frame()
    expect(system.stalled).toBe(false)
    for (let i = 0; i < 40; i += 1) system.frame()
    expect([system.stalled, system.settled]).toEqual([true, false])
  })
})

describe('meshes queued to be made again', () => {
  it('On during the leave keeps the queue: every mesh drawn with the probes is made again with the marks gone', async () => {
    const { make, scene } = setup()
    const a = make()
    engage(a)
    const made = new Map<Mesh, boolean>()
    const meshes = scene.children as Mesh[]
    for (const mesh of meshes) mesh.addEventListener('dispose', () => made.set(mesh, mesh.material instanceof MeshStandardMaterial && !(PROBE_MARK in mesh.material)))
    a.setEnabled(false)
    // The leave makes its batches on the next frames, the first one too.
    expect(made.size).toBe(0)
    a.setEnabled(true)
    expect(inside(a).refreshing.length).toBe(300)
    // The warm-up's frames go on with them (the view is mounted again).
    a.frame()
    expect(made.size).toBe(60)
    // Off again mid-way: the leave takes them over.
    a.setEnabled(false)
    await waitFor(() => inside(a).phase === 'off')
    expect(made.size).toBe(300)
    expect([...made.values()].every(Boolean)).toBe(true)
    a.dispose()
  })
})

/** A renderer whose compileAsync waits until the test lets it finish. */
function compilingSetup() {
  const base = setup(6)
  const pending: (() => void)[] = []
  const compileAsync = vi.fn(() => new Promise<void>((resolve) => pending.push(resolve)))
  Object.assign(base.renderer, {
    compileAsync,
    getRenderTarget: () => null,
    setRenderTarget() {},
    _finishPreCompile() {},
  })
  const camera = new PerspectiveCamera()
  const system = new DDGISystem(base.renderer as never, base.scene, { content: () => null, camera: () => camera })
  const finishAll = async () => {
    for (let round = 0; round < 4; round++) {
      while (pending.length) pending.shift()?.()
      await new Promise((resolve) => setTimeout(resolve, 0))
    }
  }
  /** As the frames do once the warm-up has blended a fast window: the compile ahead starts (in a task of its own). */
  const warmUp = async () => {
    inside(system).warm = 10
    inside(system).advanceSwitch()
    await new Promise((resolve) => setTimeout(resolve, 0))
  }
  return { ...base, pending, compileAsync, system, finishAll, warmUp }
}

describe('the compile ahead', () => {
  it('a compile from before an Off and an On does not start the switch: the new turning on warms up and compiles again', async () => {
    const { system, compileAsync, finishAll, warmUp } = compilingSetup()
    system.setEnabled(true)
    await warmUp()
    expect(compileAsync).toHaveBeenCalledTimes(1)
    system.setEnabled(false)
    system.setEnabled(true)
    await finishAll()
    expect(inside(system).phase).toBe('warming')
    expect(system.compiled).toBe(false)
    // Its second half (the marked copies) was not started for a turning on that had ended.
    expect(compileAsync).toHaveBeenCalledTimes(1)
    // Not before this turning on's own warm-up:
    inside(system).advanceSwitch()
    expect(inside(system).phase).toBe('warming')
    await warmUp()
    expect(compileAsync).toHaveBeenCalledTimes(2)
    await finishAll()
    expect(compileAsync).toHaveBeenCalledTimes(3)
    expect(system.compiled).toBe(true)
    expect(inside(system).phase).toBe('switching')
    system.dispose()
  })

  it('dispose during a compile frees its copies and the maps only once the compile has ended', async () => {
    const { system, finishAll, warmUp } = compilingSetup()
    const maps = vi.spyOn(system.maps, 'dispose')
    system.setEnabled(true)
    await warmUp()
    const copies = inside(system).copies
    expect(copies?.meshes.length).toBe(12)
    const material = vi.spyOn(copies!.materials[0], 'dispose')
    system.dispose()
    expect(inside(system).copies).toBe(copies)
    expect(maps).not.toHaveBeenCalled()
    expect(material).not.toHaveBeenCalled()
    await finishAll()
    expect(inside(system).copies).toBeNull()
    expect(maps).toHaveBeenCalledTimes(1)
    expect(material).toHaveBeenCalledTimes(1)
  })

  it('a light taken away during a compile is let go once more as it ends (it may have made its shadow map again)', async () => {
    const { system, scene, finishAll, warmUp } = compilingSetup()
    const [kept, left] = [new DirectionalLight(), new DirectionalLight()]
    scene.add(kept, left)
    const [ofKept, ofLeft] = [kept, left].map((light) => vi.spyOn(light, 'dispose'))
    system.setEnabled(true)
    await warmUp()
    scene.remove(left)
    system.dispose()
    expect(ofLeft).not.toHaveBeenCalled()
    await finishAll()
    expect(ofLeft).toHaveBeenCalledTimes(1)
    expect(ofKept).not.toHaveBeenCalled()
  })

  it('Off during a compile: the leave ends, and the copies go once the compile has', async () => {
    const { system, finishAll, warmUp, live } = compilingSetup()
    system.setEnabled(true)
    await warmUp()
    const copies = inside(system).copies
    system.setEnabled(false)
    expect(inside(system).phase).toBe('off')
    expect(live()).toBe(ThreeStandard)
    expect(inside(system).copies).toBe(copies)
    await finishAll()
    expect(inside(system).copies).toBeNull()
    system.dispose()
  })
})

describe('what is in the hand goes before the light that is being turned on (SPEC v57 rule 56)', () => {
  const rest = (ms = 5) => new Promise((resolve) => setTimeout(resolve, ms))
  beforeEach(() => void vi.stubGlobal('requestAnimationFrame', (call: (now: number) => void) => setTimeout(() => call(performance.now()))))
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  const standIns = (sorts: Record<string, Material>) => {
    const group = new Group()
    for (const [key, material] of Object.entries(sorts)) {
      const mesh = new Mesh(new BoxGeometry(), material)
      mesh.userData.shapeKey = key
      group.add(mesh)
    }
    return group
  }
  const lit = () => new MeshStandardMaterial()
  const marked = (mesh: Mesh) => (mesh.material as unknown as Record<string, unknown>)[PROBE_MARK] !== undefined
  function hand() {
    const all = compilingSetup()
    const { system, compileAsync } = all
    /** what each compile was of: the sorts of the hand, with and without the probes, or the house */
    const compiled = () =>
      (compileAsync.mock.calls as unknown as [Group][]).map(([root]) => root.children.map((mesh) => (mesh.userData.shapeKey ? `${mesh.userData.shapeKey}${marked(mesh as Mesh) ? ' lit' : ''}` : 'house')).filter((name, i, names) => names.indexOf(name) === i).join(', '))
    /** a picture, with the light this long at warming up, seconds */
    const picture = async (warm: number) => {
      inside(system).warm = warm
      inside(system).advanceSwitch()
      await rest()
    }
    return { ...all, compiled, picture }
  }

  it('the light begins nothing of its own between two things the hand asks for, and makes them with the probes along with the house', async () => {
    const { system, compiled, picture, finishAll } = hand()
    system.setEnabled(true)
    const letGo = system.holdForHand()
    for (const sort of ['a', 'b']) {
      const asked = system.compileShapes(standIns({ [sort]: lit() }), true)
      await picture(1)
      await finishAll()
      expect(await asked).toBe(true)
      await picture(1)
    }
    expect(compiled()).toEqual(['plain a', 'plain b'])
    letGo()
    letGo()
    await picture(1)
    await finishAll()
    expect(compiled()).toEqual(['plain a', 'plain b', 'house', 'house, a lit, b lit'])
    expect(inside(system).phase).toBe('switching')
    system.dispose()
  })

  it('of two that hold it, one that lets go twice lets go for itself alone', async () => {
    const { system, compiled, picture, finishAll } = hand()
    system.setEnabled(true)
    const [one, other] = [system.holdForHand(), system.holdForHand()]
    one()
    one()
    await picture(1)
    expect(compiled()).toEqual([])
    other()
    await picture(1)
    await finishAll()
    expect(compiled()).toEqual(['house', 'house'])
    system.dispose()
  })

  it('never begins a compile in the task it is asked in, which may be in the middle of a picture', async () => {
    const { system, compileAsync, finishAll } = hand()
    system.setEnabled(true)
    void system.compileShapes(standIns({ a: lit() }), true)
    for (let i = 0; i < 50; i++) await Promise.resolve()
    expect(compileAsync).not.toHaveBeenCalled()
    await rest()
    expect(compileAsync).toHaveBeenCalledTimes(1)
    await finishAll()
    system.dispose()
  })

  it.each(['with the house', 'by itself'])('what it made with the probes %s is not made again once the light is on', async (how) => {
    const { system, compiled, picture, finishAll } = hand()
    system.setEnabled(true)
    if (how === 'by itself') {
      await picture(1)
      await finishAll()
    }
    const letGo = system.holdForHand()
    const asked = system.compileShapes(standIns({ a: lit() }), true)
    await picture(1)
    await finishAll()
    await asked
    letGo()
    await picture(1)
    await picture(1)
    await finishAll()
    inside(system).phase = 'on'
    const before = compiled().length
    expect(await system.compileShapes(standIns({ a: lit() }))).toBe(true)
    expect(compiled().slice(before)).toEqual([])
    const more = system.compileShapes(standIns({ a: lit(), b: lit() }))
    await rest()
    await finishAll()
    expect(await more).toBe(true)
    expect(compiled().slice(before)).toEqual(['b lit'])
    system.dispose()
  })

  it('what fails with the probes is made once more, and then the light waits for it no longer', async () => {
    const { system, compiled, compileAsync, picture, finishAll } = hand()
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    system.setEnabled(true)
    const letGo = system.holdForHand()
    const asked = system.compileShapes(standIns({ a: lit() }), true)
    await picture(1)
    await finishAll()
    await asked
    letGo()
    await picture(1)
    // The house itself is made; the hand's, along with what of the house the probes light, is not, twice.
    compileAsync.mockImplementationOnce(() => Promise.reject(new Error('no'))).mockImplementationOnce(() => Promise.reject(new Error('no')))
    for (let i = 0; i < 4 && inside(system).phase === 'warming'; i++) {
      await picture(1)
      await finishAll()
    }
    expect(compiled()).toEqual(['plain a', 'house', 'house, a lit', 'a lit'])
    expect(inside(system).phase).toBe('switching')
    system.dispose()
  })

  it('the light turned off and on again in one task while it is made: what did not run does not count as made', async () => {
    const { system, compiled, picture, finishAll } = hand()
    system.setEnabled(true)
    const letGo = system.holdForHand()
    const asked = system.compileShapes(standIns({ a: lit() }), true)
    await rest()
    system.setEnabled(false)
    system.setEnabled(true)
    await finishAll()
    expect(await asked).toBe(false)
    const again = system.compileShapes(standIns({ a: lit() }), true)
    await rest()
    await finishAll()
    expect(await again).toBe(true)
    letGo()
    await picture(1)
    await finishAll()
    expect(compiled()).toEqual(['plain a', 'plain a', 'house', 'house, a lit'])
    system.dispose()
  })

  it('the switch waits too, where the part was taken while the house was made', async () => {
    const { system, compiled, picture, finishAll } = hand()
    system.setEnabled(true)
    await picture(1)
    const letGo = system.holdForHand()
    const asked = system.compileShapes(standIns({ a: lit() }), true)
    await finishAll()
    await rest()
    expect(inside(system).phase).toBe('warming')
    await finishAll()
    expect(await asked).toBe(true)
    expect(compiled()).toEqual(['house', 'house', 'plain a'])
    letGo()
    await picture(1)
    await picture(1)
    expect(compiled()).toEqual(['house', 'house', 'plain a', 'a lit'])
    expect(inside(system).phase).toBe('warming')
    await finishAll()
    await picture(1)
    expect(inside(system).phase).toBe('switching')
    system.dispose()
  })

  it('but not without end', async () => {
    const { system, compiled, picture, finishAll } = hand()
    system.setEnabled(true)
    system.holdForHand()
    await picture(3.7)
    expect(compiled()).toEqual([])
    await picture(3.9)
    await finishAll()
    expect(compiled()).toEqual(['house', 'house'])
    expect(inside(system).phase).toBe('switching')
    system.dispose()
  })

  it('what is not in the hand waits until the light is on, and what no probe lights is made as well as the rest', async () => {
    const { system, compiled, finishAll } = hand()
    system.setEnabled(true)
    const waits = system.compileShapes(standIns({ later: lit() }))
    await rest(20)
    expect(compiled()).toEqual([])
    for (const phase of ['warming', 'switching'] as const) {
      inside(system).phase = phase
      const asked = system.compileShapes(standIns({ [`${phase} plain`]: new MeshBasicMaterial(), [`${phase} own`]: lit() }), true)
      await rest()
      await finishAll()
      expect(await asked).toBe(true)
    }
    expect(compiled()).toEqual(['warming plain, plain warming own', 'switching plain, switching own lit'])
    inside(system).phase = 'on'
    await rest()
    await finishAll()
    expect(await waits).toBe(true)
    system.dispose()
  })

  it('is told that it was not made once the light is off', async () => {
    const { system, compiled } = hand()
    system.setEnabled(true)
    const waits = system.compileShapes(standIns({ a: lit() }))
    await rest()
    system.setEnabled(false)
    expect(await waits).toBe(false)
    expect(await system.compileShapes(standIns({ a: lit() }), true)).toBe(false)
    expect(compiled()).toEqual([])
    system.dispose()
  })

  it('the light turned off and on again in one page: the hand and the house are both made ahead again', async () => {
    const { system, compiled, picture, finishAll } = hand()
    for (const time of [1, 2]) {
      system.setEnabled(true)
      const letGo = system.holdForHand()
      const asked = system.compileShapes(standIns({ a: lit() }), true)
      await picture(1)
      await finishAll()
      expect(await asked).toBe(true)
      letGo()
      await picture(1)
      await finishAll()
      expect(compiled()).toEqual(Array.from({ length: time }, () => ['plain a', 'house', 'house, a lit']).flat())
      expect(system.compiled).toBe(true)
      expect(inside(system).phase).toBe('switching')
      system.setEnabled(false)
      await waitFor(() => inside(system).phase === 'off')
    }
    system.dispose()
  })

  it.each(['the house', 'the hand'])('a compile of %s that never comes back: the light comes on; and it does no harm if it comes back after all', async (whose) => {
    const { system, pending } = hand()
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    system.setEnabled(true)
    let given: Material
    let asked: Promise<unknown> = Promise.resolve()
    vi.useFakeTimers()
    const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms)
    const begin = (warm: number) => {
      inside(system).warm = warm
      inside(system).advanceSwitch()
      return pass(1)
    }
    if (whose === 'the house') {
      await begin(1)
      given = inside(system).copies!.materials[0]
    } else {
      system.holdForHand()
      asked = system.compileShapes(standIns({ a: lit() }), true).catch(() => 'lost')
      await pass(1)
      given = (system as unknown as { shapeCopies: { materials: Material[] } }).shapeCopies.materials[0]
    }
    expect(pending).toHaveLength(1)
    const late = pending.shift()!
    await pass(LOST_MS)
    if (whose === 'the hand') {
      expect(await asked).toBe('lost')
      await begin(10)
      expect(pending).toHaveLength(1)
      for (let i = 0; i < 2; i++) {
        pending.shift()!()
        await pass(1)
      }
    }
    expect(inside(system).phase).toBe('switching')
    // Turned off while it is still away: what it was given stays, what it draws into and the light's maps too, and it turns nothing on as it comes.
    const freed = [given, system.maps, (system as unknown as { compileTarget: RenderTarget }).compileTarget].map((one) => vi.spyOn(one as { dispose(): void }, 'dispose'))
    const times = () => freed.map((dispose) => dispose.mock.calls.length)
    system.setEnabled(false)
    system.dispose()
    await pass(100)
    expect(inside(system).phase).toBe('off')
    expect(times()).toEqual([0, 0, 0])
    late()
    await pass(1)
    expect(times()).toEqual([1, 1, 1])
    expect(inside(system).phase).toBe('off')
  })
})

describe('what comes into the scene while the light waits', () => {
  // three keeps the shader a mesh was first drawn with until its material changes, so a mark that comes later is not seen.
  const arrives = (scene: Scene) => {
    const material = new MeshStandardMaterial()
    scene.add(new Mesh(new BoxGeometry(), material))
    return material as unknown as Record<string, unknown>
  }

  it('takes the probes from its first frame, though nothing is traced in it (the trace made again for a grown buffer)', () => {
    const { make, scene } = setup(1)
    const system = make()
    engage(system)
    const traced = system.hook().frames
    const come = arrives(scene)
    system.frame()
    expect(system.hook().frames).toBe(traced)
    expect(come[PROBE_MARK]).toBe(system.volume.uuid)
    system.dispose()
  })

  it('takes them too when it comes in the middle of the switch, or while the page rests', () => {
    const { make, scene } = setup(1)
    const system = make()
    engage(system)
    inside(system).phase = 'switching'
    const switching = arrives(scene)
    system.frame()
    expect(switching[PROBE_MARK]).toBe(system.volume.uuid)
    inside(system).phase = 'on'
    const resting = arrives(scene)
    system.pause()
    expect(resting[PROBE_MARK]).toBe(system.volume.uuid)
    system.dispose()
  })

  it('is left as it is before the switch and once the light is off', () => {
    const { make, scene } = setup(1)
    const system = make()
    system.setEnabled(true)
    const warming = arrives(scene)
    system.frame()
    system.pause()
    expect(PROBE_MARK in warming).toBe(false)
    engage(system)
    system.setEnabled(false)
    const off = arrives(scene)
    system.frame()
    system.pause()
    expect(PROBE_MARK in off).toBe(false)
    system.dispose()
  })
})
