// v29 DDGI stage 1 (dev only, see GIMount): mounts the probe volume on the scene and runs it each frame, before the
// effects draw. Puts window.__ddgi on the page for the orchestrator's measurements.
import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useRef, type RefObject } from 'react'
import type { Group } from 'three'
import type { WebGPURenderer } from 'three/webgpu'
import { DDGISystem, type DDGIHook } from './ddgiSystem'

type HookWindow = { __ddgi?: DDGIHook }

export function DDGI({ content }: { content: RefObject<Group | null> }) {
  // R3F types its renderer as WebGL's; GIMount only mounts this on WebGPU.
  const gl = useThree((s) => s.gl) as unknown as WebGPURenderer
  const scene = useThree((s) => s.scene)
  const system = useRef<DDGISystem | null>(null)

  // Made in the effect, not during render, so React's double mount in development gets two whole lifetimes.
  useEffect(() => {
    const made = new DDGISystem(gl, scene, () => content.current)
    made.setEnabled(true)
    system.current = made
    const hook = made.hook()
    const page = window as unknown as HookWindow
    page.__ddgi = hook
    return () => {
      made.dispose()
      if (system.current === made) system.current = null
      if (page.__ddgi === hook) delete page.__ddgi
    }
  }, [gl, scene, content])

  // Priority 0 runs before EffectsGPU's render (priority 1), so this frame draws with this frame's probes.
  useFrame(() => system.current?.frame(), 0)
  return null
}
