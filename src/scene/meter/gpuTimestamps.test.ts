// The WebGPU trial's GPU timer (ROADMAP B4): none without timestamps; one read at a time; each read is three's value.
import { describe, expect, it, vi } from 'vitest'
import { createTimestampTimer } from './gpuTimestamps'

const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

/** A renderer whose reads wait until the test answers them. */
function waitingRenderer() {
  let answer: (ms: number | undefined) => void = () => {}
  const renderer = {
    backend: { trackTimestamp: true },
    resolveTimestampsAsync: vi.fn(() => new Promise<number | undefined>((resolve) => (answer = resolve))),
  }
  return { renderer, answer: (ms: number | undefined) => answer(ms) }
}

describe('createTimestampTimer', () => {
  it('is null when the renderer tracks no timestamps', () => {
    const renderer = { backend: { trackTimestamp: false }, resolveTimestampsAsync: vi.fn() }
    expect(createTimestampTimer(renderer, () => {})).toBeNull()
  })

  it('reports a read as three gives it', async () => {
    const { renderer, answer } = waitingRenderer()
    const samples: number[] = []
    const timer = createTimestampTimer(renderer, (ms) => samples.push(ms))!
    timer.end()
    answer(4)
    await flush()
    expect(samples).toEqual([4])
  })

  it('keeps one read in flight, and the frames that end meanwhile do not queue another', async () => {
    const { renderer, answer } = waitingRenderer()
    const samples: number[] = []
    const timer = createTimestampTimer(renderer, (ms) => samples.push(ms))!
    timer.end()
    timer.end()
    timer.end()
    expect(renderer.resolveTimestampsAsync).toHaveBeenCalledTimes(1)
    answer(3)
    await flush()
    expect(samples).toEqual([3])
    timer.end()
    expect(renderer.resolveTimestampsAsync).toHaveBeenCalledTimes(2)
    answer(9)
    await flush()
    expect(samples).toEqual([3, 9])
  })

  it('reports nothing for an undefined or zero read', async () => {
    const { renderer, answer } = waitingRenderer()
    const samples: number[] = []
    const timer = createTimestampTimer(renderer, (ms) => samples.push(ms))!
    timer.end()
    answer(undefined)
    await flush()
    timer.end()
    answer(0)
    await flush()
    expect(samples).toEqual([])
  })

  it('reports nothing after dispose', async () => {
    const { renderer, answer } = waitingRenderer()
    const samples: number[] = []
    const timer = createTimestampTimer(renderer, (ms) => samples.push(ms))!
    timer.end()
    timer.dispose()
    answer(5)
    await flush()
    expect(samples).toEqual([])
  })
})
