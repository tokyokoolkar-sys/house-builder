// A stand-in for the browser's canvas readback in node tests of textureLayers: OffscreenCanvas with a 2D context that
// draws a picture by nearest sampling and reads it back, ImageData, and createImageBitmap from ImageData. Pictures are
// plain objects with their pixels top row first, as a canvas or a decoded bitmap holds them.
import { vi } from 'vitest'

export type RGBA = readonly [number, number, number, number]

/** a canvas, ImageBitmap or anything drawImage takes: pixels top row first; drawing a tainted one throws on readback */
export interface FakePicture {
  width: number
  height: number
  pixels: Uint8ClampedArray
  tainted?: boolean
  closed?: boolean
  close(): void
}

/** A picture whose pixel at (x, y), counted from the top left, is `colour(x, y)`. */
export function fakePicture(width: number, height: number, colour: (x: number, y: number) => RGBA): FakePicture {
  const pixels = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) pixels.set(colour(x, y), (y * width + x) * 4)
  const picture: FakePicture = {
    width,
    height,
    pixels,
    close: () => void (picture.closed = true),
  }
  return picture
}

class FakeImageData {
  constructor(
    readonly data: Uint8ClampedArray,
    readonly width: number,
    readonly height: number,
  ) {}
}

class FakeOffscreenCanvas {
  private pixels: Uint8ClampedArray
  private tainted = false

  constructor(
    readonly width: number,
    readonly height: number,
  ) {
    this.pixels = new Uint8ClampedArray(width * height * 4)
  }

  getContext() {
    const { width, height } = this
    return {
      drawImage: (source: Partial<FakePicture>, dx: number, dy: number, dw: number, dh: number) => {
        if (source.closed) throw new Error('drawImage: the bitmap is closed')
        if (source.tainted) this.tainted = true
        const from = source.pixels
        const sw = source.width ?? 1
        const sh = source.height ?? 1
        for (let y = 0; y < dh; y++) {
          for (let x = 0; x < dw; x++) {
            const to = ((dy + y) * width + dx + x) * 4
            const at = (Math.floor((y * sh) / dh) * sw + Math.floor((x * sw) / dw)) * 4
            for (let c = 0; c < 4; c++) this.pixels[to + c] = from ? from[at + c] : 0
          }
        }
      },
      getImageData: () => {
        if (this.tainted) throw new Error('SecurityError: the canvas has been tainted by cross-origin data')
        return new FakeImageData(this.pixels.slice(), width, height)
      },
    }
  }
}

/** What the stub's createImageBitmap made, to check each is closed. */
export const madeBitmaps: FakePicture[] = []

/** Stubs OffscreenCanvas, ImageData and createImageBitmap; undo with vi.unstubAllGlobals(). */
export function stubLayerCanvas(): void {
  madeBitmaps.length = 0
  vi.stubGlobal('OffscreenCanvas', FakeOffscreenCanvas)
  vi.stubGlobal('ImageData', FakeImageData)
  vi.stubGlobal('createImageBitmap', (image: FakeImageData) => {
    const bitmap = fakePicture(image.width, image.height, () => [0, 0, 0, 0])
    bitmap.pixels.set(image.data)
    madeBitmaps.push(bitmap)
    return Promise.resolve(bitmap)
  })
}
