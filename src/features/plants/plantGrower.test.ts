// Plants are grown in a worker where there is one (SPEC v57 rule 16).
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { grownBody, type PlantOrder } from './plantParts'
import type { GrowRequest } from './plantWorker'

class FakeWorker {
  static made: FakeWorker[] = []
  asked: GrowRequest[] = []
  stopped = false
  onmessage: ((event: { data: unknown }) => void) | null = null
  onerror: ((event: Event) => void) | null = null
  constructor() {
    FakeWorker.made.push(this)
  }
  postMessage(request: GrowRequest) {
    this.asked.push(request)
  }
  terminate() {
    this.stopped = true
  }
  answer({ id, order }: GrowRequest) {
    this.onmessage!({ data: { id, body: grownBody(order) } })
  }
}

const order = (width: number, planter = false): PlantOrder => ({ planter, spec: { form: 'loose', seed: 3, width, depth: 0.5, height: 1, weight: 'light' } })

beforeEach(() => {
  FakeWorker.made = []
  vi.resetModules()
})
afterEach(() => vi.unstubAllGlobals())

it('hands each plant to the one who asked for it, in whatever order they are done', async () => {
  vi.stubGlobal('Worker', FakeWorker)
  const { growPlant, growsAside } = await import('./plantGrower')
  const [one, two] = [vi.fn(), vi.fn()]
  growPlant(order(1), one)
  growPlant(order(2, true), two)
  expect([growsAside(), FakeWorker.made.length, one.mock.calls.length]).toEqual([true, 1, 0])
  const [worker] = FakeWorker.made
  worker.answer(worker.asked[1])
  worker.answer(worker.asked[0])
  expect([one.mock.calls, two.mock.calls]).toEqual([[[grownBody(order(1))]], [[grownBody(order(2, true))]]])
})

it('grows on the page what a worker that failed still held, and all after it', async () => {
  vi.stubGlobal('Worker', FakeWorker)
  const { growPlant, growsAside } = await import('./plantGrower')
  const [one, two] = [vi.fn(), vi.fn()]
  growPlant(order(1), one)
  const [worker] = FakeWorker.made
  worker.onerror!(new Event('error', { cancelable: true }))
  growPlant(order(2), two)
  expect([worker.stopped, growsAside(), FakeWorker.made.length]).toEqual([true, false, 1])
  expect([one.mock.calls, two.mock.calls]).toEqual([[[grownBody(order(1))]], [[grownBody(order(2))]]])
})

it('grows on the page where there are no workers', async () => {
  vi.stubGlobal('Worker', undefined)
  const { growPlant } = await import('./plantGrower')
  const take = vi.fn()
  growPlant(order(1), take)
  expect(take).toHaveBeenCalledWith(grownBody(order(1)))
})
