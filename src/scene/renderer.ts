// Which renderer draws the scene (ROADMAP B4): WebGPU wherever the browser gives a WebGPU adapter (the default since
// 2026-12-14, the user's decision); WebGL otherwise, and with `?renderer=webgl`. Settled once per page load, before the
// app's modules load, because Scene.tsx and lines/Line.tsx read the choice when they are first imported (main.tsx waits
// for settleRendererChoice before it imports App). A Canvas cannot change renderers, so the answer is kept.

export type RendererChoice = 'webgl' | 'webgpu'

/** WebGL when asked for; otherwise WebGPU where the browser gives an adapter. Any other `renderer` value is ignored. */
export function readRendererChoice(search: string, hasAdapter: boolean): RendererChoice {
  if (new URLSearchParams(search).get('renderer') === 'webgl') return 'webgl'
  return hasAdapter ? 'webgpu' : 'webgl'
}

/** The same options three's own WebGPU backend asks for (WebGPUBackend.js, three r187). */
const ADAPTER_OPTIONS = { featureLevel: 'compatibility' }

interface GPUApi {
  requestAdapter?: (options: object) => Promise<unknown>
}

/**
 * Whether the browser gives a WebGPU adapter in time. A failed or slow request counts as no adapter, so a browser
 * that stalls on WebGPU gets WebGL instead of a blank page.
 */
export async function probeWebGPU(gpu: unknown, timeoutMs = 4000): Promise<boolean> {
  const api = gpu as GPUApi | undefined
  const request = api?.requestAdapter
  if (!api || typeof request !== 'function') return false
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<false>((resolve) => {
    timer = setTimeout(() => resolve(false), timeoutMs)
  })
  // Run inside a promise chain, so a request that throws at once is a rejection like any other.
  const adapter = Promise.resolve()
    .then(() => request.call(api, ADAPTER_OPTIONS))
    .then((found) => found !== null && found !== undefined, () => false)
  try {
    return await Promise.race([adapter, timeout])
  } finally {
    clearTimeout(timer)
  }
}

let settled: RendererChoice | null = null
let settling: Promise<RendererChoice> | null = null

async function settle(): Promise<RendererChoice> {
  const search = globalThis.location?.search ?? ''
  // Asked for WebGL: no adapter request at all.
  if (new URLSearchParams(search).get('renderer') === 'webgl') {
    settled = readRendererChoice(search, false)
    return settled
  }
  const gpu = (globalThis.navigator as { gpu?: unknown } | undefined)?.gpu
  settled = readRendererChoice(search, await probeWebGPU(gpu))
  return settled
}

/** Decides the renderer once for this page load: probes for a WebGPU adapter, unless WebGL was asked for. */
export function settleRendererChoice(): Promise<RendererChoice> {
  settling ??= settle()
  return settling
}

/** This page load's renderer: WebGL until settleRendererChoice has finished, so early code and tests get WebGL. */
export function rendererChoice(): RendererChoice {
  return settled ?? 'webgl'
}
