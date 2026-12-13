// The GPU timer (SPEC v21 rule 2), with a stand-in context: a query's answer comes later, a disjoint clock drops it,
// and no more than four are waiting at once.
import { describe, expect, it, vi } from 'vitest'
import { createGpuTimer } from './gpuTimer'

const AVAILABLE = 'available'
const RESULT = 'result'
const DISJOINT = 'disjoint'

interface FakeQuery {
  ready: boolean
  nanoseconds: number
}

function fakeContext(hasExtension = true) {
  const state = { disjoint: false, queries: [] as FakeQuery[], deleted: 0, ended: 0 }
  const context = {
    AVAILABLE,
    getExtension: vi.fn(() => (hasExtension ? { TIME_ELAPSED_EXT: 1, GPU_DISJOINT_EXT: DISJOINT } : null)),
    createQuery: vi.fn(() => {
      const query = { ready: false, nanoseconds: 0 }
      state.queries.push(query)
      return query
    }),
    beginQuery: vi.fn(),
    endQuery: vi.fn(() => {
      state.ended++
    }),
    deleteQuery: vi.fn(() => {
      state.deleted++
    }),
    getQueryParameter: vi.fn((query: FakeQuery, name: string) => (name === AVAILABLE ? query.ready : query.nanoseconds)),
    getParameter: vi.fn((name: string) => (name === DISJOINT ? state.disjoint : 0)),
    QUERY_RESULT_AVAILABLE: AVAILABLE,
    QUERY_RESULT: RESULT,
  }
  return { context: context as unknown as WebGL2RenderingContext, state, fake: context }
}

describe('createGpuTimer', () => {
  it('is null where the browser has no timer query', () => {
    expect(createGpuTimer(fakeContext(false).context, () => {})).toBeNull()
  })

  it('reports a frame once its query has an answer, in milliseconds', () => {
    const { context, state } = fakeContext()
    const onSample = vi.fn()
    const timer = createGpuTimer(context, onSample)!
    timer.begin()
    timer.end()
    timer.begin()
    expect(onSample).not.toHaveBeenCalled()
    state.queries[0].nanoseconds = 4_200_000
    state.queries[0].ready = true
    timer.end()
    timer.begin()
    expect(onSample).toHaveBeenCalledExactlyOnceWith(4.2)
  })

  it('drops an answer given while the GPU clock was reset', () => {
    const { context, state } = fakeContext()
    const onSample = vi.fn()
    const timer = createGpuTimer(context, onSample)!
    timer.begin()
    timer.end()
    state.disjoint = true
    state.queries[0].nanoseconds = 1_000_000
    state.queries[0].ready = true
    timer.begin()
    expect(onSample).not.toHaveBeenCalled()
  })

  it('begins no more than four queries that are still unread', () => {
    const { context, fake } = fakeContext()
    const timer = createGpuTimer(context, () => {})!
    for (let frame = 0; frame < 8; frame++) {
      timer.begin()
      timer.end()
    }
    expect(fake.createQuery).toHaveBeenCalledTimes(4)
  })
})
