// v36 (SPEC v36 rule 14, decisions 5 and 6): the pattern card, its edits, the cell editor and the face handles on a
// screen railing, their host. A screen is offered patterns only, has no gap, no openings and no compass point; every
// edit is one undo step on the railing's own layer; its face points lie on the segment holding their x.
import { useThree } from '@react-three/fiber'
import { useLayoutEffect, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { Mesh, Vector3 } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GROUND_LEVEL_ID } from '../../../core/constants'
import { emptyDoc } from '../../../core/doc'
import { DEFAULT_FINISH } from '../../../core/finishes'
import { useHouse } from '../../../core/store'
import type { FacadeRule, Railing } from '../../../core/types'
import { useUI } from '../../../core/ui'
import { screenFacade, screenSegments, segmentFrame } from '../../railings/screen/screenFace'
import { advance, click, mount, scene, unmount } from '../../sizes/pointerHarness'
import { addPart, editCell, patternAt } from '../editor/cellEdit'
import { useCellEditor } from '../editorStore'
import { addRule, editPattern, setScreenPreset, withDriver, withNumber, withRule } from '../facadeEdit'
import { faceToWorld, pathToWorld, piecesToWorld, type FacePiece } from './faceFrame'
import { PatternFaceHandles } from './facePlacing'
import { FacadeHintLines, FacadePicker, PatternCard } from './PatternCard'
import { hostFace, hostLayer, hostPresetGroups, hostTakesNone, screenHost, wallHost } from './patternHost'
import { openCellEditor, setCardFace, togglePlacing, useFacePlacing } from './placingStore'
import { PRESET_GROUPS } from './presets'

/** An L screen: 3 m along +x, then 2 m along +z. */
const railing = (over: Partial<Railing> = {}): Railing => ({ id: 's', levelId: GROUND_LEVEL_ID, nodes: [{ x: 0, z: 0 }, { x: 3, z: 0 }, { x: 3, z: 2 }], kind: 'screen', height: 2.4, finish: DEFAULT_FINISH.steel(), facade: screenFacade(), ...over })
const HOST = screenHost('s')
const layer = () => hostLayer(useHouse.getState().doc, HOST)
const steps = () => useHouse.getState().past.length

/** A server render sees the store's first state: the state as it is now is lent to it for the render. */
function markup(element: ReactElement): string {
  const first = useHouse.getInitialState() as object
  const saved = { ...first }
  Object.assign(first, useHouse.getState())
  try {
    return renderToStaticMarkup(element)
  } finally {
    Object.assign(first, saved)
  }
}

beforeEach(() => {
  useHouse.getState().load({ ...emptyDoc(), railings: { s: railing(), b: railing({ id: 'b', kind: 'bars', height: 1 }) } })
  useCellEditor.getState().close()
})

describe('the card on a screen (decision 5)', () => {
  it('offers the patterns only: no None, no old kinds', () => {
    expect(hostPresetGroups(HOST)).toEqual(PRESET_GROUPS.filter((group) => group !== 'Simple'))
    expect(hostTakesNone(HOST)).toBe(false)
    // A wall's picker is as it was.
    expect(hostPresetGroups(wallHost('w', 'left'))).toEqual(PRESET_GROUPS)
    expect(hostTakesNone(wallHost('w', 'left'))).toBe(true)
    expect(markup(<FacadePicker host={HOST} label="Pattern" />)).toContain('aria-label="Pattern: Slats"')
  })

  it('shows Edit cell, the layout, band and rules with its counts, but no Gap and no At openings', () => {
    const html = markup(<PatternCard host={HOST} />)
    for (const text of ['Edit cell', 'Fixed size', 'Stretch to fit', 'Joints', 'Row offset', 'Column offset', 'Whole face', 'Add rule', 'copies']) expect(html).toContain(text)
    for (const text of ['Gap', 'At openings', 'Straight walls only']) expect(html).not.toContain(text)
  })

  it('names no compass point (a screen faces both ways), but still says when a pattern is hard to build', () => {
    expect(markup(<FacadeHintLines host={HOST} />)).toBe('')
    setScreenPreset('s', 'Wave')
    // Its brick pushed out past half the cell's depth (0.1 m).
    editPattern(HOST, 'Facade rule max', withRule(0, { max: 0.09 }))
    const html = markup(<FacadeHintLines host={HOST} />)
    expect(html).not.toContain('Faces')
    expect(html).toContain('Hard to build')
  })

  it('counts over the line unfolded', () => {
    expect(hostFace(useHouse.getState().doc, HOST)).toEqual({ length: 5, height: 2.4, openings: [] })
    expect(hostFace(useHouse.getState().doc, screenHost('b'))).toBeNull()
  })
})

describe('edits on a screen', () => {
  it('editPattern writes the railing’s own pattern, one undo step; none on a railing that is no screen', () => {
    const before = steps()
    expect(editPattern(HOST, 'Facade joint across', withNumber('jointX', 0.01))).toBe(true)
    expect(layer()?.pattern?.jointX).toBe(0.01)
    expect(steps()).toBe(before + 1)
    expect(useHouse.getState().past.at(-1)?.label).toBe('Facade joint across')
    expect(editPattern(HOST, 'Facade joint across', withNumber('jointX', 0.01))).toBe(false)
    expect(editPattern(screenHost('b'), 'Facade joint across', withNumber('jointX', 0.02))).toBe(false)
    useHouse.getState().undo()
    expect(layer()).toEqual(screenFacade())
  })

  it('a preset is one step, "Facade: <name>"; an old kind or a railing that is no screen is refused', () => {
    expect(setScreenPreset('s', 'Fins')).toBe(true)
    expect(useHouse.getState().past.at(-1)?.label).toBe('Facade: Fins')
    expect(layer()?.pattern?.preset).toBe('Fins')
    expect(setScreenPreset('s', 'Wave')).toBe(true)
    expect(layer()?.pattern?.preset).toBe('Wave')
    const before = steps()
    expect(setScreenPreset('s', 'Boards')).toBe(false)
    expect(setScreenPreset('b', 'Fins')).toBe(false)
    expect(setScreenPreset('s', 'Wave')).toBe(false)
    expect(steps()).toBe(before)
  })

  it('Edit cell opens the cell editor on the railing, which edits its cell in one step (decision 6)', () => {
    openCellEditor(HOST)
    expect(useCellEditor.getState().target).toEqual({ kind: 'railing', railingId: 's' })
    const target = useCellEditor.getState().target!
    expect(patternAt(useHouse.getState().doc, target)).toEqual(screenFacade().pattern)
    const before = steps()
    expect(editCell(target, 'Cell: add box', (cell) => addPart(cell, 'box')?.cell ?? null)).toBe(true)
    expect(layer()?.pattern?.cell.parts).toHaveLength(2)
    expect(steps()).toBe(before + 1)
  })
})

describe('a screen’s face in pieces', () => {
  const pieces = (): FacePiece[] => screenSegments(railing().nodes).map((segment) => ({ frame: segmentFrame(segment, 0), x0: segment.s0, x1: segment.s1 }))

  it('puts a face point on the segment holding its x', () => {
    const [x, y, z] = piecesToWorld(pieces(), 1, 1)
    expect([x, y, z].map((v) => +v.toFixed(9))).toEqual([1, 1, 0])
    expect(piecesToWorld(pieces(), 4, 2).map((v) => +v.toFixed(9))).toEqual([3, 2, 1])
    // At the joint, either segment's end.
    expect(piecesToWorld(pieces(), 3, 0).map((v) => +v.toFixed(9))).toEqual([3, 0, 0])
  })

  it('bends a line at every joint it crosses (a band edge round the corner), and leaves a wall’s straight', () => {
    const line = pathToWorld(pieces(), [{ x: 1, y: 0.5 }, { x: 4, y: 0.5 }]).map((p) => p.map((v) => +v.toFixed(9)))
    expect(line).toEqual([[1, 0.5, 0], [3, 0.5, 0], [3, 0.5, 1]])
    const wall = [{ frame: { origin: [0, 0, 0] as [number, number, number], along: [1, 0] as [number, number], out: [0, -1] as [number, number], length: 4 }, x0: 0, x1: 4 }]
    expect(pathToWorld(wall, [{ x: 1, y: 0 }, { x: 3, y: 1 }])).toEqual([faceToWorld(wall[0].frame, 1, 0), faceToWorld(wall[0].frame, 3, 1)])
  })
})

/** A camera standing at `at`, looking at `look`. */
function PlacedCamera({ at, look }: { at: [number, number, number]; look: [number, number, number] }) {
  const camera = useThree((s) => s.camera)
  useLayoutEffect(() => {
    camera.up.set(0, 1, 0)
    camera.position.set(...at)
    camera.lookAt(...look)
    camera.updateMatrixWorld()
  }, [camera, at, look])
  return null
}

describe('a click lands on the segment it meets (v36 E2 review)', () => {
  beforeEach(() => {
    vi.stubGlobal('window', new EventTarget())
    editPattern(HOST, 'Add facade rule', addRule('push', { length: 5, height: 2.4 }))
    editPattern(HOST, 'Facade rule driver', withDriver(0, { kind: 'point', x: 4, y: 1, radius: 1 }))
    useUI.setState({ tool: 'select', selection: { kind: 'railing', id: 's' } })
    setCardFace(HOST)
  })

  afterEach(async () => {
    await unmount()
    setCardFace(null)
    vi.unstubAllGlobals()
  })

  const placing = async (at: [number, number, number], look: [number, number, number]) => {
    await mount(
      <>
        <PlacedCamera at={at} look={look} />
        <PatternFaceHandles />
      </>,
    )
    togglePlacing({ ruleIndex: 0, kind: 'point' })
    await advance()
  }
  const placed = () => layer()?.pattern?.rules[0].driver

  it('a click on the first segment seen from high over the second places the point on the first, not on the second’s plane above the face', async () => {
    // The reviewer's case: the ray to face (1, 1) on the first segment meets the second segment's plane 4.2 m up,
    // above the face, so that hit counts not.
    await placing([6, 9, 1.2], [0, 0, 0])
    // Aimed at the face point itself (the catcher it passes through stands LIFT out of it).
    await click([1, 1, 0])
    expect(placed()).toMatchObject({ kind: 'point', x: 1, y: 1 })
  })

  it('a click exactly at the joint, from inside the corner, places the point at the joint', async () => {
    await placing([0, 1.2, 3], [3, 1.2, 0])
    await click([3, 1.2, 0])
    expect(placed()).toMatchObject({ kind: 'point', x: 3, y: 1.2 })
  })
})

/** Stands the camera off the screen's second segment (x = 3), looking at it from +x. */
function SideCamera() {
  const camera = useThree((s) => s.camera)
  useLayoutEffect(() => {
    camera.up.set(0, 1, 0)
    camera.position.set(9, 1.5, 1)
  }, [camera])
  return null
}

describe('the face handles on a screen (decision 5)', () => {
  const point: FacadeRule = { property: 'push', driver: { kind: 'point', x: 4, y: 1, radius: 1 }, min: 0, max: 0.05, ease: 'linear' }

  beforeEach(async () => {
    vi.stubGlobal('window', new EventTarget())
    editPattern(HOST, 'Add facade rule', addRule('push', { length: 5, height: 2.4 }))
    editPattern(HOST, 'Facade rule driver', withDriver(0, point.driver))
    useUI.setState({ tool: 'select', selection: { kind: 'railing', id: 's' } })
    setCardFace(HOST)
    await mount(
      <>
        <SideCamera />
        <PatternFaceHandles />
      </>,
    )
  })

  afterEach(async () => {
    await unmount()
    setCardFace(null)
    vi.unstubAllGlobals()
  })

  const handle = (name: string) => {
    let found: Mesh | undefined
    scene().traverse((o) => void (o.name === name && o instanceof Mesh && (found = o)))
    return found
  }

  it('shows a point’s handle on the segment holding it, and none for a railing not selected', async () => {
    const at = handle('facade-handle:point:0')!.getWorldPosition(new Vector3())
    // Face x 4 lies 1 m along the second segment; the handle stands a little out of the face (-x).
    expect([at.x, at.y, at.z].map((v) => +v.toFixed(6))).toEqual([2.98, 1, 1])
    await unmount()
    useUI.setState({ selection: null })
    await mount(<PatternFaceHandles />)
    expect(handle('facade-handle:point:0')).toBeUndefined()
  })

  it('a click on the second segment places the point in face metres of the whole line, one undo step', async () => {
    togglePlacing({ ruleIndex: 0, kind: 'point' })
    await advance()
    const before = steps()
    await click([3, 0.6, 1.5])
    expect(layer()?.pattern?.rules[0].driver).toMatchObject({ kind: 'point', x: 4.5, y: 0.6 })
    expect(steps()).toBe(before + 1)
    expect(useFacePlacing.getState().placing).toBeNull()
  })
})
