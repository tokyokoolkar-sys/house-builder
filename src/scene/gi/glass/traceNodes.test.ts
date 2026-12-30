// v35 traced glass (design E): the traced output's node graph, built to WGSL without a GPU on a stub GlassHost whose
// glass views are a real GIBVH's (two boxes and a pane proxy): it builds, fits the binding budget, and is the
// material's own output unless share is on and the pane is traced.
import { BoxGeometry, DataArrayTexture, InstancedMesh, Mesh, MeshStandardMaterial } from 'three'
import { renderGroup, uniform, vec4 } from 'three/tsl'
import { StorageBufferAttribute, StorageTexture, type Node, type NodeBuilder } from 'three/webgpu'
import { afterEach, describe, expect, it } from 'vitest'
import { ddgiMaterialClasses } from '../ddgiEnvironment'
import { volumeUniforms, type ProbeMaps } from '../ddgiKernels'
import { GIBVH } from '../ddgiSystem'
import { DDGIVolume } from '../DDGIVolume'
import { GLASS_MARK, glassOutput, glassUniforms, noLayers, type GlassHost, type GlassViews, type TextureLayers } from './contract'
import { bindingCounts, fragmentWgsl } from './shaderTestKit'
import { HAIR, PATH } from './traceCasts'
import { AGAIN_CASTS, GLASS_MODE, makeGlassOutput } from './traceNodes'
import { runWgsl } from './wgslRunner'

const small = () => new StorageBufferAttribute(new Float32Array(16), 4)

async function stubHost(withViews = true): Promise<GlassHost> {
  const walls = [0, 1].map((i) => {
    const mesh = new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial())
    mesh.position.x = i * 2
    mesh.updateMatrixWorld()
    return mesh
  })
  const proxy = new Mesh(new BoxGeometry(1, 1, 0.01), new MeshStandardMaterial())
  proxy.updateMatrixWorld()
  const bvh = new GIBVH([...walls, proxy], { attributes: { position: 'vec4f' } })
  bvh.allowed = new Set([...walls, proxy])
  bvh.extra = [proxy]
  bvh.shading = true
  expect(await bvh.refresh()).toBe(true)
  bvh.keep('glassData', new Uint32Array(256))
  const views = {
    glass: bvh.glassViewOf()!,
    proxyObject: uniform(bvh.proxyObject, 'uint').setGroup(renderGroup),
    paneBase: uniform(40, 'uint').setGroup(renderGroup),
    glassData: bvh.keptNode('glassData'),
    shading: bvh.keptNode('shading'),
  } as unknown as GlassViews
  const maps = { irradiance: small(), distance: small(), irradianceTexture: new StorageTexture(4, 4), distanceTexture: new StorageTexture(4, 4) } as unknown as ProbeMaps
  const volume = new DDGIVolume(maps, volumeUniforms())
  return {
    volume,
    uniforms: volume.volume,
    lampData: new Float32Array(64),
    engaged: true,
    views: () => (withViews ? views : null),
    paneIndex: () => 0,
  } as unknown as GlassHost
}

/** A pane drawn with DDGI's physical class, marked (or not) for \`output\`. */
function pane(volume: DDGIVolume, token: string | null, instances = 0) {
  const { physical } = ddgiMaterialClasses(volume)
  const material = new physical() as unknown as MeshStandardMaterial & Record<string, unknown>
  if (token) material[GLASS_MARK] = token
  const geometry = new BoxGeometry(1, 1, 0.01)
  return instances > 0 ? new InstancedMesh(geometry, material, instances) : new Mesh(geometry, material)
}

/** main()'s lines, and the line of the first one that matches */
const mainOf = (wgsl: string) => wgsl.slice(wgsl.indexOf('@fragment')).split('\n').map((line) => line.trim())
/** the line closing the block a line opens */
function blockEnd(lines: string[], open: number): number {
  let depth = 0
  for (let i = open; i < lines.length; i++) {
    depth += (lines[i].match(/{/g) ?? []).length - (lines[i].match(/}/g) ?? []).length
    if (depth === 0 && i > open) return i
  }
  return lines.length
}

afterEach(() => {
  glassOutput.current = null
  glassUniforms.mode.value = 0
})

describe('the traced glass output', () => {
  it('builds a fragment shader for a stub host: one first hit and one any-hit, the path, the lamps', async () => {
    const host = await stubHost()
    const output = makeGlassOutput(host, noLayers)
    glassOutput.current = output
    const wgsl = fragmentWgsl(pane(host.volume, output.token) as never)
    const count = (name: string) => wgsl.split(`fn ${name}(`).length - 1
    expect(count('glass_castPath')).toBe(1)
    expect(count('glass_readPane')).toBe(1)
    expect(count('bvh_RaycastFirstHit')).toBe(1)
    expect(count('glass_RaycastOpaqueAnyHit')).toBe(1)
    expect(count('bvh_RaycastAnyHit')).toBe(0)
    expect(count('ddgi_lampLight')).toBe(1)
    // the shading is in the shader once: the paths share one loop, v57: the second try of the view through too
    expect(wgsl.split('glass_castPath(').length - 1).toBe(2)
    expect(wgsl).toMatch(/for \( var i : i32 = 0; i < 3; i \+\+ \)/)
  })

  it('fits the budget: at most 6 storage buffers (5: nodes, geometry, glass records, glass data, shading), textures under 16', async () => {
    const host = await stubHost()
    const output = makeGlassOutput(host, noLayers)
    glassOutput.current = output
    const traced = bindingCounts(fragmentWgsl(pane(host.volume, output.token) as never))
    const plain = bindingCounts(fragmentWgsl(pane(host.volume, null) as never))
    expect(traced.storage).toBe(5)
    expect(plain.storage).toBe(0)
    // the screen copy, the two layer arrays and DDGI's two atlases on top of the material's own
    expect(traced.textures - plain.textures).toBe(5)
    expect(traced.textures).toBeLessThanOrEqual(16)
    expect(traced.samplers).toBeLessThanOrEqual(16)
  })

  it('an instanced pane reads its instance\'s pane record (the first pane plus the instance)', async () => {
    const host = await stubHost()
    const output = makeGlassOutput(host, noLayers)
    glassOutput.current = output
    const wgsl = fragmentWgsl(pane(host.volume, output.token, 3) as never)
    expect(wgsl).toMatch(/@interpolate\(\s*flat[^)]*\)\s*\w+\s*:\s*u32/)
    expect(fragmentWgsl(pane(host.volume, output.token) as never)).not.toMatch(/@interpolate\(\s*flat/)
  })

  it("is the material's own output until share is on and the pane is traced: base, then the trace only inside that branch", async () => {
    const host = await stubHost()
    const output = makeGlassOutput(host, noLayers)
    glassOutput.current = output
    const plain = mainOf(fragmentWgsl(pane(host.volume, null) as never))
    const traced = mainOf(fragmentWgsl(pane(host.volume, output.token) as never))
    // the unmarked shader's output: its value, through the name it was given
    const ownName = plain.find((line) => line.startsWith('output.color = '))!.slice('output.color = '.length, -1)
    const own = plain.find((line) => line.startsWith(`let ${ownName} = `) || line.startsWith(`${ownName} = `))?.split(' = ').slice(1).join(' = ') ?? `${ownName};`
    const result = traced.find((line) => line.startsWith('output.color = '))!.slice('output.color = '.length, -1)
    const assignments = traced.map((line, i) => (line.startsWith(`${result} = `) ? i : -1)).filter((i) => i >= 0)
    // first the material's own output, as the unmarked shader writes it
    expect(traced[assignments[0]].slice(`${result} = `.length)).toBe(own)
    // then, only inside "if share > 0 and the pane is known", the traced colour; every glass call is in there too
    const gate = traced.findIndex((line) => /^if \( \( \( render\.\w+ > 0\.0 \) && \( \w+ >= 0 \) \) \) \{$/.test(line))
    expect(gate).toBeGreaterThan(assignments[0])
    const end = blockEnd(traced, gate)
    for (const i of assignments.slice(1)) expect(i > gate && i < end).toBe(true)
    traced.forEach((line, i) => {
      if (/glass_(readPane|castPath|seen|sunSeen)\(/.test(line)) expect(i > gate && i < end).toBe(true)
    })
  })

  it('returns the very base node while the host has no glass views', async () => {
    const host = await stubHost(false)
    const output = makeGlassOutput(host, noLayers)
    const base = vec4(1, 0, 0, 1) as unknown as Node
    expect(output.output({} as NodeBuilder, base)).toBe(base)
  })

  it('has a token of its own, sets the debug mode, and follows the layers until disposed', async () => {
    const host = await stubHost()
    const listeners = new Set<() => void>()
    const layers: TextureLayers = {
      ...noLayers,
      albedo: new DataArrayTexture(),
      normal: new DataArrayTexture(),
      onChange(callback) {
        listeners.add(callback)
        return () => listeners.delete(callback)
      },
    }
    const a = makeGlassOutput(host, layers)
    const b = makeGlassOutput(host, noLayers)
    expect(a.token).not.toBe(b.token)
    a.setMode(GLASS_MODE.traced)
    expect(glassUniforms.mode.value).toBe(1)
    expect(a.mode).toBe(1)
    expect(listeners.size).toBe(1)
    a.dispose()
    expect(listeners.size).toBe(0)
  })
})

describe('the view through a unit, tried again from its near face (v57)', () => {
  const OWN = 7n
  /** where a ray going in meets the faces of a Triple, metres behind the near one */
  const FACES = [0.004, 0.02, 0.024, 0.04, 0.044]

  it('meets the frame, however close behind a face of its own unit that is, and never starts inside it', async () => {
    const host = await stubHost()
    const output = makeGlassOutput(host, noLayers)
    glassOutput.current = output
    const whole = fragmentWgsl(pane(host.volume, output.token) as never)
    // The loop up to what it met: what that looks like is not asked, and the boxes it goes through are given below.
    const wgsl = whole
      .slice(whole.indexOf('fn glass_castPath('))
      .replace(/(if \( !front \) \{\s*return \d+u;\s*\})[\s\S]*/, `$1 return ${PATH.hit}u; } return ${PATH.sky}u; }`)
      .replace(/\w+\( \w+\( o, direction, 0\.0 \), &hit \);/, 'hit = met( o );')
      .replace(/hit\.objectIndex == [\w.]+/, 'hit.objectIndex == 1u')
      .replace(/let at = [\w.]+ \+/, 'let at = 5u +')
      .replaceAll('bitcast<u32>', 'u32')
    const data = Array.from({ length: 10 }, () => [0, 0, 0, 0] as (number | bigint)[])
    data[6][3] = OWN
    const none = [0, 0, 0]
    const from = (frame: number) =>
      runWgsl(wgsl, {
        met: ([x]: number[]) => {
          const at = FACES.find((face) => face > x && face < frame) ?? (x < frame ? frame : 1)
          return { didHit: true, dist: at - x, objectIndex: at < frame ? 1n : 0n, side: at === 1 ? -1 : 1, indices: { x: 0n }, normal: [1, 0, 0] }
        },
        glass_data: { value: data },
        glass_shading: { value: [0n, 0n, 0n, 0n] },
        ...Object.fromEntries(['thru', 'skyWeight', 'skyDirection', 'veilWeight', 'veilDirection'].map((name) => [`glass_${name}`, none])),
      })<bigint>('glass_castPath', [HAIR, 0, 0], [1, 0, 0], BigInt(AGAIN_CASTS), OWN)
    for (const face of FACES) expect(from(face + 0.0003), `the frame behind the face at ${face} m`).toBe(BigInt(PATH.hit))
  })
})
