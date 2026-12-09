// What the cuts are doing right now (SPEC v10 Q18, Q19): the cutters every target is cut by, whether the cut
// library is in, the drag they follow (at most once a frame, or not at all once that proved too slow), and the
// cutters whose cut could not be made. Not saved, not in history: nothing here ever changes the doc.
import { create } from 'zustand'
import { csgReady, loadManifold } from '../../../core/csg'
import { useHouse } from '../../../core/store'
import type { FreeShape, Id } from '../../../core/types'
import { useUI } from '../../../core/ui'
import { cutterOf, cuttersFor, type Cutter } from './cutters'

/** A drag frame whose cutting took longer than this stops the cuts following that drag. */
export const DEGRADE_MS = 30
export const CUT_FAILED = "This cut couldn't be made"

interface CutState {
  /** what targets are cut by: the doc's cut shapes, with the ones a drag is showing in place of their stored selves */
  cutters: readonly Cutter[]
  /** the cut library has loaded */
  ready: boolean
  /** a shape drag is in progress */
  dragging: boolean
  /** this drag's cutting took too long: until it ends, targets keep what they show and only its ghost moves */
  degraded: boolean
  /** the cut shapes whose cut could not be made on some target; their edge shows red */
  failed: ReadonlySet<Id>
}

export const useCutState = create<CutState>()(() => ({
  cutters: cuttersFor(useHouse.getState().doc),
  ready: csgReady(),
  dragging: false,
  degraded: false,
  failed: new Set<Id>(),
}))

/** the shapes a drag shows, as they are drawn right now */
let preview: readonly FreeShape[] = []
let frame: ReturnType<typeof setTimeout> | number | null = null
// Tests run without a browser's frames; a timer stands in for one there.
const onFrame = (run: () => void) => (typeof requestAnimationFrame === 'function' ? requestAnimationFrame(run) : setTimeout(run, 16))
const cancelFrame = (id: ReturnType<typeof setTimeout> | number) =>
  typeof cancelAnimationFrame === 'function' && typeof id === 'number' ? cancelAnimationFrame(id) : clearTimeout(id)
/** milliseconds the targets spent cutting since the drag's last re-apply */
let workMs = 0

function current(): readonly Cutter[] {
  const { doc } = useHouse.getState()
  const stored = cuttersFor(doc)
  if (!preview.length) return stored
  const shown = new Set(preview.map((shape) => shape.id))
  // A dragged shape pushed back to solid (SPEC v10 Q16) cuts nothing while it is.
  const live = preview.filter((shape) => shape.mode === 'cut').map((shape) => cutterOf(doc, shape))
  return [...stored.filter((cutter) => !shown.has(cutter.id)), ...live]
}

function publish(): void {
  const cutters = current()
  const { cutters: before } = useCutState.getState()
  if (cutters.length !== before.length || cutters.some((cutter, i) => cutter !== before[i])) useCutState.setState({ cutters })
}

/** The cutters changed: targets see it at once, or during a drag on its next frame, or not until it ends once it was too slow. */
function changed(): void {
  const { dragging, degraded } = useCutState.getState()
  if (!dragging) return publish()
  if (degraded || frame !== null) return
  frame = onFrame(nextFrame)
}

function nextFrame(): void {
  frame = null
  // The targets measured the last re-apply as they cut, after it was published.
  if (workMs > DEGRADE_MS) return void useCutState.setState({ degraded: true })
  workMs = 0
  publish()
}

useHouse.subscribe((state, previous) => {
  if (state.doc !== previous.doc) changed()
})

/**
 * A shape drag begins (true) or ends (false); the shape drags call it. Its end drops the drag's preview and
 * re-applies every cut once, at once.
 */
export function setCutDragging(on: boolean): void {
  if (useCutState.getState().dragging === on) return
  if (frame !== null) cancelFrame(frame)
  frame = null
  workMs = 0
  preview = []
  useCutState.setState({ dragging: on, degraded: false })
  if (!on) publish()
}

/**
 * The shapes a drag shows right now, as drawn, standing in for their stored selves (a dragged cut, or a new
 * one on its way in) so that the cuts follow them. Only while a drag is on; its end drops them.
 */
export function setCutPreview(shapes: readonly FreeShape[]): void {
  if (!useCutState.getState().dragging) return
  preview = shapes
  changed()
}

/** Time a target spent cutting, counted against the drag's frame. */
export function noteCutWork(ms: number): void {
  workMs += ms
}

/** Loads the cut library the first time a target has something to cut; the targets cut once it is in. */
export function needCutLibrary(): void {
  if (useCutState.getState().ready) return
  // A failed load is ShapesLayer's to tell (it loads the library for any cut); it is tried again next time.
  loadManifold().then(
    () => useCutState.setState({ ready: true }),
    () => {},
  )
}

/** what each target could not cut, by the target */
const failures = new Map<string, readonly Id[]>()

/** A target's cut came out: `failed` names the cutters whose cut could not be made on it (none when it worked). */
export function reportCut(target: string, failed: readonly Id[]): void {
  if (failed.length) failures.set(target, failed)
  else if (!failures.delete(target)) return
  publishFailed()
}

/** A target is gone, and what it could not cut with it. */
export function forgetCut(target: string): void {
  if (failures.delete(target)) publishFailed()
}

function publishFailed(): void {
  const failed = new Set([...failures.values()].flat())
  const { failed: before } = useCutState.getState()
  if (failed.size === before.size && [...failed].every((id) => before.has(id))) return
  // Once per failing cutter, until its cut works again.
  if ([...failed].some((id) => !before.has(id))) useUI.getState().toast(CUT_FAILED)
  useCutState.setState({ failed })
}

/** Whether this cut shape's cut could not be made somewhere: its ghost's edge turns red. */
export const useCutFailed = (id: Id): boolean => useCutState((s) => s.failed.has(id))
