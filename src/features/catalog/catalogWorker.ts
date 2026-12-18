// v40 (SPEC v40 rule 6): fetches and decodes a catalog texture's three maps off the main thread, re-centring the normal
// map, and hands back ImageBitmaps (flipped here: three does not flip an ImageBitmap). One message per id.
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

const decode = (blob: Blob, colorSpaceConversion: ColorSpaceConversion) =>
  createImageBitmap(blob, { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion })

async function recentred(blob: Blob): Promise<{ bitmap: ImageBitmap; tilt: number }> {
  const decoded = await decode(blob, 'none')
  const canvas = new OffscreenCanvas(decoded.width, decoded.height)
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) throw new Error('no 2D context in the worker')
  context.drawImage(decoded, 0, 0)
  decoded.close()
  const image = context.getImageData(0, 0, canvas.width, canvas.height)
  const tilt = recentreNormals(image.data)
  context.putImageData(image, 0, 0)
  return { bitmap: canvas.transferToImageBitmap(), tilt }
}

async function load({ id, urls }: MapsRequest): Promise<void> {
  const made: ImageBitmap[] = []
  try {
    const [colour, normal, rough] = await Promise.all(urls.map(blobOf))
    const colourMap = await decode(colour, 'default')
    made.push(colourMap)
    const { bitmap: normalMap, tilt } = await recentred(normal)
    made.push(normalMap)
    const roughMap = await decode(rough, 'none')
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
