// The one Line every tool draws with: drei's Line in WebGL, given the same props; in the WebGPU trial, not drei's.
import { type ReactElement, Suspense } from 'react'
import { Vector2, Vector3 } from 'three'
import { describe, expect, it, vi } from 'vitest'
import { linePositions } from './linePositions'

const renderer = vi.hoisted(() => ({ choice: 'webgl' as 'webgl' | 'webgpu' }))
vi.mock('../renderer', () => ({ rendererChoice: () => renderer.choice }))
vi.mock('@react-three/drei', () => ({ Line: () => null }))

/** Loads Line as a page of this renderer would: the renderer is read once, at load. */
async function load(choice: 'webgl' | 'webgpu') {
  renderer.choice = choice
  vi.resetModules()
  const { Line } = await import('./Line')
  const drei = await import('@react-three/drei')
  return { Line, DreiLine: drei.Line }
}

const props = {
  points: [
    [0, 0, 0],
    [1, 0, 1],
  ] as [number, number, number][],
  color: 0x123456,
  lineWidth: 2,
  depthTest: false,
  renderOrder: 10,
  raycast: () => null,
}

describe('Line in WebGL', () => {
  it("is drei's Line with exactly the props it was given", async () => {
    const { Line, DreiLine } = await load('webgl')
    const element = Line(props) as ReactElement<Record<string, unknown>>
    expect(element.type).toBe(DreiLine)
    expect(element.props).toEqual(props)
  })
})

describe('Line in the WebGPU trial', () => {
  it("is not drei's Line, but the WebGPU drawing with the same props, inside a Suspense", async () => {
    const { Line, DreiLine } = await load('webgpu')
    const element = Line(props) as ReactElement<{ children: ReactElement<Record<string, unknown>> }>
    expect(element.type).toBe(Suspense)
    const child = element.props.children
    expect(child.type).not.toBe(DreiLine)
    expect(child.props).toEqual(props)
  })
})

describe('linePositions', () => {
  it('takes a vector as x, y, z', () => {
    expect(linePositions([new Vector3(1, 2, 3), new Vector3(4, 5, 6)])).toEqual([1, 2, 3, 4, 5, 6])
  })

  it('takes a 2-tuple on the floor, with z 0', () => {
    expect(linePositions([new Vector2(1, 2), [3, 4]])).toEqual([1, 2, 0, 3, 4, 0])
  })

  it('takes a 3-tuple as it is', () => {
    expect(linePositions([[1, 2, 3]])).toEqual([1, 2, 3])
  })
})
