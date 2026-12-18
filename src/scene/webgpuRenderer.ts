// The WebGPU renderer (ROADMAP B4), the default where the browser has a WebGPU adapter (renderer.ts). Loaded only then,
// so the WebGL page never fetches three's WebGPU build.
import { WebGPURenderer } from 'three/webgpu'
import { CATALOG_NODES } from '../features/catalog/catalogNodes'
import { setCatalogNodes } from '../features/catalog/nodeSlots'
import { installLens } from '../features/glass/lensGPU'
import { setPreparing } from './preparing'

/** The page's address with `renderer=webgl`, for a reload when WebGPU cannot start. Other parameters are kept. */
export function webglFallbackUrl(href: string): string {
  const url = new URL(href)
  // Only the renderer part changes: URLSearchParams would also rewrite a bare `fps` as `fps=`.
  let found = false
  const parts = url.search.slice(1).split('&').filter(Boolean).map((part) => {
    if (part.split('=')[0] !== 'renderer') return part
    found = true
    return 'renderer=webgl'
  })
  if (!found) parts.push('renderer=webgl')
  url.search = parts.join('&')
  return url.href
}

/**
 * A WebGPURenderer on R3F's canvas, ready to draw: R3F renders as soon as it has one, and WebGPU needs `init()` first.
 * Timestamps cost a little each pass, so they are tracked only for the meter.
 * If WebGPU cannot start, the page reloads on WebGL rather than staying blank; the promise then never settles,
 * because the page is going away.
 */
export async function createWebGPURenderer(
  canvas: HTMLCanvasElement,
  trackTimestamp: boolean,
  reload: (url: string) => void = (url) => location.replace(url),
): Promise<WebGPURenderer> {
  const renderer = new WebGPURenderer({ canvas, antialias: false, trackTimestamp })
  setPreparing(true)
  let failure: unknown = null
  try {
    await renderer.init()
    // three swaps in its own WebGL 2 backend, without throwing, when the WebGPU device cannot start; that path draws
    // the node pipeline over WebGL 2, which nobody has checked, so it counts as a failure too.
    if ((renderer.backend as { isWebGLBackend?: boolean }).isWebGLBackend) failure = new Error('three fell back to its WebGL 2 backend')
  } catch (error) {
    failure = error
  }
  if (failure === null) {
    // Glass lens (SPEC "Glass lens"): the lens's physical class in the node library, before Bounced light can take
    // the library's classes as the ones to restore.
    installLens(renderer)
    // v40: the catalog textures' shared nodes, for materials.ts (kept out of the main bundle with three's WebGPU build).
    setCatalogNodes(CATALOG_NODES)
    return renderer
  }
  console.warn('WebGPU could not start; reloading with WebGL', failure)
  reload(webglFallbackUrl(location.href))
  return new Promise<WebGPURenderer>(() => {})
}
