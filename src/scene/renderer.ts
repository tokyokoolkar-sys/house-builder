// Which renderer draws the scene (ROADMAP B4, a trial on its own branch): WebGL, as always, or three's WebGPURenderer
// with `?renderer=webgpu` in a browser that has WebGPU. Read once per page load: a Canvas cannot change renderers.

export type RendererChoice = 'webgl' | 'webgpu'

/** WebGPU only when asked for and the browser has it; anything else is WebGL. */
export function readRendererChoice(search: string, hasWebGPU: boolean): RendererChoice {
  return hasWebGPU && new URLSearchParams(search).get('renderer') === 'webgpu' ? 'webgpu' : 'webgl'
}

/** `navigator.gpu`, where the browser offers it (secure pages only). */
const browserHasWebGPU = (): boolean => Boolean((globalThis.navigator as { gpu?: unknown } | undefined)?.gpu)

let chosen: RendererChoice | null = null

/** This page load's renderer. */
export function rendererChoice(): RendererChoice {
  chosen ??= readRendererChoice(globalThis.location?.search ?? '', browserHasWebGPU())
  return chosen
}
