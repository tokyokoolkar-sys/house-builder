// GPU time per frame in the WebGPU trial (ROADMAP B4): WebGPURenderer's timestamp queries, where the renderer was made
// with `trackTimestamp` and the device has 'timestamp-query'; otherwise no timer, and the meter says GPU n/a.
import type { GpuTimer } from './gpuTimer'

/** The parts of three's WebGPURenderer this reads. */
export interface TimestampRenderer {
  backend: { trackTimestamp?: boolean }
  resolveTimestampsAsync(type: 'render'): Promise<number | undefined>
}

/**
 * A timer, or null when timestamps are off. One read is in flight at a time. three's read gives the GPU time of the
 * last frame among the queries it resolves (not a sum), so the value is reported as it is.
 */
export function createTimestampTimer(renderer: TimestampRenderer, onSample: (ms: number) => void): GpuTimer | null {
  if (!renderer.backend.trackTimestamp) return null
  let reading = false
  let disposed = false
  return {
    begin() {},
    end() {
      // A read already waiting answers for this frame too; a second one would queue behind it.
      if (reading) return
      reading = true
      renderer
        .resolveTimestampsAsync('render')
        .then((ms) => {
          if (!disposed && ms !== undefined && ms > 0) onSample(ms)
        })
        .catch(() => {})
        .finally(() => {
          reading = false
        })
    },
    dispose() {
      disposed = true
    },
  }
}
