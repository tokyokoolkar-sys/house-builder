// v40 (SPEC v40 rules 5, 6 and 9): what a textured finish draws on WebGL, and when the catalog asks for nothing:
// its kind in Classic, Plan and Elevation, for an id the list does not hold, beyond the cap, tinted, and after a failed
// download (one warning, not asked again); the texture otherwise, flat in its mean until the maps come, then untinted
// at its scale and turn. A house with no texture makes no worker, fetches nothing and loads no list.
import type { MeshStandardMaterial } from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { NATURAL, type FinishFamily } from '../../core/finishes'
import type { ColorRef, Finish, HouseDoc, WallFinish } from '../../core/types'
import { stubCanvas } from '../finishes/canvasStub'
import { textureRepeat } from './catalogRules'

const bitmap = () => ({ width: 4, height: 4, close: () => {} })
let frames = 0

interface Page {
  posted: string[]
  workers: number
  fetched: ReturnType<typeof vi.fn>
}

/** A fresh page on WebGL (the renderer before it settles) with a worker that answers `reply` for every id. */
async function page(reply: 'maps' | 'error' | 'crash' = 'maps') {
  vi.resetModules()
  stubCanvas()
  const seen: Page = { posted: [], workers: 0, fetched: vi.fn() }
  vi.stubGlobal('fetch', seen.fetched)
  vi.stubGlobal('requestAnimationFrame', (step: (t: number) => void) => {
    frames++
    return setTimeout(() => {
      frames--
      step(0)
    }, 0)
  })
  vi.stubGlobal(
    'Worker',
    class {
      onmessage: ((event: { data: unknown }) => void) | null = null
      constructor() {
        seen.workers++
      }
      onerror: ((event: Event) => void) | null = null
      onmessageerror: ((event: Event) => void) | null = null
      terminate() {}
      postMessage({ id }: { id: string }) {
        seen.posted.push(id)
        if (reply === 'crash') {
          setTimeout(() => this.onerror?.(new Event('error')), 0)
          return
        }
        const data = reply === 'maps' ? { id, maps: [bitmap(), bitmap(), bitmap()], tilt: 0 } : { id, error: 'HTTP 404' }
        setTimeout(() => this.onmessage?.({ data }), 0)
      }
    },
  )
  const [materials, list, maps, look, ui, store] = await Promise.all([
    import('../finishes/materials'),
    import('./catalogList'),
    import('./catalogMaps'),
    import('../../core/look'),
    import('../../core/ui'),
    import('../../core/store'),
  ])
  ui.useUI.setState({ cameraMode: 'orbit' })
  look.useLookStore.setState({ look: 'new' })
  /** the house wears these finishes, one wall each, so the catalog draws their ids (the cap reads the house) */
  const wear = (...finishes: Finish<string>[]) => {
    const doc: HouseDoc = structuredClone(store.useHouse.getState().doc)
    doc.walls = {}
    finishes.forEach((finish, i) => {
      doc.walls[`w${i}`] = { id: `w${i}`, levelId: doc.levels[0].id, a: { x: 0, z: i }, b: { x: 4, z: i }, bulge: 0, finish: { left: finish as WallFinish, right: PLASTER as WallFinish } }
    })
    store.useHouse.getState().load(doc)
  }
  return { ...materials, list, maps, look, ui, wear, seen }
}

const settle = async () => {
  for (let i = 0; i < 40; i++) await new Promise((r) => setTimeout(r, 0))
}

afterEach(async () => {
  for (let i = 0; i < 5000 && frames > 0; i++) await new Promise((r) => setTimeout(r, 0))
  expect(frames).toBe(0)
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const PLASTER: Finish<string> = { kind: 'plaster', color: '#d8d2c4' }
const textured = (id: string, scale = 1, turn: 0 | 1 | 2 | 3 = 0): Finish<string> => ({ kind: 'brick', color: '#8a4b3a', texture: { id, scale, turn } })
const BRICK = textured('red_brick')

/** Draws its kind: the same map and colour as the finish without its texture, and no roughness map. */
function drawsKind(material: MeshStandardMaterial, plain: MeshStandardMaterial) {
  expect(material.map).toBe(plain.map)
  expect(material.color.getHex()).toBe(plain.color.getHex())
  expect(material.roughnessMap).toBeNull()
}

describe('quiet when unused (rule 9)', () => {
  it('a house with no texture makes no worker, fetches nothing and loads no list', async () => {
    const { surfaceMaterial, list, seen } = await page()
    for (const [family, kinds] of Object.entries(NATURAL) as [FinishFamily, Record<string, ColorRef>][]) {
      for (const [kind, color] of Object.entries(kinds)) surfaceMaterial(family, { kind, color })
    }
    await settle()
    expect(seen.workers).toBe(0)
    expect(seen.fetched).not.toHaveBeenCalled()
    expect(list.catalogEntries()).toBeNull()
  })
})

describe('what a textured finish draws (rule 5)', () => {
  it('in New: flat in its mean, then its maps untinted at its scale and turn; once asked for', async () => {
    const { surfaceMaterial, wear, list, seen } = await page()
    const finish = textured('red_brick', 2, 1)
    wear(finish)
    const material = surfaceMaterial('wall', finish)
    await settle()
    const entry = list.catalogEntry('red_brick')!
    expect(entry).not.toBeNull()
    expect(seen.posted).toEqual(['red_brick'])
    expect(material.color.getHex()).toBe(0xffffff)
    expect(material.roughnessMap).not.toBeNull()
    expect(material.normalMap).not.toBeNull()
    const [sx, sy] = textureRepeat(entry.size, 2, 1)
    expect(material.map!.repeat.x).toBeCloseTo(sx)
    expect(material.map!.repeat.y).toBeCloseTo(sy)
    expect(material.map!.rotation).toBeCloseTo(Math.PI / 2)
    // A second material of the same id (another scale) shares the download.
    surfaceMaterial('floor', textured('red_brick', 0.5, 0))
    await settle()
    expect(seen.posted).toEqual(['red_brick'])
  })

  it('in Classic, Plan and Elevation: its kind, and nothing asked for', async () => {
    const { surfaceMaterial, wear, look, ui, seen } = await page()
    look.useLookStore.setState({ look: 'classic' })
    wear(BRICK)
    const plain = surfaceMaterial('wall', { kind: 'brick', color: '#8a4b3a' })
    const material = surfaceMaterial('wall', BRICK)
    await settle()
    drawsKind(material, plain)
    expect(seen.posted).toEqual([])
    for (const cameraMode of ['plan', 'elevation'] as const) {
      ui.useUI.setState({ cameraMode })
      look.useLookStore.setState({ look: 'new' })
      await settle()
      drawsKind(material, plain)
    }
    expect(seen.posted).toEqual([])
    // Back to the 3D view in New: the texture.
    ui.useUI.setState({ cameraMode: 'orbit' })
    await settle()
    expect(seen.posted).toEqual(['red_brick'])
    expect(material.color.getHex()).toBe(0xffffff)
  })

  it('on a facade screen: its kind, a copy the catalog does not follow, nothing asked for', async () => {
    const { surfaceMaterial, wear, seen } = await page()
    const { screenMaterial } = await import('../facade/screenMaterial')
    const frame = { kind: 'metal', color: '#8a4b3a', texture: { id: 'red_brick', scale: 1, turn: 0 } } as const
    wear(frame)
    const screen = screenMaterial(frame, 2, 1, 0.1)
    const plain = surfaceMaterial('trim', { kind: 'metal', color: '#8a4b3a' })
    await settle()
    expect(screen.map).toBe(plain.map)
    expect(screen.color.getHex()).toBe(plain.color.getHex())
    expect(screen.userData).not.toHaveProperty('catalogShown')
    expect(seen.posted).toEqual([])
  })

  it('for an id the list does not hold: its kind, nothing asked for', async () => {
    const { surfaceMaterial, wear, seen } = await page()
    const unlisted = textured('not_in_the_list_09')
    wear(unlisted)
    const plain = surfaceMaterial('wall', { kind: 'brick', color: '#8a4b3a' })
    const material = surfaceMaterial('wall', unlisted)
    await settle()
    drawsKind(material, plain)
    expect(seen.posted).toEqual([])
  })

  it('tinted (an invalid edit’s red): its kind in the tint', async () => {
    const { surfaceMaterial, wear, seen } = await page()
    wear(BRICK)
    const material = surfaceMaterial('wall', BRICK, { tint: '#ff0000' })
    await settle()
    expect(material.color.getHex()).toBe(0xff0000)
    expect(material.roughnessMap).toBeNull()
    expect(seen.posted).toEqual([])
  })

  it('beyond the cap: the first 16 ids in id order are drawn, the rest draw their kind and are not asked for', async () => {
    const { surfaceMaterial, wear, list, seen } = await page()
    await list.loadCatalog()
    const ids = [...list.catalogEntries()!.keys()].sort().slice(0, 17)
    wear(...ids.map((id) => textured(id)))
    const last = textured(ids[16])
    const plain = surfaceMaterial('wall', { kind: 'brick', color: '#8a4b3a' })
    const beyond = surfaceMaterial('wall', last)
    const within = surfaceMaterial('wall', textured(ids[15]))
    await settle()
    drawsKind(beyond, plain)
    expect(within.color.getHex()).toBe(0xffffff)
    expect(seen.posted).toEqual([ids[15]])
    // Its finish removed from the house, the 17th is drawn.
    wear(...ids.slice(1).map((id) => textured(id)))
    await settle()
    expect(seen.posted).toContain(ids[16])
    expect(beyond.color.getHex()).toBe(0xffffff)
  })

  it('back to its kind after the stand-ins, a fixed-surface or plain material keeps the surface it was made with', async () => {
    const { surfaceMaterial, wear, maps } = await page('error')
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const frame = textured('red_brick')
    wear(frame)
    const fixed = surfaceMaterial('trim', frame, { surface: [0.4, 0.6] })
    const plain = surfaceMaterial('roof', frame, { plain: true })
    const made = { fixed: [fixed.roughness, fixed.metalness], plain: [plain.roughness, plain.metalness] }
    const fixedUntextured = surfaceMaterial('trim', { kind: 'brick', color: '#8a4b3a' }, { surface: [0.4, 0.6] })
    expect([fixedUntextured.roughness, fixedUntextured.metalness]).toEqual([0.4, 0.6])
    await settle()
    expect(maps.catalogFailed('red_brick')).toBe(true)
    expect([fixed.roughness, fixed.metalness]).toEqual([0.4, 0.6])
    expect([plain.roughness, plain.metalness]).toEqual(made.plain)
    expect(made.fixed).toEqual([0.4, 0.6])
  })

  it('a worker that dies: every id it held draws its kind, with one warning each', async () => {
    const { surfaceMaterial, wear, maps, seen } = await page('crash')
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    wear(BRICK)
    const plain = surfaceMaterial('wall', { kind: 'brick', color: '#8a4b3a' })
    const material = surfaceMaterial('wall', BRICK)
    await settle()
    expect(maps.catalogFailed('red_brick')).toBe(true)
    drawsKind(material, plain)
    expect(warn).toHaveBeenCalledTimes(1)
    expect(seen.workers).toBe(1)
  })

  it('let go while its maps go up, then asked for again: every map is uploaded before a material takes it', async () => {
    const { surfaceMaterial, wear, maps } = await page()
    const uploaded = new Set<unknown>()
    maps.setCatalogUpload((texture) => uploaded.add(texture))
    wear(BRICK)
    const material = surfaceMaterial('wall', BRICK)
    // The worker's answer, then one frame: one map up.
    await new Promise((r) => setTimeout(r, 0))
    await new Promise((r) => setTimeout(r, 0))
    wear(PLASTER)
    await new Promise((r) => setTimeout(r, 0))
    wear(BRICK)
    await settle()
    const ready = maps.catalogMaps('red_brick', () => {})
    expect(ready).not.toBeNull()
    for (const map of [ready!.colour, ready!.normal, ready!.rough]) expect(uploaded.has(map)).toBe(true)
    expect(material.color.getHex()).toBe(0xffffff)
  })

  it('after a failed download: its kind, one warning, and not asked again this page', async () => {
    const { surfaceMaterial, wear, maps, seen } = await page('error')
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    wear(BRICK)
    const plain = surfaceMaterial('wall', { kind: 'brick', color: '#8a4b3a' })
    const material = surfaceMaterial('wall', BRICK)
    await settle()
    expect(maps.catalogFailed('red_brick')).toBe(true)
    drawsKind(material, plain)
    surfaceMaterial('floor', textured('red_brick', 3, 2))
    wear(BRICK, PLASTER)
    await settle()
    expect(seen.posted).toEqual(['red_brick'])
    expect(warn).toHaveBeenCalledTimes(1)
    expect(String(warn.mock.calls[0][0])).toContain('red_brick')
  })
})

describe('v47: hex tiling on WebGL (SPEC v47 rules 3, 7-9)', () => {
  const hexOn = (material: MeshStandardMaterial, hook: unknown) => Object.hasOwn(material, 'onBeforeCompile') && material.onBeforeCompile === hook

  it('a stochastic texture takes the hook and turns; brick, and a switch set off, stay plain (with the variation)', async () => {
    const { surfaceMaterial, wear } = await page()
    const { hexBeforeCompile, variedBeforeCompile } = await import('../textures/hexGL')
    const concrete = textured('cracked_concrete')
    const off: Finish<string> = { ...concrete, texture: { ...concrete.texture!, hex: false } }
    const brickOn: Finish<string> = { ...BRICK, texture: { ...BRICK.texture!, hex: true } }
    wear(concrete, off, BRICK, brickOn)
    const [a, b, c, d] = [concrete, off, BRICK, brickOn].map((finish) => surfaceMaterial('wall', finish))
    await settle()
    expect(hexOn(a, hexBeforeCompile)).toBe(true)
    expect(a.userData.hexTurn).toBe(1)
    expect(hexOn(b, variedBeforeCompile)).toBe(true)
    expect(hexOn(c, variedBeforeCompile)).toBe(true)
    expect(hexOn(d, hexBeforeCompile)).toBe(true)
    // the variation reads the part's metres per UV unit (SPEC v47 rule 15)
    expect([a, b, c, d].map((m) => m.userData.surfaceUnit)).toEqual([1, 1, 1, 1])
  })

  it('a texture with a direction shifts only', async () => {
    const { surfaceMaterial, wear } = await page()
    const brushed = textured('brushed_concrete')
    wear(brushed)
    const material = surfaceMaterial('wall', brushed)
    await settle()
    expect(material.userData.hexTurn).toBe(0)
  })

  it('drawing its kind (Classic) drops the hook; the compile-ahead copy carries it as the texture would draw', async () => {
    const { surfaceMaterial, wear, look, catalogShapeCopy } = await page()
    const { hexBeforeCompile } = await import('../textures/hexGL')
    const concrete = textured('cracked_concrete')
    wear(concrete)
    const material = surfaceMaterial('wall', concrete)
    await settle()
    look.useLookStore.setState({ look: 'classic' })
    await settle()
    expect(Object.hasOwn(material, 'onBeforeCompile')).toBe(false)
    const copy = catalogShapeCopy(material)!
    expect(hexOn(copy, hexBeforeCompile)).toBe(true)
    expect(copy.userData.hexTurn).toBe(1)
  })

  it("lets go of three's hold on the material when its hook changes, so New again compiles its uniforms anew", async () => {
    const { surfaceMaterial, wear, look } = await page()
    const { hexBeforeCompile } = await import('../textures/hexGL')
    const concrete = textured('cracked_concrete')
    wear(concrete)
    const material = surfaceMaterial('wall', concrete)
    await settle()
    let disposed = 0
    material.addEventListener('dispose', () => disposed++)
    look.useLookStore.setState({ look: 'classic' })
    await settle()
    expect(disposed).toBe(1)
    look.useLookStore.setState({ look: 'new' })
    await settle()
    expect(hexOn(material, hexBeforeCompile)).toBe(true)
    expect(disposed).toBe(2)
    // a change that leaves its hook as it is (another part's texture arriving in the house) keeps what three holds
    wear(concrete, BRICK)
    await settle()
    expect(disposed).toBe(2)
  })
})
