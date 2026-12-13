// The WebGPU renderer (ROADMAP B4), the default where the browser has a WebGPU adapter (renderer.ts). Loaded only then,
// so the WebGL page never fetches three's WebGPU build.
import { WebGPURenderer } from 'three/webgpu'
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
  try {
    await renderer.init()
  } catch (error) {
    console.warn('WebGPU could not start; reloading with WebGL', error)
    reload(webglFallbackUrl(location.href))
    return new Promise<WebGPURenderer>(() => {})
  }
  return renderer
}
