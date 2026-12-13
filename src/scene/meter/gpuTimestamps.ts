// GPU time per frame in the WebGPU trial (ROADMAP B4): WebGPURenderer's timestamp queries, where the renderer was made
// with `trackTimestamp` and the device has 'timestamp-query'; otherwise no timer, and the meter says GPU n/a.
import type { GpuTimer } from './gpuTimer'

/** The parts of three's WebGPURenderer this reads. */
export interface TimestampRenderer {
  backend: { trackTimestamp?: boolean }
  resolveTimestampsAsync(type: 'render'): Promise<number | undefined>
}

/**
 * A timer, or null when timestamps are off. One read is in flight at a time; three sums every pass since the last
 * read, so the sum is shared out over the frames it covers.
 */
export function createTimestampTimer(renderer: TimestampRenderer, onSample: (ms: number) => void): GpuTimer | null {
  if (!renderer.backend.trackTimestamp) return null
  let frames = 0
  let reading = false
  let disposed = false
  return {
    begin() {},
    end() {
      frames += 1
      if (reading) return
      reading = true
      const covered = frames
      frames = 0
      renderer
        .resolveTimestampsAsync('render')
        .then((ms) => {
          if (!disposed && ms !== undefined && ms > 0) onSample(ms / covered)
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
