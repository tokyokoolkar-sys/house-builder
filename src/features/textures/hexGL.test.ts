// v47 (SPEC v47 rules 6, 9), WebGL: the hook puts hex tiling in place of three's map, roughness map and tangent-space
// normal map reads, refuses a shader whose chunks it cannot find, and reads each material's turn live.
import { Material, ShaderChunk, ShaderLib, type WebGLProgramParametersWithUniforms } from 'three'
import { describe, expect, it } from 'vitest'
import { HEX_TURN, hexBeforeCompile, hexFragment } from './hexGL'

const physical = ShaderLib.physical.fragmentShader

describe('hexFragment', () => {
  const out = hexFragment(physical, ShaderChunk.normal_fragment_maps)

  it('adds the lattice before main and reads every map through it', () => {
    expect(out.indexOf('void hexLattice(')).toBeGreaterThan(-1)
    expect(out.indexOf('void hexLattice(')).toBeLessThan(out.indexOf('void main() {'))
    expect(out).toContain('hexLattice( vMapUv );')
    expect(out).toContain('diffuseColor *= hexColour();')
    expect(out).toContain('roughnessFactor *= hexRoughness();')
    expect(out).toContain('vec3 mapN = hexNormal();')
  })

  it("leaves none of three's own reads of those maps (a tangent-space normal map's)", () => {
    for (const gone of ['#include <map_fragment>', '#include <roughnessmap_fragment>', '#include <normal_fragment_maps>', 'vec3 mapN = texture2D( normalMap']) {
      expect(out).not.toContain(gone)
    }
  })

  it('keeps the object-space and bump branches of the normal chunk, and normalScale', () => {
    expect(out).toContain('USE_NORMALMAP_OBJECTSPACE')
    expect(out).toContain('mapN.xy *= normalScale;')
  })

  it('refuses a shader without the chunks (three changed), rather than drawing plain', () => {
    expect(() => hexFragment('void main() {}', ShaderChunk.normal_fragment_maps)).toThrow(/map_fragment/)
    expect(() => hexFragment(physical, 'nothing')).toThrow(/normal map/)
  })
})

describe('hexBeforeCompile', () => {
  const compiled = (material: Material) => {
    const shader = { uniforms: {}, fragmentShader: physical, vertexShader: '' } as unknown as WebGLProgramParametersWithUniforms
    hexBeforeCompile.call(material, shader)
    return shader
  }

  it("rewrites the fragment shader and reads the material's turn live (1 when unset)", () => {
    const material = new Material()
    const shader = compiled(material)
    expect(shader.fragmentShader).toContain('hexColour()')
    const turn = (shader.uniforms as Record<string, { value: number }>).hexTurn
    expect(turn.value).toBe(1)
    material.userData[HEX_TURN] = 0
    expect(turn.value).toBe(0)
  })

  it('is one function for every material, so three gives them one program', () => {
    const a = new Material()
    const b = new Material()
    a.onBeforeCompile = hexBeforeCompile
    b.onBeforeCompile = hexBeforeCompile
    expect(a.customProgramCacheKey()).toBe(b.customProgramCacheKey())
    expect(a.customProgramCacheKey()).not.toBe(new Material().customProgramCacheKey())
  })
})
