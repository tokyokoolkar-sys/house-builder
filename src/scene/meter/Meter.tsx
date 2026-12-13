// The meter (SPEC v21 rule 2): the CPU time of each frame's render calls, and the GPU time where the browser can time it.
// Mounted only with `?fps` (Scene.tsx), so without it nothing is patched.
import { addAfterEffect, addEffect, useThree } from '@react-three/fiber'
import { useEffect } from 'react'
import { createGpuTimer } from './gpuTimer'
import { publishMeter } from './meterStore'
import { METER_FRAMES, PUBLISH_MS, SampleWindow, summarise } from './stats'
import { timeRenderCalls } from './timing'

export function Meter() {
  const gl = useThree((s) => s.gl)
  useEffect(() => {
    const cpu = new SampleWindow(METER_FRAMES)
    const gpuFrames = new SampleWindow(METER_FRAMES)
    // A renderer with no context (a test's stand-in) has no GPU timer, and says so.
    const context = typeof gl.getContext === 'function' ? (gl.getContext() as WebGL2RenderingContext) : null
    const renderer = rendererName(context)
    const gpu = context && 'createQuery' in context ? createGpuTimer(context, (ms) => gpuFrames.push(ms)) : null
    let frameMs = 0
    let lastPublish = -Infinity

    // Each frame's render calls add up to one sample; the frame ends after the render (R3F's loop order).
    const restore = timeRenderCalls(gl, (ms) => {
      frameMs += ms
    })
    const offBefore = addEffect(() => gpu?.begin())
    const offAfter = addAfterEffect(() => {
      gpu?.end()
      cpu.push(frameMs)
      frameMs = 0
      const now = performance.now()
      if (now - lastPublish < PUBLISH_MS) return
      lastPublish = now
      publishMeter({
        cpu: summarise(cpu.values()),
        gpu: gpu ? summarise(gpuFrames.values()) : null,
        frames: cpu.count,
        renderer,
      })
    })
    return () => {
      offBefore()
      offAfter()
      restore()
      gpu?.dispose()
    }
  }, [gl])
  return null
}

/** The GPU's name: the unmasked one where the browser shows it, else what the context reports. */
function rendererName(context: WebGL2RenderingContext | null): string {
  if (!context) return 'unknown'
  const info = context.getExtension('WEBGL_debug_renderer_info') as { UNMASKED_RENDERER_WEBGL: number } | null
  return String(context.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : context.RENDERER))
}
