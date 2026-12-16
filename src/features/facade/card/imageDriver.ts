// v36 (SPEC v36 rule 11): "Choose image…" for an image driver. A picture is drawn at most 64 × 64 (keeping its
// aspect), turned to greyscale by its luma over white, and stored as base64 bytes, white = 1 (rule 2).
import { FACADE_PATTERN } from '../../../core/constants'
import type { FacadeDriver } from '../../../core/types'

export type ImageDriver = Extract<FacadeDriver, { kind: 'image' }>

/** A picture's size shrunk to fit within `max` a side, keeping its aspect; never below 1 a side, never grown. */
export function shrunkSize(width: number, height: number, max: number = FACADE_PATTERN.image.max): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(width, height, 1))
  return { width: Math.max(1, Math.min(max, Math.round(width * scale))), height: Math.max(1, Math.min(max, Math.round(height * scale))) }
}

/** RGBA pixels to one byte each: Rec. 709 luma, laid over white by its alpha. */
export function greyscale(rgba: ArrayLike<number>, width: number, height: number): Uint8Array {
  const out = new Uint8Array(width * height)
  for (let i = 0; i < out.length; i++) {
    const [r, g, b, a] = [rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2], rgba[i * 4 + 3] / 255]
    const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b
    out[i] = Math.round(luma * a + 255 * (1 - a))
  }
  return out
}

/** Bytes as base64. */
export function base64(bytes: Uint8Array): string {
  let text = ''
  for (const byte of bytes) text += String.fromCharCode(byte)
  return btoa(text)
}

/** What a picture is drawn from: an image bitmap or canvas, with its size. */
export interface Picture {
  width: number
  height: number
}
/** A canvas the picture is drawn into, at its shrunk size; the browser's own canvas in the app, a stand-in in tests. */
export type CanvasMaker = (width: number, height: number) => { getContext(kind: '2d'): Pick<CanvasRenderingContext2D, 'drawImage' | 'getImageData'> | null }

const domCanvas: CanvasMaker = (width, height) => {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return canvas
}

/** A picture as an image driver: drawn shrunk into a canvas (the browser smooths it), then greyscale. */
export function imageDriverOf(picture: Picture, makeCanvas: CanvasMaker = domCanvas): ImageDriver {
  const { width, height } = shrunkSize(picture.width, picture.height)
  const context = makeCanvas(width, height).getContext('2d')
  if (!context) throw new Error('No 2D canvas')
  context.drawImage(picture as CanvasImageSource, 0, 0, width, height)
  const { data } = context.getImageData(0, 0, width, height)
  return { kind: 'image', data: base64(greyscale(data, width, height)), width, height }
}

/** A chosen file as an image driver; rejects when the file does not decode as a picture. */
export async function readImageFile(file: Blob): Promise<ImageDriver> {
  const bitmap = await createImageBitmap(file)
  try {
    return imageDriverOf(bitmap)
  } finally {
    bitmap.close()
  }
}

/** An image driver drawn back as a picture's data URL, for the card's 64 px thumbnail; null where there is no canvas. */
export function thumbnailUrl(driver: ImageDriver, bytes: Uint8Array): string | null {
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = driver.width
  canvas.height = driver.height
  const context = canvas.getContext('2d')
  if (!context) return null
  const pixels = context.createImageData(driver.width, driver.height)
  bytes.forEach((v, i) => pixels.data.set([v, v, v, 255], i * 4))
  context.putImageData(pixels, 0, 0)
  return canvas.toDataURL()
}
