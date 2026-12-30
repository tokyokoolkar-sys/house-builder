// v57 (SPEC v57 rule 11): an opening by corners takes a drag as a rectangle, as a floor does.
import { act } from 'react'
import { Texture } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useHouse } from '../../core/store'
import { emitToolKey } from '../../core/toolKeys'
import type { Vec2 } from '../../core/types'
import { useUI } from '../../core/ui'
import { groundSubscribers } from '../../scene/groundPointer'
import { mountScene, type Rig, type World } from '../walls/testRig'
import { at, house } from './testDocs'
import { VoidsLayer } from './VoidsLayer'

vi.mock('../floors/textures', () => ({ floorTexture: () => new Texture(), floorThumbnail: () => '' }))
vi.mock('@react-three/drei', () => ({ Html: () => null, Edges: () => null, Line: () => null }))

/** level 1's floor: the 3 m ground plus the 0.2 m slab on its wall tops */
const BASE = 3.2
const on = (p: Vec2): World => [p.x, BASE, p.z]

let rig: Rig
async function drawing(level = 'l1') {
  useHouse.getState().load(house())
  useUI.setState({ tool: 'floor', floorMode: 'void', voidShape: 'points', activeLevelId: level })
  rig = await mountScene(<VoidsLayer />)
}
const voids = () => Object.values(useHouse.getState().doc.voids)
const release = () => act(async () => void window.dispatchEvent(Object.assign(new Event('pointerup'), { button: 0 })))
const drag = async (from: Vec2, to: Vec2) => {
  await rig.send('Down', on(from), 1)
  await rig.send('Move', on(to), 1)
}

beforeEach(() => {
  vi.stubGlobal('window', new EventTarget())
  useUI.setState({ tool: 'select', editing: false, selection: null, selected: [], toasts: [], objectSnap: false })
})
afterEach(async () => {
  await rig?.unmount()
  groundSubscribers.clear()
  vi.unstubAllGlobals()
  useUI.setState({ objectSnap: true })
})

describe('a drag of an opening by corners', () => {
  it('cuts a rectangle when it is let go, in one commit', async () => {
    await drawing()
    await drag(at(-2, -1), at(1, 1))
    expect(voids()).toEqual([])
    await release()
    expect(voids()).toMatchObject([{ levelId: 'l1', nodes: [at(-2, -1), at(1, -1), at(1, 1), at(-2, 1)] }])
    expect(useHouse.getState().past).toHaveLength(1)
  })

  it('is given up by Escape', async () => {
    await drawing()
    await drag(at(-2, -1), at(1, 1))
    await act(async () => void emitToolKey('Escape'))
    await release()
    expect(voids()).toEqual([])
    expect(useUI.getState().tool).toBe('floor')
  })

  it('goes on by corners once one is set, and the shape is as it was', async () => {
    await drawing()
    await rig.click(on(at(-2, -1)))
    await drag(at(1, -1), at(1, 1))
    await release()
    expect(voids()).toEqual([])
    await rig.click(on(at(1, -1)))
    await rig.click(on(at(1, 1)))
    await act(async () => void emitToolKey('Enter'))
    expect(voids()).toMatchObject([{ nodes: [at(-2, -1), at(1, -1), at(1, 1)] }])
  })

  it('makes nothing on the ground, which has no slab to cut', async () => {
    await drawing('ground')
    await rig.send('Down', [-2, 0, -1], 1)
    await rig.send('Move', [1, 0, 1], 1)
    await release()
    expect(voids()).toEqual([])
  })
})
