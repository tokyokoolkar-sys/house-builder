// v47 (SPEC v47 rules 6, 9), WebGL: the hook puts hex tiling in place of three's map, roughness map and tangent-space
// normal map reads, refuses a shader whose chunks it cannot find, and reads each material's turn live.
import { Material, ShaderChunk, ShaderLib, type WebGLProgramParametersWithUniforms } from 'three'
import { describe, expect, it } from 'vitest'
import { HEX_TURN, hexBeforeCompile, hexFragment, SURFACE_UNIT, surfaceVertex, variedBeforeCompile, variedFragment } from './hexGL'

const physical = ShaderLib.physical.fragmentShader
const physicalVertex = ShaderLib.physical.vertexShader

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

  it('varies the hex-tiled colour (SPEC v47 rule 15)', () => {
    expect(out).toContain('diffuseColor.rgb *= hexVariation();')
    expect(out.indexOf('float hexVariation()')).toBeLessThan(out.indexOf('void main() {'))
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

describe('the lattice, in numbers (hexGL.ts hexLattice and hexTile, as hexTile.ts)', () => {
  const R = 2 * Math.sqrt(3)
  /** the three vertices around `st` and their weights, as the shaders find them */
  const lattice = (x: number, y: number) => {
    const [sx, sy] = [x * R, y * R]
    const [a, b] = [sx - sy * 0.57735027, sy * 1.15470054]
    const [bx, by, fx, fy] = [Math.floor(a), Math.floor(b), a - Math.floor(a), b - Math.floor(b)]
    const z = 1 - fx - fy
    const sg = -z >= 0 ? 1 : 0
    const s2 = sg * 2 - 1
    const w = [-z * s2, sg - fy * s2, sg - fx * s2]
    const vertices = [[bx + sg, by + sg], [bx + sg, by + 1 - sg], [bx + 1 - sg, by + sg]]
    return { w, vertices }
  }
  const centre = ([vx, vy]: number[]) => [(vx + vy * 0.5) / R, (vy * 0.8660254) / R]

  it('cuts the plane into regular hexagons, each turning about its own centre', () => {
    let worst = 0
    for (let i = 0; i < 4000; i++) {
      const [x, y] = [Math.sin(i * 12.9898) * 37, Math.cos(i * 78.233) * 37]
      const { w, vertices } = lattice(x, y)
      // the weights are barycentric: they sum to 1, none below 0
      expect(w[0] + w[1] + w[2]).toBeCloseTo(1, 9)
      expect(Math.min(...w)).toBeGreaterThanOrEqual(-1e-9)
      const [c0, c1, c2] = vertices.map(centre)
      for (const [p, q] of [[c0, c1], [c1, c2], [c0, c2]]) expect(Math.hypot(p[0] - q[0], p[1] - q[1])).toBeCloseTo(1 / R, 6)
      const near = centre(vertices[w.indexOf(Math.max(...w))])
      worst = Math.max(worst, Math.hypot(x - near[0], y - near[1]))
    }
    // the dominant tile's centre is never farther than a hexagon's radius (1/6 of a texture copy)
    expect(worst).toBeLessThanOrEqual(1 / 6 + 1e-6)
  })
})

describe('the variation alone (SPEC v47 rule 15)', () => {
  it("keeps three's own map read and varies after it", () => {
    const out = variedFragment(physical)
    expect(out).toContain('#include <map_fragment>\n#ifdef USE_MAP\n\tdiffuseColor.rgb *= hexVariation();')
    expect(out).toContain('#include <roughnessmap_fragment>')
    expect(out).not.toContain('hexLattice')
  })

  it("passes the surface's own uvs from the vertex shader", () => {
    const out = surfaceVertex(physicalVertex)
    expect(out.indexOf('varying vec2 vSurfaceUv;')).toBeLessThan(out.indexOf('void main() {'))
    expect(out).toContain('#include <uv_vertex>\n\tvSurfaceUv = uv;')
    expect(() => surfaceVertex('void main() {}')).toThrow(/uv_vertex/)
  })

  // The shaders' noise, in numbers (hexGL.ts's hexHash, hexValue and hexVariation, float for float but in doubles).
  const fract = (x: number) => x - Math.floor(x)
  const hash = (x: number, y: number) => {
    let [a, b, c] = [fract(x * 0.1031), fract(y * 0.103), fract(x * 0.0973)]
    const d = a * b + b * c + c * a + 33.33 * (a + b + c)
    ;[a, b, c] = [a + d, b + d, c + d]
    return fract((a + b) * c)
  }
  const value = (x: number, y: number) => {
    const [i, j, f, g] = [Math.floor(x), Math.floor(y), fract(x), fract(y)]
    const [u, v] = [f * f * (3 - 2 * f), g * g * (3 - 2 * g)]
    const top = hash(i, j) + (hash(i + 1, j) - hash(i, j)) * u
    const bottom = hash(i, j + 1) + (hash(i + 1, j + 1) - hash(i, j + 1)) * u
    return (top + (bottom - top) * v) * 2 - 1
  }
  const variation = (x: number, y: number) => 1 + 0.07 * (0.65 * value(x / 4, y / 4) + 0.35 * value(x / 1.6 + 31.7, y / 1.6 + 11.3))

  it('stays within 7% and averages out over a house-sized surface (the colour holds)', () => {
    let sum = 0
    let low = 2
    let high = 0
    let n = 0
    for (let x = -40; x < 40; x += 0.25)
      for (let y = -40; y < 40; y += 0.25) {
        const v = variation(x, y)
        sum += v
        low = Math.min(low, v)
        high = Math.max(high, v)
        n++
      }
    expect(low).toBeGreaterThanOrEqual(0.93)
    expect(high).toBeLessThanOrEqual(1.07)
    expect(Math.abs(sum / n - 1)).toBeLessThan(0.005)
    // and it does vary: a few percent either way
    expect(high - low).toBeGreaterThan(0.06)
  })
})

describe('hexBeforeCompile', () => {
  const compiled = (material: Material, hook = hexBeforeCompile) => {
    const shader = { uniforms: {}, fragmentShader: physical, vertexShader: physicalVertex } as unknown as WebGLProgramParametersWithUniforms
    hook.call(material, shader)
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
    expect(shader.vertexShader).toContain('vSurfaceUv = uv;')
  })

  it("both hooks read the material's unit live (1 when unset)", () => {
    for (const hook of [hexBeforeCompile, variedBeforeCompile]) {
      const material = new Material()
      const unit = (compiled(material, hook).uniforms as Record<string, { value: number }>).surfaceUnit
      expect(unit.value).toBe(1)
      material.userData[SURFACE_UNIT] = 0.5
      expect(unit.value).toBe(0.5)
    }
  })

  it("the variation hook's program is apart from the hex one and from three's", () => {
    const [a, b] = [new Material(), new Material()]
    a.onBeforeCompile = hexBeforeCompile
    b.onBeforeCompile = variedBeforeCompile
    expect(new Set([a.customProgramCacheKey(), b.customProgramCacheKey(), new Material().customProgramCacheKey()]).size).toBe(3)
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
