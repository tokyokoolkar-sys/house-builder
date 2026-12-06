// A stand-in for the DOM canvas in node tests: every drawing call does nothing, and a canvas hands back
// a distinct data URL, so a test can tell which tile it was given.
import { vi } from 'vitest'

let made = 0

function fakeContext(size: () => number): CanvasRenderingContext2D {
  const gradient = { addColorStop: () => {} }
  const target: Record<string, unknown> = {
    createLinearGradient: () => gradient,
    getImageData: () => ({ data: new Uint8ClampedArray(size() * size() * 4) }),
  }
  return new Proxy(target, {
    get: (self, key: string) => self[key] ?? (() => {}),
    set: (self, key: string, value) => ((self[key] = value), true),
  }) as unknown as CanvasRenderingContext2D
}

function fakeCanvas() {
  const canvas = {
    width: 0,
    height: 0,
    id: ++made,
    getContext: () => fakeContext(() => canvas.width),
    toDataURL: () => `data:image/png;base64,tile${canvas.id}`,
  }
  return canvas
}

/** Makes `document.createElement('canvas')` work; undo with vi.unstubAllGlobals(). */
export const stubCanvas = () => vi.stubGlobal('document', { createElement: () => fakeCanvas() })
