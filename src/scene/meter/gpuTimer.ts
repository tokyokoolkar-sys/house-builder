// GPU time per frame from a WebGL2 timer query (SPEC v21 rule 2). Only where the browser offers the extension: otherwise
// there is no timer and the meter says GPU n/a. A query's answer comes a frame or more later, and an answer given while
// the GPU's clock was reset (the disjoint flag) is dropped.

const EXTENSION = 'EXT_disjoint_timer_query_webgl2'
/** queries not yet read; beyond this none is begun, so a slow GPU cannot pile them up */
const MAX_IN_FLIGHT = 4

interface TimerExtension {
  TIME_ELAPSED_EXT: number
  GPU_DISJOINT_EXT: number
}

export interface GpuTimer {
  /** at the start of a frame: reads the answers that are in, then starts a query */
  begin(): void
  /** at the end of a frame: ends the query begun for it */
  end(): void
  dispose(): void
}

/** A timer for this context, or null when the browser has no timer query. `onSample` gets the milliseconds of each frame. */
export function createGpuTimer(context: WebGL2RenderingContext, onSample: (ms: number) => void): GpuTimer | null {
  const ext = context.getExtension(EXTENSION) as TimerExtension | null
  if (!ext) return null
  let active: WebGLQuery | null = null
  const pending: WebGLQuery[] = []

  const collect = () => {
    const disjoint = context.getParameter(ext.GPU_DISJOINT_EXT) === true
    while (pending.length > 0 && context.getQueryParameter(pending[0], context.QUERY_RESULT_AVAILABLE)) {
      const query = pending.shift()!
      const nanoseconds = context.getQueryParameter(query, context.QUERY_RESULT) as number
      context.deleteQuery(query)
      if (!disjoint) onSample(nanoseconds / 1e6)
    }
  }

  return {
    begin() {
      collect()
      if (active || pending.length >= MAX_IN_FLIGHT) return
      const query = context.createQuery()
      if (!query) return
      context.beginQuery(ext.TIME_ELAPSED_EXT, query)
      active = query
    },
    end() {
      if (!active) return
      context.endQuery(ext.TIME_ELAPSED_EXT)
      pending.push(active)
      active = null
    },
    dispose() {
      if (active) {
        context.endQuery(ext.TIME_ELAPSED_EXT)
        pending.push(active)
        active = null
      }
      for (const query of pending.splice(0)) context.deleteQuery(query)
    },
  }
}
