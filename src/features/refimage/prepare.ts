// v22 (SPEC v22 22c, I2): a picked file made ready to store: a picture larger than MAX_SIDE is drawn smaller.
import { fitSize } from './refImage'

export interface PreparedImage {
  blob: Blob
  width: number
  height: number
}

/**
 * Decodes the file. A picture over MAX_SIDE pixels on a side is redrawn smaller (as PNG, or as JPEG when it was one);
 * any other is kept exactly as picked.
 */
export async function prepareImage(file: Blob): Promise<PreparedImage> {
  const bitmap = await createImageBitmap(file)
  try {
    const { width, height } = fitSize(bitmap.width, bitmap.height)
    if (width === bitmap.width && height === bitmap.height) return { blob: file, width, height }
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d')
    if (!context) throw new Error('No 2D canvas')
    context.drawImage(bitmap, 0, 0, width, height)
    const type = file.type === 'image/jpeg' ? 'image/jpeg' : 'image/png'
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((out) => (out ? resolve(out) : reject(new Error('Could not encode the image'))), type, 0.92),
    )
    return { blob, width, height }
  } finally {
    bitmap.close()
  }
}
