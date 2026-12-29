// v57 (SPEC v57 rule 15): the numbers of the handles in one frame: where each handle is on screen, which way its number goes, and what
// NumberTracker then writes to the page. No size is read here (hud/HandleNumbers has them measured), so the browser lays nothing out.
import { Vector3, type Camera } from 'three'
import type { ScreenRect } from '../features/bar/barPlace'
import { pixelsPerMetre } from './handleLook'
import { ARROW_REACH, useNumbers, type NumberEntry } from './handleNumbers'
import { placeNumbers, straightOut, type HandleSpot, type NumberSpot, type ScreenAt } from './numberPlace'
import { toScreen, type ViewSize } from './screenPoint'

/** how far along a handle's way out it is looked at, on screen as it would be seen from the side */
const PROBE_PX = 60
/** A way out that is seen shorter than this share of itself points at the eye; it does not any more from the second on. */
const AT_THE_EYE = 0.25
const FROM_THE_SIDE = 0.35

const place = new Vector3()
const seen = new Vector3()
const middle = new Vector3()
const ahead = new Vector3()

interface HandleSeen extends HandleSpot {
  /** in front of the eye, metres */
  far: number
}

/** The handle on screen; its place in the world is left in `place`. */
function handleSeen({ props }: NumberEntry, camera: Camera, size: ViewSize): HandleSeen | null {
  const at = props.at()
  if (!at) return null
  place.set(at.x, at.y, at.z)
  const far = -seen.copy(place).applyMatrix4(camera.matrixWorldInverse).z
  if (!toScreen(place, camera, size, middle)) return null
  return { x: middle.x, y: middle.y, reach: props.reachPx ?? ARROW_REACH, far }
}

/** A way in the world as a step on screen from the handle last seen, 1 long where it is seen from the side; null behind the eye. */
function wayOnScreen(way: { x: number; y: number; z: number }, handle: HandleSeen, camera: Camera, size: ViewSize): ScreenAt | null {
  ahead.set(way.x, way.y, way.z).setLength(PROBE_PX / pixelsPerMetre(camera, size.height, handle.far)).add(place)
  return toScreen(ahead, camera, size, ahead) ? { x: (ahead.x - handle.x) / PROBE_PX, y: (ahead.y - handle.y) / PROBE_PX } : null
}

const unit = ({ x, y }: ScreenAt): ScreenAt => {
  const length = Math.hypot(x, y)
  return { x: x / length, y: y / length }
}

/** an arrow seen end on reaches this far from its middle; from the side ARROW_REACH */
const END_ON_REACH = 15

/** Which way the number stands from the handle last seen: its way out, or beside it where that points at the eye. An arrow is as long as it is seen, and its number that near. */
function outOf(entry: NumberEntry, handle: HandleSeen, camera: Camera, size: ViewSize): ScreenAt {
  const out = wayOnScreen(entry.props.out, handle, camera, size)
  const long = out ? Math.hypot(out.x, out.y) : 0
  if (entry.props.reachPx === undefined) handle.reach = END_ON_REACH + (ARROW_REACH - END_ON_REACH) * Math.min(1, long)
  entry.aside = long < (entry.aside ? FROM_THE_SIDE : AT_THE_EYE)
  if (out && !entry.aside) return unit(out)
  const beside = entry.props.aside && wayOnScreen(entry.props.aside, handle, camera, size)
  return beside && Math.hypot(beside.x, beside.y) >= AT_THE_EYE ? unit(beside) : { x: 1, y: 0 }
}

/** Where the numbers stand of themselves, for the bar to keep clear of; those that wait to be pointed at do not count. */
export function numbersStraightOut(camera: Camera, size: ViewSize): ScreenRect[] {
  const rects: ScreenRect[] = []
  for (const entry of useNumbers.getState().entries) {
    if (entry.props.quiet || entry.size.width === 0 || entry.read() === null) continue
    const handle = handleSeen(entry, camera, size)
    if (!handle) continue
    const out = outOf(entry, handle, camera, size)
    rects.push(straightOut({ handle, out, size: entry.size }))
  }
  return rects
}

/** Writes to the page only what is new there. */
function show(entry: NumberEntry, at: ScreenAt | null): void {
  const { element, written } = entry
  if (!element) return
  if (at) {
    const move = `translate3d(${at.x}px, ${at.y}px, 0)`
    if (move !== written.move) element.style.transform = written.move = move
  }
  if ((at !== null) !== written.shown) element.toggleAttribute('data-shown', (written.shown = at !== null))
}

/** What it says now; its new size is measured by the time of the next frame. */
function say(entry: NumberEntry, text: string): void {
  const { element, written, props } = entry
  if (!element || text === written.text) return
  written.text = text
  const button = element.querySelector('button')
  if (!button) return
  button.textContent = text
  button.setAttribute('aria-label', text.startsWith(props.word) ? text : `${props.word} ${text}`)
}

/** Every number where it stands in this frame. `dragged`: something is, and unless it is a handle all of them are out of sight. */
export function placeAll(camera: Camera, size: ViewSize, dragged: boolean, blocks: readonly ScreenRect[], now: number): void {
  const { entries } = useNumbers.getState()
  const handles: HandleSpot[] = []
  const spots: NumberSpot[] = []
  const shown: NumberEntry[] = []
  for (const entry of entries) {
    const handle = handleSeen(entry, camera, size)
    const out = handle && outOf(entry, handle, camera, size)
    if (handle) handles.push(handle)
    const pointed = entry.pointed(now)
    const text = entry.reads()
    if (text !== null) say(entry, text)
    if (!handle || !out || text === null || entry.size.width === 0) continue
    shown.push(entry)
    spots.push({ handle, out, size: entry.size, far: handle.far, pointed, held: entry.props.held ?? false, quiet: entry.props.quiet ?? false, last: entry.turn })
  }
  const hidden = dragged && !spots.some(({ held }) => held)
  const view = { left: size.left, top: size.top, right: size.left + size.width, bottom: size.top + size.height }
  const places = hidden ? [] : placeNumbers(spots, handles, blocks, view)
  for (const entry of entries) {
    const i = shown.indexOf(entry)
    const at = (i < 0 ? null : places[i]) ?? null
    entry.turn = at?.turn ?? null
    show(entry, at)
  }
}
