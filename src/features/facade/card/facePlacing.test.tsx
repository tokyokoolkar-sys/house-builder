import { useThree } from '@react-three/fiber'
import { useLayoutEffect } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useHouse } from '../../../core/store'
import { emitToolKey } from '../../../core/toolKeys'
import type { FacadeRule } from '../../../core/types'
import { useUI } from '../../../core/ui'
import { advance, click, drag, mount, releaseOnWindow, scene, unmount, type World } from '../../sizes/pointerHarness'
import { docWith } from '../../walls/testDocs'
import { addRule, editPattern, setFacadePreset, startingBand, withBand, withDriverKind } from '../facadeEdit'
import { faceFrame, faceToWorld } from './faceFrame'
import { PatternFaceHandles } from './facePlacing'
import { setCardFace, togglePlacing, useFacePlacing } from './placingStore'

const FACE = { length: 4, height: 3 }
const wall = () => useHouse.getState().doc.walls.w
const rules = (): FacadeRule[] => wall().facade!.left!.pattern!.rules
const steps = () => useHouse.getState().past.length
/** A point on the wall's left face (it looks plan -z), in face metres. */
const onFace = (x: number, y: number): World => faceToWorld(faceFrame(wall(), 'left', 0)!, x, y)

/** Stands the camera in front of the left face, looking at it. */
function FrontCamera() {
  const camera = useThree((s) => s.camera)
  useLayoutEffect(() => {
    camera.up.set(0, 1, 0)
    camera.position.set(2, 1.5, -8)
  }, [camera])
  return null
}

beforeEach(async () => {
  vi.stubGlobal('window', new EventTarget())
  useHouse.getState().load(docWith({ w: [0, 0, 4, 0] }))
  setFacadePreset('w', 'left', 'Stack')
  editPattern({ kind: 'wall', wallId: 'w', side: 'left' }, 'Add facade rule', addRule('push', FACE))
  editPattern({ kind: 'wall', wallId: 'w', side: 'left' }, 'Facade rule driver', withDriverKind(0, 'point', FACE))
  editPattern({ kind: 'wall', wallId: 'w', side: 'left' }, 'Add facade rule', addRule('turn', FACE))
  editPattern({ kind: 'wall', wallId: 'w', side: 'left' }, 'Facade rule driver', withDriverKind(1, 'curve', FACE))
  editPattern({ kind: 'wall', wallId: 'w', side: 'left' }, 'Facade band', withBand(startingBand(FACE)))
  useUI.setState({ tool: 'select', selection: { kind: 'wall', id: 'w' } })
  setCardFace({ kind: 'wall', wallId: 'w', side: 'left' })
  await mount(
    <>
      <FrontCamera />
      <PatternFaceHandles />
    </>,
  )
})

afterEach(async () => {
  await unmount()
  setCardFace(null)
  vi.unstubAllGlobals()
})

const names = () => {
  const out: string[] = []
  scene().traverse((o) => void (o.name && out.push(o.name)))
  return out
}

describe('the face handles (SPEC v36 rule 11)', () => {
  it("shows the point, the curve's vertices and the band's four edges while the card is open", () => {
    expect(names().filter((n) => n.startsWith('facade-handle:')).sort()).toEqual(
      ['band:x0', 'band:x1', 'band:y0', 'band:y1', 'curve:1:0', 'curve:1:1', 'point:0'].map((n) => `facade-handle:${n}`).sort(),
    )
  })

  it('draws no empty set of lines when no rule has a curve and there is no band (WebGPU warns about zero vertices)', async () => {
    await unmount()
    useHouse.getState().load(docWith({ w: [0, 0, 4, 0] }))
    setFacadePreset('w', 'left', 'Stack')
    useUI.setState({ tool: 'select', selection: { kind: 'wall', id: 'w' } })
    setCardFace({ kind: 'wall', wallId: 'w', side: 'left' })
    await mount(<PatternFaceHandles />)
    expect(names()).toContain('facade-face-handles')
    const counts: number[] = []
    scene().traverse((o) => {
      if ((o as { isLineSegments?: boolean }).isLineSegments) counts.push((o as unknown as { geometry: { getAttribute: (n: string) => { count: number } } }).geometry.getAttribute('position').count)
    })
    expect(counts).toEqual([])
  })

  it('shows none once the card closes', async () => {
    await unmount()
    setCardFace(null)
    await mount(<PatternFaceHandles />)
    expect(names().some((n) => n.startsWith('facade-handle:'))).toBe(false)
  })

  it('a click on the face places the point, one undo step', async () => {
    togglePlacing({ ruleIndex: 0, kind: 'point' })
    await advance()
    expect(names()).toContain('facade-face-catcher')
    const before = steps()
    await click(onFace(1.2, 0.8))
    const driver = rules()[0].driver
    expect(driver).toMatchObject({ kind: 'point', x: 1.2, y: 0.8 })
    expect(steps()).toBe(before + 1)
    expect(useHouse.getState().past.at(-1)?.label).toBe('Place facade point')
    expect(useFacePlacing.getState().placing).toBeNull()
  })

  it('a curve takes a point per click and ends on Enter, one undo step', async () => {
    togglePlacing({ ruleIndex: 1, kind: 'curve' })
    await advance()
    const before = steps()
    await click(onFace(0.5, 0.5))
    await click(onFace(2, 2))
    await click(onFace(3.5, 1))
    expect(steps()).toBe(before)
    expect(useFacePlacing.getState().curve).toHaveLength(3)
    await advance()
    emitToolKey('Enter')
    await advance()
    expect(rules()[1].driver).toEqual({ kind: 'curve', points: [{ x: 0.5, z: 0.5 }, { x: 2, z: 2 }, { x: 3.5, z: 1 }], radius: 0.5 })
    expect(steps()).toBe(before + 1)
  })

  it('Esc gives a curve up and changes nothing', async () => {
    togglePlacing({ ruleIndex: 1, kind: 'curve' })
    await advance()
    const before = useHouse.getState().doc
    await click(onFace(0.5, 0.5))
    await click(onFace(2, 2))
    expect(emitToolKey('Escape')).toBe(true)
    await advance()
    expect(useHouse.getState().doc).toBe(before)
    expect(useFacePlacing.getState().placing).toBeNull()
  })

  it('dragging the point moves it along the face, one undo step for the whole drag', async () => {
    const before = steps()
    await drag(onFace(2, 1.5), onFace(3, 0.5))
    await releaseOnWindow()
    expect(rules()[0].driver).toMatchObject({ kind: 'point', x: 3, y: 0.5 })
    expect(steps()).toBe(before + 1)
    expect(useHouse.getState().past.at(-1)?.label).toBe('Move facade point')
  })
})
