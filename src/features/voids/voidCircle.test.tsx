// v39 (SPEC v39 rule 10): the floor tool's Void mode in Circle shape: a centre and a point on the edge make a round
// void, one commit; too small, off the lot or on the ground is refused; Escape or Backspace drops the centre.
import { act } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { Texture } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { OFF_LOT } from '../../core/pullEdge'
import { useHouse } from '../../core/store'
import { emitToolKey } from '../../core/toolKeys'
import type { Vec2 } from '../../core/types'
import { useUI } from '../../core/ui'
import { groundSubscribers } from '../../scene/groundPointer'
import { FloorOptions } from '../floors/FloorOptions'
import { mountScene, type Rig, type World } from '../walls/testRig'
import { at, house } from './testDocs'
import { circleVoid, GROUND_REFUSAL, SMALL_CIRCLE } from './voidEdits'
import { VoidsLayer } from './VoidsLayer'

vi.mock('../floors/textures', () => ({ floorTexture: () => new Texture(), floorThumbnail: () => '' }))

/** level 1's floor: the 3 m ground plus the 0.2 m slab on its wall tops */
const BASE = 3.2
const on = (p: Vec2, base = BASE): World => [p.x, base, p.z]

let rig: Rig
async function drawing(level = 'l1') {
  useHouse.getState().load(house())
  useUI.setState({ tool: 'floor', floorMode: 'void', voidShape: 'circle', activeLevelId: level })
  rig = await mountScene(<VoidsLayer />)
}
const voids = () => Object.values(useHouse.getState().doc.voids)
const labels = () => useHouse.getState().past.map((entry) => entry.label)
const toasts = () => useUI.getState().toasts.map((toast) => toast.message)
const clicks = async (...points: Vec2[]) => {
  for (const point of points) await rig.click(on(point))
}
const key = (name: 'Escape' | 'Backspace' | 'Enter') => act(async () => void emitToolKey(name))

/** A server render reads the store's first state, so the current one is poured into it for the render. */
function card(): string {
  const first = useUI.getInitialState() as object
  const saved = { ...first }
  Object.assign(first, useUI.getState())
  const markup = renderToStaticMarkup(<FloorOptions />)
  Object.assign(first, saved)
  return markup
}

beforeEach(() => {
  vi.stubGlobal('window', new EventTarget())
  // Grid snapping only: the rig's 100 px screen makes object snapping reach about 1.5 m.
  useUI.setState({ tool: 'select', editing: false, floorMode: 'floor', voidShape: 'points', selection: null, toasts: [], objectSnap: false })
})
afterEach(async () => {
  await rig?.unmount()
  groundSubscribers.clear()
  vi.unstubAllGlobals()
  useUI.setState({ objectSnap: true })
})

describe('the Shape choice', () => {
  it('shows Points and Circle in Void mode only, Points first and chosen at the start', () => {
    expect(card()).not.toContain('Shape')
    useUI.setState({ floorMode: 'void' })
    const markup = card()
    expect(markup).toContain('<legend>Shape</legend>')
    expect(markup.indexOf('Points')).toBeLessThan(markup.indexOf('Circle'))
    expect(markup).toMatch(/aria-pressed="true"[^>]*>Points/)
    expect(useUI.getInitialState().voidShape).toBe('points')
  })

  it('keeps Circle through a change of mode, and says how to draw one', () => {
    useUI.setState({ floorMode: 'void' })
    useUI.getState().setVoidShape('circle')
    useUI.getState().setFloorMode('floor')
    useUI.getState().setFloorMode('void')
    expect(useUI.getState().voidShape).toBe('circle')
    expect(card()).toMatch(/aria-pressed="true"[^>]*>Circle/)
    expect(card()).toContain('Click the centre, then a point on the edge')
  })
})

describe('drawing a round void', () => {
  it('makes one from the centre and a point on the edge: two points, two half circles, one commit', async () => {
    await drawing()
    await clicks(at(-1, 0))
    expect(voids()).toEqual([])
    await clicks(at(0, 0.5))
    expect(voids()).toMatchObject([{ levelId: 'l1', nodes: [at(-2, -0.5), at(0, 0.5)], railing: true }])
    const radius = Math.hypot(1, 0.5)
    expect(voids()[0].bulges).toEqual([radius, radius])
    expect(labels()).toEqual(['Add void'])
    // The next two clicks make another.
    await clicks(at(1.5, 0), at(1.5, 1))
    expect(voids()).toHaveLength(2)
  })

  it('refuses a radius under 0.25 m and keeps the centre for another try', async () => {
    await drawing()
    await clicks(at(0, 0), at(0, 0))
    expect(toasts()).toEqual([SMALL_CIRCLE])
    expect(voids()).toEqual([])
    await clicks(at(0.5, 0))
    expect(voids()[0].nodes).toEqual([at(-0.5, 0), at(0.5, 0)])
    expect(labels()).toEqual(['Add void'])
  })

  it('takes exactly 0.25 m', () => {
    expect(circleVoid(at(0, 0), at(0.25, 0)).radius).toBe(0.25)
  })

  it('refuses a circle that reaches off the lot, though both its points are on it', async () => {
    await drawing()
    // The lot's north edge is at z = 12: a 1 m circle about (0, 11.5) reaches 12.5.
    await clicks(at(0, 11.5), at(1, 11.5))
    expect(toasts()).toEqual([OFF_LOT])
    expect(voids()).toEqual([])
  })

  it('refuses on the ground, which has no slab to cut', async () => {
    await drawing('ground')
    await rig.click(on(at(0, 0), 0))
    expect(toasts()).toEqual([GROUND_REFUSAL])
  })

  it('drops the centre with Escape or Backspace; the next click is a new centre', async () => {
    await drawing()
    await clicks(at(0, 0))
    await key('Escape')
    await clicks(at(2, 0))
    expect(voids()).toEqual([])
    await key('Backspace')
    await clicks(at(-2, 0), at(-1, 0))
    expect(voids()[0].nodes).toEqual([at(-3, 0), at(-1, 0)])
  })

  it('drops a half-drawn circle when the shape changes to Points', async () => {
    await drawing()
    await clicks(at(0, 0))
    await act(async () => useUI.getState().setVoidShape('points'))
    await act(async () => useUI.getState().setVoidShape('circle'))
    await clicks(at(1, 0))
    expect(voids()).toEqual([])
  })
})
