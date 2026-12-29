// What the look changes in the WebGPU effects (SPEC v50 rules 2 to 4), as Effects.test.tsx has it for WebGL.
import { act } from 'react'
import { Mesh, OrthographicCamera, type Object3D } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Node, OperatorNode } from 'three/webgpu'
import { useAtmosphereStore } from '../core/atmosphere'
import { useLookStore } from '../core/look'
import { useSunSettings } from '../core/sunSettings'
import { useUI } from '../core/ui'
import { mountRig, type RigRoot } from './camera/rigHarness'
import { OUTLINE_SHOWN, outlinesLost } from './highlight/outlineAhead'
import { stir, useRest } from './rest'

// There is no GPU here: the pipeline draws nothing, and what the occlusion and the grain are asked for is noted.
const grains: { value: number }[] = []
const occlusions: { walking: boolean | null; live: boolean }[] = []
/** the outlines, soft before strong each time they are made, and what each held and how strongly it showed in every picture */
const outlines: { selectedObjects: Object3D[] }[] = []
const pictures: { held: Object3D[][]; shown: number[] }[] = []
/** what each pipeline draws */
const drawn: Node[] = []
vi.mock('three/examples/jsm/tsl/display/OutlineNode.js', async (original) => {
  const real = await original<typeof import('three/examples/jsm/tsl/display/OutlineNode.js')>()
  return {
    ...real,
    outline: (...given: Parameters<typeof real.outline>) => {
      const made = real.outline(...given)
      outlines.push(made)
      return made
    },
  }
})
vi.mock('three/webgpu', async (original) => ({
  ...(await original<object>()),
  RenderPipeline: class {
    outputColorTransform = true
    constructor(_: unknown, output: Node) {
      drawn.push(output)
    }
    render() {
      pictures.push({ held: outlines.slice(-2).map((one) => [...one.selectedObjects]), shown: [OUTLINE_SHOWN.soft.value, OUTLINE_SHOWN.strong.value] })
    }
    dispose() {}
  },
}))
vi.mock('./grainGPU', () => ({
  softLightGrain: (colour: unknown, strength: { value: number }) => {
    grains.push(strength)
    return colour
  },
}))
vi.mock('./occlusionGPU', async () => {
  const { float } = await import('three/tsl')
  return {
    occlusionNode: () => {
      const made = { walking: null as boolean | null, live: true }
      occlusions.push(made)
      return { node: float(1), setWalking: (walking: boolean) => void (made.walking = walking), dispose: () => void (made.live = false) }
    },
  }
})
const glows: { live: boolean }[] = []
vi.mock('three/examples/jsm/tsl/display/BloomNode.js', async () => {
  const { vec3 } = await import('three/tsl')
  return {
    bloom: () => {
      const made = { live: true }
      glows.push(made)
      return Object.assign(vec3(0), { dispose: () => void (made.live = false) })
    },
  }
})
const rays: { live: boolean; asked: number[] }[] = []
vi.mock('./rays/raysGPU', async () => {
  const { vec3 } = await import('three/tsl')
  return {
    sunRays: () => {
      const made = { live: true, asked: [] as number[] }
      rays.push(made)
      return { node: vec3(0), update: (_: unknown, strength: number) => void made.asked.push(strength), dispose: () => void (made.live = false) }
    },
  }
})
vi.mock('./highlight/HoverTracker', () => ({ HoverTracker: () => null }))
vi.mock('./highlight/OutlineSelection', () => ({ OutlineSelection: () => null }))

const { EffectsGPU } = await import('./EffectsGPU')

/** the grain's strength in the picture drawn now */
async function grain(): Promise<number> {
  await act(async () => rig.state().advance(performance.now()))
  return grains.at(-1)!.value
}
const live = () => occlusions.filter((one) => one.live)

let rig: RigRoot
beforeEach(async () => {
  grains.length = 0
  occlusions.length = 0
  glows.length = 0
  rays.length = 0
  outlines.length = 0
  drawn.length = 0
  pictures.length = 0
  // The first draw's compile waits for frames, which Node has none of.
  vi.stubGlobal('requestAnimationFrame', () => 0)
  vi.stubGlobal('cancelAnimationFrame', () => {})
  useUI.setState({ cameraMode: 'orbit' })
  useLookStore.setState({ look: 'classic' })
  stir()
  rig = await mountRig(<EffectsGPU />)
})
afterEach(async () => {
  await rig.unmount()
  useLookStore.setState({ look: 'classic' })
  useUI.setState({ cameraMode: 'orbit' })
  useAtmosphereStore.setState({ atmosphere: 'off' })
  useSunSettings.getState().pickMood('noon')
  vi.unstubAllGlobals()
})

describe('the WebGPU effects', () => {
  it("keep Classic's grain and make no occlusion in Classic", async () => {
    expect(await grain()).toBeCloseTo(0.4)
    expect(occlusions).toHaveLength(0)
  })

  it('darken the corners and lighten the grain in New, and give Classic back after', async () => {
    await act(async () => useLookStore.setState({ look: 'new' }))
    expect(await grain()).toBeCloseTo(0.08)
    expect(live()).toMatchObject([{ walking: false }])
    await act(async () => useLookStore.setState({ look: 'classic' }))
    expect(await grain()).toBeCloseTo(0.4)
    expect(live()).toHaveLength(0)
  })

  it('glow in New with Atmosphere on alone, and free the glow when it goes (SPEC v51 rule 11)', async () => {
    const lit = () => glows.filter((one) => one.live).length
    await act(async () => useAtmosphereStore.setState({ atmosphere: 'on' }))
    expect(lit()).toBe(0)
    await act(async () => useLookStore.setState({ look: 'new' }))
    expect(lit()).toBe(1)
    await act(async () => useAtmosphereStore.setState({ atmosphere: 'off' }))
    expect(lit()).toBe(0)
  })

  it('show the sun rays in Walk alone, by day alone, with nothing rebuilt, and free them with Atmosphere (rules 11 and 12)', async () => {
    const asked = async () => {
      await act(async () => rig.state().advance(performance.now()))
      return rays.filter((one) => one.live).map((one) => one.asked.at(-1)!)
    }
    await act(async () => useLookStore.setState({ look: 'new' }))
    expect(await asked()).toEqual([])
    await act(async () => useAtmosphereStore.setState({ atmosphere: 'on' }))
    expect(await asked()).toEqual([0])
    await act(async () => useUI.setState({ cameraMode: 'walk' }))
    expect((await asked())[0]).toBeGreaterThan(0)
    await act(async () => useSunSettings.getState().pickMood('night'))
    expect(await asked()).toEqual([0])
    expect(rays).toHaveLength(1)
    await act(async () => useAtmosphereStore.setState({ atmosphere: 'off' }))
    expect(await asked()).toEqual([])
  })

  describe('draw each outline once unseen before it is needed, so that the first touch has nothing left to build', () => {
    const [SOFT, STRONG] = [5, 3]
    const box = () => {
      const mesh = new Mesh()
      mesh.frustumCulled = false
      return mesh
    }
    const draw = async (times = 1) => {
      for (let i = 0; i < times; i++) await act(async () => rig.state().advance(performance.now()))
      return pictures.at(-1)!
    }
    /** the pictures from here on in which an outline held something */
    const busy = () => pictures.filter(({ held }) => held.some((one) => one.length))

    it('the soft one, then the strong one, with the first pictures that have something in them', async () => {
      await draw(3)
      expect(busy()).toEqual([])
      const wall = box()
      rig.state().scene.add(wall)
      expect(await draw()).toEqual({ held: [[wall], []], shown: [0, STRONG] })
      expect(await draw()).toEqual({ held: [[], [wall]], shown: [SOFT, 0] })
      expect(await draw()).toEqual({ held: [[], []], shown: [SOFT, STRONG] })
      expect(outlines.map((one) => one.selectedObjects)).toEqual([[], []])
    })

    it('and at that strength: each shows as strongly in the picture as its own setting says', () => {
      const all = (node: Node) => {
        const found = new Set<Node>()
        node.traverse((one) => void found.add(one))
        return [...found]
      }
      const scaledBy = (strength: unknown) => all(drawn.at(-1)!).filter((node) => (node as OperatorNode).op === '*' && (node as OperatorNode).bNode === strength)
      for (const [mine, strength] of [OUTLINE_SHOWN.soft, OUTLINE_SHOWN.strong].entries()) {
        const [scaled, ...more] = scaledBy(strength)
        expect(more).toHaveLength(0)
        const within = all((scaled as OperatorNode).aNode)
        expect(outlines.map((one) => within.includes(one as unknown as Node))).toEqual([mine === 0, mine === 1])
      }
      // v57: both only as far as the picture's mark lets them, which a handle's rim sets to nothing (glow.ts, NO_OUTLINE).
      const both = all(drawn.at(-1)!).filter((node) => (node as OperatorNode).op === '*' && [OUTLINE_SHOWN.soft, OUTLINE_SHOWN.strong].every((strength) => all((node as OperatorNode).aNode).includes(strength as unknown as Node)))
      expect(both.map((node) => ((node as OperatorNode).bNode as unknown as { method?: string }).method)).toContain('min')
    })

    it('and again each time the page comes to rest, not as it wakes, for what has changed since', async () => {
      rig.state().scene.add(box())
      await draw(3)
      pictures.length = 0
      await draw(3)
      expect(busy()).toEqual([])
      await act(async () => useRest.setState({ resting: true }))
      await draw(4)
      expect(busy().map(({ shown }) => shown)).toEqual([[0, STRONG], [SOFT, 0]])
      pictures.length = 0
      await act(async () => stir())
      await draw(3)
      expect(busy()).toEqual([])
    })

    it('and in turn while Bounced light makes the meshes again, a batch a picture', async () => {
      rig.state().scene.add(box())
      await draw(3)
      pictures.length = 0
      for (let batch = 0; batch < 4; batch++) {
        outlinesLost()
        await draw()
      }
      await draw(3)
      expect(busy().map(({ shown }) => (shown[0] === 0 ? 'soft' : 'strong'))).toEqual(['soft', 'strong', 'soft', 'strong', 'soft'])
    })

    it('but those of another camera only once the page rests, so that the switch is no longer for them', async () => {
      rig.state().scene.add(box())
      await draw()
      pictures.length = 0
      await act(async () => rig.state().set({ camera: new OrthographicCamera() as never }))
      expect(outlines).toHaveLength(4)
      await draw(3)
      outlinesLost()
      await draw(3)
      expect(busy()).toEqual([])
      await act(async () => useRest.setState({ resting: true }))
      await draw(3)
      expect(busy().map(({ shown }) => shown)).toEqual([[0, STRONG], [SOFT, 0]])
      pictures.length = 0
      outlinesLost()
      await draw(3)
      expect(busy()).toHaveLength(2)
    })

    it('but not one that is showing something, which it goes on showing', async () => {
      const [wall, picked] = [box(), box()]
      rig.state().scene.add(wall)
      outlines[1].selectedObjects = [picked]
      expect(await draw()).toEqual({ held: [[wall], [picked]], shown: [0, STRONG] })
      expect(await draw()).toEqual({ held: [[], [picked]], shown: [SOFT, STRONG] })
      // That one has all it draws with, and needs no turn once it lets go.
      outlines[1].selectedObjects = []
      expect(await draw()).toEqual({ held: [[], []], shown: [SOFT, STRONG] })
    })
  })

  it('soften the grain while the page rests', async () => {
    useRest.setState({ resting: true })
    expect(await grain()).toBeLessThan(0.2)
    stir()
    expect(await grain()).toBeCloseTo(0.4)
  })

  it("use Walk's setting in Walk, with nothing rebuilt", async () => {
    await act(async () => useLookStore.setState({ look: 'new' }))
    const made = occlusions.length
    await act(async () => useUI.setState({ cameraMode: 'walk' }))
    expect(live()).toMatchObject([{ walking: true }])
    await act(async () => useUI.setState({ cameraMode: 'orbit' }))
    expect(live()).toMatchObject([{ walking: false }])
    expect(occlusions).toHaveLength(made)
  })
})
