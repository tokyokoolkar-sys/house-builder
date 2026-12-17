// WebGPU's glass lens (SPEC "Glass lens" rules 1, 3, 8): which lighting model a material gets, the library install,
// Bounced light's class on the lens's, and the backdrop's node graph built to WGSL without a GPU.
import { AmbientLight, BoxGeometry, Mesh, MeshPhysicalMaterial, Vector4 } from 'three'
import { lights } from 'three/tsl'
import { MeshPhysicalNodeMaterial, PhysicalLightingModel, StandardNodeLibrary } from 'three/webgpu'
import { describe, expect, it } from 'vitest'
import { DEFAULT_GLASS } from '../../core/constants'
import { glassMaterial } from './glassMaterial'
import { ddgiMaterialClasses } from '../../scene/gi/ddgiEnvironment'
import { bindingCounts, fragmentWgsl } from '../../scene/gi/glass/shaderTestKit'
import { copyLens, LENS_BLOCK, LENS_MARK, LENS_SAMPLES, type LensMark } from './lens'
import { installLens, lensBackdrop, LensLightingModel, LensPhysicalNodeMaterial } from './lensGPU'
import { blockTexture } from './patterns'

const marked = (mark: LensMark | null, transmission = 1) => {
  const material = new LensPhysicalNodeMaterial()
  material.transmission = transmission
  if (mark) (material as unknown as Record<string, unknown>)[LENS_MARK] = mark
  return material
}

describe('the lighting model (rules 1, 8)', () => {
  it('a marked material drawn through the transmission pass gets the lens model, with three\'s transmission off', () => {
    const model = marked('blocks').setupLightingModel()
    expect(model).toBeInstanceOf(LensLightingModel)
    expect(model.transmission).toBe(false)
    expect((model as LensLightingModel).mark).toBe('blocks')
  })

  it('an unmarked material, or a marked one without transmission, gets exactly three\'s model', () => {
    for (const material of [marked(null), marked('ribs', 0)]) {
      const model = material.setupLightingModel()
      expect(model).not.toBeInstanceOf(LensLightingModel)
      expect(model).toBeInstanceOf(PhysicalLightingModel)
      expect(model.transmission).toBe(material.transmission > 0)
    }
  })

  it('Bounced light\'s physical class is on the lens\'s, so a lens material keeps its model with Bounced light On', () => {
    const { physical } = ddgiMaterialClasses({ uuid: 'v' } as never)
    const material = new physical() as unknown as LensPhysicalNodeMaterial
    expect(material).toBeInstanceOf(LensPhysicalNodeMaterial)
    material.transmission = 1
    ;(material as unknown as Record<string, unknown>)[LENS_MARK] = 'ribs'
    expect(material.setupLightingModel()).toBeInstanceOf(LensLightingModel)
  })
})

describe('installLens', () => {
  it('in three\'s real library: a New block glass becomes a marked lens node material with the lens model, clear glass three\'s', () => {
    const library = new StandardNodeLibrary()
    expect(installLens({ library })).toBe(true)
    const block = glassMaterial({ ...DEFAULT_GLASS, pattern: 'blocks', block: { w: 0.235, h: 0.05, joint: 0.006 } })
    const node = library.fromMaterial(block) as unknown as LensPhysicalNodeMaterial & Record<string, unknown>
    expect(node).toBeInstanceOf(LensPhysicalNodeMaterial)
    expect(node[LENS_MARK]).toBe('blocks')
    expect((node[LENS_BLOCK] as Vector4).toArray()).toEqual([0.241, 0.056, 0.235, 0.05])
    expect(node.setupLightingModel()).toBeInstanceOf(LensLightingModel)
    const clear = library.fromMaterial(glassMaterial(DEFAULT_GLASS)) as unknown as LensPhysicalNodeMaterial
    expect(clear.setupLightingModel()).not.toBeInstanceOf(LensLightingModel)
  })

  it('replaces three\'s own physical class in the library, once, and nobody else\'s', () => {
    const library = { materialNodes: new Map<string, unknown>([['MeshPhysicalMaterial', MeshPhysicalNodeMaterial]]) }
    expect(installLens({ library })).toBe(true)
    expect(library.materialNodes.get('MeshPhysicalMaterial')).toBe(LensPhysicalNodeMaterial)
    expect(installLens({ library })).toBe(false)
    const other = class extends MeshPhysicalNodeMaterial {}
    const taken = { materialNodes: new Map<string, unknown>([['MeshPhysicalMaterial', other]]) }
    expect(installLens({ library: taken })).toBe(false)
    expect(taken.materialNodes.get('MeshPhysicalMaterial')).toBe(other)
    expect(installLens({})).toBe(false)
  })

  it('keys a lens glass by the samples of the target being drawn, as an enumerable property three keys by', () => {
    const renderer = { library: { materialNodes: new Map<string, unknown>([['MeshPhysicalMaterial', MeshPhysicalNodeMaterial]]) }, currentSamples: 1 }
    expect(installLens(renderer)).toBe(true)
    const glass = glassMaterial({ ...DEFAULT_GLASS, pattern: 'blocks' }) as unknown as Record<string, unknown>
    expect(Object.keys(glass)).toContain(LENS_SAMPLES)
    expect(glass[LENS_SAMPLES]).toBe('1')
    renderer.currentSamples = 4
    expect(glass[LENS_SAMPLES]).toBe('4')
    // A compile-ahead copy keys the same way; clear glass carries no key at all.
    const copy = new MeshPhysicalMaterial()
    copyLens(glass as never, copy)
    expect((copy as unknown as Record<string, unknown>)[LENS_SAMPLES]).toBe('4')
    expect(Object.keys(glassMaterial(DEFAULT_GLASS))).not.toContain(LENS_SAMPLES)
  })
})

describe('the backdrop\'s node graph (rules 2, 3, 5)', () => {
  /** A pane drawing only the lens's backdrop (the kit has no lights, so the backdrop is the output). */
  const wgsl = (mark: LensMark) => {
    const material = marked(mark)
    if (mark !== 'none') material.normalMap = blockTexture(0.025, 0.107, 0.232)
    if (mark === 'blocks') (material as unknown as Record<string, unknown>)[LENS_BLOCK] = new Vector4(0.241, 0.056, 0.235, 0.05)
    material.backdropNode = lensBackdrop(mark)
    return fragmentWgsl(new Mesh(new BoxGeometry(1, 1, 0.08), material))
  }

  it.each(['none', 'ribs', 'blocks', 'hammered'] as const)('%s glass builds, reading one depth copy and the scene\'s colour', (mark) => {
    const source = wgsl(mark)
    expect(source).toContain('texture_depth_2d')
    expect(source.match(/var\s+\w+\s*:\s*texture_depth_2d/g)).toHaveLength(1)
    expect(bindingCounts(source).textures).toBeGreaterThanOrEqual(2)
    expect(source).toContain('refract(')
  })

  it('the lens model\'s own start builds: lit by a light, the shader reads the depth and the scene through the lens', () => {
    new StandardNodeLibrary() // registers three's light node classes on the lights
    const material = marked('blocks')
    material.normalMap = blockTexture(0.025, 0.107, 0.232)
    ;(material as unknown as Record<string, unknown>)[LENS_BLOCK] = new Vector4(0.241, 0.056, 0.235, 0.05)
    material.lightsNode = lights([new AmbientLight()])
    const source = fragmentWgsl(new Mesh(new BoxGeometry(1, 1, 0.08), material))
    expect(source.match(/var\s+\w+\s*:\s*texture_depth_2d/g)).toHaveLength(1)
    expect(source).toMatch(/747796405/)
    expect(source).toContain('refract(')
  })

  it('only block glass carries the per-block term (its hash and its grid)', () => {
    expect(wgsl('blocks')).toMatch(/747796405/)
    expect(wgsl('ribs')).not.toMatch(/747796405/)
  })
})
