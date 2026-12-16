import { afterEach, describe, expect, it, vi } from 'vitest'
import { imageBytes } from '../../../core/facadePattern'
import { base64, greyscale, imageDriverOf, readImageFile, shrunkSize, type CanvasMaker } from './imageDriver'

/** A stand-in canvas: draws by filling every pixel with the picture's own colour, and records the size it was drawn at. */
function fakeCanvas(rgba: [number, number, number, number]) {
  const drawn: number[][] = []
  const make: CanvasMaker = (width, height) => ({
    getContext: () => ({
      drawImage: (...args: unknown[]) => void drawn.push(args.slice(1) as number[]),
      getImageData: (_x: number, _y: number, w: number, h: number) => {
        const data = new Uint8ClampedArray(w * h * 4)
        for (let i = 0; i < w * h; i++) data.set(rgba, i * 4)
        return { data, width, height, colorSpace: 'srgb' } as ImageData
      },
    }),
  })
  return { make, drawn }
}

afterEach(() => vi.unstubAllGlobals())

describe('the image driver (SPEC v36 rule 11)', () => {
  it('a 128 × 64 canvas becomes 64 × 32 bytes', () => {
    const { make, drawn } = fakeCanvas([255, 255, 255, 255])
    const driver = imageDriverOf({ width: 128, height: 64 }, make)
    expect(driver).toMatchObject({ kind: 'image', width: 64, height: 32 })
    expect(drawn).toEqual([[0, 0, 64, 32]])
    const bytes = imageBytes(driver)
    expect(bytes).toHaveLength(64 * 32)
    expect(bytes!.every((v) => v === 255)).toBe(true)
  })

  it('keeps its aspect, never grows a small picture, and never goes below one pixel', () => {
    expect(shrunkSize(128, 64)).toEqual({ width: 64, height: 32 })
    expect(shrunkSize(30, 300)).toEqual({ width: 6, height: 64 })
    expect(shrunkSize(20, 10)).toEqual({ width: 20, height: 10 })
    expect(shrunkSize(1000, 1)).toEqual({ width: 64, height: 1 })
  })

  it('greyscale is luma, laid over white by alpha', () => {
    const pixels = [255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 0, 0, 0, 0, 0, 255]
    expect([...greyscale(pixels, 4, 1)]).toEqual([54, 182, 255, 0])
  })

  it('base64 round-trips through the save\'s reader', () => {
    const bytes = Uint8Array.from([0, 1, 127, 128, 255, 64])
    expect(imageBytes({ data: base64(bytes), width: 3, height: 2 })).toEqual(bytes)
  })

  it('a file that does not decode is rejected', async () => {
    vi.stubGlobal('createImageBitmap', () => Promise.reject(new Error('InvalidStateError')))
    await expect(readImageFile(new Blob(['not a picture']))).rejects.toThrow()
  })

  it('a file that decodes is shrunk and the bitmap let go', async () => {
    const close = vi.fn()
    vi.stubGlobal('createImageBitmap', () => Promise.resolve({ width: 32, height: 32, close }))
    const { make } = fakeCanvas([0, 0, 0, 255])
    vi.stubGlobal('document', { createElement: () => make(32, 32) })
    const driver = await readImageFile(new Blob(['x']))
    expect(driver).toMatchObject({ width: 32, height: 32 })
    expect(close).toHaveBeenCalled()
  })
})
