import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useHouse } from '../../../core/store'
import type { FreeShape } from '../../../core/types'
import { useUI } from '../../../core/ui'
import { docWith } from '../../walls/testDocs'
import { newShape } from '../shapeRules'
import { CUT_FAILED, DEGRADE_MS, forgetCut, noteCutWork, reportCut, setCutDragging, setCutPreview, useCutState } from './cutStore'

/** Every failure toast raised, by id: a repeated message replaces the one on screen, so what is up never counts past 1. */
const raised = new Set<number>()
useUI.subscribe((s, before) => {
  for (const { id, message } of s.toasts) if (message === CUT_FAILED && !before.toasts.some((toast) => toast.id === id)) raised.add(id)
})

// The frames, by hand: each requestAnimationFrame waits in `frames` until the test runs it.
let frames: FrameRequestCallback[] = []
const runFrame = () => {
  const due = frames
  frames = []
  for (const callback of due) callback(0)
}

const cut = (x: number): FreeShape => ({ ...newShape('c', 'ground', 'box', 'cut', { x, z: 0 }), lift: 1 })
/** Where each cutter stands along x, to the millimetre (its solid is in 32-bit floats). */
const where = () => useCutState.getState().cutters.map((cutter) => Math.round((cutter.box.min.x + 0.5) * 1000) / 1000)
/** How many times the cutters targets see were replaced. */
let published = 0

beforeEach(() => {
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => frames.push(callback))
  vi.stubGlobal('cancelAnimationFrame', () => void (frames = []))
  const doc = docWith({ w: [-3, 0, 3, 0] })
  doc.shapes.c = cut(0)
  useHouse.getState().load(doc)
  useUI.setState({ toasts: [] })
  raised.clear()
  published = 0
})
afterEach(() => {
  setCutDragging(false)
  frames = []
  vi.unstubAllGlobals()
})
useCutState.subscribe((state, previous) => void (state.cutters !== previous.cutters && published++))

describe('the cutters targets are cut by', () => {
  it('are the doc’s, replaced at once on a commit that moves a cut', () => {
    expect(where()).toEqual([0])
    useHouse.getState().commit('Move shape', (draft) => void (draft.shapes.c.at = { x: 1, z: 0 }))
    expect(where()).toEqual([1])
    expect(frames).toHaveLength(0)
  })

  it('stay the same objects through a commit that leaves every cut where it was', () => {
    const before = useCutState.getState().cutters
    useHouse.getState().commit('Paint wall', (draft) => void (draft.walls.w.finish.left = { kind: 'brick', color: 'clay' }))
    expect(useCutState.getState().cutters).toBe(before)
    expect(published).toBe(0)
  })
})

describe('a shape drag (SPEC v10 Q18)', () => {
  it('re-applies the cuts at most once a frame, following what the drag shows', () => {
    setCutDragging(true)
    setCutPreview([cut(0.5)])
    setCutPreview([cut(0.7)])
    expect(where()).toEqual([0])
    expect(frames).toHaveLength(1)
    runFrame()
    expect(where()).toEqual([0.7])
    expect(published).toBe(1)
  })

  it('stops re-applying once one frame’s cutting took over 30 ms, and re-applies once at its end', () => {
    setCutDragging(true)
    setCutPreview([cut(0.5)])
    runFrame()
    // The targets cut for the frame just shown, and it was slow.
    noteCutWork(DEGRADE_MS + 1)
    setCutPreview([cut(1)])
    runFrame()
    expect(useCutState.getState().degraded).toBe(true)
    expect(where()).toEqual([0.5])
    // Nothing more this drag: only the ghost moves.
    setCutPreview([cut(1.5)])
    expect(frames).toHaveLength(0)
    expect(where()).toEqual([0.5])
    // The release commits where the shape went, and the cuts follow it once.
    useHouse.getState().commit('Move shape', (draft) => void (draft.shapes.c.at = { x: 1.5, z: 0 }))
    setCutDragging(false)
    expect(useCutState.getState().degraded).toBe(false)
    expect(where()).toEqual([1.5])
  })

  it('keeps following while each frame stays within 30 ms', () => {
    setCutDragging(true)
    setCutPreview([cut(0.5)])
    runFrame()
    noteCutWork(DEGRADE_MS - 1)
    setCutPreview([cut(1)])
    runFrame()
    expect(useCutState.getState().degraded).toBe(false)
    expect(where()).toEqual([1])
  })

  it('goes back to the stored cuts when it ends without a commit (Escape)', () => {
    setCutDragging(true)
    setCutPreview([cut(2)])
    runFrame()
    setCutDragging(false)
    expect(where()).toEqual([0])
  })

  it('takes a dragged cut pushed back to solid out of the cutters while it is', () => {
    setCutDragging(true)
    setCutPreview([{ ...cut(0), mode: 'solid' }])
    runFrame()
    expect(where()).toEqual([])
  })

  it('ignores a preview when no drag is on', () => {
    setCutPreview([cut(3)])
    expect(frames).toHaveLength(0)
    expect(where()).toEqual([0])
  })
})

describe('a cut that could not be made (SPEC v10 Q19)', () => {
  const toasts = () => raised.size

  it('marks the cutter failed and toasts once per failing cutter until its cut works again', () => {
    reportCut('wall a', ['c'])
    reportCut('wall b', ['c'])
    expect([...useCutState.getState().failed]).toEqual(['c'])
    expect(toasts()).toBe(1)
    raised.clear()
    // Still failing on wall b.
    reportCut('wall a', [])
    expect(useCutState.getState().failed.has('c')).toBe(true)
    forgetCut('wall b')
    expect(useCutState.getState().failed.size).toBe(0)
    expect(toasts()).toBe(0)
    reportCut('wall a', ['c'])
    expect(toasts()).toBe(1)
    forgetCut('wall a')
  })
})
