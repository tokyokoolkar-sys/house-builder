// v31 fix: bounced light reads a photo finish as bright as the drawn finish it replaces (SPEC v31 rule 4). albedo.ts
// takes a photo map's exact mean (userData.meanLinear); the drawn map is read as albedo.ts reads it in the browser: the
// pattern drawn down to 32 px, as bytes, made linear and averaged.
import { BoxGeometry, Color, DataTexture, MeshStandardMaterial, SRGBColorSpace } from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { surfaceAlbedo } from '../../scene/gi/albedo'
import { stubCanvas } from './canvasStub'
import { patternFor } from './patterns'
import { rasterContext } from './rasterCanvasTestKit'

/** the drawn pattern as albedo.ts reads it: drawn, boxed down to 32 x 32, as 8-bit sRGB */
function drawnReadTexture(family: 'wall' | 'floor' | 'roof', kind: string): DataTexture {
  const pattern = patternFor(family, kind)!
  const size = pattern.size
  const g = rasterContext(size)
  pattern.draw(g, size)
  const { data } = g.getImageData(0, 0, size, size)
  const READ = 32
  const block = size / READ
  const sum = new Float32Array(READ * READ * 4)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const to = (Math.floor(y / block) * READ + Math.floor(x / block)) * 4
      for (let c = 0; c < 3; c++) sum[to + c] += data[(y * size + x) * 4 + c] / (block * block)
    }
  }
  const bytes = new Uint8Array(READ * READ * 4)
  for (let i = 0; i < bytes.length; i++) bytes[i] = i % 4 === 3 ? 255 : Math.round(sum[i])
  const texture = new DataTexture(bytes, READ, READ)
  texture.colorSpace = SRGBColorSpace
  return texture
}

/** fetch and createImageBitmap answering at once with stand-in bitmaps */
function fakeNetwork() {
  vi.stubGlobal('fetch', vi.fn(async (url: string) => ({ ok: true, status: 200, blob: async () => ({ url }) })))
  vi.stubGlobal('createImageBitmap', vi.fn(async (blob: { url: string }) => ({ width: 1024, height: 1024, url: blob.url })))
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const CASES = [
  ['wall', 'brick', ['#a85d42', '#c0201a', '#3b5ba8', '#d8d0c4']],
  ['floor', 'oak', ['#be9060', '#a07050', '#6b4a32']],
  ['roof', 'shingle', ['#6b6b6b', '#4a3b33', '#9aa3ad']],
] as const

describe('bounced light on a photo finish', () => {
  it.each(CASES)('%s %s: the photo albedo is within 2%% per channel of the drawn albedo at the same colour', async (family, kind, colours) => {
    vi.resetModules()
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    stubCanvas()
    fakeNetwork()
    const [{ surfaceMaterial }, { useLookStore }, { usePhotoStore }, { useUI }, { PHOTO_KINDS }] = await Promise.all([
      import('./materials'),
      import('../../core/look'),
      import('../../core/photo'),
      import('../../core/ui'),
      import('./photo'),
    ])
    useUI.setState({ cameraMode: 'orbit' })
    useLookStore.setState({ look: 'new' })
    usePhotoStore.setState({ photo: 'on' })
    const read = drawnReadTexture(family, kind)
    const geometry = new BoxGeometry()
    // the maps arrive
    surfaceMaterial(family, { kind, color: colours[0] })
    for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0))
    for (const colour of colours) {
      const photo = surfaceMaterial(family, { kind, color: colour })
      expect((photo.map?.image as { url?: string }).url).toMatch(/_diff\.jpg$/)
      expect(photo.map?.userData.meanLinear).toEqual([...PHOTO_KINDS[`${family}:${kind}`].meanLinear])
      const albedoPhoto = surfaceAlbedo(photo, geometry, new Color())
      // the drawn material at the same colour: its colour (the pattern's headroom included) over its drawn picture
      usePhotoStore.getState().setPhoto('off')
      const drawnColour = surfaceMaterial(family, { kind, color: colour }).color.clone()
      usePhotoStore.getState().setPhoto('on')
      const albedoDrawn = surfaceAlbedo(new MeshStandardMaterial({ color: drawnColour, map: read }), geometry, new Color())
      for (const c of ['r', 'g', 'b'] as const) {
        expect(Math.abs(albedoPhoto[c] / albedoDrawn[c] - 1)).toBeLessThan(0.02)
      }
    }
  })
})
