// The WebGPU trial's GPU timer (ROADMAP B4): none without timestamps; one read at a time, shared over its frames.
import { describe, expect, it, vi } from 'vitest'
import { createTimestampTimer } from './gpuTimestamps'

const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('createTimestampTimer', () => {
  it('is null when the renderer tracks no timestamps', () => {
    const renderer = { backend: { trackTimestamp: false }, resolveTimestampsAsync: vi.fn() }
    expect(createTimestampTimer(renderer, () => {})).toBeNull()
  })

  it('shares a read out over the frames it covers', async () => {
    let answer: (ms: number) => void = () => {}
    const renderer = {
      backend: { trackTimestamp: true },
      resolveTimestampsAsync: vi.fn(() => new Promise<number | undefined>((resolve) => (answer = resolve))),
    }
    const samples: number[] = []
    const timer = createTimestampTimer(renderer, (ms) => samples.push(ms))!
    timer.end()
    answer(4)
    await flush()
    expect(samples).toEqual([4])
    // Two frames end while the next read waits; the read after it covers both.
    timer.end()
    timer.end()
    timer.end()
    expect(renderer.resolveTimestampsAsync).toHaveBeenCalledTimes(2)
    answer(3)
    await flush()
    timer.end()
    answer(9)
    await flush()
    expect(samples).toEqual([4, 3, 3])
  })
})
