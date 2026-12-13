// The WebGPU trial's renderer (ROADMAP B4). Loaded only with ?renderer=webgpu, so the WebGL page never fetches three's
// WebGPU build.
import { WebGPURenderer } from 'three/webgpu'

/**
 * A WebGPURenderer on R3F's canvas, ready to draw: R3F renders as soon as it has one, and WebGPU needs `init()` first.
 * Timestamps cost a little each pass, so they are tracked only for the meter.
 */
export async function createWebGPURenderer(canvas: HTMLCanvasElement, trackTimestamp: boolean): Promise<WebGPURenderer> {
  const renderer = new WebGPURenderer({ canvas, antialias: false, trackTimestamp })
  await renderer.init()
  return renderer
}
