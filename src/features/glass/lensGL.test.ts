// WebGL's glass lens (SPEC "Glass lens" rule 4): the lens goes into three's own physical shader, or a test fails.
import { MeshPhysicalMaterial, ShaderChunk, ShaderLib, Vector4, type WebGLProgramParametersWithUniforms } from 'three'
import { describe, expect, it } from 'vitest'
import { lensKnobs, markLens } from './lens'
import { DEFAULT_GLASS } from '../../core/constants'
import { LENS_PARS_AFTER, LENS_TRANSMISSION, LENS_TRANSMISSION_CHUNK, lensBeforeCompile, lensFragment, THREE_REFRACTION_CALL } from './lensGL'

const physical = ShaderLib.physical.fragmentShader

describe('the lens in three\'s physical shader (r187)', () => {
  it('finds the includes it hooks and the one refraction call it replaces', () => {
    expect(physical.split(LENS_PARS_AFTER)).toHaveLength(2)
    expect(physical.split(LENS_TRANSMISSION)).toHaveLength(2)
    expect(ShaderChunk.transmission_fragment.split(THREE_REFRACTION_CALL)).toHaveLength(2)
    expect(LENS_TRANSMISSION_CHUNK).not.toContain(THREE_REFRACTION_CALL)
    expect(LENS_TRANSMISSION_CHUNK).toContain('lensVolumeRefraction( nonPerturbedNormal, LENS_TILE, ')
  })

  it('puts its functions after three\'s transmission functions and its call where three\'s was', () => {
    const source = lensFragment(physical)
    expect(source).not.toContain(LENS_TRANSMISSION)
    expect(source.indexOf('vec4 lensVolumeRefraction(')).toBeGreaterThan(source.indexOf(LENS_PARS_AFTER))
    expect(source.indexOf('lensVolumeRefraction( nonPerturbedNormal')).toBeGreaterThan(source.indexOf('#include <normal_fragment_begin>'))
  })

  it('leaves a shader without the includes as it was', () => {
    expect(lensFragment(ShaderLib.standard.vertexShader)).toBe(ShaderLib.standard.vertexShader)
  })

  it('gives each material its grid and pattern strength, and every program the knobs\' own objects', () => {
    const blocks = new MeshPhysicalMaterial({ transmission: 1 })
    markLens(blocks, { ...DEFAULT_GLASS, pattern: 'blocks', block: { w: 0.235, h: 0.05, joint: 0.006 } })
    const shader = { uniforms: {}, fragmentShader: physical, vertexShader: '' } as unknown as WebGLProgramParametersWithUniforms
    lensBeforeCompile.call(blocks, shader)
    const u = shader.uniforms as Record<string, { value: unknown }>
    expect((u.lensBlock.value as Vector4).toArray()).toEqual([0.241, 0.056, 0.235, 0.05])
    expect(u.lensMapStrength).toBe(lensKnobs.blocks)
    expect(u.lensBehind).toBe(lensKnobs.fixedBehind)
    expect(u.lensCurvature).toBe(lensKnobs.curvature)
    const frosted = new MeshPhysicalMaterial({ transmission: 1 })
    markLens(frosted, { ...DEFAULT_GLASS, roughness: 0.6 })
    const other = { uniforms: {}, fragmentShader: physical, vertexShader: '' } as unknown as WebGLProgramParametersWithUniforms
    lensBeforeCompile.call(frosted, other)
    const f = other.uniforms as Record<string, { value: unknown }>
    expect(f.lensMapStrength.value).toBe(0)
    expect((f.lensBlock.value as Vector4).x).toBe(0)
  })
})
