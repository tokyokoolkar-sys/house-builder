// v57 (SPEC v57 rule 56): one compile at a time, and one that does not come back holds up nothing, nor does it do harm if it comes back late.
import { Group, PerspectiveCamera, RenderTarget, Scene } from 'three'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { compileThrough, LOST_MS, onceNoneIsLost, type CompilingRenderer } from './compileThrough'

/** Three's renderer as a compile sees it: each waits until the test lets it end, and works a piece at a time in the target it was given. */
function stub() {
  const compiles: { end: () => void; piece: () => void; beat: () => void }[] = []
  let target: RenderTarget | null = null
  const renderer: CompilingRenderer = {
    compileAsync(_root, _camera, _scene, beat = () => {}) {
      const own = target
      return new Promise<void>((resolve) => {
        const piece = () => {
          renderer.setRenderTarget(own)
          renderer._finishPreCompile()
        }
        compiles.push({ end: resolve, piece, beat })
      })
    },
    getRenderTarget: () => target,
    setRenderTarget: (to) => void (target = to),
    // Back to what it was called with, which is the compile's own.
    _finishPreCompile() {},
  }
  const finish = renderer._finishPreCompile
  const scene = new Scene()
  const start = () => {
    const run = { state: 'runs' }
    void compileThrough(renderer, scene, new RenderTarget(1, 1), new Group(), new PerspectiveCamera(), new Scene(), [], () => true).then(
      () => (run.state = 'made'),
      () => (run.state = 'lost'),
    )
    return run
  }
  return { renderer, compiles, start, target: () => target, wrapped: () => renderer._finishPreCompile !== finish }
}
const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms)

beforeEach(() => void vi.useFakeTimers())
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('one that never comes back is given up, and the next has its turn', async () => {
  const { compiles, start } = stub()
  const [first, second] = [start(), start()]
  await pass(LOST_MS - 1)
  expect([first.state, compiles.length]).toEqual(['runs', 1])
  await pass(1)
  expect([first.state, compiles.length]).toEqual(['lost', 2])
  compiles[1].end()
  await pass(0)
  expect(second.state).toBe('made')
  compiles[0].end()
  await pass(0)
})

it('one that still finishes something now and then is not, however long it takes', async () => {
  const { compiles, start } = stub()
  const run = start()
  await pass(0)
  for (let i = 0; i < 5; i++) {
    await pass(LOST_MS - 1)
    compiles[0].beat()
  }
  compiles[0].end()
  await pass(0)
  expect(run.state).toBe('made')
})

it('only the time in which the page is shown counts', async () => {
  const page = Object.assign(new EventTarget(), { hidden: false })
  vi.stubGlobal('document', page)
  const show = (shown: boolean) => {
    page.hidden = !shown
    page.dispatchEvent(new Event('visibilitychange'))
  }
  const { compiles, start } = stub()
  const run = start()
  await pass(LOST_MS - 1)
  show(false)
  await pass(LOST_MS * 5 - 1)
  show(true)
  await pass(LOST_MS - 1)
  expect(run.state).toBe('runs')
  await pass(1)
  expect(run.state).toBe('lost')
  compiles[0].end()
  await pass(0)
})

it('one that comes back late leaves the page its target, the next its turn, and what it was given in place until then', async () => {
  const { compiles, start, target, wrapped } = stub()
  start()
  await pass(LOST_MS)
  const next = start()
  await pass(0)
  const freed = vi.fn()
  onceNoneIsLost(freed)
  // Both at work, a piece of each in turn: the page draws where it did after every one.
  for (const { piece } of [compiles[0], compiles[1], compiles[0]]) {
    piece()
    expect(target()).toBeNull()
  }
  await pass(0)
  expect(freed).not.toHaveBeenCalled()
  compiles[0].end()
  await pass(0)
  expect(freed).toHaveBeenCalledTimes(1)
  expect(next.state).toBe('runs')
  compiles[1].piece()
  expect(target()).toBeNull()
  compiles[1].end()
  await pass(0)
  expect(next.state).toBe('made')
  expect(wrapped()).toBe(false)
})

it('tells whether it ran: not for whoever is gone once its turn comes', async () => {
  const { renderer, compiles, start } = stub()
  const run = (wanted: boolean) => compileThrough(renderer, new Scene(), new RenderTarget(1, 1), new Group(), new PerspectiveCamera(), new Scene(), [], () => wanted)
  start()
  const [gone, here] = [run(false), run(true)]
  await pass(0)
  compiles[0].end()
  await pass(0)
  expect(await gone).toBe(false)
  expect(compiles).toHaveLength(2)
  compiles[1].end()
  expect(await here).toBe(true)
})
