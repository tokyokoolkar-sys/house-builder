// v40 (SPEC v40 rule 6): fetches and decodes a catalog texture's three maps off the main thread, within their pixel
// budgets (catalogRules.mapSize), re-centring the normal map, and hands back ImageBitmaps (flipped here: three does not
// flip an ImageBitmap). One message per id.
import { MAP_PIXELS, mapSize, ROUGH_PIXELS } from './catalogRules'
import { recentreNormals } from './recentre'

export interface MapsRequest {
  id: string
  urls: [string, string, string]
}

export type MapsReply = { id: string; maps: [ImageBitmap, ImageBitmap, ImageBitmap]; tilt: number } | { id: string; error: string }

async function blobOf(url: string): Promise<Blob> {
  const response = await fetch(url, { mode: 'cors', credentials: 'omit' })
  if (!response.ok) throw new Error(`${url}: ${response.status}`)
  return response.blob()
}

/** A software 2D canvas (read back often): what it makes holds no GPU memory once closed. */
function softCanvas(width: number, height: number) {
  const canvas = new OffscreenCanvas(width, height)
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) throw new Error('no 2D context in the worker')
  context.imageSmoothingQuality = 'high'
  return { canvas, context }
}

/**
 * Decoded, flipped, and drawn smaller on a software canvas if it holds more than `maxPixels` (the size is known only
 * once decoded). Not createImageBitmap's own resize: measured on WebGPU, it left about 37 MB of GPU memory held after
 * every map was freed.
 */
async function decode(blob: Blob, colorSpaceConversion: ColorSpaceConversion, maxPixels: number): Promise<ImageBitmap> {
  const full = await createImageBitmap(blob, { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion })
  const [width, height] = mapSize(full.width, full.height, maxPixels)
  if (width === full.width && height === full.height) return full
  const { canvas, context } = softCanvas(width, height)
  context.drawImage(full, 0, 0, width, height)
  full.close()
  return canvas.transferToImageBitmap()
}

async function recentred(blob: Blob): Promise<{ bitmap: ImageBitmap; tilt: number }> {
  const full = await createImageBitmap(blob, { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' })
  const [width, height] = mapSize(full.width, full.height, MAP_PIXELS)
  const { canvas, context } = softCanvas(width, height)
  context.drawImage(full, 0, 0, width, height)
  full.close()
  const image = context.getImageData(0, 0, canvas.width, canvas.height)
  const tilt = recentreNormals(image.data)
  context.putImageData(image, 0, 0)
  return { bitmap: canvas.transferToImageBitmap(), tilt }
}

async function load({ id, urls }: MapsRequest): Promise<void> {
  const made: ImageBitmap[] = []
  try {
    const [colour, normal, rough] = await Promise.all(urls.map(blobOf))
    const colourMap = await decode(colour, 'default', MAP_PIXELS)
    made.push(colourMap)
    const { bitmap: normalMap, tilt } = await recentred(normal)
    made.push(normalMap)
    const roughMap = await decode(rough, 'none', ROUGH_PIXELS)
    made.push(roughMap)
    const reply: MapsReply = { id, maps: [colourMap, normalMap, roughMap], tilt }
    ;(self as unknown as Worker).postMessage(reply, [colourMap, normalMap, roughMap])
  } catch (error) {
    for (const bitmap of made) bitmap.close()
    const reply: MapsReply = { id, error: String(error) }
    ;(self as unknown as Worker).postMessage(reply)
  }
}

self.onmessage = (event: MessageEvent<MapsRequest>) => {
  void load(event.data)
}
