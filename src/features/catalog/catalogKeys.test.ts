// v40 (SPEC v40 rules 6-7): the shader keys of catalog-textured materials on WebGPU, built by three's rule
// (RenderObject.getMaterialCacheKey, r187): the material's own properties and its prototype's getters in order, numbers
// as on/off (enums as they are), objects as {} (textures by their sampler fields), null as null. What is compiled ahead
// (catalogShapeCopy, then Bounced light's probeMarkedCopy) must key as what is then drawn, and a textured finish drawing
// its kind must key as the same finish untextured, so neither needs a shader of its own.
import type { Material, MeshStandardMaterial } from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { NATURAL, type FinishFamily } from '../../core/finishes'
import type { Finish } from '../../core/types'
import { stubCanvas } from '../finishes/canvasStub'

const ENUMS = ['side', 'blending', 'combine', 'normalMapType']
const SKIP = /^(is[A-Z]|_)|^(visible|version|uuid|name|opacity|userData|iridescenceThicknessRange)$/

function keysOf(material: object): string[] {
  const keys = Object.keys(material)
  for (let proto = Object.getPrototypeOf(material); proto; proto = Object.getPrototypeOf(proto)) {
    const descriptors = Object.getOwnPropertyDescriptors(proto)
    for (const key in descriptors) if (typeof descriptors[key].get === 'function') keys.push(key)
  }
  return keys
}

/** three's material part of a render object's key on the WebGPU backend */
function shaderKey(material: Material): string {
  let key = ''
  for (const property of keysOf(material)) {
    if (SKIP.test(property)) continue
    const value = (material as unknown as Record<string, unknown>)[property]
    let part: string
    if (value === null) part = 'null'
    else if (typeof value === 'number') part = ENUMS.includes(property) ? String(value) : value !== 0 ? '1' : '0'
    else if (typeof value === 'object') {
      const t = value as { isTexture?: boolean; mapping: number; channel: number; magFilter: number; minFilter: number; wrapS: number; wrapT: number; wrapR: number }
      part = '{' + (t.isTexture ? [t.mapping, t.channel, t.magFilter, t.minFilter, t.wrapS, t.wrapT, t.wrapR].join('') : '') + '}'
    } else part = String(value)
    key += `${property}=${part},`
  }
  return key
}

const bitmap = () => ({ width: 4, height: 4, close: () => {} })
/** frames asked for and not yet run: a test ends only once the catalog's frame loops have */
let frames = 0

/** A fresh page on WebGPU, with the catalog's nodes, its list and a worker that answers at once. */
async function page() {
  vi.resetModules()
  stubCanvas()
  vi.stubGlobal('navigator', { gpu: { requestAdapter: async () => ({}) } })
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
      postMessage({ id }: { id: string }) {
        setTimeout(() => this.onmessage?.({ data: { id, maps: [bitmap(), bitmap(), bitmap()], tilt: 0 } }), 0)
      }
    },
  )
  const { settleRendererChoice } = await import('../../scene/renderer')
  expect(await settleRendererChoice()).toBe('webgpu')
  const [materials, slots, list, maps, look, ui, store, ddgi] = await Promise.all([
    import('../finishes/materials'),
    import('./nodeSlots'),
    import('./catalogList'),
    import('./catalogMaps'),
    import('../../core/look'),
    import('../../core/ui'),
    import('../../core/store'),
    import('../../scene/gi/ddgiSystem'),
  ])
  slots.setCatalogNodes({
    contextNode: { context: true },
    normalNode: { normal: true },
    hex: { colorNode: { hexColour: true }, roughnessNode: { hexRoughness: true }, normalNode: { hexNormal: true } },
    varied: { varied: true },
    streetHex: () => ({ colorNode: {}, normalNode: {} }),
    streetVaried: {},
  })
  ui.useUI.setState({ cameraMode: 'orbit' })
  look.useLookStore.setState({ look: 'new' })
  await list.loadCatalog()
  return { ...materials, maps, store, look, probeMarkedCopy: ddgi.probeMarkedCopy }
}

const settle = async () => {
  for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 0))
}

afterEach(async () => {
  for (let i = 0; i < 5000 && frames > 0; i++) await new Promise((r) => setTimeout(r, 0))
  expect(frames).toBe(0)
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const PLASTER: Finish<string> = { kind: 'plaster', color: '#d8d2c4' }
const TEXTURED: Finish<string> = { ...PLASTER, color: '#8a4b3a', texture: { id: 'red_brick', scale: 1, turn: 0 } }
const UNLISTED: Finish<string> = { ...PLASTER, texture: { id: 'not_in_the_list', scale: 1, turn: 0 } }

/** Makes the house hold `ids`, so the catalog draws them (the cap reads the house). */
function houseWith(store: Awaited<ReturnType<typeof page>>['store'], finish: Finish<string>) {
  const doc = store.useHouse.getState().doc
  const levelId = Object.keys(doc.levels)[0]
  store.useHouse.setState({
    doc: { ...doc, walls: { w: { id: 'w', levelId, a: { x: 0, z: 0 }, b: { x: 4, z: 0 }, thickness: 0.2, height: 2.7, left: finish, right: PLASTER } as never } },
  })
}

describe('catalog shader keys on WebGPU (SPEC v40 rule 7)', () => {
  it('a textured finish drawing its kind keys as the same finish untextured', async () => {
    const { surfaceMaterial } = await page()
    const plain = surfaceMaterial('wall', PLASTER)
    const unlisted = surfaceMaterial('wall', UNLISTED)
    expect(unlisted).not.toBe(plain)
    expect(shaderKey(unlisted)).toBe(shaderKey(plain))
  })

  it('the copy compiled ahead keys as the textured material drawn, in its stand-ins and in its maps', async () => {
    const { surfaceMaterial, catalogShapeCopy, catalogShown, maps, store } = await page()
    houseWith(store, TEXTURED)
    await settle()
    const copy = catalogShapeCopy(surfaceMaterial('wall', PLASTER))!
    expect(copy).not.toBeNull()
    const real = surfaceMaterial('wall', TEXTURED)
    await settle()
    expect(maps.catalogLoads()).toEqual({ red_brick: 'ready' })
    expect(catalogShown()).toMatchObject({ maps: 1 })
    expect(shaderKey(real)).toBe(shaderKey(copy))
    // The stand-ins' samplers are the maps': the same key before they arrive.
    const standIns = maps.catalogStandIns()
    for (const slot of ['map', 'normalMap', 'roughnessMap'] as const) {
      const drawn = real[slot]!
      const held = slot === 'map' ? standIns.colour : slot === 'normalMap' ? standIns.normal : standIns.rough
      expect([held.mapping, held.channel, held.magFilter, held.minFilter, held.wrapS, held.wrapT]).toEqual([drawn.mapping, drawn.channel, drawn.magFilter, drawn.minFilter, drawn.wrapS, drawn.wrapT])
    }
  })

  it('and so does the selected one, and the textured kind copied for a textured material not yet drawn', async () => {
    const { surfaceMaterial, catalogShapeCopy, store } = await page()
    houseWith(store, TEXTURED)
    await settle()
    const glow = { glow: '#4a90d9' }
    const copy = catalogShapeCopy(surfaceMaterial('wall', PLASTER, glow))!
    const real = surfaceMaterial('wall', TEXTURED, glow)
    await settle()
    expect(shaderKey(real)).toBe(shaderKey(copy))
    expect(catalogShapeCopy(real)).toBeNull()
    // Unlisted: still drawing its kind, so it has a copy, and the copy keys as the texture would.
    expect(shaderKey(catalogShapeCopy(surfaceMaterial('wall', UNLISTED, glow))!)).toBe(shaderKey(copy))
  })

  it("once marked for the probes, the compile's copy keys as the drawn material marked", async () => {
    const { surfaceMaterial, catalogShapeCopy, probeMarkedCopy, store } = await page()
    houseWith(store, TEXTURED)
    await settle()
    const copy = probeMarkedCopy(catalogShapeCopy(surfaceMaterial('wall', PLASTER))!, 'volume')
    const real = surfaceMaterial('wall', TEXTURED) as MeshStandardMaterial & Record<string, unknown>
    await settle()
    const marked = probeMarkedCopy(real, 'volume')
    expect(shaderKey(copy)).toBe(shaderKey(marked))
    // And as the drawn material itself once followMaterials marks it in place (the mark goes last on both).
    const mark = Object.keys(marked).at(-1)!
    real[mark] = 'volume'
    expect(shaderKey(real)).toBe(shaderKey(copy))
  })

  it('for every family, kind and look a finish is drawn with', async () => {
    const { surfaceMaterial, catalogShapeCopy, store } = await page()
    houseWith(store, TEXTURED)
    await settle()
    const looks = [{}, { glow: '#4a90d9' }, { unit: 0.5 }, { doubleSided: true }, { opacity: 0.4 }, { surface: [0.3, 0.2] as [number, number] }, { plain: true }]
    const pairs: [MeshStandardMaterial, MeshStandardMaterial, string][] = []
    for (const family of Object.keys(NATURAL) as FinishFamily[])
      for (const kind of Object.keys(NATURAL[family]))
        looks.forEach((look, i) => {
          const plain = surfaceMaterial(family, { kind, color: '#808080' }, look)
          const copy = catalogShapeCopy(plain)!
          const real = surfaceMaterial(family, { kind, color: '#707070', texture: { id: 'red_brick', scale: 2, turn: 1 } }, look)
          const unlisted = surfaceMaterial(family, { kind, color: '#606060', texture: { id: 'not_in_the_list', scale: 1, turn: 0 } }, look)
          expect(shaderKey(unlisted), `${family} ${kind} look ${i}: drawing its kind`).toBe(shaderKey(plain))
          pairs.push([copy, real, `${family} ${kind} look ${i}`])
        })
    await settle()
    for (const [copy, real, label] of pairs) expect(shaderKey(real), label).toBe(shaderKey(copy))
    expect(pairs.length).toBeGreaterThan(150)
  })
})

describe('v47: hex-tiled shader keys on WebGPU (SPEC v47 rule 9)', () => {
  const HEX: Finish<string> = { ...PLASTER, color: '#9a9a9a', texture: { id: 'cracked_concrete', scale: 1, turn: 0 } }
  const SHIFTING: Finish<string> = { ...PLASTER, color: '#9a9a9b', texture: { id: 'brushed_concrete', scale: 1, turn: 0 } }
  const HEX_OFF: Finish<string> = { ...HEX, texture: { ...HEX.texture!, hex: false } }
  const slots = (material: MeshStandardMaterial) => material as unknown as Record<string, unknown>

  it('a hex-tiled material holds the hex nodes and its mark, and keys apart from a plain textured one', async () => {
    const { surfaceMaterial, store } = await page()
    houseWith(store, { ...PLASTER, layers: [HEX, TEXTURED] } as never)
    const hex = surfaceMaterial('wall', HEX)
    const plain = surfaceMaterial('wall', TEXTURED)
    await settle()
    expect(slots(hex).colorNode).toEqual({ hexColour: true })
    expect(slots(hex).roughnessNode).toEqual({ hexRoughness: true })
    expect(slots(hex).normalNode).toEqual({ hexNormal: true })
    expect(slots(hex).catalogHexTiled).toBe(1)
    expect(slots(plain).catalogHexTiled).toBe(0)
    expect(slots(plain).colorNode).toEqual({ varied: true })
    expect(shaderKey(hex)).not.toBe(shaderKey(plain))
  })

  it('a turning and a shifting texture share one shader and differ in their turn', async () => {
    const { surfaceMaterial, store } = await page()
    houseWith(store, { ...PLASTER, layers: [HEX, SHIFTING] } as never)
    const a = surfaceMaterial('wall', HEX)
    const b = surfaceMaterial('wall', SHIFTING)
    await settle()
    expect(shaderKey(a)).toBe(shaderKey(b))
    expect([a.userData.hexTurn, b.userData.hexTurn]).toEqual([1, 0])
  })

  it('the switch off keys and draws as a plain textured material, varied (SPEC v47 rule 15)', async () => {
    const { surfaceMaterial, store } = await page()
    houseWith(store, { ...PLASTER, layers: [HEX_OFF, TEXTURED] } as never)
    const off = surfaceMaterial('wall', HEX_OFF)
    const plain = surfaceMaterial('wall', TEXTURED)
    await settle()
    expect(slots(off).colorNode).toEqual({ varied: true })
    expect(slots(off).normalNode).toEqual({ normal: true })
    expect(shaderKey(off)).toBe(shaderKey(plain))
  })

  it('drawing its kind, it keys as the finish untextured; its copy compiled ahead keys as it then draws, marked or not', async () => {
    const { surfaceMaterial, catalogShapeCopy, probeMarkedCopy, look, store } = await page()
    houseWith(store, HEX)
    look.useLookStore.setState({ look: 'classic' })
    const real = surfaceMaterial('wall', HEX) as MeshStandardMaterial & Record<string, unknown>
    await settle()
    expect(shaderKey(real)).toBe(shaderKey(surfaceMaterial('wall', PLASTER)))
    const copy = catalogShapeCopy(real)!
    const marked = probeMarkedCopy(copy, 'volume')
    look.useLookStore.setState({ look: 'new' })
    await settle()
    expect(real.catalogHexTiled).toBe(1)
    expect(shaderKey(real)).toBe(shaderKey(copy))
    expect(shaderKey(probeMarkedCopy(real, 'volume'))).toBe(shaderKey(marked))
  })
})
