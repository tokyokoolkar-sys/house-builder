// v36 track C review fixes: each case below failed before its fix (brief-v36-c-fix items 1-9).
import { useThree } from '@react-three/fiber'
import { useLayoutEffect } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { FACADE_CLEAR, PATTERN_CUT_MAX } from '../../../core/constants'
import { patternLimits } from '../../../core/facadePattern'
import { handleKeyDown } from '../../../core/keyboard'
import { bottomOf, wallTop } from '../../../core/levels'
import { useHouse } from '../../../core/store'
import type { FacadeRule } from '../../../core/types'
import { useUI } from '../../../core/ui'
import { SelectLayer } from '../../../hud/SelectLayer'
import { advance, mount, releaseOnWindow, send, unmount, type World } from '../../sizes/pointerHarness'
import { addOpening, docWith } from '../../walls/testDocs'
import {
  addRule,
  editPattern,
  isNoImage,
  newDriver,
  NO_IMAGE,
  ruleIndexOf,
  setFacadeKind,
  setFacadeNumber,
  setFacadePreset,
  startingBand,
  withBand,
  withDriverKind,
  withNumber,
} from '../facadeEdit'
import { openingClears } from '../facadeGeometry'
import { faceFrame, faceToWorld } from './faceFrame'
import { dragPreview, handleSpecs } from './faceHandles'
import { PatternFaceHandles } from './facePlacing'
import { IMAGE_FILE_MAX, imageFailureText, readImageFile } from './imageDriver'
import { countWarnings, wallPatternFace } from './patternFace'
import { setCardFace, togglePlacing, useFacePlacing } from './placingStore'

const FACE = { length: 4, height: 3 }
const wall = () => useHouse.getState().doc.walls.w
const pattern = () => wall().facade!.left!.pattern!
const onFace = (x: number, y: number): World => faceToWorld(faceFrame(wall(), 'left', 0)!, x, y)
const escape = () =>
  handleKeyDown({ key: 'Escape', target: null, altKey: false, ctrlKey: false, metaKey: false, shiftKey: false, repeat: false, preventDefault() {} } as never)

function FrontCamera() {
  const camera = useThree((s) => s.camera)
  useLayoutEffect(() => {
    camera.up.set(0, 1, 0)
    camera.position.set(2, 1.5, -8)
  }, [camera])
  return null
}

describe('the face in 3D (items 1, 2)', () => {
  async function setup(editing = false) {
    vi.stubGlobal('window', new EventTarget())
    useHouse.getState().load(docWith({ w: [0, 0, 4, 0] }))
    setFacadePreset('w', 'left', 'Stack')
    editPattern({ kind: 'wall', wallId: 'w', side: 'left' }, 'Add facade rule', addRule('push', FACE))
    editPattern({ kind: 'wall', wallId: 'w', side: 'left' }, 'Facade rule driver', withDriverKind(0, 'point', FACE))
    useUI.setState({ tool: 'select', editing, selection: { kind: 'wall', id: 'w' }, selected: [{ kind: 'wall', id: 'w' }] } as never)
    setCardFace({ kind: 'wall', wallId: 'w', side: 'left' })
    await mount(
      <>
        <FrontCamera />
        <PatternFaceHandles />
        <SelectLayer />
      </>,
    )
  }
  afterEach(async () => {
    await unmount()
    setCardFace(null)
    vi.unstubAllGlobals()
  })

  it('Esc while placing stops placing only; the next Esc clears the selection as before', async () => {
    await setup()
    togglePlacing({ ruleIndex: 0, kind: 'point' })
    await advance()
    escape()
    await advance()
    expect(useFacePlacing.getState().placing).toBeNull()
    expect(useUI.getState().selection).toEqual({ kind: 'wall', id: 'w' })
    escape()
    await advance()
    expect(useUI.getState().selection).toBeNull()
  })

  it('in edit mode, Esc while placing stops placing and stays in edit mode', async () => {
    await setup(true)
    togglePlacing({ ruleIndex: 0, kind: 'point' })
    await advance()
    escape()
    await advance()
    expect(useFacePlacing.getState().placing).toBeNull()
    expect(useUI.getState().editing).toBe(true)
    expect(useUI.getState().selection).toEqual({ kind: 'wall', id: 'w' })
  })

  it('an undo during a handle drag stays undone after release, and nothing is committed', async () => {
    await setup()
    editPattern({ kind: 'wall', wallId: 'w', side: 'left' }, 'Facade joint across', withNumber('jointX', 0.01))
    await advance()
    const steps = useHouse.getState().past.length
    await send('Down', onFace(2, 1.5))
    await send('Move', onFace(3, 0.5), { buttons: 1 } as never)
    useHouse.getState().undo()
    await advance()
    await releaseOnWindow()
    expect(pattern().jointX).toBe(0)
    expect(useHouse.getState().past.length).toBe(steps - 1)
    expect(pattern().rules[0].driver).toMatchObject({ x: 2, y: 1.5 })
  })
})

describe('the card edits (items 3, 4, 6)', () => {
  it('an old kind picked from a pattern starts with its default numbers, as from None', () => {
    useHouse.getState().load(docWith({ w: [0, 0, 4, 0] }))
    setFacadeKind('w', 'left', 'louvreV')
    const fresh = wall().facade!.left!
    setFacadeKind('w', 'left', null)
    setFacadePreset('w', 'left', 'Sawtooth')
    setFacadePreset('w', 'left', 'Louvres ↕')
    expect(wall().facade!.left).toEqual(fresh)
  })

  it('between old kinds the numbers stay, as before', () => {
    useHouse.getState().load(docWith({ w: [0, 0, 4, 0] }))
    setFacadeKind('w', 'left', 'louvreV')
    setFacadeNumber('w', 'left', 'gap', 0.2)
    setFacadeKind('w', 'left', 'boards')
    expect(wall().facade!.left).toMatchObject({ kind: 'boards', gap: 0.2 })
  })

  it('"No image" is marked by its data, not its size: a real 1 × 1 picture is a picture', () => {
    expect(isNoImage(NO_IMAGE)).toBe(true)
    expect(isNoImage(newDriver('image', FACE))).toBe(true)
    expect(isNoImage({ kind: 'image', data: '/w==', width: 1, height: 1 })).toBe(false)
    expect(isNoImage({ kind: 'image', data: 'AA==', width: 1, height: 1 })).toBe(false)
    // The mark survives the limits (and so the save), and reads as one black pixel.
    const rule: FacadeRule = { property: 'push', driver: { ...NO_IMAGE }, min: 0, max: 0.05, ease: 'linear' }
    const kept = patternLimits({ ...structuredClone(useHouse.getState().doc.walls.w?.facade?.left?.pattern ?? (setFacadePreset('w', 'left', 'Stack'), pattern())), rules: [rule] })
    expect(isNoImage(kept.rules[0].driver)).toBe(true)
  })

  it('a picture read while the rules move goes to the same rule, wherever it is now, or nowhere', () => {
    const rule = (value: number): FacadeRule => ({ property: 'push', driver: { kind: 'constant', value }, min: 0, max: 0.05, ease: 'linear' })
    const picked = { ...rule(0.5), driver: { ...NO_IMAGE } }
    expect(ruleIndexOf([rule(0.1), picked], picked, 1)).toBe(1)
    expect(ruleIndexOf([picked, rule(0.1)], structuredClone(picked), 1)).toBe(0)
    expect(ruleIndexOf([rule(0.1)], picked, 1)).toBe(-1)
    expect(ruleIndexOf([rule(0.1), { ...picked, min: 0.01 }], picked, 1)).toBe(-1)
    // Two rules alike and neither where it was: which one is not known, so neither.
    expect(ruleIndexOf([picked, picked, rule(0.1)], picked, 2)).toBe(-1)
  })
})

describe('the face measured on a raised wall (item 5)', () => {
  it("openings sit where the drawing's clear rectangles do, sills from the wall's bottom", () => {
    const doc = addOpening(docWith({ w: [0, 0, 4, 0] }), 'o', 'w', 2, 'windowSmall')
    doc.walls.w.base = 0.6
    const w = doc.walls.w
    const face = wallPatternFace(doc, w, 'left', 0)
    expect(face.height).toBeCloseTo(wallTop(doc, w) - 0.6, 9)
    const [clear] = openingClears(doc, w)
    const [rect] = face.openings
    // openingClears is floor-relative and grown by the clear space; the face is from the wall's bottom.
    expect(rect.x0).toBeCloseTo(clear.s0 + FACADE_CLEAR, 9)
    expect(rect.x1).toBeCloseTo(clear.s1 - FACADE_CLEAR, 9)
    expect(rect.y0 + bottomOf(w)).toBeCloseTo(clear.y0 + FACADE_CLEAR, 9)
    expect(rect.y1 + bottomOf(w)).toBeCloseTo(clear.y1 - FACADE_CLEAR, 9)
    // The handles' frame starts at the wall's bottom, so a face point at the sill is the sill in the world.
    const frame = faceFrame(w, 'left', bottomOf(w))!
    expect(faceToWorld(frame, rect.x0, rect.y0)[1]).toBeCloseTo(0.6 + doc.openings.o.sill, 9)
  })
})

describe('pictures from disk (item 7)', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('a file over 20 MB is refused before it is decoded', async () => {
    const decode = vi.fn()
    vi.stubGlobal('createImageBitmap', decode)
    const big = { size: IMAGE_FILE_MAX + 1, type: 'image/png' } as Blob
    const error = await readImageFile(big).catch((e: unknown) => e)
    expect(decode).not.toHaveBeenCalled()
    expect(imageFailureText(error, 'huge.png')).toBe('That picture is too large; pick one under 20 MB')
  })

  it('"could not read" only for a file that does not decode', async () => {
    vi.stubGlobal('createImageBitmap', () => Promise.reject(new Error('InvalidStateError')))
    const bad = await readImageFile(new Blob(['x'])).catch((e: unknown) => e)
    expect(imageFailureText(bad, 'a.txt')).toBe('Could not read "a.txt": it is not a picture this browser can read')
    vi.stubGlobal('createImageBitmap', () => Promise.resolve({ width: 4, height: 4, close() {} }))
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => null }) })
    const other = await readImageFile(new Blob(['x'])).catch((e: unknown) => e)
    expect(imageFailureText(other, 'b.png')).toBe('Could not use "b.png": No 2D canvas')
  })
})

describe('drag preview and the cut cap (items 8, 9)', () => {
  it('the preview of a drag is pulled through the same limits as its commit', () => {
    useHouse.getState().load(docWith({ w: [0, 0, 4, 0] }))
    setFacadePreset('w', 'left', 'Stack')
    editPattern({ kind: 'wall', wallId: 'w', side: 'left' }, 'Facade band', withBand(startingBand(FACE)))
    const stored = pattern()
    const spec = handleSpecs(stored).find((s) => s.name === 'band:x0')!
    const preview = dragPreview(spec, { x: 5.0004, y: 1 }, stored)
    expect(preview.band).toEqual({ x0: 4, x1: 5, y0: 0, y1: 3 })
    editPattern({ kind: 'wall', wallId: 'w', side: 'left' }, spec.label, () => preview)
    expect(pattern()).toEqual(preview)
    expect(stored.band).toEqual({ x0: 0, x1: 4, y0: 0, y1: 3 })
  })

  it('the cut cap is PATTERN_CUT_MAX in core', () => {
    expect(PATTERN_CUT_MAX).toBe(2000)
    expect(countWarnings({ copies: 1, clipped: PATTERN_CUT_MAX + 1, stopped: false })).toEqual(['Only 2 000 cut copies are drawn'])
    expect(countWarnings({ copies: 1, clipped: PATTERN_CUT_MAX, stopped: false })).toEqual([])
  })
})
