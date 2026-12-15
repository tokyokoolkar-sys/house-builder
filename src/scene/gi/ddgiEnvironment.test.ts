// v35 traced glass: DDGI's physical node class hands a material's output on unchanged unless the material is marked for
// the live traced output (contract.ts): with nothing marked, every shader is Bounced light's.
import { NodeMaterial, type Node, type NodeBuilder } from 'three/webgpu'
import { vec4 } from 'three/tsl'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ddgiMaterialClasses, tracedOutput } from './ddgiEnvironment'
import { GLASS_MARK, glassOutput } from './glass/contract'

const builder = {} as NodeBuilder
type WithOutput = { setupOutput(builder: NodeBuilder, outputNode: Node): Node } & Record<string, unknown>

afterEach(() => {
  glassOutput.current = null
  vi.restoreAllMocks()
})

describe('the traced output hook', () => {
  it('returns the very node it was given for an unmarked material, with or without a live output', () => {
    const base = vec4(1, 0, 0, 1) as unknown as Node
    expect(tracedOutput({}, builder, base)).toBe(base)
    const output = vi.fn(() => vec4(0) as unknown as Node)
    glassOutput.current = { token: 'glass-1', output }
    expect(tracedOutput({}, builder, base)).toBe(base)
    // Marked for another (stale) output: still its own.
    expect(tracedOutput({ [GLASS_MARK]: 'glass-0' }, builder, base)).toBe(base)
    expect(output).not.toHaveBeenCalled()
  })

  it("passes a marked material's output through the live output", () => {
    const base = vec4(1) as unknown as Node
    const traced = vec4(0.5) as unknown as Node
    const output = vi.fn(() => traced)
    glassOutput.current = { token: 'glass-1', output }
    expect(tracedOutput({ [GLASS_MARK]: 'glass-1' }, builder, base)).toBe(traced)
    expect(output).toHaveBeenCalledWith(builder, base)
  })

  it("the physical class gives three's setupOutput the node it was given when unmarked, the traced one when marked", () => {
    const seen: Node[] = []
    vi.spyOn(NodeMaterial.prototype, 'setupOutput').mockImplementation((_builder, node) => {
      seen.push(node)
      return node
    })
    const { physical } = ddgiMaterialClasses({ uuid: 'volume' } as never)
    const material = new physical() as unknown as WithOutput
    const base = vec4(1) as unknown as Node
    expect(material.setupOutput(builder, base)).toBe(base)
    const traced = vec4(0.25) as unknown as Node
    glassOutput.current = { token: 'glass-1', output: () => traced }
    expect(material.setupOutput(builder, base)).toBe(base)
    material[GLASS_MARK] = 'glass-1'
    expect(material.setupOutput(builder, base)).toBe(traced)
    expect(seen).toEqual([base, base, traced])
  })
})
