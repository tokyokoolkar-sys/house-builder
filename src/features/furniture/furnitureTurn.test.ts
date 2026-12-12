import type { ThreeEvent } from '@react-three/fiber'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { handleKeyDown } from '../../core/keyboard'
import { useHouse } from '../../core/store'
import type { FloorShape, Furniture } from '../../core/types'
import { useUI } from '../../core/ui'
import { docWith } from '../walls/testDocs'
import { beginFurnitureDrag, dragFurnitureTo, endFurnitureDrag, useFurnitureDrag } from './furnitureDrag'
import { furnitureLift } from './furniturePose'

const piece = (more: Partial<Furniture> = {}): Furniture => ({
  id: 'b',
  levelId: 'ground',
  kind: 'bed-double',
  at: { x: 1, z: -1 },
  rotationDeg: 0,
  width: 1.2,
  depth: 2,
  height: 1,
  ...more,
})

function press(key: string, shiftKey = false) {
  handleKeyDown({ key, ctrlKey: false, metaKey: false, shiftKey, altKey: false, repeat: false, target: null, preventDefault: vi.fn() })
}

describe('R turns a selected piece (SPEC v18 rule 7)', () => {
  beforeEach(() => {
    useHouse.getState().load({ ...emptyDoc(), furniture: { b: piece() } })
    useUI.setState({ tool: 'select', activeLevelId: 'ground', selection: null, selected: [] })
    useUI.getState().setSelection({ kind: 'furniture', id: 'b' })
  })

  it('R turns it a quarter right about its centre, as one commit; undo puts it back', () => {
    press('r')
    const turned = useHouse.getState().doc.furniture.b
    expect(turned.rotationDeg).toBe(90)
    expect(turned.at.x).toBeCloseTo(1, 9)
    expect(turned.at.z).toBeCloseTo(-1, 9)
    expect(useHouse.getState().past).toHaveLength(1)
    useHouse.getState().undo()
    expect(useHouse.getState().doc.furniture.b).toEqual(piece())
  })

  it('Shift+R turns it left', () => {
    press('R', true)
    expect(useHouse.getState().doc.furniture.b.rotationDeg).toBe(270)
    expect(useHouse.getState().past).toHaveLength(1)
  })
})

describe('a piece stands on the floor under its centre (SPEC v18 rule 8)', () => {
  const floor = (height: number, levelId = 'ground'): FloorShape => ({
    id: 'f',
    levelId,
    nodes: [
      { x: -1, z: -1 },
      { x: 3, z: -1 },
      { x: 3, z: 3 },
      { x: -1, z: 3 },
    ],
    finish: { kind: 'tile', color: 'chalk' } as FloorShape['finish'],
    height,
    sideFinish: { kind: 'plaster', color: 'chalk' },
  })

  it('on a platform, in a sunken floor, and on the plain floor, plus its base', () => {
    const doc = emptyDoc()
    const inside = piece({ at: { x: 1, z: 1 }, base: 0.1 })
    doc.floors.f = floor(0.3)
    expect(furnitureLift(doc, inside)).toBeCloseTo(0.4, 9)
    doc.floors.f = floor(-0.5)
    expect(furnitureLift(doc, inside)).toBeCloseTo(-0.4, 9)
    expect(furnitureLift(doc, piece({ at: { x: 5, z: 5 } }))).toBe(0)
  })
})

describe('dragging a placed piece snaps as the ghost does (SPEC v18 rule 7)', () => {
  // A wall along +x from (-4, 0) to (4, 0), faces at z = ±0.075; the bed starts far from it, turned a quarter.
  const start = piece({ at: { x: 1, z: 3 }, rotationDeg: 90 })
  const pressAt = (x: number, z: number) =>
    ({ target: { setPointerCapture: () => {}, releasePointerCapture: () => {} }, pointerId: 1, clientX: 0, clientY: 0, point: { x, y: 1, z } }) as unknown as ThreeEvent<PointerEvent>
  beforeEach(() => {
    vi.stubGlobal('window', new EventTarget())
    const doc = docWith({ n: [-4, 0, 4, 0] })
    doc.furniture.b = start
    useHouse.getState().load(doc)
  })
  afterEach(() => vi.unstubAllGlobals())

  it('turns to face away and sits flush, one commit on release; undo puts it back', () => {
    beginFurnitureDrag(start, pressAt(1, 3))
    dragFurnitureTo({ x: 1.5, z: 1.3 })
    expect(useFurnitureDrag.getState().drag?.piece).toMatchObject({ rotationDeg: 0, at: { x: 1.5, z: 1.075 } })
    endFurnitureDrag(true)
    expect(useHouse.getState().doc.furniture.b).toMatchObject({ rotationDeg: 0, at: { x: 1.5, z: 1.075 } })
    expect(useHouse.getState().past.map((entry) => entry.label)).toEqual(['Move furniture'])
    useHouse.getState().undo()
    expect(useHouse.getState().doc.furniture.b).toEqual(start)
  })

  it('leaving the wall again gives it back its own turn', () => {
    beginFurnitureDrag(start, pressAt(1, 3))
    dragFurnitureTo({ x: 1.5, z: 1.3 })
    dragFurnitureTo({ x: 2, z: 3.5 })
    expect(useFurnitureDrag.getState().drag?.piece).toMatchObject({ rotationDeg: 90, at: { x: 2, z: 3.5 } })
    endFurnitureDrag(false)
  })

  it('Esc (a drag given up) commits nothing', () => {
    beginFurnitureDrag(start, pressAt(1, 3))
    dragFurnitureTo({ x: 1.5, z: 1.3 })
    endFurnitureDrag(false)
    expect(useHouse.getState().doc.furniture.b).toEqual(start)
    expect(useHouse.getState().past).toEqual([])
  })
})
