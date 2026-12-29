// The kind of pointer that pressed last: a finger, a pen or a mouse (SPEC v20 20c). Targets that must be wider
// for a finger, and the click slop, read it. With a mouse every number stays what it was before v20.
import { create } from 'zustand'

export type PointerKind = 'mouse' | 'pen' | 'touch'

export const useLastPointer = create<{ kind: PointerKind }>()(() => ({ kind: 'mouse' as PointerKind }))

/** a finger and a pen are told apart; anything else is a mouse */
function kindOf(pointerType: string): PointerKind {
  return pointerType === 'touch' || pointerType === 'pen' ? pointerType : 'mouse'
}

/** Notes the kind of a press. Only a change is stored, so the store does not wake its readers on every press. */
export function notePointer(event: { pointerType: string }): void {
  const kind = kindOf(event.pointerType)
  if (useLastPointer.getState().kind !== kind) useLastPointer.setState({ kind })
}

/**
 * Notes every press on the capturing phase of the window, so that by the time a press reaches any other
 * handler the kind is already known. Returns the remover.
 */
export function initPointerKind(target: EventTarget = window): () => void {
  const onDown = (event: Event) => notePointer(event as PointerEvent)
  target.addEventListener('pointerdown', onDown, { capture: true })
  // v20 rule 2: the fingers are counted from the same place.
  const stopFingers = watchFingers(target)
  return () => {
    target.removeEventListener('pointerdown', onDown, { capture: true })
    stopFingers()
  }
}

export const isTouch = (): boolean => useLastPointer.getState().kind === 'touch'

/** a press that travelled no further than this is a click, not a drag */
export const CLICK_SLOP_MOUSE_PX = 4
/** a finger wanders more than a mouse does, so a tap may move this far and still be a tap */
export const CLICK_SLOP_TOUCH_PX = 10
export const clickSlop = (): number => (isTouch() ? CLICK_SLOP_TOUCH_PX : CLICK_SLOP_MOUSE_PX)

/** handles, dots and rings are about twice as big to reach for a finger */
export const touchScale = (): number => (isTouch() ? 2 : 1)
export const useTouchScale = (): number => useLastPointer((s) => (s.kind === 'touch' ? 2 : 1))

// Fingers (SPEC v20 20c rules 1 and 2). A finger is tracked from its press to its release, on the window's capturing
// phase, so every handler after that can ask what the fingers are doing. With a mouse or pen none of this is read.

/** a second tap this soon after the first and this near it is a double-tap */
export const DOUBLE_TAP_MS = 500
export const DOUBLE_TAP_PX = 24

interface FingerEvent {
  type: string
  target?: EventTarget | null
  pointerType: string
  pointerId: number
  isPrimary?: boolean
  clientX: number
  clientY: number
  timeStamp: number
}

/** the fingers down, by pointer id, with where each was pressed and whether that was on the tap surface */
const fingers = new Map<number, { x: number; y: number; onSurface: boolean }>()
/** a second finger landed while this touch was down: its drags were given up, and none of its releases is a tap */
let spoiled = false
/** the last plain tap, to pair with the next one */
let lastTap: { x: number; y: number; at: number } | null = null
/** the latest release was the second tap of a double-tap */
let doubled = false
/**
 * The canvas, once the scene has mounted: only a press on it may be half of a double-tap, so a tap on the HUD (Back,
 * say) and then one on the canvas are two single taps. None set (a test with no scene): every press may.
 */
let tapSurface: EventTarget | null = null

/** Sets the element a double-tap's presses must land on. Returns the remover. */
export function setTapSurface(surface: EventTarget): () => void {
  tapSurface = surface
  return () => {
    if (tapSurface === surface) tapSurface = null
  }
}

/** the cancels this module sends itself: not a finger lifting */
const sent = new WeakSet<Event>()

const isFinger = (event: { pointerType?: string }): boolean => event.pointerType === 'touch'

/** How many fingers are down. */
export const touchesDown = (): number => fingers.size

/** Forgets every finger: for tests. */
export function forgetFingers(): void {
  fingers.clear()
  spoiled = false
  lastTap = null
  doubled = false
}

/**
 * A pointercancel for one finger, sent to the window only. Every drag that listens there ends uncommitted, as if
 * the release had gone unseen; the camera controls and R3F listen on the canvas and never hear it, so the two
 * fingers go on to move the camera.
 */
function giveUp(target: EventTarget, pointerId: number): void {
  const init = { pointerId, pointerType: 'touch', isPrimary: false, button: 0, buttons: 0 }
  const cancel = typeof PointerEvent === 'function' ? new PointerEvent('pointercancel', init) : Object.assign(new Event('pointercancel'), init)
  sent.add(cancel)
  target.dispatchEvent(cancel)
}

/**
 * v57: gives up the drags a press has started that has since turned out to be another's (the turning ring's), as a second finger does:
 * every drag ends uncommitted on such a cancel, and nothing else hears it.
 */
export const giveUpDrags = (pointerId: number, target: EventTarget = window): void => giveUp(target, pointerId)

function fingerDown(target: EventTarget, event: FingerEvent): void {
  if (!isFinger(event)) return
  // The primary finger starts a touch of its own: anything still listed was lost on the way (a release never seen).
  if (fingers.size === 0 || event.isPrimary === true) {
    fingers.clear()
    spoiled = false
  }
  fingers.set(event.pointerId, { x: event.clientX, y: event.clientY, onSurface: tapSurface === null || event.target === tapSurface })
  if (fingers.size < 2) return
  lastTap = null
  if (spoiled) return
  spoiled = true
  // The first finger's gesture is given up before anyone hears the second land.
  for (const id of fingers.keys()) if (id !== event.pointerId) giveUp(target, id)
}

function fingerUp(event: FingerEvent): void {
  if (!isFinger(event) || sent.has(event as unknown as Event)) return
  const pressed = fingers.get(event.pointerId)
  fingers.delete(event.pointerId)
  doubled = false
  const tap =
    event.type === 'pointerup' && pressed !== undefined && !spoiled && Math.hypot(event.clientX - pressed.x, event.clientY - pressed.y) <= CLICK_SLOP_TOUCH_PX
  // A tap off the canvas pairs with nothing, and the next one on the canvas starts afresh.
  if (!tap || !pressed.onSurface) {
    lastTap = null
    return
  }
  const pair = lastTap !== null && event.timeStamp - lastTap.at < DOUBLE_TAP_MS && Math.hypot(event.clientX - lastTap.x, event.clientY - lastTap.y) < DOUBLE_TAP_PX
  doubled = pair
  // A third tap starts a new pair rather than finishing a second double-tap.
  lastTap = pair ? null : { x: event.clientX, y: event.clientY, at: event.timeStamp }
}

/**
 * Watches the fingers on the window: presses and releases on the capturing phase, so the counts are right before any
 * other handler runs, and a second finger's press once more after everyone has seen it, so a drag that the second
 * finger itself started (on a handle, say) is given up too. Returns the remover.
 */
function watchFingers(target: EventTarget): () => void {
  const down = (event: Event) => fingerDown(target, event as unknown as FingerEvent)
  const up = (event: Event) => fingerUp(event as unknown as FingerEvent)
  const after = (event: Event) => {
    const press = event as unknown as FingerEvent
    if (isFinger(press) && fingers.size >= 2) giveUp(target, press.pointerId)
  }
  target.addEventListener('pointerdown', down, { capture: true })
  target.addEventListener('pointerup', up, { capture: true })
  target.addEventListener('pointercancel', up, { capture: true })
  target.addEventListener('pointerdown', after)
  return () => {
    target.removeEventListener('pointerdown', down, { capture: true })
    target.removeEventListener('pointerup', up, { capture: true })
    target.removeEventListener('pointercancel', up, { capture: true })
    target.removeEventListener('pointerdown', after)
  }
}

/** An event as the app's handlers get it: a DOM event, or R3F's, which carries the DOM one as nativeEvent. */
type Pressed = object | null | undefined

type Typed = { pointerType?: string; nativeEvent?: { pointerType?: string } }

/** Whether an event came from a finger. Without a pointer type (an older browser's click) the last press says. */
export function fromFinger(event?: Pressed): boolean {
  const typed = event as Typed | null | undefined
  const type = typed?.nativeEvent?.pointerType ?? typed?.pointerType
  return type ? type === 'touch' : isTouch()
}

/**
 * Whether a tap may add a point, place or select (rule 2): not when a second finger landed during the touch it ends,
 * for that touch was the camera's. A mouse or pen click always may.
 */
export const tapAllowed = (event?: Pressed): boolean => !fromFinger(event) || !spoiled

/**
 * Whether this tap is the second of a double-tap (rule 1): two finger taps within DOUBLE_TAP_MS and DOUBLE_TAP_PX.
 * A finger's taps may come with no detail count, so this stands in for detail >= 2 and for dblclick. Never for a mouse.
 */
export const doubleTap = (event?: Pressed): boolean => fromFinger(event) && doubled && !spoiled

/** A finger's tap on a node handle, which picks the node (rule 5): a tap, not a drag, and not a pinch's. */
export const tappedNode = (event: NonNullable<Pressed> & { delta: number }): boolean =>
  fromFinger(event) && tapAllowed(event) && event.delta <= clickSlop()

/** A pointercancel a finger sent (ours when a second finger lands, or the browser's): a drag listening for it gives up. */
export const fingerCancelled = (event: Event): boolean => isFinger(event as PointerEvent)
