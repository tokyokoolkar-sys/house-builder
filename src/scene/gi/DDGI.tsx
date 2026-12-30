// v29 DDGI, "Bounced light" (see GIMount): runs the probe volume each frame, before the effects draw. Puts
// window.__ddgi on the page for the orchestrator's measurements.
// v35: the traced glass (SPEC v35 rule 1) is made with DDGI's system and attached to it; it follows the Traced glass
// setting with Bounced light and the look, and builds nothing until it acts (tracedGlassSystem.ts).
// One system is kept per renderer and scene across mounts: Plan and Elevation unmount the view, and coming back
// within KEEP_MS finds the probes' buffers and the house's BVH ready. Turning the setting off lets it go for good.
import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, type RefObject } from 'react'
import type { Camera, Group, Scene } from 'three'
import type { WebGPURenderer } from 'three/webgpu'
import { useBounceStore } from '../../core/bounce'
import { currentLook, onLookChange } from '../../core/look'
import { lotOf } from '../../core/lot'
import { useHouse } from '../../core/store'
import { tracedGlassActs, useTracedGlassStore } from '../../core/tracedGlass'
import { houseView } from '../../core/view'
import { setShapeCompiler } from '../../features/catalog/catalogWarm'
import { stir, useRest } from '../rest'
import { probesInRooms } from '../sky/indoors'
import { castersChangedAt } from '../sky/shadowKeeper'
import { DDGISystem, type DDGIHook } from './ddgiSystem'
import { TracedGlassSystem, type TracedGlassHook } from './glass/tracedGlassSystem'
import { trackInput } from './inputHold'
import { setAheadCompiler } from './shapesAhead'

type HookWindow = { __ddgi?: DDGIHook & { glass?: TracedGlassHook } }

/** how long an unmounted system is kept for a return to New (ms) */
const KEEP_MS = 60_000

interface Kept {
  system: DDGISystem
  /** v35: the traced glass, attached to `system` */
  glass: TracedGlassSystem
  renderer: WebGPURenderer
  scene: Scene
  timer: ReturnType<typeof setTimeout> | null
}

let kept: Kept | null = null

/** The kept system for this renderer and scene, or a new one (a kept one for another is let go). */
function systemFor(renderer: WebGPURenderer, scene: Scene): Kept {
  if (kept && (kept.renderer !== renderer || kept.scene !== scene)) {
    if (kept.timer !== null) clearTimeout(kept.timer)
    kept.system.dispose()
    kept = null
  }
  if (kept) {
    if (kept.timer !== null) clearTimeout(kept.timer)
    kept.timer = null
    return kept
  }
  const system = new DDGISystem(renderer, scene, { content: () => null })
  const glass = new TracedGlassSystem(system, { scene, attach: (layers) => system.attachGlass(glass, layers) })
  system.attachGlass(glass)
  kept = { system, glass, renderer, scene, timer: null }
  return kept
}

/** Whether the stores ask for the probes now: the setting On and the New look drawn (as GIMount mounts this). */
const wanted = () => useBounceStore.getState().bounce === 'on' && currentLook() === 'new'

/** Whether Traced glass acts now (this view draws only on WebGPU). */
const glassActs = () => tracedGlassActs(useTracedGlassStore.getState().tracedGlass, useBounceStore.getState().bounce, currentLook(), true)

/**
 * The view unmounted: the system turns off (v28's picture at once), and is kept for KEEP_MS unless the setting was
 * turned off, when it is freed once its materials are v28's again.
 */
function letGo(system: DDGISystem) {
  const entry = kept
  if (!entry || entry.system !== system) {
    system.disposeOnceOff()
    return
  }
  if (useBounceStore.getState().bounce === 'off') {
    kept = null
    system.disposeOnceOff()
    return
  }
  system.setEnabled(false)
  entry.timer = setTimeout(() => {
    if (kept !== entry) return
    kept = null
    system.disposeOnceOff()
  }, KEEP_MS)
}

export function DDGI({ content }: { content: RefObject<Group | null> }) {
  // R3F types its renderer as WebGL's; GIMount only mounts this on WebGPU.
  const gl = useThree((s) => s.gl) as unknown as WebGPURenderer
  const scene = useThree((s) => s.scene)
  const getState = useThree((s) => s.get)

  // Made in the effect, not during render, so React's double mount in development gets two whole lifetimes.
  useEffect(() => {
    const { system, glass } = systemFor(gl, scene)
    const input = trackInput()
    system.setSources({
      content: () => content.current,
      camera: () => getState().camera as Camera,
      inputHeld: input.held,
      handMoving: input.moving,
      changedAt: castersChangedAt,
      rooms: (layout, into) => probesInRooms(houseView(useHouse.getState().doc), layout, into),
      lot: () => lotOf(houseView(useHouse.getState().doc)),
    })
    // The system follows the stores, both ways, whatever React does. Leaving New (Plan, Elevation, Classic) or turning
    // the setting off turns the probes off in the same moment, before the next frame draws: React unmounts this view a
    // little later, and the materials are repainted for the look at once (see features/finishes/materials.ts). Coming
    // back before React renders (Off then On, or New, Classic, New, in one task) leaves this view mounted and its
    // effect as it was, so the store's own change must turn the probes on again.
    // v35: the traced glass first, so turning off takes it back to today's glass before the probes' light goes (DDGI's
    // leave does it again, in the same order).
    const follow = () => {
      glass.setWanted(glassActs())
      system.setEnabled(wanted())
    }
    follow()
    const stopLook = onLookChange(follow)
    const stopBounce = useBounceStore.subscribe(follow)
    const stopTraced = useTracedGlassStore.subscribe(follow)
    // v40: the catalog's compile ahead for a pick (catalogWarm.ts) goes through this system while it is on.
    setShapeCompiler(system)
    setAheadCompiler(system)
    const hook = Object.assign(system.hook(), { glass: glass.hook() })
    const page = window as unknown as HookWindow
    page.__ddgi = hook
    return () => {
      stopLook()
      stopBounce()
      stopTraced()
      glass.setWanted(false)
      input.stop()
      setShapeCompiler(null)
      setAheadCompiler(null)
      letGo(system)
      if (page.__ddgi === hook) delete page.__ddgi
    }
  }, [gl, scene, content, getState])

  // Priority 0 runs before EffectsGPU's render (priority 1), so this frame draws with this frame's probes.
  // v51: while the page rests nothing is traced, and it does not rest before the light has settled and the glass has
  // switched; only for a light that cannot be traced it does, looking on at the resting rate.
  useFrame(() => {
    if (!kept) return
    const { system, glass } = kept
    const busy = !system.settled || glass.busy
    if (!busy && useRest.getState().resting) {
      system.pause()
      return
    }
    system.frame()
    if (busy && !system.stalled) stir()
  }, 0)
  return null
}
