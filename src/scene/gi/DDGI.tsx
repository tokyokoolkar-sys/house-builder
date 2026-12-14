// v29 DDGI, "Bounced light" (see GIMount): runs the probe volume each frame, before the effects draw. Puts
// window.__ddgi on the page for the orchestrator's measurements.
// One system is kept per renderer and scene across mounts: Plan and Elevation unmount the view, and coming back
// within KEEP_MS finds the probes' buffers and the house's BVH ready. Turning the setting off lets it go for good.
import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, type RefObject } from 'react'
import type { Camera, Group, Scene } from 'three'
import type { WebGPURenderer } from 'three/webgpu'
import { useBounceStore } from '../../core/bounce'
import { onLookChange } from '../../core/look'
import { DDGISystem, type DDGIHook } from './ddgiSystem'

type HookWindow = { __ddgi?: DDGIHook }

/** how long an unmounted system is kept for a return to New (ms) */
const KEEP_MS = 60_000

interface Kept {
  system: DDGISystem
  renderer: WebGPURenderer
  scene: Scene
  timer: ReturnType<typeof setTimeout> | null
}

let kept: Kept | null = null

/** The kept system for this renderer and scene, or a new one (a kept one for another is let go). */
function systemFor(renderer: WebGPURenderer, scene: Scene): DDGISystem {
  if (kept && (kept.renderer !== renderer || kept.scene !== scene)) {
    if (kept.timer !== null) clearTimeout(kept.timer)
    kept.system.dispose()
    kept = null
  }
  if (kept) {
    if (kept.timer !== null) clearTimeout(kept.timer)
    kept.timer = null
    return kept.system
  }
  const system = new DDGISystem(renderer, scene, { content: () => null })
  kept = { system, renderer, scene, timer: null }
  return system
}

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

/**
 * Whether a pointer is pressed or a key is repeating: an edit then may be a drag, so the probes wait for the scene to
 * settle before rebuilding (see DDGISystem.checkScene). Listened for on the window, in the capture phase, so the
 * tools' own handlers cannot hide it.
 */
function trackInput(): { held: () => boolean; stop: () => void } {
  let pointers = 0
  let repeating = false
  const down = () => {
    pointers++
  }
  const up = () => {
    pointers = Math.max(0, pointers - 1)
  }
  const key = (event: KeyboardEvent) => {
    repeating = event.repeat
  }
  const keyUp = () => {
    repeating = false
  }
  // A pointer released outside the window (or a lost tab) sends no pointerup.
  const clear = () => {
    pointers = 0
    repeating = false
  }
  const options = { capture: true }
  window.addEventListener('pointerdown', down, options)
  window.addEventListener('pointerup', up, options)
  window.addEventListener('pointercancel', up, options)
  window.addEventListener('keydown', key, options)
  window.addEventListener('keyup', keyUp, options)
  window.addEventListener('blur', clear)
  return {
    held: () => pointers > 0 || repeating,
    stop: () => {
      window.removeEventListener('pointerdown', down, options)
      window.removeEventListener('pointerup', up, options)
      window.removeEventListener('pointercancel', up, options)
      window.removeEventListener('keydown', key, options)
      window.removeEventListener('keyup', keyUp, options)
      window.removeEventListener('blur', clear)
    },
  }
}

export function DDGI({ content }: { content: RefObject<Group | null> }) {
  // R3F types its renderer as WebGL's; GIMount only mounts this on WebGPU.
  const gl = useThree((s) => s.gl) as unknown as WebGPURenderer
  const scene = useThree((s) => s.scene)
  const getState = useThree((s) => s.get)

  // Made in the effect, not during render, so React's double mount in development gets two whole lifetimes.
  useEffect(() => {
    const system = systemFor(gl, scene)
    const input = trackInput()
    system.setSources({
      content: () => content.current,
      camera: () => getState().camera as Camera,
      inputHeld: input.held,
    })
    system.setEnabled(true)
    // Leaving New (Plan, Elevation, Classic) or turning the setting off turns the probes off in the same moment, before
    // the next frame draws: React unmounts this view a little later, and the materials are repainted for the look at
    // once (see features/finishes/materials.ts).
    const stopLook = onLookChange((look) => {
      if (look !== 'new') system.setEnabled(false)
    })
    const stopBounce = useBounceStore.subscribe((state) => {
      if (state.bounce !== 'on') system.setEnabled(false)
    })
    const hook = system.hook()
    const page = window as unknown as HookWindow
    page.__ddgi = hook
    return () => {
      stopLook()
      stopBounce()
      input.stop()
      letGo(system)
      if (page.__ddgi === hook) delete page.__ddgi
    }
  }, [gl, scene, content, getState])

  // Priority 0 runs before EffectsGPU's render (priority 1), so this frame draws with this frame's probes.
  useFrame(() => kept?.system.frame(), 0)
  return null
}
