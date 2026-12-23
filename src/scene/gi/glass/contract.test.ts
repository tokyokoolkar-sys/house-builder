import { CustomBlending, MeshPhysicalMaterial, OneFactor, OneMinusSrcAlphaFactor, SrcAlphaFactor, ZeroFactor } from 'three'
import { describe, expect, it } from 'vitest'
import { GLASS_MARK, GLASS_REFRESH, glassUniforms, markGlass, noLayers, unmarkGlass } from './contract'

describe('markGlass (P0 gate 2: a marked draw must refresh its storage buffers)', () => {
  it('sets the mark with a node-valued refresh property and rebuilds the shader once', () => {
    const material = new MeshPhysicalMaterial()
    const record = material as unknown as Record<string, unknown>
    const version = material.version
    markGlass(material, 'a')
    expect(record[GLASS_MARK]).toBe('a')
    expect(record[GLASS_REFRESH]).toBe(glassUniforms.share)
    // what three's NodeMaterialObserver.containsNode looks for
    expect((record[GLASS_REFRESH] as { isNode?: boolean }).isNode).toBe(true)
    expect(material.version).toBe(version + 1)
    markGlass(material, 'a')
    expect(material.version).toBe(version + 1)
    markGlass(material, 'b')
    expect(record[GLASS_MARK]).toBe('b')
    expect(material.version).toBe(version + 2)
  })

  it('unmarks to a material with neither property', () => {
    const material = new MeshPhysicalMaterial()
    const version = material.version
    unmarkGlass(material)
    expect(material.version).toBe(version)
    markGlass(material, 'a')
    unmarkGlass(material)
    expect(GLASS_MARK in material).toBe(false)
    expect(GLASS_REFRESH in material).toBe(false)
    expect(material.version).toBe(version + 2)
  })

  // v51 (SPEC v51 rule 9): the traced colour is written whole, with alpha 1, over what glows behind the pane.
  it("leaves the glow's mark in the picture's alpha as it is, blends its colour as before, and undoes both", () => {
    const material = new MeshPhysicalMaterial({ transparent: true, opacity: 0.2 })
    const was = { ...material }
    markGlass(material, 'a')
    expect([material.blending, material.blendSrc, material.blendDst]).toEqual([CustomBlending, SrcAlphaFactor, OneMinusSrcAlphaFactor])
    expect([material.blendSrcAlpha, material.blendDstAlpha]).toEqual([ZeroFactor, OneFactor])
    unmarkGlass(material)
    expect([material.blending, material.blendSrcAlpha, material.blendDstAlpha]).toEqual([was.blending, was.blendSrcAlpha, was.blendDstAlpha])
  })

  it('a clone carries neither property: the compile ahead marks its copies itself', () => {
    const material = new MeshPhysicalMaterial()
    markGlass(material, 'a')
    const copy = material.clone()
    expect(GLASS_MARK in copy).toBe(false)
    expect(GLASS_REFRESH in copy).toBe(false)
  })
})

describe('noLayers', () => {
  it('has no layers and makes its blank arrays only when asked', () => {
    expect(noLayers.layerOf(null, 'albedo')).toBe(-1)
    expect(noLayers.pending).toBe(0)
    expect(noLayers.albedo.colorSpace).toBe('srgb')
    expect(noLayers.normal.image.depth).toBe(1)
  })
})
