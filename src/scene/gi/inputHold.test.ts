// v29 DDGI: the input hold (a pointer pressed or a key repeating makes an edit wait for the scene to settle) is let go
// on every way a press can end without its pointerup: pointercancel, lostpointercapture, the window's blur and the
// page hidden. After it, an edit is rebuilt on the quick path again.
import { BoxGeometry, Mesh, MeshStandardMaterial, Scene } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DDGISystem } from './ddgiSystem'
import { trackInput } from './inputHold'

const pointer = (type: string, pointerId = 1) => Object.assign(new Event(type), { pointerId })
const key = (type: string, repeat: boolean) => Object.assign(new Event(type), { repeat })
/** a mesh the rays trace (it casts and takes shadows) */
const box = (x: number) => Object.assign(new Mesh(new BoxGeometry(), new MeshStandardMaterial()), { castShadow: true, receiveShadow: true }).translateX(x)

let page: EventTarget
let doc: EventTarget & { visibilityState: string }
let input: ReturnType<typeof trackInput>

beforeEach(() => {
  page = new EventTarget()
  doc = Object.assign(new EventTarget(), { visibilityState: 'visible' })
  input = trackInput({ window: page, document: doc })
})
afterEach(() => input.stop())

describe('the input hold', () => {
  it('holds while a pointer is down, and lets it go on its pointerup, pointercancel or lostpointercapture', () => {
    for (const end of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      page.dispatchEvent(pointer('pointerdown'))
      expect(input.held()).toBe(true)
      page.dispatchEvent(pointer(end))
      expect(input.held()).toBe(false)
    }
  })

  it('follows each pointer by its id: a second release of one does not let another go', () => {
    page.dispatchEvent(pointer('pointerdown', 1))
    page.dispatchEvent(pointer('pointerdown', 2))
    page.dispatchEvent(pointer('pointerup', 1))
    page.dispatchEvent(pointer('lostpointercapture', 1))
    expect(input.held()).toBe(true)
    page.dispatchEvent(pointer('pointerup', 2))
    expect(input.held()).toBe(false)
    // A press whose pointerup was lost, pressed again: still one pointer, let go by one release.
    page.dispatchEvent(pointer('pointerdown', 3))
    page.dispatchEvent(pointer('pointerdown', 3))
    page.dispatchEvent(pointer('pointerup', 3))
    expect(input.held()).toBe(false)
  })

  it('lets every pointer and a repeating key go when the window loses focus or the page is hidden', () => {
    page.dispatchEvent(pointer('pointerdown', 1))
    page.dispatchEvent(pointer('pointerdown', 2))
    page.dispatchEvent(new Event('blur'))
    expect(input.held()).toBe(false)
    page.dispatchEvent(key('keydown', true))
    expect(input.held()).toBe(true)
    page.dispatchEvent(new Event('blur'))
    expect(input.held()).toBe(false)
    page.dispatchEvent(pointer('pointerdown'))
    page.dispatchEvent(key('keydown', true))
    // Visible again is not a release; hidden is.
    doc.dispatchEvent(new Event('visibilitychange'))
    expect(input.held()).toBe(true)
    doc.visibilityState = 'hidden'
    doc.dispatchEvent(new Event('visibilitychange'))
    expect(input.held()).toBe(false)
  })

  it('v55: tells for a moment that a pressed pointer moved, not one that only passes over', () => {
    let clock = 1000
    const now = vi.spyOn(performance, 'now').mockImplementation(() => clock)
    page.dispatchEvent(pointer('pointermove'))
    expect(input.moving()).toBe(false)
    page.dispatchEvent(pointer('pointerdown'))
    expect(input.moving()).toBe(false)
    page.dispatchEvent(pointer('pointermove'))
    clock += 90
    expect(input.moving()).toBe(true)
    // Let go, it has moved a moment ago all the same.
    page.dispatchEvent(pointer('pointerup'))
    expect(input.moving()).toBe(true)
    clock += 20
    expect(input.moving()).toBe(false)
    now.mockRestore()
  })

  it('stops listening once stopped', () => {
    input.stop()
    page.dispatchEvent(pointer('pointerdown'))
    expect(input.held()).toBe(false)
  })
})

describe('the hold and the rebuilds', () => {
  let clock = 0
  beforeEach(() => {
    clock = 0
    vi.spyOn(performance, 'now').mockImplementation(() => clock)
  })
  afterEach(() => vi.restoreAllMocks())

  /** A box added to the scene after the first build; the ms from the edit to its rebuild, a 16 ms frame at a time. */
  async function editRebuiltAfter(system: DDGISystem, scene: Scene): Promise<number> {
    const before = system.bvhBuilds
    scene.add(box(3))
    const start = clock
    for (let i = 0; i < 100 && system.bvhBuilds === before; i++) {
      clock += 16
      system.frame()
      await new Promise((resolve) => setImmediate(resolve))
    }
    return clock - start
  }

  async function settled() {
    const scene = new Scene()
    scene.add(box(0))
    const system = new DDGISystem({ library: { materialNodes: new Map() }, compute() {} } as never, scene, { content: () => scene, inputHeld: input.held })
    system.setEnabled(true)
    for (let i = 0; i < 60; i++) {
      clock += 16
      system.frame()
      await new Promise((resolve) => setImmediate(resolve))
    }
    expect(system.bvhBuilds).toBe(1)
    // The scene has been still for longer than the settle.
    clock += 1000
    return { scene, system }
  }

  it('a pointerdown then a blur: the next edit is rebuilt on the quick path, as with nothing held', async () => {
    const free = await settled()
    const quick = await editRebuiltAfter(free.system, free.scene)
    free.system.dispose()

    const held = await settled()
    page.dispatchEvent(pointer('pointerdown'))
    const slow = await editRebuiltAfter(held.system, held.scene)
    held.system.dispose()

    const lost = await settled()
    page.dispatchEvent(pointer('pointerdown'))
    page.dispatchEvent(new Event('blur'))
    const released = await editRebuiltAfter(lost.system, lost.scene)
    lost.system.dispose()

    // QUICK_MS 120 and SETTLE_MS 200, each plus up to a check (50 ms) and a frame.
    expect(quick).toBeLessThan(200)
    expect(slow).toBeGreaterThanOrEqual(200)
    expect(released).toBe(quick)
  })
})
